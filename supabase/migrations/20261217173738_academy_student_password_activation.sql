-- Teacher-created, single-use activation passwords; never store the cleartext.
create sequence if not exists public.la_student_admission_number_seq;
create table if not exists public.la_student_invitations (
 id uuid primary key default gen_random_uuid(),
 auth_user_id uuid unique references auth.users(id) on delete set null,
 created_by uuid not null references auth.users(id),
 full_name text not null, email text not null, country text not null,
 english_level text not null check(english_level in ('A1','A1-A2','A2','B1','B2','C1','C2')),
 admission_number text not null unique,
 status text not null default 'invitation_failed' check(status in ('pending_activation','active','invitation_failed')),
 invite_expires_at timestamptz,last_email_at timestamptz,failure_reason text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index if not exists la_student_invitations_email_lower_idx on public.la_student_invitations(lower(email));
alter table public.la_student_invitations enable row level security;
revoke all on public.la_student_invitations from public,anon,authenticated;
grant select,insert,update,delete on public.la_student_invitations to service_role;
revoke all on sequence public.la_student_admission_number_seq from public,anon,authenticated;
create table la_private.invitation_passwords(
 invitation_id uuid primary key references public.la_student_invitations(id) on delete cascade,
 password_hash text not null, expires_at timestamptz not null, attempts int not null default 0, authorized_at timestamptz
);
alter table la_private.invitation_passwords enable row level security;
revoke all on la_private.invitation_passwords from public,anon,authenticated,service_role;
create or replace function public.la_registration_start(p_id uuid,p_staff uuid,p_email text,p_name text,p_country text,p_level text,p_password text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.la_student_invitations; exp timestamptz:=now()+interval '24 hours';
begin
 if p_staff is null or p_staff <> (select id from auth.users where id=p_staff and email_confirmed_at is not null) then raise exception 'Verified teacher required';end if;
 if p_password is null or octet_length(p_password) not between 12 and 64 or p_password !~ '^[!-~]+$' then raise exception 'Activation password must contain 12–64 printable ASCII characters without spaces';end if;
 if p_id is null then
   if exists(select 1 from auth.users where lower(email)=lower(p_email)) then raise exception 'This email already has an Auth account. Use the existing account or password recovery.';end if;
   insert into public.la_student_invitations(created_by,full_name,email,country,english_level,admission_number,invite_expires_at)
    values(p_staff,p_name,lower(p_email),p_country,p_level,'LA-'||extract(year from now())::text||'-'||lpad(nextval('public.la_student_admission_number_seq')::text,6,'0'),exp) returning * into t;
 else
   select * into t from public.la_student_invitations where id=p_id for update;
   if not found or t.status='active' or t.created_by<>p_staff then raise exception 'Invitation unavailable';end if;
   update public.la_student_invitations set invite_expires_at=exp,status='invitation_failed',failure_reason=null,last_email_at=null,updated_at=now() where id=t.id returning * into t;
 end if;
 insert into la_private.invitation_passwords(invitation_id,password_hash,expires_at)
 values(t.id,extensions.crypt(p_password,extensions.gen_salt('bf',10)),exp)
 on conflict(invitation_id) do update set password_hash=excluded.password_hash,expires_at=excluded.expires_at,attempts=0,authorized_at=null;
 return to_jsonb(t);
end;$$;
revoke all on function public.la_registration_start(uuid,uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.la_registration_start(uuid,uuid,text,text,text,text,text) to service_role;

create or replace function public.la_registration_authorize(p_user uuid,p_password text)
returns boolean language plpgsql security definer set search_path='' as $$
declare i uuid; a la_private.invitation_passwords;
begin
 if p_user is null or p_password is null or octet_length(p_password) not between 12 and 64 then return false;end if;
 select t.id into i from public.la_student_invitations t join auth.users u on u.id=t.auth_user_id where u.id=p_user and u.email_confirmed_at is not null and t.status<>'active' and lower(u.email)=lower(t.email);
 if i is null then return false;end if;
 select * into a from la_private.invitation_passwords where invitation_id=i for update;
 if not found or a.expires_at<=now() or a.attempts>=8 then return false;end if;
 update la_private.invitation_passwords set attempts=attempts+1 where invitation_id=i;
 if extensions.crypt(p_password,a.password_hash)<>a.password_hash then return false;end if;
 update la_private.invitation_passwords set authorized_at=now() where invitation_id=i;
 return true;
end;$$;
revoke all on function public.la_registration_authorize(uuid,text) from public,anon,authenticated;
grant execute on function public.la_registration_authorize(uuid,text) to service_role;

-- Password change, not mere email verification, completes registration. The
-- server-only authorization step above must have succeeded recently.
create or replace function la_private.complete_student_registration()
returns trigger language plpgsql security definer set search_path='' as $$
declare t public.la_student_invitations;
begin
 if new.email_confirmed_at is null or new.encrypted_password is null or new.encrypted_password='' or new.encrypted_password is not distinct from old.encrypted_password then return new;end if;
 select i.* into t from public.la_student_invitations i join la_private.invitation_passwords p on p.invitation_id=i.id
 where i.auth_user_id=new.id and i.status<>'active' and lower(i.email)=lower(new.email) and p.expires_at>now() and p.authorized_at>now()-interval '5 minutes';
 if not found then return new;end if;
 insert into la_private.students(uid,name,country,level) values(new.id,t.full_name,t.country,t.english_level) on conflict(uid) do nothing;
 update public.la_student_invitations set status='active',failure_reason=null,updated_at=now() where id=t.id;
 delete from la_private.invitation_passwords where invitation_id=t.id;
 return new;
end;$$;
revoke all on function la_private.complete_student_registration() from public,anon,authenticated;
create trigger la_registration_password_complete after update of encrypted_password on auth.users for each row execute function la_private.complete_student_registration();

-- Preserve every existing portal branch and add a gate for newly invited students.
do $$
declare def text; anchor text:='if p_action=''profile'' then return jsonb_build_object(';
begin
 select pg_get_functiondef('public.la_portal(text,jsonb)'::regprocedure) into def;
 if position(anchor in def)=0 then raise exception 'Existing portal gate anchor not found';end if;
 def:=replace(def,anchor,'if not t and exists(select 1 from public.la_student_invitations x where (x.auth_user_id=u or (x.auth_user_id is null and lower(x.email)=em)) and x.status<>''active'') then if p_action=''profile'' then return jsonb_build_object(''teacher'',false,''activation_required'',true);end if;raise exception ''Activate your Academy account first'';end if;'||chr(10)||anchor);
 execute def;
end;$$;