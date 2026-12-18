begin;
create schema if not exists la_scan;
revoke all on schema la_scan from public, anon, authenticated;
grant usage on schema la_scan to anon,authenticated;
create table if not exists la_scan.drafts(
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users(id) on delete cascade,
 student_email text not null, student_name text not null,
 scan_year int not null check(scan_year between 2000 and 2100),
 state text not null default 'waiting' check(state in ('waiting','claimed','approved','uploaded','closed')),
 invite_hash bytea, device_hash bytea, code_hash bytea,
 source_text text not null default '' check(length(source_text)<=40000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '10 minutes'
);
alter table la_scan.drafts enable row level security;
revoke all on la_scan.drafts from public,anon,authenticated;
create index if not exists la_scan_drafts_owner_idx on la_scan.drafts(owner,created_at desc);

create or replace function la_scan.teacher(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); profile jsonb; d la_scan.drafts; e text; n text; y int; token text; raw text; x jsonb; start_at timestamptz; duration int; rate int; title text; created int:=0; skipped int:=0; result jsonb;
begin
 if u is null then raise exception 'Teacher sign-in required'; end if;
 profile:=public.la_portal('profile','{}'::jsonb);
 if coalesce((profile->>'teacher')::boolean,false) is not true then raise exception 'Teacher only';end if;
 delete from la_scan.drafts where owner=u and (created_at<now()-interval '7 days' or (state='closed' and updated_at<now()-interval '1 day'));
 if p_action='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'student_email',student_email,'student_name',student_name,'year',scan_year,'state',state,'has_draft',length(source_text)>0,'updated_at',updated_at,'expires_at',expires_at) order by updated_at desc) from la_scan.drafts where owner=u and state<>'closed' and (expires_at>now() or length(source_text)>0)),'[]'::jsonb);
 elsif p_action in ('create','local') then
  e:=lower(btrim(coalesce(p_data->>'email','')));y:=(p_data->>'year')::int;
  select s.name into n from la_private.students s join auth.users a on a.id=s.uid where lower(a.email)=e limit 1;
  if n is null then select r.name into n from la_private.roster r where lower(r.email)=e limit 1;end if;
  if n is null then select l.student_name into n from public.la_exam_sessions l where lower(l.email)=e and l.exam_version=3 and l.student_name is not null limit 1;end if;
  if n is null or e=profile->>'email' or e='' or y is null or y not between 2000 and 2100 then raise exception 'Select an Academy student and scan year';end if;
  if (select count(*) from la_scan.drafts where owner=u and created_at>now()-interval '1 hour')>=30 then raise exception 'Scan limit reached; wait before starting another';end if;
  if p_action='create' then
   token:=coalesce(p_data->>'token',''); if token !~ '^[0-9a-f]{64}$' then raise exception 'Invalid pairing token';end if;
   insert into la_scan.drafts(owner,student_email,student_name,scan_year,invite_hash) values(u,e,n,y,sha256(convert_to(token,'UTF8'))) returning * into d;
  else
   raw:=btrim(coalesce(p_data->>'text','')); if length(raw) not between 1 and 40000 then raise exception 'Invalid scan text';end if;
   insert into la_scan.drafts(owner,student_email,student_name,scan_year,state,source_text) values(u,e,n,y,'uploaded',raw) returning * into d;
  end if;
  return jsonb_build_object('id',d.id,'state',d.state,'expires_at',d.expires_at);
 end if;
 select * into d from la_scan.drafts where id=(p_data->>'id')::uuid and owner=u for update;
 if not found then raise exception 'Scan not available';end if;
 if p_action='get' then
  return jsonb_build_object('id',d.id,'student_email',d.student_email,'student_name',d.student_name,'year',d.scan_year,'state',d.state,'text',d.source_text,'updated_at',d.updated_at,'expires_at',d.expires_at);
 elsif p_action='approve' then
  if d.state<>'claimed' or d.expires_at<=now() or coalesce(p_data->>'code','') !~ '^[0-9]{6}$' or d.code_hash is distinct from sha256(convert_to(p_data->>'code','UTF8')) then raise exception 'Incorrect code or expired pairing';end if;
  update la_scan.drafts set state='approved',code_hash=null,invite_hash=null,expires_at=now()+interval '30 minutes',updated_at=now() where id=d.id;
  return jsonb_build_object('ok',true);
 elsif p_action='discard' then
  delete from la_scan.drafts where id=d.id;return jsonb_build_object('ok',true);
 elsif p_action='import' then
  if d.state<>'uploaded' or length(d.source_text)=0 then raise exception 'Scan draft is unavailable';end if;
  if d.updated_at is distinct from (p_data->>'version')::timestamptz then raise exception 'The phone updated this draft. Reload before confirming.';end if;
  if jsonb_typeof(p_data->'rows') is distinct from 'array' then raise exception 'Invalid review rows';end if;
  if jsonb_array_length(p_data->'rows') not between 1 and 100 then raise exception 'Review 1 to 100 classes';end if;
  lock table la_ams.lessons in share row exclusive mode;
  for x in select value from jsonb_array_elements(p_data->'rows') loop
   start_at:=(x->>'starts_at')::timestamptz;duration:=(x->>'duration')::int;rate:=(x->>'rate_cents')::int;title:=btrim(coalesce(x->>'title',''));
   if start_at is null or start_at>now() or start_at<'2000-01-01'::timestamptz or duration is null or duration not between 15 and 480 or rate is null or rate not between 0 and 100000 or length(title) not between 1 and 200 then raise exception 'Invalid historical reservation';end if;
   if exists(select 1 from la_ams.lessons l where l.email=d.student_email and ((l.starts_at<start_at+make_interval(mins=>duration) and l.starts_at+make_interval(mins=>l.duration)>start_at) or (substring(lower(title) from '([0-9]+)(?:st|nd|rd|th|er|e|eme)?[[:space:]]+(?:class|lesson|cours)') is not null and substring(lower(l.title) from '([0-9]+)(?:st|nd|rd|th|er|e|eme)?[[:space:]]+(?:class|lesson|cours)')=substring(lower(title) from '([0-9]+)(?:st|nd|rd|th|er|e|eme)?[[:space:]]+(?:class|lesson|cours)')))) then skipped:=skipped+1;continue;end if;
   result:=la_ams.dispatch('reserve',jsonb_build_object('email',d.student_email,'title',title,'starts_at',start_at,'duration',duration,'rate_cents',rate,'repeats',1,'meet_url','','payment_due_at',null));
   created:=created+1;
  end loop;
  update la_scan.drafts set state='closed',source_text='',invite_hash=null,device_hash=null,code_hash=null,updated_at=now() where id=d.id;
  return jsonb_build_object('created',created,'skipped',skipped);
 end if;
 raise exception 'Invalid teacher scan action';
end$$;
create or replace function la_scan.phone(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d la_scan.drafts; token text; device text; code text; raw text;
begin
 device:=coalesce(p_data->>'device','');
 if device !~ '^[0-9a-f]{64}$' then raise exception 'Invalid phone session';end if;
 select * into d from la_scan.drafts where id=(p_data->>'id')::uuid for update;
 if not found or d.expires_at<=now() or d.state='closed' then raise exception 'Phone session expired';end if;
 if p_action='claim' then
  token:=coalesce(p_data->>'token','');code:=coalesce(p_data->>'code','');
  if d.state<>'waiting' or token !~ '^[0-9a-f]{64}$' or code !~ '^[0-9]{6}$' or d.invite_hash is distinct from sha256(convert_to(token,'UTF8')) then raise exception 'Invalid or already used QR';end if;
  update la_scan.drafts set state='claimed',invite_hash=null,device_hash=sha256(convert_to(device,'UTF8')),code_hash=sha256(convert_to(code,'UTF8')),updated_at=now() where id=d.id;
  return jsonb_build_object('state','claimed');
 end if;
 if d.device_hash is distinct from sha256(convert_to(device,'UTF8')) then raise exception 'Invalid phone session';end if;
 if p_action='state' then
  return jsonb_build_object('state',d.state,'year',case when d.state in ('approved','uploaded') then d.scan_year else null end,'expires_at',d.expires_at);
 elsif p_action='upload' then
  if d.state not in ('approved','uploaded') then raise exception 'Approve the phone on the teacher portal first';end if;
  raw:=btrim(coalesce(p_data->>'text',''));
  if length(raw) not between 1 and 40000 then raise exception 'Scan text is empty or too long';end if;
  update la_scan.drafts set state='uploaded',source_text=raw,updated_at=now() where id=d.id;
  return jsonb_build_object('state','uploaded');
 end if;
 raise exception 'Invalid phone action';
end$$;
revoke all on function la_scan.teacher(text,jsonb) from public,anon,authenticated;
grant execute on function la_scan.teacher(text,jsonb) to authenticated;
revoke all on function la_scan.phone(text,jsonb) from public,anon,authenticated;
grant execute on function la_scan.phone(text,jsonb) to anon,authenticated;
create or replace function public.la_scan_teacher(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$ select la_scan.teacher(p_action,p_data) $$;
create or replace function public.la_scan_phone(p_action text,p_data jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$ select la_scan.phone(p_action,p_data) $$;
revoke all on function public.la_scan_teacher(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_scan_teacher(text,jsonb) to authenticated;
revoke all on function public.la_scan_phone(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_scan_phone(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
