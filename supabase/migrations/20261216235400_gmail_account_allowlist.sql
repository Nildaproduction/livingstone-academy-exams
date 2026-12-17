create or replace function public.la_is_mail_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select
    exists(select 1 from public.la_user_roles r where r.user_id=auth.uid() and r.role in ('administrator','teacher'))
    or lower(coalesce(auth.jwt()->>'email','')) in (
      'hellolivingstoneacademy@gmail.com',
      'livingstonmwaki12@gmail.com'
    );
$$;
revoke all on function public.la_is_mail_admin() from public, anon, authenticated;
grant execute on function public.la_is_mail_admin() to authenticated;

create or replace function public.la_assign_official_administrator_trigger()
returns trigger language plpgsql security definer set search_path=public,auth as $$
begin
  if lower(coalesce(new.email,'')) in (
    'hellolivingstoneacademy@gmail.com',
    'livingstonmwaki12@gmail.com'
  ) then
    insert into public.la_user_roles(user_id,role)
    values(new.id,'administrator')
    on conflict (user_id) do update set role='administrator';
  end if;
  return new;
end;
$$;

do $$
declare academy_user uuid;
begin
  for academy_user in
    select id from auth.users
    where lower(email) in (
      'hellolivingstoneacademy@gmail.com',
      'livingstonmwaki12@gmail.com'
    )
  loop
    insert into public.la_user_roles(user_id,role)
    values(academy_user,'administrator')
    on conflict (user_id) do update set role='administrator';
  end loop;
end;
$$;
