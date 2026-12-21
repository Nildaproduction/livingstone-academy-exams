-- Payment acknowledgments: 23 December 2026 at 00:00 Europe/Paris.
-- Existing payment rows are not backfilled and no mail is sent by SQL.
create table la_ams.payment_acknowledgments (
 id uuid primary key default gen_random_uuid(),
 number text not null unique default ('LA-PAY-'||upper(replace(gen_random_uuid()::text,'-',''))),
 email text not null check(email=lower(email)),
 student_name text not null,
 paid_at timestamptz not null,
 method text not null,
 payment_reference text not null default '',
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
 total_cents integer not null check(total_cents>0),
 created_at timestamptz not null default now(),
 created_by uuid,
 status text not null default 'pending' check(status in ('pending','sending','sent','review','voided')),
 dispatch_token uuid,
 claimed_at timestamptz,
 message_id text,
 sent_at timestamptz,
 invalidated_at timestamptz,
 error_reason text
);
alter table la_ams.payment_acknowledgments enable row level security;
revoke all on la_ams.payment_acknowledgments from public,anon,authenticated;
create index payment_ack_email_idx on la_ams.payment_acknowledgments(email,created_at desc);
create index payment_ack_status_idx on la_ams.payment_acknowledgments(status,created_at);
create or replace function la_ams.payment_ack_enabled(p_at timestamptz) returns boolean language sql immutable set search_path='' as $$
 select p_at >= ('2026-12-23 00:00:00'::timestamp at time zone 'Europe/Paris')
$$;
revoke all on function la_ams.payment_ack_enabled(timestamptz) from public,anon,authenticated;
create or replace function la_ams.capture_payment_ack()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- A correction or void must never silently resend an outdated acknowledgment.
 update la_ams.payment_acknowledgments a
 set invalidated_at=now(),status=case when a.status='pending' then 'voided' else 'review' end,
 error_reason='A confirmed payment was corrected or voided. Review before any further communication.'
 where a.invalidated_at is null and exists(
 select 1 from new_pay n join old_pay o using(id)
 where o.paid_at is not null and (n.paid_at,n.payment_method,n.payment_reference,n.amount_cents)
 is distinct from (o.paid_at,o.payment_method,o.payment_reference,o.amount_cents)
 and exists(select 1 from jsonb_array_elements(a.items) i where i->>'id'=n.id::text)
 );
 if not la_ams.payment_ack_enabled(now()) or auth.uid() is null then return null;end if;
 insert into la_ams.payment_acknowledgments(email,student_name,paid_at,method,payment_reference,items,total_cents,created_by)
 select n.email,max(n.student_name),n.paid_at,n.payment_method,coalesce(n.payment_reference,''),
 jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'starts_at',n.starts_at,'duration',n.duration,'rate_cents',n.rate_cents,'amount_cents',n.amount_cents,'status',n.status,'paid_at',n.paid_at) order by n.starts_at),sum(n.amount_cents)::integer,auth.uid()
 from new_pay n join old_pay o using(id)
 where o.paid_at is null and n.paid_at is not null and n.amount_cents>0 and n.status in ('reserved','completed') and n.payment_method in ('Bank transfer','Cash','Card','Other')
 group by n.email,n.paid_at,n.payment_method,coalesce(n.payment_reference,'');
 return null;
end $$;
revoke all on function la_ams.capture_payment_ack() from public,anon,authenticated;
create trigger capture_payment_ack after update on la_ams.lessons referencing old table as old_pay new table as new_pay for each statement execute function la_ams.capture_payment_ack();
create or replace function la_ams.payment_ack(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); p jsonb; teacher boolean; email_address text; receive_at timestamptz; meth text; ref text; ids uuid[]; expected integer; total integer; n int; students int; changed int; a la_ams.payment_acknowledgments; ack_id uuid; token uuid; message text;
begin
 if u is null then raise exception 'Sign in required';end if;
 p:=public.la_portal('profile','{}'::jsonb);teacher:=coalesce((p->>'teacher')::boolean,false);email_address:=lower(p->>'email');
 if p_action='list' then
  return coalesce((select jsonb_agg(case when teacher then to_jsonb(q)-'dispatch_token'-'created_by' else to_jsonb(q)-'dispatch_token'-'created_by'-'message_id'-'error_reason'-'claimed_at' end order by q.created_at desc) from (select * from la_ams.payment_acknowledgments where teacher or (email=email_address and invalidated_at is null) order by created_at desc limit 500) q),'[]'::jsonb);
 end if;
 if not teacher then raise exception 'Teacher only';end if;
 if p_action='confirm' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids') not between 1 and 50 then raise exception 'Select 1–50 existing classes';end if;
  select array_agg(distinct value::uuid) into ids from jsonb_array_elements_text(p_data->'ids');
  if cardinality(ids)<>jsonb_array_length(p_data->'ids') then raise exception 'Duplicate lesson selection';end if;
  receive_at:=(p_data->>'paid_at')::timestamptz;meth:=p_data->>'method';ref:=left(coalesce(p_data->>'reference',''),150);expected:=(p_data->>'amount_cents')::integer;
  if receive_at is null or receive_at>now() or meth is null or meth not in ('Bank transfer','Cash','Card','Other') or expected is null or expected<=0 then raise exception 'Check actual amount, payment date and method';end if;
  perform l.id from la_ams.lessons l where l.id=any(ids) order by l.id for update;
  select count(*),count(distinct l.email),sum(l.amount_cents)::integer into n,students,total from la_ams.lessons l where l.id=any(ids) and l.status in ('reserved','completed') and l.paid_at is null and l.amount_cents>0;
  if n<>cardinality(ids) or students<>1 then raise exception 'Select unpaid reserved or completed classes for one student only. Refresh and check the selection.';end if;
  if total<>expected then raise exception 'Received amount must exactly match the selected classes. Do not record a partial or overpayment as fully paid.';end if;
  update la_ams.lessons set paid_at=receive_at,payment_method=meth,payment_reference=ref where id=any(ids);
  get diagnostics changed=row_count;
  select id into ack_id from la_ams.payment_acknowledgments where created_by=u and created_at=now() and items @> jsonb_build_array(jsonb_build_object('id',ids[1]::text)) order by created_at desc limit 1;
  return jsonb_build_object('recorded',changed,'amount_cents',total,'ack_id',ack_id);
 end if;
 select * into a from la_ams.payment_acknowledgments where id=(p_data->>'id')::uuid for update;
 if not found then raise exception 'Acknowledgment not found';end if;
 if p_action='claim' then
  if a.status<>'pending' or a.invalidated_at is not null then raise exception 'Not pending or payment changed; check the acknowledgment history';end if;
  -- Source records must still match the original payment. The registered address is checked again via the lesson.
  if exists(select 1 from jsonb_array_elements(a.items) i where not exists(select 1 from la_ams.lessons l where l.id=(i->>'id')::uuid and l.email=a.email and l.paid_at=a.paid_at and l.payment_method=a.method and coalesce(l.payment_reference,'')=a.payment_reference and l.amount_cents=(i->>'amount_cents')::integer)) then raise exception 'Payment details changed';end if;
  token:=gen_random_uuid();
  update la_ams.payment_acknowledgments set status='sending',dispatch_token=token,claimed_at=now(),error_reason=null where id=a.id returning * into a;
  return to_jsonb(a)-'created_by';
 elsif p_action='finish' then
  if a.dispatch_token is null or a.dispatch_token is distinct from (p_data->>'token')::uuid then raise exception 'Invalid send claim';end if;
  message:=p_data->>'message_id';
  if coalesce(message,'') ~ '^[A-Za-z0-9_-]{1,200}$' then
   update la_ams.payment_acknowledgments set status=case when invalidated_at is null then 'sent' else 'review' end,message_id=message,sent_at=now(),dispatch_token=null,error_reason=case when invalidated_at is null then null else 'Payment changed during sending; review.' end where id=a.id;
  elsif p_data->>'outcome'='not_attempted' then
   update la_ams.payment_acknowledgments set status=case when invalidated_at is null then 'pending' else 'voided' end,dispatch_token=null,error_reason='Email preparation failed before sending. Safe to retry.' where id=a.id;
  else
   update la_ams.payment_acknowledgments set status='review',dispatch_token=null,error_reason='Gmail acceptance not verified. Check Sent using this acknowledgment number before retrying.' where id=a.id;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action='requeue' then
  if a.invalidated_at is not null or a.status not in ('review','sending') or a.sent_at is not null or (a.status='sending' and a.claimed_at>now()-interval '10 minutes') or p_data->>'confirmed_not_sent' is distinct from 'true' then raise exception 'Only an unchanged, unconfirmed delivery can be retried after checking Gmail Sent';end if;
  update la_ams.payment_acknowledgments set status='pending',dispatch_token=null,error_reason='Teacher checked Gmail Sent and confirmed no previous delivery.' where id=a.id;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown payment acknowledgment action';
end $$;
revoke all on function la_ams.payment_ack(text,jsonb) from public,anon,authenticated;
grant execute on function la_ams.payment_ack(text,jsonb) to authenticated;
create or replace function public.la_payment_ack(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select la_ams.payment_ack(p_action,p_data)$$;
revoke all on function public.la_payment_ack(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_payment_ack(text,jsonb) to authenticated;
