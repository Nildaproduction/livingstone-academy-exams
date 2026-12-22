-- Staged migration. Review and test in a disposable database before applying.
-- All integration data is private. The legacy AMS and browser Calendar remain unchanged.
begin;
create schema if not exists la_calendar;
revoke all on schema la_calendar from public, anon, authenticated;
create table if not exists la_calendar.settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  credential_id uuid,
  authorized_by uuid,
  authorized_at timestamptz,
  last_success timestamptz,
  health text not null default 'not_connected' check(health in ('not_connected','connected','reauthorize','error','paused'))
);
insert into la_calendar.settings(singleton) values(true) on conflict do nothing;
create table if not exists la_calendar.jobs (
  lesson_id uuid primary key,
  snapshot jsonb not null,
  previous jsonb,
  operation text not null check(operation in ('sync','cancel','read','paused')),
  revision bigint not null default 1,
  leased_until timestamptz,
  lease_id uuid,
  next_attempt timestamptz not null default now(),
  attempts int not null default 0,
  kind text not null default 'queued',
  label text not null default 'Queued for Calendar',
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table la_calendar.settings enable row level security;
alter table la_calendar.jobs enable row level security;
revoke all on all tables in schema la_calendar from public,anon,authenticated;
create index if not exists la_calendar_due_idx on la_calendar.jobs(next_attempt) where operation <> 'paused';

-- Only narrow fields required by Google Calendar leave the database.
create or replace function la_calendar.lesson_snapshot(l la_ams.lessons) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',l.id,'email',l.email,'title',l.title,'starts_at',l.starts_at,'duration',l.duration,'meet_url',l.meet_url,'status',l.status)
$$;
revoke all on function la_calendar.lesson_snapshot(la_ams.lessons) from public,anon,authenticated;

create or replace function la_calendar.enqueue(p_lesson uuid,p_previous jsonb default null) returns void
language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
  select la_calendar.lesson_snapshot(l) into s from la_ams.lessons l where id=p_lesson and status='reserved' and starts_at>now();
  if s is null then raise exception 'Only future reserved lessons may be queued'; end if;
  insert into la_calendar.jobs(lesson_id,snapshot,previous,operation)
    values(p_lesson,s,p_previous,'sync')
  on conflict(lesson_id) do update set snapshot=excluded.snapshot,previous=excluded.previous,
    operation='sync',revision=la_calendar.jobs.revision+1,attempts=0,kind='queued',label='Queued for Calendar',
    next_attempt=now(),checked_at=null;
end $$;
revoke all on function la_calendar.enqueue(uuid,jsonb) from public,anon,authenticated;

-- Teacher-only API: check trusted existing role, never editable JWT metadata.
-- Reservation and queue insertion happen in the same transaction.
create or replace function public.la_calendar_teacher(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p jsonb; cfg la_calendar.settings; r jsonb; l jsonb; prev jsonb; ident uuid; op text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  p:=public.la_portal('profile','{}');
  if not coalesce((p->>'teacher')::boolean,false) then raise exception 'Teacher only';end if;
  select * into cfg from la_calendar.settings where singleton;
  if p_action='status' then
    return jsonb_build_object('enabled',cfg.enabled,'health',cfg.health,'authorized_at',cfg.authorized_at,'last_success',cfg.last_success);
  elsif p_action='read' then
    ident:=(p_data->>'id')::uuid;
    select jsonb_build_object('kind',j.kind,'label',j.label,'checked',case when j.checked_at is not null then extract(epoch from j.checked_at)*1000 end) into r
      from la_calendar.jobs j where lesson_id=ident;
    return coalesce(r,jsonb_build_object('kind','missing','label','Not linked to background Calendar'));
  elsif p_action in ('reserve','edit','queue') then
    if not cfg.enabled or cfg.health='reauthorize' then raise exception 'Authorize background Calendar first';end if;
    ident:=nullif(p_data->>'id','')::uuid;
    if p_action='queue' then perform la_calendar.enqueue(ident);return jsonb_build_object('ok',true);end if;
    if p_action='edit' then select la_calendar.lesson_snapshot(l) into prev from la_ams.lessons l where id=ident;end if;
    -- Existing AMS owns all validation, accounting and audit behavior.
    r:=la_ams.dispatch(p_action,p_data-'calendar_sync'-'notify');
    for l in select value from jsonb_array_elements(r->'lessons') loop
      if l->>'status'='reserved' and (l->>'starts_at')::timestamptz>now() then
        perform la_calendar.enqueue((l->>'id')::uuid,prev);
      end if;
    end loop;
    return r;
  elsif p_action='pause' then
    if lower(p->>'email')<>'livingstonmwaki12@gmail.com' then raise exception 'Academy administrator only';end if;
    -- No token or credential is exposed. Existing events retained.
    update la_calendar.settings set enabled=false,health='paused' where singleton;
    return jsonb_build_object('ok',true);
  end if;
  raise exception 'Unknown Calendar action';
end $$;
revoke all on function public.la_calendar_teacher(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_calendar_teacher(text,jsonb) to authenticated;

-- A status/delete of a previously opted-in lesson queues a cancellation. An edit outside
-- the opt-in wrapper is paused instead of silently emailing the guest. Worker writes are
-- limited to the Meet link and marked with a transaction-local flag.
create or replace function la_calendar.observe_lesson() returns trigger
language plpgsql security definer set search_path='' as $$
declare snap jsonb;
begin
  if tg_op='DELETE' then
    update la_calendar.jobs set operation='cancel',snapshot=la_calendar.lesson_snapshot(old),
      revision=revision+1,kind='queued',label='Cancellation queued',next_attempt=now(),attempts=0
      where lesson_id=old.id;
    return old;
  end if;
  if new.status='cancelled' and old.status='reserved' then
    update la_calendar.jobs set operation='cancel',snapshot=la_calendar.lesson_snapshot(old),
      revision=revision+1,kind='queued',label='Cancellation queued',next_attempt=now(),attempts=0
      where lesson_id=old.id;
  elsif new.status<>'reserved' then
    update la_calendar.jobs set operation='paused',revision=revision+1,label='Class closed; background updates stopped' where lesson_id=new.id and operation<>'paused';
  elsif (new.starts_at,new.duration,new.title,new.meet_url,new.email) is distinct from (old.starts_at,old.duration,old.title,old.meet_url,old.email)
    and coalesce(current_setting('la.calendar_worker_meet',true),'')<>'yes' then
    update la_calendar.jobs set operation='paused',revision=revision+1,label='Class edited; review Calendar invitation' where lesson_id=new.id and operation<>'paused';
  end if;
  return new;
end $$;
revoke all on function la_calendar.observe_lesson() from public,anon,authenticated;
drop trigger if exists la_calendar_observe on la_ams.lessons;
create trigger la_calendar_observe after update of status,starts_at,duration,title,meet_url,email or delete on la_ams.lessons
for each row execute function la_calendar.observe_lesson();

-- Service-role-only RPC. Only worker uses credentials. Vault values never appear
-- in teacher or student API results. Locks and revision/lease checks fence retries.
create or replace function public.la_calendar_worker(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cfg la_calendar.settings; j la_calendar.jobs; sid uuid; ident uuid; rev bigint; lid uuid; token text; s jsonb; out jsonb;
begin
  select * into cfg from la_calendar.settings where singleton;
  if p_action='configure' then
    if length(coalesce(p_data->>'refresh_token','')) not between 16 and 4096 then raise exception 'Invalid credential';end if;
    if cfg.credential_id is null then
      sid:=vault.create_secret(p_data->>'refresh_token','la_calendar_refresh_token','Academy Calendar offline OAuth');
    else
      perform vault.update_secret(cfg.credential_id,p_data->>'refresh_token');sid:=cfg.credential_id;
    end if;
    update la_calendar.settings set credential_id=sid,authorized_at=now(),
      authorized_by=(p_data->>'authorized_by')::uuid,enabled=true,health='connected',last_success=now() where singleton;
    return jsonb_build_object('ok',true);
  elsif p_action='credential' then
    if not cfg.enabled or cfg.credential_id is null then return jsonb_build_object('enabled',false);end if;
    select decrypted_secret into token from vault.decrypted_secrets where id=cfg.credential_id;
    return jsonb_build_object('enabled',true,'refresh_token',token,'health',cfg.health);
  elsif p_action='verify_cron' then
    return jsonb_build_object('valid',exists(select 1 from vault.decrypted_secrets where name='la_calendar_cron_key' and decrypted_secret=p_data->>'key'));
  elsif p_action='health' then
    if p_data->>'health' not in ('connected','reauthorize','error') then raise exception 'Invalid health';end if;
    update la_calendar.settings set health=p_data->>'health',
      last_success=case when p_data->>'health'='connected' then now() else last_success end where singleton and enabled;
    return jsonb_build_object('ok',true);
  elsif p_action='claim' then
    if not cfg.enabled or cfg.health='reauthorize' then return 'null'::jsonb;end if;
    -- One concurrent job globally; no duplicate sends from overlapping cron runs.
    perform pg_advisory_xact_lock(201226,711);
    if exists(select 1 from la_calendar.jobs where leased_until>now()) then return 'null'::jsonb;end if;
    select * into j from la_calendar.jobs
      where operation<>'paused' and next_attempt<=now() and (leased_until is null or leased_until<=now())
        and (nullif(p_data->>'id','') is null or lesson_id=(p_data->>'id')::uuid)
      order by case when operation='read' then 1 else 0 end, next_attempt limit 1 for update skip locked;
    if not found then return 'null'::jsonb;end if;
    update la_calendar.jobs set lease_id=gen_random_uuid(),leased_until=now()+interval '90 seconds' where lesson_id=j.lesson_id returning * into j;
    return to_jsonb(j);
  end if;
  ident:=(p_data->>'id')::uuid;rev:=(p_data->>'revision')::bigint;lid:=(p_data->>'lease_id')::uuid;
  select * into j from la_calendar.jobs where lesson_id=ident and lease_id=lid for update;
  if not found then return jsonb_build_object('valid',false);end if;
  if p_action='release' then
    update la_calendar.jobs set leased_until=null,lease_id=null where lesson_id=ident;
    return jsonb_build_object('valid',true);
  end if;
  if j.revision<>rev or j.leased_until<=now() or not cfg.enabled then return jsonb_build_object('valid',false);end if;
  if p_action='guard' then return jsonb_build_object('valid',true);
  elsif p_action='save_meet' then
    if coalesce(p_data->>'meet_url','') !~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' then raise exception 'Invalid Meet URL';end if;
    perform set_config('la.calendar_worker_meet','yes',true);
    update la_ams.lessons set meet_url=p_data->>'meet_url',email_sent_at=null,email_message_id=null
      where id=ident and status='reserved' and starts_at>now() and meet_url='';
    if not found then return jsonb_build_object('valid',false);end if;
    update la_calendar.jobs set snapshot=jsonb_set(snapshot,'{meet_url}',to_jsonb(p_data->>'meet_url')) where lesson_id=ident;
    return jsonb_build_object('valid',true);
  elsif p_action='finish' then
    if coalesce(length(p_data->>'label'),0)>300 then raise exception 'Invalid label';end if;
    update la_calendar.jobs set kind=p_data->>'kind',label=p_data->>'label',checked_at=now(),
      operation=case when j.operation='cancel' then 'paused' when (j.snapshot->>'starts_at')::timestamptz<now()-interval '7 days' then 'paused' else 'read' end,
      attempts=0,lease_id=null,leased_until=null,next_attempt=now()+interval '5 minutes' where lesson_id=ident;
    return jsonb_build_object('valid',true);
  elsif p_action='fail' then
    update la_calendar.jobs set attempts=j.attempts+1,kind='error',label=left(coalesce(p_data->>'label','Calendar sync requires review'),300),
      checked_at=now(),operation=case when j.attempts>=4 or coalesce((p_data->>'permanent')::boolean,false) then 'paused' else j.operation end,
      next_attempt=now()+make_interval(mins=>least(30,(2^least(j.attempts,4))::int)),lease_id=null,leased_until=null where lesson_id=ident;
    return jsonb_build_object('valid',true);
  end if;
  raise exception 'Unknown worker action';
end $$;
revoke all on function public.la_calendar_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_calendar_worker(text,jsonb) to service_role;
commit;
