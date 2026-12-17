-- Private, one-to-one Academy classroom. Existing academic and finance records unchanged.
create table la_ams.classroom_state(
 lesson_id uuid primary key references la_ams.lessons(id) on delete cascade,
 board jsonb not null default '[]',
 revision bigint not null default 0,
 ended_at timestamptz,
 created_at timestamptz not null default now()
);
create table la_ams.classroom_members(
 lesson_id uuid not null references la_ams.lessons(id) on delete cascade,
 side text not null check(side in ('teacher','student')),
 uid uuid not null,
 session_id uuid not null unique,
 joined_at timestamptz not null default now(),
 last_seen timestamptz not null default now(),
 hand boolean not null default false,
 camera boolean not null default false,
 microphone boolean not null default false,
 presenting boolean not null default false,
 primary key(lesson_id,side)
);
create table la_ams.classroom_signals(
 id bigint generated always as identity primary key,
 lesson_id uuid not null references la_ams.lessons(id) on delete cascade,
 from_session uuid not null,
 to_session uuid not null,
 kind text not null check(kind in ('offer','answer','ice')),
 payload jsonb not null,
 created_at timestamptz not null default now()
);
create index classroom_signal_target on la_ams.classroom_signals(lesson_id,to_session,id);
create index classroom_signal_sender on la_ams.classroom_signals(from_session,created_at);
create table la_ams.classroom_chat(
 id bigint generated always as identity primary key,
 lesson_id uuid not null references la_ams.lessons(id) on delete cascade,
 uid uuid not null,
 side text not null check(side in ('teacher','student')),
 body text not null check(length(body) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index classroom_chat_lesson on la_ams.classroom_chat(lesson_id,id);
create table la_ams.classroom_files(
 id bigint generated always as identity primary key,
 lesson_id uuid not null references la_ams.lessons(id) on delete cascade,
 side text not null check(side in ('teacher','student')),
 object_path text not null unique,
 filename text not null check(length(filename) between 1 and 180),
 size_bytes bigint not null check(size_bytes between 1 and 10485760),
 created_at timestamptz not null default now()
);
create index classroom_files_lesson on la_ams.classroom_files(lesson_id,id);
-- Optional coturn REST/auth-secret configuration; only a database administrator can set it.
-- Clients receive short-lived derived credentials, never the relay shared secret.
create table la_ams.classroom_relay(
 id boolean primary key default true check(id),
 urls text[] not null,
 shared_secret text not null check(length(shared_secret)>=16)
);
alter table la_ams.classroom_state enable row level security;
alter table la_ams.classroom_members enable row level security;
alter table la_ams.classroom_signals enable row level security;
alter table la_ams.classroom_chat enable row level security;
alter table la_ams.classroom_files enable row level security;
alter table la_ams.classroom_relay enable row level security;
revoke all on la_ams.classroom_state,la_ams.classroom_members,la_ams.classroom_signals,la_ams.classroom_chat,la_ams.classroom_files,la_ams.classroom_relay from public,anon,authenticated;

create function la_ams.classroom_file_access(p_name text,p_write boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare profile jsonb; lid uuid; u uuid:=auth.uid(); lesson la_ams.lessons;
begin
 if u is null then return false;end if;
 if split_part(p_name,'/',1) !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return false;end if;
 lid:=split_part(p_name,'/',1)::uuid;
 profile:=public.la_portal('profile','{}');
 select * into lesson from la_ams.lessons where id=lid;
 if not found or not (coalesce((profile->>'teacher')::boolean,false) or lesson.email=profile->>'email') then return false;end if;
 if p_write then return lesson.status='reserved' and split_part(p_name,'/',2)=u::text;end if;
 return exists(select 1 from la_ams.classroom_files f where f.lesson_id=lid and f.object_path=p_name) or split_part(p_name,'/',2)=u::text;
exception when others then return false;
end $$;
revoke all on function la_ams.classroom_file_access(text,boolean) from public,anon,authenticated;
grant execute on function la_ams.classroom_file_access(text,boolean) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('la-classroom-files','la-classroom-files',false,10485760,array['application/pdf','image/jpeg','image/png','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict(id) do nothing;
create policy la_classroom_upload on storage.objects for insert to authenticated
with check(bucket_id='la-classroom-files' and la_ams.classroom_file_access(name,true));
create policy la_classroom_read on storage.objects for select to authenticated
using(bucket_id='la-classroom-files' and la_ams.classroom_file_access(name,false));

create function la_ams.classroom_dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); profile jsonb; t boolean; actor_side text; lid uuid; sid uuid; target uuid;
 lesson la_ams.lessons; room la_ams.classroom_state; member la_ams.classroom_members; other la_ams.classroom_members;
 other_info jsonb; payload jsonb; k text; messages jsonb; signals jsonb; board_result jsonb; files jsonb;
 chat_body text; obj text; fname text; bytes bigint; points jsonb; pt jsonb; board_color text; board_width numeric;
 ice jsonb:=jsonb_build_array(jsonb_build_object('urls','stun:stun.l.google.com:19302'));
 relay la_ams.classroom_relay; turn_user text; turn_pass text;
begin
 if u is null then raise exception 'Sign in first';end if;
 profile:=public.la_portal('profile','{}');t:=coalesce((profile->>'teacher')::boolean,false);actor_side:=case when t then 'teacher' else 'student' end;
 lid:=(p_data->>'lesson_id')::uuid;
 select * into lesson from la_ams.lessons l where l.id=lid and (t or l.email=profile->>'email');
 if not found then raise exception 'Classroom not available';end if;
 if p_action='history' then
 select * into room from la_ams.classroom_state where lesson_id=lid;
 return jsonb_build_object('lesson',jsonb_build_object('id',lesson.id,'title',lesson.title,'student_name',lesson.student_name,'starts_at',lesson.starts_at,'duration',lesson.duration,'notes',lesson.notes,'meet_url',lesson.meet_url,'status',lesson.status),'ended',room.ended_at is not null,'board',coalesce(room.board,'[]'),'revision',coalesce(room.revision,0),
 'chat',coalesce((select jsonb_agg(to_jsonb(c)-'uid'-'lesson_id' order by c.id) from (select * from la_ams.classroom_chat where lesson_id=lid order by id desc limit 100)c),'[]'),
 'files',coalesce((select jsonb_agg(to_jsonb(f)-'lesson_id' order by f.id) from la_ams.classroom_files f where f.lesson_id=lid),'[]'));
 end if;
 if lesson.status<>'reserved' then raise exception 'This class is no longer open for live participation';end if;
 sid:=(p_data->>'session_id')::uuid;
 if sid is null then raise exception 'Invalid classroom session';end if;
 if p_action='enter' then
 insert into la_ams.classroom_state(lesson_id) values(lid) on conflict do nothing;
 select * into room from la_ams.classroom_state where lesson_id=lid for update;
 if room.ended_at is not null and not t then return jsonb_build_object('ended',true);end if;
 if t and room.ended_at is not null then update la_ams.classroom_state set ended_at=null where lesson_id=lid;end if;
 insert into la_ams.classroom_members(lesson_id,side,uid,session_id) values(lid,actor_side,u,sid)
 on conflict(lesson_id,side) do update set uid=excluded.uid,session_id=excluded.session_id,joined_at=now(),last_seen=now(),hand=false,camera=false,microphone=false,presenting=false;
 delete from la_ams.classroom_signals where lesson_id=lid and created_at<now()-interval '10 minutes';
 select * into relay from la_ams.classroom_relay where id=true;
 if found then
 turn_user:=extract(epoch from now()+interval '3 hours')::bigint::text||':'||u::text;
 turn_pass:=encode(extensions.hmac(turn_user,relay.shared_secret,'sha1'),'base64');
 ice:=ice||jsonb_build_array(jsonb_build_object('urls',to_jsonb(relay.urls),'username',turn_user,'credential',turn_pass));
 end if;
 return jsonb_build_object('ended',false,'side',actor_side,'session_id',sid,'ice_servers',ice,'relay_configured',relay.id is not null);
 end if;
 select * into room from la_ams.classroom_state where lesson_id=lid;
 if not found or room.ended_at is not null then return jsonb_build_object('ended',true);end if;
 select * into member from la_ams.classroom_members where lesson_id=lid and side=actor_side and uid=u and session_id=sid;
 if not found then raise exception 'Your classroom session ended or was replaced by another device';end if;
 if p_action='leave' then
 delete from la_ams.classroom_members where lesson_id=lid and side=actor_side and uid=u and session_id=sid;
 delete from la_ams.classroom_signals where lesson_id=lid and (from_session=sid or to_session=sid);
 return jsonb_build_object('ok',true);
 end if;
 if p_action='end' then
 if not t then raise exception 'Only the teacher can end the room';end if;
 update la_ams.classroom_state set ended_at=now() where lesson_id=lid;
 delete from la_ams.classroom_members where lesson_id=lid;
 delete from la_ams.classroom_signals where lesson_id=lid;
 return jsonb_build_object('ended',true);
 end if;
 update la_ams.classroom_members set last_seen=now() where lesson_id=lid and side=actor_side and uid=u and session_id=sid;
 if p_action='poll' then
 select * into other from la_ams.classroom_members where lesson_id=lid and side<>actor_side and last_seen>now()-interval '40 seconds';
 if found then
 other_info:=jsonb_build_object('session_id',other.session_id,'side',other.side,'hand',other.hand,'camera',other.camera,'microphone',other.microphone,'presenting',other.presenting);
 select coalesce(jsonb_agg(to_jsonb(x)-'lesson_id'-'to_session' order by x.id),'[]') into signals from (select * from la_ams.classroom_signals where lesson_id=lid and to_session=sid and from_session=other.session_id and id>coalesce((p_data->>'after_signal')::bigint,0) order by id limit 150)x;
 else signals:='[]';end if;
 select coalesce(jsonb_agg(to_jsonb(c)-'uid'-'lesson_id' order by c.id),'[]') into messages from (select * from la_ams.classroom_chat where lesson_id=lid and id>coalesce((p_data->>'after_chat')::bigint,0) order by id limit 100)c;
 select coalesce(jsonb_agg(to_jsonb(f)-'lesson_id' order by f.id),'[]') into files from la_ams.classroom_files f where f.lesson_id=lid and f.id>coalesce((p_data->>'after_file')::bigint,0);
 board_result:=case when coalesce((p_data->>'revision')::bigint,-1)<>room.revision then room.board else null end;
 return jsonb_build_object('ended',false,'partner',other_info,'signals',signals,'chat',messages,'files',files,'board',board_result,'revision',room.revision,'notes',lesson.notes);
 elsif p_action='presence' then
 update la_ams.classroom_members set hand=coalesce((p_data->>'hand')::boolean,false),camera=coalesce((p_data->>'camera')::boolean,false),microphone=coalesce((p_data->>'microphone')::boolean,false),presenting=coalesce((p_data->>'presenting')::boolean,false) where lesson_id=lid and side=actor_side and uid=u and session_id=sid;
 elsif p_action='signal' then
 target:=(p_data->>'to_session')::uuid;k:=p_data->>'kind';payload:=p_data->'payload';
 if k not in ('offer','answer','ice') or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>30000 then raise exception 'Invalid signalling message';end if;
 if (k='offer' and not t) or (k='answer' and t) then raise exception 'Invalid signalling direction';end if;
 if not exists(select 1 from la_ams.classroom_members where lesson_id=lid and side<>actor_side and session_id=target and last_seen>now()-interval '40 seconds') then raise exception 'Peer is not connected';end if;
 if (select count(*) from la_ams.classroom_signals where from_session=sid and created_at>now()-interval '1 minute')>=200 then raise exception 'Too many signalling messages';end if;
 insert into la_ams.classroom_signals(lesson_id,from_session,to_session,kind,payload) values(lid,sid,target,k,payload);
 elsif p_action='chat' then
 chat_body:=btrim(coalesce(p_data->>'body',''));
 if length(chat_body) not between 1 and 2000 then raise exception 'Message must contain 1–2000 characters';end if;
 if (select count(*) from la_ams.classroom_chat where lesson_id=lid and uid=u and created_at>now()-interval '1 minute')>=40 then raise exception 'Too many messages';end if;
 insert into la_ams.classroom_chat(lesson_id,uid,side,body) values(lid,u,actor_side,chat_body);
 elsif p_action='stroke' then
 points:=p_data->'points';board_color:=p_data->>'color';board_width:=(p_data->>'width')::numeric;
 if jsonb_typeof(points)<>'array' or jsonb_array_length(points) not between 1 and 180 or length(points::text)>14000 or board_color not in ('#102a43','#2a6496','#168166','#d69c27','#c0394d','#ffffff') or board_width not between 1 and 12 then raise exception 'Invalid whiteboard stroke';end if;
 for pt in select value from jsonb_array_elements(points) loop
 if jsonb_typeof(pt)<>'array' or jsonb_array_length(pt)<>2 or jsonb_typeof(pt->0)<>'number' or jsonb_typeof(pt->1)<>'number' or (pt->>0)::numeric not between 0 and 1 or (pt->>1)::numeric not between 0 and 1 then raise exception 'Invalid whiteboard point';end if;
 end loop;
 update la_ams.classroom_state set board=board||jsonb_build_array(jsonb_build_object('points',points,'color',board_color,'width',board_width)),revision=revision+1 where lesson_id=lid and jsonb_array_length(board)<300 and ended_at is null;
 if not found then raise exception 'Whiteboard is full. Ask the teacher to clear it.';end if;
 elsif p_action='clear_board' then
 if not t then raise exception 'Only the teacher can clear the whiteboard';end if;
 update la_ams.classroom_state set board='[]',revision=revision+1 where lesson_id=lid;
 elsif p_action='register_file' then
 obj:=p_data->>'object_path';fname:=left(btrim(coalesce(p_data->>'filename','')),180);
 if not la_ams.classroom_file_access(obj,true) or split_part(obj,'/',1)<>lid::text or fname='' then raise exception 'Invalid shared file';end if;
 select (o.metadata->>'size')::bigint into bytes from storage.objects o where o.bucket_id='la-classroom-files' and o.name=obj;
 if bytes is null or bytes not between 1 and 10485760 then raise exception 'File not found or too large';end if;
 insert into la_ams.classroom_files(lesson_id,side,object_path,filename,size_bytes) values(lid,actor_side,obj,fname,bytes) on conflict(object_path) do nothing;
 else raise exception 'Unknown classroom action';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function la_ams.classroom_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_ams.classroom_dispatch(text,jsonb) to authenticated;
create function public.la_ams_classroom(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select la_ams.classroom_dispatch(p_action,p_data)$$;
revoke all on function public.la_ams_classroom(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_ams_classroom(text,jsonb) to authenticated;
