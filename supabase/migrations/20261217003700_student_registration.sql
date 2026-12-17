create sequence if not exists public.la_student_admission_number_seq;

create table if not exists public.la_student_invitations (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete set null,
  created_by uuid not null references auth.users(id),
  full_name text not null,
  email text not null,
  country text,
  english_level text not null check (english_level in ('A1','A1-A2','A2','B1','B2','C1','C2')),
  admission_number text not null unique,
  status text not null default 'pending_activation'
    check (status in ('pending_activation','active','invitation_failed')),
  invite_expires_at timestamptz,
  last_email_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists la_student_invitations_email_lower_idx
  on public.la_student_invitations (lower(email));
create index if not exists la_student_invitations_status_idx
  on public.la_student_invitations (status, created_at desc);

alter table public.la_student_invitations enable row level security;
revoke all on public.la_student_invitations from anon, authenticated;
revoke all on sequence public.la_student_admission_number_seq from anon, authenticated;

create or replace function public.la_link_student_invitation_on_auth_insert()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  update public.la_student_invitations
    set auth_user_id = new.id,
        updated_at = now()
    where lower(email) = lower(new.email)
      and auth_user_id is null;
  if found then
    insert into public.la_user_roles(user_id, role)
    values(new.id, 'student')
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.la_link_student_invitation_on_auth_insert() from public, anon, authenticated;

drop trigger if exists la_link_student_invitation_on_auth_insert on auth.users;
create trigger la_link_student_invitation_on_auth_insert
  after insert on auth.users
  for each row execute function public.la_link_student_invitation_on_auth_insert();

create or replace function public.la_mark_student_invitation_active()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if new.email_confirmed_at is not null
    and (old.email_confirmed_at is null or old.email_confirmed_at is distinct from new.email_confirmed_at) then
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
  after update of email_confirmed_at on auth.users
  for each row execute function public.la_mark_student_invitation_active();
