create or replace function public.la_is_mail_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.la_user_roles r
    join auth.users u on u.id = r.user_id
    where r.user_id = auth.uid()
      and r.role in ('administrator', 'teacher')
      and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.la_is_mail_admin() from public, anon, authenticated;
grant execute on function public.la_is_mail_admin() to authenticated;

create or replace function public.la_assign_official_administrator_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.email_confirmed_at is not null
    and lower(coalesce(new.email, '')) in (
      'hellolivingstoneacademy@gmail.com',
      'livingstonmwaki12@gmail.com'
    ) then
    insert into public.la_user_roles(user_id, role)
    values (new.id, 'administrator')
    on conflict (user_id) do update set role = 'administrator';
  end if;
  return new;
end;
$$;
revoke all on function public.la_assign_official_administrator_trigger() from public, anon, authenticated;

drop trigger if exists la_assign_official_administrator on auth.users;
create trigger la_assign_official_administrator
  after insert on auth.users
  for each row execute function public.la_assign_official_administrator_trigger();

drop trigger if exists la_assign_official_administrator_on_email_confirmed on auth.users;
create trigger la_assign_official_administrator_on_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.la_assign_official_administrator_trigger();

create or replace function public.la_assign_official_administrator()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.la_user_roles(user_id, role)
  select id, 'administrator'
  from auth.users
  where email_confirmed_at is not null
    and lower(email) in (
      'hellolivingstoneacademy@gmail.com',
      'livingstonmwaki12@gmail.com'
    )
  on conflict (user_id) do update set role = 'administrator';
end;
$$;
revoke all on function public.la_assign_official_administrator() from public, anon, authenticated;

insert into public.la_user_roles(user_id, role)
select id, 'administrator'
from auth.users
where email_confirmed_at is not null
  and lower(email) in (
    'hellolivingstoneacademy@gmail.com',
    'livingstonmwaki12@gmail.com'
  )
on conflict (user_id) do update set role = 'administrator';

create or replace function public.la_mark_student_invitation_active()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.email_confirmed_at is not null
    and coalesce(new.encrypted_password, '') <> '' then
    update public.la_student_invitations
      set status = 'active',
          failure_reason = null,
          updated_at = now()
      where auth_user_id = new.id
        and status <> 'active';
  end if;
  return new;
end;
$$;
revoke all on function public.la_mark_student_invitation_active() from public, anon, authenticated;

drop trigger if exists la_student_invitation_activation on auth.users;
create trigger la_student_invitation_activation
  after update of email_confirmed_at, encrypted_password on auth.users
  for each row execute function public.la_mark_student_invitation_active();

update public.la_student_invitations i
set status = 'pending_activation',
    updated_at = now()
from auth.users u
where i.auth_user_id = u.id
  and i.status = 'active'
  and u.email_confirmed_at is not null
  and coalesce(u.encrypted_password, '') = '';

update public.la_student_invitations
set invite_expires_at = null,
    updated_at = now()
where status = 'pending_activation'
  and invite_expires_at is not null;
