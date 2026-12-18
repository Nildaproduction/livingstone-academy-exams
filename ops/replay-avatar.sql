-- Cosmetic preferences are separate from the frozen academic/financial Replay snapshot.
create table la_assurance.replay_avatar_choices (
  scope text not null check(scope in ('student','teacher','academy')),
  subject text not null,
  year integer not null default 2026 check(year=2026),
  academy_choice text not null default 'crest' check(academy_choice in ('crest','a1','a2','a3','a4','a5','a6','community')),
  personal_choice text check(personal_choice in ('crest','a1','a2','a3','a4','a5','a6')),
  primary key(scope,subject,year),
  check(scope='student' or personal_choice is null),
  check(scope='academy' or academy_choice<>'community')
);
alter table la_assurance.replay_avatar_choices enable row level security;
revoke all on table la_assurance.replay_avatar_choices from public,anon,authenticated;
create function la_assurance.avatar_choice(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prof jsonb; is_teacher boolean; sc text; target text; choice text;
  row_data la_assurance.replay_avatar_choices;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  prof:=public.la_portal('profile','{}'::jsonb);
  if coalesce((prof->>'admission_required')::boolean,false) or coalesce((prof->>'activation_required')::boolean,false) then raise exception 'Account activation required';end if;
  is_teacher:=coalesce((prof->>'teacher')::boolean,false);
  sc:=p_data->>'scope';
  if sc is null or sc not in ('student','teacher','academy') then raise exception 'Invalid edition';end if;
  if is_teacher then
    target:=case when sc='student' then lower(trim(p_data->>'subject')) else 'academy' end;
  else
    if sc<>'student' or coalesce(trim(p_data->>'subject'),'')<>'' then raise exception 'Access denied';end if;
    target:=lower(trim(prof->>'email'));
  end if;
  if sc='student' and (target is null or not exists(select 1 from la_private.roster r where lower(r.email)=target)) then raise exception 'Student not found';end if;
  if p_action='set' then
    choice:=p_data->>'choice';
    if choice is null or choice not in ('crest','a1','a2','a3','a4','a5','a6','default','community') then raise exception 'Invalid avatar';end if;
    if is_teacher then
      if choice='default' or (choice='community' and sc<>'academy') then raise exception 'Invalid avatar';end if;
      if sc='student' and clock_timestamp()>='2026-12-25 00:00:00+01'::timestamptz then raise exception 'Academy default locked';end if;
      insert into la_assurance.replay_avatar_choices(scope,subject,academy_choice) values(sc,target,choice)
      on conflict(scope,subject,year) do update set academy_choice=excluded.academy_choice;
    else
      if choice='community' then raise exception 'Invalid avatar';end if;
      insert into la_assurance.replay_avatar_choices(scope,subject,personal_choice) values(sc,target,nullif(choice,'default'))
      on conflict(scope,subject,year) do update set personal_choice=excluded.personal_choice;
    end if;
  elsif p_action is distinct from 'get' then raise exception 'Invalid action';end if;
  select * into row_data from la_assurance.replay_avatar_choices where scope=sc and subject=target and year=2026;
  return jsonb_build_object('academy_choice',coalesce(row_data.academy_choice,'crest'),'personal_choice',row_data.personal_choice,'choice',coalesce(row_data.personal_choice,row_data.academy_choice,'crest'),'can_set',not(is_teacher and sc='student' and clock_timestamp()>='2026-12-25 00:00:00+01'::timestamptz));
end $$;
revoke all on function la_assurance.avatar_choice(text,jsonb) from public,anon,authenticated;
grant execute on function la_assurance.avatar_choice(text,jsonb) to authenticated;
create function public.la_replay_avatar(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select la_assurance.avatar_choice(p_action,p_data)$$;
revoke all on function public.la_replay_avatar(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_replay_avatar(text,jsonb) to authenticated;
