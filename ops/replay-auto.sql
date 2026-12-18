-- Private prepared editions and teacher-only automatic generation.
-- No archive contents or student personal information belong in source control.
begin;
create table if not exists la_assurance.replay_drafts (
 scope text not null check(scope in ('student','teacher','academy')),
 subject text not null,
 year int not null check(year=2026),
 cards jsonb not null check(jsonb_typeof(cards)='array' and jsonb_array_length(cards) between 1 and 50),
 prepared_at timestamptz not null default now(),
 primary key(scope,subject,year)
);
alter table la_assurance.replay_drafts enable row level security;
revoke all on la_assurance.replay_drafts from public,anon,authenticated;
create or replace function la_assurance.auto_replay(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 prof jsonb; sc text; target text; prepared jsonb; existing jsonb; current_time_at timestamptz:=clock_timestamp();
 cutoff constant timestamptz:='2026-12-25 00:00:00+01';
 has_archive boolean;
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 prof:=public.la_portal('profile','{}'::jsonb);
 if not coalesce((prof->>'teacher')::boolean,false)
    or coalesce((prof->>'admission_required')::boolean,false)
    or coalesce((prof->>'activation_required')::boolean,false) then raise exception 'Teacher only';end if;
 if p_action not in ('preview','generate') or p_action is null then raise exception 'Unknown action';end if;
 sc:=p_data->>'scope';
 if sc not in ('student','teacher','academy') or sc is null then raise exception 'Invalid edition';end if;
 target:=case when sc='student' then lower(trim(p_data->>'subject')) else 'academy' end;
 if sc='student' and (target is null or not exists(select 1 from la_private.roster r where lower(r.email)=target)) then raise exception 'Student not found';end if;
 existing:=la_assurance.dispatch('get_replay',jsonb_build_object('scope',sc,'subject',target));
 if current_time_at>=cutoff then
   if p_action='generate' then raise exception 'Replay is frozen';end if;
   return jsonb_build_object('record',existing,'closed',true,'server_time',current_time_at);
 end if;
 select d.cards into prepared from la_assurance.replay_drafts d where d.scope=sc and d.subject=target and d.year=2026;
 has_archive:=found;
 if not has_archive then
   prepared:=case when sc='student' then jsonb_build_array(
     jsonb_build_object('eyebrow','ACADEMY REPLAY','value','2026','heading','Mon année à Livingstone Academy','detail','Votre bilan reflète les cours, devoirs et paiements enregistrés dans le portail.','public',false),
     jsonb_build_object('eyebrow','LE PARCOURS','value','2027','heading','La suite de votre apprentissage','detail','Les archives historiques ne sont pas disponibles pour cette édition. Seules les données enregistrées figurent dans le bilan.','public',false))
   else jsonb_build_array(
     jsonb_build_object('eyebrow','ACADEMY REPLAY','value','2026','heading','A year of learning','detail','This edition uses recorded portal activity. No historical archive is included.','public',false)) end;
 end if;
 if p_action='generate' then
   -- Never overwrite an already-generated edition through the automatic button.
   if coalesce((existing->>'generated')::boolean,false) then return existing;end if;
   return la_assurance.dispatch('generate',jsonb_build_object('scope',sc,'subject',target,'cards',prepared));
 end if;
 return jsonb_build_object('record',existing,'closed',false,'has_archive',has_archive,'cards',prepared,
   'live_stats',la_assurance.period_stats(sc,target,current_time_at),'server_time',current_time_at);
end $$;
revoke all on function la_assurance.auto_replay(text,jsonb) from public,anon,authenticated;
grant execute on function la_assurance.auto_replay(text,jsonb) to authenticated;
create or replace function public.la_replay_auto(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select la_assurance.auto_replay(p_action,p_data) $$;
revoke all on function public.la_replay_auto(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_replay_auto(text,jsonb) to authenticated;
do $check$
begin
 if has_table_privilege('authenticated','la_assurance.replay_drafts','SELECT') or has_table_privilege('anon','la_assurance.replay_drafts','SELECT') or has_function_privilege('anon','public.la_replay_auto(text,jsonb)','EXECUTE') then raise exception 'Private drafts ACL failed';end if;
end $check$;
commit;
