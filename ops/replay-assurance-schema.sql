-- Livingstone Academy: staged additive SQL. Review and test in a disposable database first.
-- No existing records are modified. Install pg_cron separately only after administrator approval.
begin;
create schema if not exists la_assurance;
revoke all on schema la_assurance from public, anon, authenticated;
grant usage on schema la_assurance to authenticated;
create table if not exists la_assurance.replays (
  scope text not null check (scope in ('student','teacher','academy')),
  subject text not null,
  year int not null check (year=2026),
  cards jsonb not null check (jsonb_typeof(cards)='array'),
  live_stats jsonb not null default '{}'::jsonb,
  release_at timestamptz not null default '2026-12-25 00:00:00+01',
  generated_at timestamptz not null default now(),
  snapshot_at timestamptz not null default now(),
  generated_by uuid not null,
  primary key(scope,subject,year),
  check(release_at='2026-12-25 00:00:00+01'::timestamptz)
);
create table if not exists la_assurance.incidents (
  id bigint generated always as identity primary key,
  reporter uuid not null, asset text not null, category text not null, line_no int not null,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  occurrences int not null default 1, status text not null default 'open' check(status in ('open','triaged','resolved')),
  unique(reporter,asset,category,line_no)
);
create table if not exists la_assurance.repair_requests (
  id bigint generated always as identity primary key, incident_id bigint references la_assurance.incidents(id),
  finding text not null check(finding in ('code_error','receipt_review','attendance_review','security_review','improvement_review')),
  requested_by uuid not null, created_at timestamptz not null default now(),
  approval_level text not null check(approval_level='aal2'),
  status text not null default 'approved_for_review' check(status in ('approved_for_review','staged','completed','rejected')),
  note text not null
);
alter table la_assurance.replays enable row level security;
alter table la_assurance.incidents enable row level security;
alter table la_assurance.repair_requests enable row level security;
revoke all on all tables in schema la_assurance from public,anon,authenticated;
revoke all on all sequences in schema la_assurance from public,anon,authenticated;

-- Hard server-side freeze even if a refresh was started just before release.
create or replace function la_assurance.prevent_late_replay_write()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if clock_timestamp() >= '2026-12-25 00:00:00+01'::timestamptz then raise exception 'Replay is frozen';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function la_assurance.prevent_late_replay_write() from public,anon,authenticated;
drop trigger if exists la_replay_freeze on la_assurance.replays;
create trigger la_replay_freeze before insert or update or delete on la_assurance.replays for each row execute function la_assurance.prevent_late_replay_write();

-- All values are portal records, not historical cash totals. Do not add archive attendance to portal counts.
create or replace function la_assurance.period_stats(p_scope text,p_subject text,p_end timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
  with lessons as (
    select l.* from la_ams.lessons l where l.starts_at >= '2026-01-01 00:00:00+01'::timestamptz
      and l.starts_at < p_end and (p_scope <> 'student' or lower(l.email)=p_subject)
  ), payments as (
    select l.* from la_ams.lessons l where l.paid_at >= '2026-01-01 00:00:00+01'::timestamptz
      and l.paid_at < p_end and (p_scope <> 'student' or lower(l.email)=p_subject)
  ), homework as (
    select h.id from la_ams.homework h where h.created_at >= '2026-01-01 00:00:00+01'::timestamptz
      and h.created_at < p_end and (p_scope <> 'student' or lower(h.email)=p_subject)
  )
  select jsonb_build_object(
    'recorded_lessons', (select count(*) from lessons),
    'completed', (select count(*) from lessons where status='completed'),
    'minutes', (select coalesce(sum(duration),0) from lessons where status='completed'),
    'reserved', (select count(*) from lessons where status='reserved'),
    'absent', (select count(*) from lessons where status='absent'),
    'cancelled', (select count(*) from lessons where status='cancelled'),
    'recorded_payments', (select count(*) from payments),
    'received_cents', (select coalesce(sum(amount_cents),0) from payments),
    'outstanding_cents', (select coalesce(sum(amount_cents),0) from lessons where status='completed' and (paid_at is null or paid_at>=p_end)),
    'receipts_count', (select count(*) from la_ams.receipts r where r.issued_at>= '2026-01-01 00:00:00+01'::timestamptz and r.issued_at<p_end and (p_scope<>'student' or lower(r.email)=p_subject)),
    'receipts_cents', (select coalesce(sum(total_cents),0) from la_ams.receipts r where r.issued_at>= '2026-01-01 00:00:00+01'::timestamptz and r.issued_at<p_end and (p_scope<>'student' or lower(r.email)=p_subject)),
    'homework', (select count(*) from homework),
    'submissions', (select count(*) from la_ams.submissions s join homework h on h.id=s.homework_id where s.submitted_at<p_end),
    'roster_count', case when p_scope='student' then null else (select count(*) from la_private.roster) end,
    'portal_profiles', case when p_scope='student' then null else (select count(*) from la_private.students) end
  )
$$;
revoke all on function la_assurance.period_stats(text,text,timestamptz) from public,anon,authenticated;

-- Minute refresh, deliberately unable to refresh after the server-side release cutoff.
create or replace function la_assurance.refresh_due()
returns integer language plpgsql security invoker set search_path='' as $$
declare n int; at_time timestamptz:=clock_timestamp();
begin
  if at_time >= '2026-12-25 00:00:00+01'::timestamptz then return 0; end if;
  update la_assurance.replays r set live_stats=la_assurance.period_stats(r.scope,r.subject,at_time),snapshot_at=at_time
    where r.year=2026 and r.release_at>at_time;
  get diagnostics n=row_count; return n;
end $$;
revoke all on function la_assurance.refresh_due() from public,anon,authenticated;

create or replace function la_assurance.audit_now()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'stats',la_assurance.period_stats('academy','academy',least(now(),'2027-01-01 00:00:00+01'::timestamptz)),
    'unreceipted_count',(select count(*) from la_ams.lessons l where l.status='completed' and l.paid_at is not null and not exists(select 1 from la_ams.receipt_items ri where ri.lesson_id=l.id)),
    'unreceipted_cents',(select coalesce(sum(l.amount_cents),0) from la_ams.lessons l where l.status='completed' and l.paid_at is not null and not exists(select 1 from la_ams.receipt_items ri where ri.lesson_id=l.id)),
    'past_reserved',(select count(*) from la_ams.lessons l where l.status='reserved' and l.starts_at+make_interval(mins=>l.duration)<now()),
    'duplicate_groups',(select count(*) from (select lower(email),starts_at from la_ams.lessons where status<>'cancelled' group by lower(email),starts_at having count(*)>1) x),
    'receipt_mismatch',(select count(*) from la_ams.receipts r where r.total_cents<>(select coalesce(sum(l.amount_cents),0) from la_ams.receipt_items ri join la_ams.lessons l on l.id=ri.lesson_id where ri.receipt_id=r.id)),
    'completed_unpaid',(select count(*) from la_ams.lessons where status='completed' and paid_at is null),
    'security_private_table_grants',(select count(*) from information_schema.role_table_grants where table_schema in ('la_assurance','la_ams','la_private') and grantee in ('anon','authenticated','PUBLIC')),
    'checked_at',now(),
    'limitations','Recorded portal transactions only; no independent bank reconciliation, expense ledger or full security scan.'
  )
$$;
revoke all on function la_assurance.audit_now() from public,anon,authenticated;

-- A single narrow authenticated dispatch. Owner checks for every student access; no raw SQL from clients.
create or replace function la_assurance.dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); profile jsonb; em text; teacher boolean; target text; sc text; r la_assurance.replays;
  c jsonb; clean_cards jsonb:='[]'::jsonb; now_at timestamptz:=clock_timestamp();
  release_time constant timestamptz:='2026-12-25 00:00:00+01'; a text; cat text; ln int;
  finding text; incident bigint; request_id bigint;
begin
 if u is null then raise exception 'Sign in first'; end if;
 profile:=public.la_portal('profile','{}'::jsonb);
 if coalesce((profile->>'admission_required')::boolean,false) or coalesce((profile->>'activation_required')::boolean,false) then raise exception 'Active account required'; end if;
 em:=lower(profile->>'email');teacher:=coalesce((profile->>'teacher')::boolean,false);
 if em is null then raise exception 'Verified account required'; end if;
 if p_action='report_incident' then
   -- Never accept exception messages, request bodies, email addresses, stack traces or tokens.
   a:=p_data->>'asset';cat:=p_data->>'category';ln:=least(greatest(coalesce((p_data->>'line')::int,0),0),100000);
   if a not in ('portal-v4.js','ams.js','academy-classroom.js','communication-centre.js','academy-emblem.js','academy-confirm.js','academy-assurance.js','academy-replay.js','unknown') or a is null
     or cat not in ('script_error','unhandled_rejection') or cat is null then raise exception 'Invalid incident'; end if;
   if (select count(*) from la_assurance.incidents where reporter=u and first_seen>now_at-interval '1 hour')>=10 then return jsonb_build_object('logged',false,'reason','rate_limited');end if;
   insert into la_assurance.incidents(reporter,asset,category,line_no,first_seen,last_seen) values(u,a,cat,ln,now_at,now_at)
   on conflict(reporter,asset,category,line_no) do update set last_seen=excluded.last_seen,occurrences=least(la_assurance.incidents.occurrences+1,1000000),status=case when la_assurance.incidents.status='resolved' then 'open' else la_assurance.incidents.status end
   where la_assurance.incidents.last_seen<now_at-interval '1 minute';
   return jsonb_build_object('logged',true);
 end if;
 if p_action='student_status' then
   if teacher then raise exception 'Student only'; end if;
   select * into r from la_assurance.replays where scope='student' and subject=em and year=2026;
   if not found then return jsonb_build_object('generated',false,'server_time',now_at,'release_at',release_time);end if;
   return jsonb_build_object('generated',true,'snapshot_at',r.snapshot_at,'release_at',r.release_at,'server_time',now_at,
   'released',now_at>=r.release_at,'cards',case when now_at>=r.release_at then (select coalesce(jsonb_agg(value-'source'),'[]'::jsonb) from jsonb_array_elements(r.cards)) else null end,
   'stats',case when now_at>=r.release_at then r.live_stats else null end);
 end if;
 if not teacher then raise exception 'Teacher only'; end if;
 if p_action='audit' then return la_assurance.audit_now(); end if;
 if p_action='operations' then
   return jsonb_build_object('audit',la_assurance.audit_now(),
     'incidents',coalesce((select jsonb_agg(to_jsonb(i)-'reporter' order by i.last_seen desc) from (select * from la_assurance.incidents order by last_seen desc limit 50) i),'[]'::jsonb),
     'requests',coalesce((select jsonb_agg(to_jsonb(q)-'requested_by' order by q.created_at desc) from (select * from la_assurance.repair_requests order by created_at desc limit 50) q),'[]'::jsonb),
     'cron_installed',exists(select 1 from pg_extension where extname='pg_cron'),
     'email_status','manual_review_only','repair_status','approval_required_no_auto_execution');
 end if;
 if p_action='repair_request' then
   if coalesce(auth.jwt()->>'aal','aal1')<>'aal2' then raise exception 'Authenticator verification required'; end if;
   -- Verify a recent MFA authentication method timestamp rather than relying on a stale aal2 session.
   if not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method' in ('totp','mfa/totp') and
     (m->>'timestamp') ~ '^[0-9]{1,12}$' and to_timestamp((m->>'timestamp')::double precision) between now_at-interval '5 minutes' and now_at+interval '1 minute') then raise exception 'Fresh authenticator code required';end if;
   finding:=p_data->>'finding';incident:=nullif(p_data->>'incident_id','')::bigint;
   if finding not in ('code_error','receipt_review','attendance_review','security_review','improvement_review') or finding is null then raise exception 'Unknown proposal';end if;
   if finding='code_error' and (incident is null or not exists(select 1 from la_assurance.incidents where id=incident)) then raise exception 'Incident not found';end if;
   if finding<>'code_error' then incident:=null;end if;
   insert into la_assurance.repair_requests(incident_id,finding,requested_by,approval_level,note)
     values(incident,finding,u,'aal2','Approval to investigate and stage a repair only. No financial record or deployed code changed.') returning id into request_id;
   return jsonb_build_object('id',request_id,'status','approved_for_review','changed_production',false);
 end if;
 if p_action in ('get_replay','generate','refresh_replay') then
   sc:=p_data->>'scope';
   if sc not in ('student','teacher','academy') or sc is null then raise exception 'Invalid edition'; end if;
   target:=case when sc='student' then lower(trim(p_data->>'subject')) else 'academy' end;
   if sc='student' and (target is null or not exists(select 1 from la_private.roster where lower(email)=target)) then raise exception 'Student not found';end if;
   if p_action='generate' then
     if now_at>=release_time then raise exception 'Replay period closed; no changes permitted';end if;
     if jsonb_typeof(p_data->'cards') is distinct from 'array' or jsonb_array_length(p_data->'cards') not between 1 and 50 or octet_length((p_data->'cards')::text)>100000 then raise exception 'Invalid reviewed card file';end if;
     for c in select value from jsonb_array_elements(p_data->'cards') loop
       if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(c->'heading') is distinct from 'string' or length(c->>'heading')>150
         or length(coalesce(c->>'value',''))>60 or length(coalesce(c->>'detail',''))>500 or length(coalesce(c->>'eyebrow',''))>100 or length(coalesce(c->>'source',''))>250 then raise exception 'Invalid card';end if;
       -- All imported cards are private by default: no automatic permission to publish grades/names.
       clean_cards:=clean_cards||jsonb_build_array(jsonb_build_object('eyebrow',coalesce(c->>'eyebrow','ACADEMY REPLAY'),'value',coalesce(c->>'value',''),'heading',c->>'heading','detail',coalesce(c->>'detail',''),'source',coalesce(c->>'source',''),'public',false));
     end loop;
     insert into la_assurance.replays(scope,subject,year,cards,live_stats,release_at,generated_at,snapshot_at,generated_by)
       values(sc,target,2026,clean_cards,la_assurance.period_stats(sc,target,now_at),release_time,now_at,now_at,u)
       on conflict(scope,subject,year) do update set cards=excluded.cards,live_stats=excluded.live_stats,snapshot_at=excluded.snapshot_at,generated_by=excluded.generated_by
       where la_assurance.replays.release_at>clock_timestamp();
   elsif p_action='refresh_replay' then
     if now_at>=release_time then raise exception 'Replay is frozen';end if;
     update la_assurance.replays set live_stats=la_assurance.period_stats(sc,target,now_at),snapshot_at=now_at where scope=sc and subject=target and year=2026 and release_at>clock_timestamp();
   end if;
   select * into r from la_assurance.replays where scope=sc and subject=target and year=2026;
   if not found then return jsonb_build_object('generated',false,'release_at',release_time,'server_time',now_at);end if;
   return (to_jsonb(r)-'subject'-'generated_by')||jsonb_build_object('generated',true,'server_time',now_at,'frozen',now_at>=r.release_at);
 end if;
 raise exception 'Unknown action';
end $$;
revoke all on function la_assurance.dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_assurance.dispatch(text,jsonb) to authenticated;
create or replace function public.la_assurance_portal(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select la_assurance.dispatch(p_action,p_data)$$;
revoke all on function public.la_assurance_portal(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_assurance_portal(text,jsonb) to authenticated;
commit;

-- After separate approval and integration testing, enable pg_cron using Supabase Dashboard.
-- Schedule as an administrator: select cron.schedule('la-replay-2026-refresh','* * * * *','select la_assurance.refresh_due();');
-- The function returns without mutating anything after midnight Paris on 25 December.
-- Check cron job health and snapshot_at before release; a missed job never reconstructs the prior period from later records.
