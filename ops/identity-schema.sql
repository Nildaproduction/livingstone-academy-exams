-- Additive Academy identity schema. Requires authorized rollout and rollback-only security tests.
begin;
create schema la_identity;
revoke all on schema la_identity from public, anon, authenticated;
grant usage on schema la_identity to authenticated;
create table la_identity.cards (
 uid uuid primary key references auth.users(id) on delete cascade,
 number text not null unique default ('LA-' || upper(left(replace(gen_random_uuid()::text,'-',''),20))),
 verification uuid not null unique default gen_random_uuid(),
 display_name text not null check(char_length(display_name) between 1 and 150),
 designation text not null check(designation in ('student','faculty','staff','guardian','executive')),
 issued_at timestamptz not null default now(), expires_at timestamptz not null,
 revoked_at timestamptz, check(expires_at > issued_at)
);
create table la_identity.audit_log (id bigint generated always as identity primary key, actor uuid not null, subject uuid not null, action text not null, occurred_at timestamptz not null default now());
alter table la_identity.cards enable row level security;
alter table la_identity.audit_log enable row level security;
revoke all on all tables in schema la_identity from public,anon,authenticated;
revoke all on all sequences in schema la_identity from public,anon,authenticated;
-- Legacy students with an existing approved profile and roster entry stay eligible,
-- unless a pending/revoked invitation blocks their current admission.
create function la_identity.eligible_student(p_uid uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.users u join la_private.roster r on lower(r.email)=lower(u.email)
  where u.id=p_uid and u.email_confirmed_at is not null
  and not exists(select 1 from public.la_student_invitations i where (i.auth_user_id=u.id or (i.auth_user_id is null and lower(i.email)=lower(u.email))) and i.status<>'active')
  and (exists(select 1 from la_private.students s where s.uid=u.id)
     or exists(select 1 from public.la_student_invitations i where i.auth_user_id=u.id and lower(i.email)=lower(u.email) and i.status='active')))
$$;
revoke all on function la_identity.eligible_student(uuid) from public,anon,authenticated;
-- Card designation never grants a role. Existing Academy admission/teacher checks are authoritative.
create function la_identity.dispatch(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); profile jsonb; admin boolean; target uuid; row_data la_identity.cards; n text; kind text; result jsonb; effective_status text;
begin
 if actor is null then raise exception 'Sign in first'; end if;
 profile:=public.la_portal('profile','{}'::jsonb);
 if coalesce((profile->>'admission_required')::boolean,false) or coalesce((profile->>'activation_required')::boolean,false) then raise exception 'Active Academy admission required'; end if;
 admin:=coalesce((profile->>'teacher')::boolean,false);
 if not admin and not la_identity.eligible_student(actor) then raise exception 'Active Academy admission required';end if;
 if p_action='mine' then
   select * into row_data from la_identity.cards where uid=actor;
   if not found then return jsonb_build_object('card',null,'admin',admin); end if;
 elsif p_action='view_member' then
   if not admin then raise exception 'Administrator only';end if;
   select * into row_data from la_identity.cards where uid=(p_data->>'uid')::uuid;
   if not found then raise exception 'Card unavailable';end if;
   insert into la_identity.audit_log(actor,subject,action) values(actor,row_data.uid,'view_member');
 elsif p_action='verify' then
   -- Unknown and unauthorized identifiers share the same error response.
   if coalesce(p_data->>'token','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'Card unavailable'; end if;
   select * into row_data from la_identity.cards where verification=(p_data->>'token')::uuid and (uid=actor or admin);
   if not found then raise exception 'Card unavailable'; end if;
   insert into la_identity.audit_log(actor,subject,action) values(actor,row_data.uid,'verify');
 elsif p_action='members' then
   if not admin then raise exception 'Administrator only'; end if;
   -- Only confirmed, admitted existing users may be issued cards. No public directory.
   select coalesce(jsonb_agg(jsonb_build_object('uid',u.id,'name',case when u.id=actor then coalesce(c.display_name,'Academy administrator') else coalesce(r.name,c.display_name) end,'designation',case when u.id=actor then 'executive' else 'student' end,'card',case when c.uid is null then null else jsonb_build_object('number',c.number,'status',case when c.revoked_at is not null or (u.id<>actor and not la_identity.eligible_student(u.id)) then 'revoked' when c.expires_at<=now() then 'expired' else 'active' end,'expires_at',c.expires_at) end) order by case when u.id=actor then 0 else 1 end,r.name),'[]'::jsonb) into result
     from auth.users u left join la_private.roster r on lower(r.email)=lower(u.email) left join la_identity.cards c on c.uid=u.id
     where u.email_confirmed_at is not null and (u.id=actor or la_identity.eligible_student(u.id) or c.uid is not null);
   return jsonb_build_object('members',result);
 elsif p_action in ('issue','renew','revoke') then
   if not admin or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Administrator MFA required'; end if;
   target:=(p_data->>'uid')::uuid;
   if target=actor then
     n:=trim(coalesce(p_data->>'name','')); kind:=coalesce(p_data->>'designation','executive');
     if kind not in ('faculty','staff','executive') then raise exception 'Invalid designation';end if;
   else
     select r.name into n from auth.users u join la_private.roster r on lower(r.email)=lower(u.email) where u.id=target and la_identity.eligible_student(u.id);
     kind:='student';
   end if;
   if p_action<>'revoke' and (n is null or length(n)<1 or length(n)>150) then raise exception 'Approved member name required';end if;
   if p_action='issue' then
     insert into la_identity.cards(uid,display_name,designation,expires_at) values(target,n,kind,now()+interval '1 year') returning * into row_data;
   elsif p_action='renew' then
     update la_identity.cards set expires_at=now()+interval '1 year',issued_at=now(),display_name=n,designation=kind,verification=gen_random_uuid(),revoked_at=null where uid=target returning * into row_data;
   else
     update la_identity.cards set revoked_at=now() where uid=target returning * into row_data;
   end if;
   if not found then raise exception 'Card unavailable';end if;
   insert into la_identity.audit_log(actor,subject,action) values(actor,target,p_action);
 else raise exception 'Unsupported identity action';end if;
 effective_status:=case when row_data.revoked_at is not null then 'revoked' when row_data.expires_at<=clock_timestamp() then 'expired' else 'active' end;
 if row_data.designation='student' and not la_identity.eligible_student(row_data.uid) then effective_status:='revoked'; end if;
 return jsonb_build_object('admin',admin,'card',jsonb_build_object('number',row_data.number,'name',row_data.display_name,'designation',row_data.designation,'issued_at',row_data.issued_at,'expires_at',row_data.expires_at,'verification',row_data.verification,'status',effective_status));
end $$;
revoke all on function la_identity.dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_identity.dispatch(text,jsonb) to authenticated;
create function public.la_identity(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select la_identity.dispatch(p_action,p_data) $$;
revoke all on function public.la_identity(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_identity(text,jsonb) to authenticated;
commit;
