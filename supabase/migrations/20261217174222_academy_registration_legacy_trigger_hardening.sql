-- Remove the superseded email-confirmation activation trigger on installations
-- that previously applied the original registration migrations.
drop trigger if exists la_student_invitation_activation on auth.users;
drop trigger if exists la_link_student_invitation_on_auth_insert on auth.users;
create unique index if not exists la_student_invitation_auth_user_idx on public.la_student_invitations(auth_user_id) where auth_user_id is not null;
do $$
declare def text; old text:='p_staff is null or p_staff <> (select id from auth.users where id=p_staff and email_confirmed_at is not null)';
begin
 select pg_get_functiondef('public.la_registration_start(uuid,uuid,text,text,text,text,text)'::regprocedure) into def;
 if position(old in def)=0 then raise exception 'Registration staff check anchor not found';end if;
 execute replace(def,old,'p_staff is null or not exists(select 1 from auth.users where id=p_staff and email_confirmed_at is not null)');
end;$$;