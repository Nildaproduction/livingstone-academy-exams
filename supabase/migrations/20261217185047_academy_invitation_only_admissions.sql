-- Admission requests are not authentication accounts. Keep shared Games authentication intact.
create schema if not exists la_admissions;
revoke all on schema la_admissions from public;
grant usage on schema la_admissions to anon, authenticated;

create table la_admissions.applications (
 id uuid primary key default gen_random_uuid(),
 full_name text not null check (char_length(full_name) between 3 and 120),
 email text not null unique check (char_length(email) <= 254),
 country text not null check (char_length(country) between 2 and 100),
 english_level text not null check (english_level in ('Unknown','A1','A1-A2','A2','B1','B2','C1','C2')),
 objectives text not null default '' check (char_length(objectives) <= 1500),
 status text not null default 'new' check (status in ('new','reviewing','contacted','declined','closed')),
 review_note text not null default '' check (char_length(review_note) <= 2000),
 reviewed_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table la_admissions.applications enable row level security;
revoke all on la_admissions.applications from public, anon, authenticated;

-- A confirmed Auth identity alone is insufficient to enter the Academy portal.
do $migration$
declare definition text;
anchor text := 'if p_action=''profile'' then return jsonb_build_object(''teacher'',t,';
gate text := $gate$if not t and not exists(select 1 from la_private.students s where s.uid=u) and not exists(select 1 from public.la_student_invitations x where x.auth_user_id=u and lower(x.email)=em and x.status='active') then
 if p_action='profile' then return jsonb_build_object('teacher',false,'admission_required',true);end if;
 raise exception 'Academy admission requires an invitation';
end if;
$gate$;
begin
 select pg_get_functiondef('public.la_portal(text,jsonb)'::regprocedure) into definition;
 if strpos(definition,anchor)=0 then raise exception 'Academy portal definition changed; migration aborted';end if;
 execute replace(definition,anchor,gate||anchor);
end $migration$;

-- A teacher can invite an existing Games-only identity; never invite an existing
-- Academy student or the teacher. The student chooses their password on activation.
do $migration$
declare definition text;
anchor text := $anchor$if exists(select 1 from auth.users where lower(email)=lower(p_email)) then raise exception 'This email already has an Auth account. Use the existing account or password recovery.';end if;$anchor$;
replacement text := $replacement$select id into existing_uid from auth.users where lower(email)=lower(p_email);
   if existing_uid=p_staff or exists(select 1 from la_private.students s where s.uid=existing_uid) then raise exception 'This email already has an Auth account with Academy access. Use the existing account or password recovery.';end if;$replacement$;
begin
 select pg_get_functiondef('public.la_registration_start(uuid,uuid,text,text,text,text,text)'::regprocedure) into definition;
 if strpos(definition,anchor)=0 or strpos(definition,'declare t public.la_student_invitations; exp')=0 or strpos(definition,'insert into public.la_student_invitations(created_by,full_name,email,country,english_level,admission_number,invite_expires_at)')=0 or strpos(definition,'values(p_staff,p_name,lower(p_email),')=0 then raise exception 'Registration definition changed; migration aborted';end if;
 definition:=replace(definition,'declare t public.la_student_invitations; exp','declare t public.la_student_invitations; existing_uid uuid; exp');
 definition:=replace(definition,anchor,replacement);
 definition:=replace(definition,'insert into public.la_student_invitations(created_by,full_name,email,country,english_level,admission_number,invite_expires_at)','insert into public.la_student_invitations(auth_user_id,created_by,full_name,email,country,english_level,admission_number,invite_expires_at)');
 definition:=replace(definition,'values(p_staff,p_name,lower(p_email),','values(existing_uid,p_staff,p_name,lower(p_email),');
 execute definition;
end $migration$;

create function la_admissions.submit(p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare n text:=btrim(coalesce(p_data->>'full_name',''));
 em text:=lower(btrim(coalesce(p_data->>'email','')));
 c text:=btrim(coalesce(p_data->>'country',''));
 l text:=coalesce(p_data->>'english_level','Unknown');
 o text:=btrim(coalesce(p_data->>'objectives',''));
begin
 if char_length(coalesce(p_data::text,''))>12000 then raise exception 'Invalid application';end if;
 if coalesce(p_data->>'website','')<>'' then return jsonb_build_object('ok',true);end if;
 if char_length(n) not between 3 and 120 or char_length(em)>254 or
 em !~ '^[^[:space:]@<>,;:"\\]+@[^[:space:]@<>,;:"\\]+\.[^[:space:]@<>,;:"\\]+$' or
 char_length(c) not between 2 and 100 or l not in ('Unknown','A1','A1-A2','A2','B1','B2','C1','C2') or char_length(o)>1500 or
 coalesce(p_data->'consent','false'::jsonb)<>'true'::jsonb
 then raise exception 'Invalid application';end if;
 insert into la_admissions.applications(full_name,email,country,english_level,objectives)
 values(n,em,c,l,o) on conflict(email) do nothing;
 return jsonb_build_object('ok',true);
end $fn$;

create function la_admissions.staff(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare item_id uuid; review_status text; note text; results jsonb;
begin
 if auth.uid() is null or coalesce(public.la_portal('profile','{}')->>'teacher','false')<>'true' then raise exception 'Teacher permission required';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb) into results
  from (select a.*, (select x.status from public.la_student_invitations x where lower(x.email)=a.email order by x.created_at desc limit 1) invitation_status,
  exists(select 1 from auth.users u join la_private.students s on s.uid=u.id where lower(u.email)=a.email) enrolled
  from la_admissions.applications a order by a.created_at desc limit 200) q;
  return results;
 elsif p_action='review' then
  item_id:=(p_data->>'id')::uuid;
  review_status:=p_data->>'status';
  note:=btrim(coalesce(p_data->>'review_note',''));
  if review_status is null or review_status not in ('new','reviewing','contacted','declined','closed') or char_length(note)>2000 then raise exception 'Invalid review';end if;
  update la_admissions.applications set status=review_status,review_note=note,reviewed_by=auth.uid(),updated_at=now() where id=item_id;
  if not found then raise exception 'Application not found';end if;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unsupported admission action';
end $fn$;
revoke all on function la_admissions.submit(jsonb),la_admissions.staff(text,jsonb) from public,anon,authenticated;
grant execute on function la_admissions.submit(jsonb) to anon,authenticated;
grant execute on function la_admissions.staff(text,jsonb) to authenticated;

create function public.la_admission_submit(p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $fn$select la_admissions.submit(p_data)$fn$;
create function public.la_admission_staff(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $fn$select la_admissions.staff(p_action,p_data)$fn$;
revoke all on function public.la_admission_submit(jsonb),public.la_admission_staff(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_admission_submit(jsonb) to anon,authenticated;
grant execute on function public.la_admission_staff(text,jsonb) to authenticated;
