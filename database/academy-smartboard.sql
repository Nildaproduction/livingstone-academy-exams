-- Independent Excalidraw scene, preserving the original classroom stroke archive.
create table if not exists la_ams.smartboards (
 lesson_id uuid primary key references la_ams.lessons(id) on delete cascade,
 elements jsonb not null default '{}'::jsonb,
 files jsonb not null default '{}'::jsonb,
 revision bigint not null default 0,
 student_edit boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table la_ams.smartboards enable row level security;
revoke all on la_ams.smartboards from public, anon, authenticated;

create or replace function la_ams.smartboard_dispatch(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); profile jsonb; teacher boolean; lid uuid; sid uuid;
 l la_ams.lessons; b la_ams.smartboards; room la_ams.classroom_state; editable boolean;
 k text; e jsonb; old jsonb; f jsonb; new_elements jsonb; new_files jsonb;
 changed boolean:=false; known jsonb; output_files jsonb;
begin
 if u is null then raise exception 'Sign in first'; end if;
 profile:=public.la_portal('profile','{}');
 teacher:=coalesce((profile->>'teacher')::boolean,false);
 lid:=(p_data->>'lesson_id')::uuid;
 select * into l from la_ams.lessons where id=lid and (teacher or email=profile->>'email');
 if not found then raise exception 'Classroom not available'; end if;
 sid:=nullif(p_data->>'session_id','')::uuid;
 select * into room from la_ams.classroom_state where lesson_id=lid;
 editable:=l.status='reserved' and room.lesson_id is not null and room.ended_at is null and exists(
  select 1 from la_ams.classroom_members where lesson_id=lid and uid=u and session_id=sid
  and side=case when teacher then 'teacher' else 'student' end and last_seen>now()-interval '50 seconds');
 if p_action='read' then
  select * into b from la_ams.smartboards where lesson_id=lid;
 elsif p_action in ('save','permission') then
  -- Match classroom session and lock the live room before writing, including during end-room.
  select * into room from la_ams.classroom_state where lesson_id=lid for update;
  if not found or room.ended_at is not null or not editable or not exists(
   select 1 from la_ams.classroom_members where lesson_id=lid and uid=u and session_id=sid
    and side=case when teacher then 'teacher' else 'student' end) then raise exception 'Join the active classroom first'; end if;
  insert into la_ams.smartboards(lesson_id) values(lid) on conflict do nothing;
  select * into b from la_ams.smartboards where lesson_id=lid for update;
  if p_action='permission' then
   if not teacher then raise exception 'Only the teacher can change editing permission'; end if;
   if jsonb_typeof(p_data->'student_edit') is distinct from 'boolean' then raise exception 'Invalid permission';end if;
   update la_ams.smartboards set student_edit=(p_data->>'student_edit')::boolean,revision=revision+1,updated_at=now() where lesson_id=lid returning * into b;
  else
   if not teacher and not b.student_edit then raise exception 'Teacher has paused student editing';end if;
   if jsonb_typeof(p_data->'elements') is distinct from 'object' or jsonb_typeof(p_data->'files') is distinct from 'object'
      or octet_length(p_data::text)>3500000 then raise exception 'Invalid or oversized SmartBoard change';end if;
   new_elements:=b.elements;new_files:=b.files;
   for k,e in select key,value from jsonb_each(p_data->'elements') loop
    if k !~ '^[a-zA-Z0-9_-]{1,100}$' or jsonb_typeof(e) is distinct from 'object' or e->>'id' is distinct from k
       or coalesce(e->>'type','') not in ('rectangle','diamond','ellipse','arrow','line','freedraw','text','image','frame','magicframe')
       or jsonb_typeof(e->'version') is distinct from 'number' or jsonb_typeof(e->'versionNonce') is distinct from 'number'
       or (e->>'version')::numeric not between 1 and 2147483647 or (e->>'versionNonce')::numeric not between 0 and 2147483647
       or jsonb_typeof(e->'isDeleted') is distinct from 'boolean' or octet_length(e::text)>250000
       then raise exception 'Invalid SmartBoard element';end if;
    -- Do not allow externally embedded content; only locally stored drawing assets.
    e:=e || '{"link":null}'::jsonb;
    old:=new_elements->k;
    if old is null or (e->>'version')::numeric>(old->>'version')::numeric or
      ((e->>'version')::numeric=(old->>'version')::numeric and (e->>'versionNonce')::numeric<(old->>'versionNonce')::numeric) then
     new_elements:=jsonb_set(new_elements,array[k],e,true); changed:=true;
    end if;
   end loop;
   for k,f in select key,value from jsonb_each(p_data->'files') loop
    if k !~ '^[a-zA-Z0-9_-]{1,100}$' or jsonb_typeof(f) is distinct from 'object' or f->>'id' is distinct from k
       or coalesce(f->>'mimeType','') not in ('image/png','image/jpeg','image/webp','image/gif')
       or coalesce(f->>'dataURL','') not like 'data:'||(f->>'mimeType')||';base64,%'
       or octet_length(f::text)>1200000 then raise exception 'Unsupported or oversized board image';end if;
    if not new_files?k then new_files:=jsonb_set(new_files,array[k],f,true);changed:=true;end if;
   end loop;
   if (select count(*) from jsonb_object_keys(new_elements))>1800 or octet_length(new_elements::text)>2000000
     or (select count(*) from jsonb_object_keys(new_files))>35 or octet_length(new_files::text)>4000000
      then raise exception 'SmartBoard storage limit reached. Export your board before continuing.';end if;
   if changed then update la_ams.smartboards set elements=new_elements,files=new_files,revision=revision+1,updated_at=now() where lesson_id=lid returning * into b;end if;
  end if;
 else raise exception 'Unknown SmartBoard action';end if;
 known:=coalesce(p_data->'known_files','[]'::jsonb);
 if jsonb_typeof(known) is distinct from 'array' or jsonb_array_length(known)>35 then known:='[]'::jsonb;end if;
 select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into output_files from jsonb_each(coalesce(b.files,'{}'::jsonb)) where not known?key;
 return jsonb_build_object('revision',coalesce(b.revision,0),'student_edit',coalesce(b.student_edit,true),'editable',coalesce(editable,false) and (teacher or coalesce(b.student_edit,true)),
  'elements',case when p_action='read' and coalesce((p_data->>'since')::bigint,-1)=coalesce(b.revision,0) then null else coalesce(b.elements,'{}'::jsonb) end,'files',output_files);
end; $$;
revoke all on function la_ams.smartboard_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_ams.smartboard_dispatch(text,jsonb) to authenticated;
create or replace function public.la_ams_smartboard(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select la_ams.smartboard_dispatch(p_action,p_data)$$;
revoke all on function public.la_ams_smartboard(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_ams_smartboard(text,jsonb) to authenticated;
