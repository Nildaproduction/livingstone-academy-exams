create table if not exists public.la_user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('administrator','teacher','student')),
  assigned_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.la_user_roles enable row level security;
revoke all on public.la_user_roles from anon, authenticated;

create table if not exists public.la_gmail_oauth_state (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.la_gmail_oauth_state enable row level security;
revoke all on public.la_gmail_oauth_state from anon, authenticated;

create table if not exists public.la_gmail_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  gmail_email text not null,
  encrypted_refresh_token text,
  encrypted_access_token text,
  access_token_expires_at timestamptz,
  refresh_needs_reconnect boolean not null default false,
  status text not null default 'disconnected' check (status in ('connected','disconnected','needs_reconnect','revoked')),
  history_id text,
  last_sync_at timestamptz,
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.la_gmail_credentials enable row level security;
revoke all on public.la_gmail_credentials from anon, authenticated;

create table if not exists public.la_gmail_threads (
  id text primary key,
  subject text,
  snippet text,
  participants jsonb not null default '[]'::jsonb,
  unread boolean not null default false,
  last_message_at timestamptz,
  history_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.la_gmail_threads enable row level security;

create table if not exists public.la_gmail_messages (
  id text primary key,
  thread_id text references public.la_gmail_threads(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound')),
  from_address text,
  to_addresses text[],
  cc_addresses text[],
  subject text,
  plain_body text,
  html_body text,
  snippet text,
  internal_date timestamptz,
  unread boolean not null default false,
  labels text[] not null default '{}',
  raw_headers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.la_gmail_messages enable row level security;

create table if not exists public.la_gmail_attachments (
  id text primary key,
  message_id text not null references public.la_gmail_messages(id) on delete cascade,
  gmail_attachment_id text,
  filename text,
  mime_type text,
  size_bytes bigint not null default 0,
  downloaded_count integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.la_gmail_attachments enable row level security;

create table if not exists public.la_gmail_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  to_addresses text[],
  subject text,
  body text,
  attachment_metadata jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.la_gmail_drafts enable row level security;

create table if not exists public.la_gmail_sending_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_message_id text,
  gmail_thread_id text,
  recipient text not null,
  subject text,
  idempotency_key text not null,
  attachment_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
alter table public.la_gmail_sending_activity enable row level security;

create or replace function public.la_is_mail_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select
    exists(select 1 from public.la_user_roles r where r.user_id=auth.uid() and r.role in ('administrator','teacher'))
    or lower(coalesce(auth.jwt()->>'email',''))='hellolivingstoneacademy@gmail.com';
$$;
revoke all on function public.la_is_mail_admin() from public, anon, authenticated;
grant execute on function public.la_is_mail_admin() to authenticated;

create policy "mail staff can read threads" on public.la_gmail_threads for select using (public.la_is_mail_admin());
create policy "mail staff can write threads" on public.la_gmail_threads for all using (public.la_is_mail_admin()) with check (public.la_is_mail_admin());
create policy "mail staff can read messages" on public.la_gmail_messages for select using (public.la_is_mail_admin());
create policy "mail staff can write messages" on public.la_gmail_messages for all using (public.la_is_mail_admin()) with check (public.la_is_mail_admin());
create policy "mail staff can read attachments" on public.la_gmail_attachments for select using (public.la_is_mail_admin());
create policy "mail staff can write attachments" on public.la_gmail_attachments for all using (public.la_is_mail_admin()) with check (public.la_is_mail_admin());
create policy "mail staff can read sending activity" on public.la_gmail_sending_activity for select using (public.la_is_mail_admin());
create policy "mail staff can insert sending activity" on public.la_gmail_sending_activity for insert with check (public.la_is_mail_admin());

create policy "users read own drafts" on public.la_gmail_drafts for select using (user_id=auth.uid());
create policy "users write own drafts" on public.la_gmail_drafts for all using (user_id=auth.uid()) with check (user_id=auth.uid());

grant select on public.la_gmail_threads, public.la_gmail_messages, public.la_gmail_attachments to authenticated;
grant insert,update,delete on public.la_gmail_threads, public.la_gmail_messages, public.la_gmail_attachments to authenticated;
grant select,insert on public.la_gmail_sending_activity to authenticated;
grant select,insert,update,delete on public.la_gmail_drafts to authenticated;

create or replace function public.la_assign_official_administrator()
returns void language plpgsql security definer set search_path=public,auth as $$
declare admin_user uuid;
begin
  select id into admin_user from auth.users where lower(email)=lower('hellolivingstoneacademy@gmail.com') limit 1;
  if admin_user is not null then
    insert into public.la_user_roles(user_id,role)
    values(admin_user,'administrator')
    on conflict (user_id) do update set role='administrator';
  end if;
end if;
$$;
revoke all on function public.la_assign_official_administrator() from public, anon, authenticated;

create or replace function public.la_assign_official_administrator_trigger()
returns trigger language plpgsql security definer set search_path=public,auth as $$
begin
  if lower(coalesce(new.email,''))='hellolivingstoneacademy@gmail.com' then
    insert into public.la_user_roles(user_id,role)
    values(new.id,'administrator')
    on conflict (user_id) do update set role='administrator';
  end;
  return new;
end;
$$;
drop trigger if exists la_assign_official_administrator on auth.users;
create trigger la_assign_official_administrator
  after insert on auth.users
  for each row execute function public.la_assign_official_administrator_trigger();
