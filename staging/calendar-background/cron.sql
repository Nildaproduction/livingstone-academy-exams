-- Run ONLY after the Edge Function is deployed, OAuth verified, and staging tests pass.
-- pg_net requests are asynchronous; the worker authenticates a private shared key.
begin;
create extension if not exists pg_net;
do $$
begin
 if not exists(select 1 from vault.secrets where name='la_calendar_cron_key') then
   perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'la_calendar_cron_key','Academy Calendar scheduled worker authentication');
 end if;
end $$;
-- Use the unique job name. One invocation per minute, only when the queue has eligible work.
select cron.schedule(
 'la-calendar-background-sync','* * * * *',
 $job$
 select net.http_post(
  url:='https://gvufphsasaalzzhfjaqt.supabase.co/functions/v1/calendar-background',
  headers:=jsonb_build_object('Content-Type','application/json','x-la-calendar-cron',(select decrypted_secret from vault.decrypted_secrets where name='la_calendar_cron_key')),
  body:='{}'::jsonb,
  timeout_milliseconds:=50000
 )
 where exists(select 1 from la_calendar.settings where enabled and health<>'reauthorize')
   and exists(select 1 from la_calendar.jobs where operation<>'paused' and next_attempt<=now() and (leased_until is null or leased_until<=now()));
 $job$
);
commit;
-- To suspend: select cron.unschedule('la-calendar-background-sync');
