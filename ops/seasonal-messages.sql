-- Scheduled private Academy messages. Portal publication is server-clock gated,
-- with no background mailbox token, cron, email address list or dependence on an open browser.
create table la_assurance.seasonal_messages (
  key text primary key check(key in ('christmas-2026','new-year-2027')),
  subject text not null check(char_length(subject) between 1 and 180),
  heading text not null check(char_length(heading) between 1 and 160),
  body text not null check(char_length(body) between 1 and 6000),
  audience text not null check(audience in ('students','teachers','both')),
  send_at timestamptz not null,
  includes_replay boolean not null default false,
  state text not null default 'draft' check(state in ('draft','scheduled','cancelled')),
  updated_at timestamptz not null default clock_timestamp(),
  check(key='christmas-2026' or not includes_replay)
);
create table la_assurance.seasonal_message_reads (
  message_key text not null references la_assurance.seasonal_messages(key),
  recipient uuid not null references auth.users(id) on delete cascade,
  opened_at timestamptz not null default clock_timestamp(),
  primary key(message_key,recipient)
);
alter table la_assurance.seasonal_messages enable row level security;
alter table la_assurance.seasonal_message_reads enable row level security;
revoke all on table la_assurance.seasonal_messages,la_assurance.seasonal_message_reads from public,anon,authenticated;
insert into la_assurance.seasonal_messages(key,subject,heading,body,audience,send_at,includes_replay) values
 ('christmas-2026','Livingstone Academy | Joyeux Noël 2026','Joyeux Noël !',
  'En cette période de fêtes, Livingstone Academy vous souhaite un joyeux Noël et de merveilleux moments avec vos proches.'||chr(10)||chr(10)||'Merci pour votre confiance, votre engagement et votre contribution tout au long de cette année. Que cette période soit remplie de paix, de joie et de belles découvertes.'||chr(10)||chr(10)||'Retrouvez votre Academy Replay dans votre espace personnel lorsqu’il est disponible. Nous sommes heureux de célébrer le chemin parcouru ensemble.'||chr(10)||chr(10)||'Livingstone Mwakisha — Livingstone Academy','both','2026-12-25 09:00 Europe/Paris',true),
 ('new-year-2027','Livingstone Academy | Bonne année 2027','Bonne année 2027 !',
  'Livingstone Academy vous adresse ses meilleurs vœux pour cette nouvelle année.'||chr(10)||chr(10)||'Que 2027 soit une année de progrès, de curiosité, de réussite et de nouvelles opportunités. Merci de faire partie de notre communauté académique. Continuons à apprendre, à grandir et à réussir ensemble.'||chr(10)||chr(10)||'Livingstone Mwakisha — Livingstone Academy','both','2027-01-01 00:00 Europe/Paris',false);
create function la_assurance.seasonal_dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); p jsonb; t boolean; em text; k text; m la_assurance.seasonal_messages; ts timestamptz;
 title_text text; heading_text text; body_text text; aud text; local_time text; replay_flag boolean; now_at timestamptz:=clock_timestamp(); result jsonb;
begin
 if u is null then raise exception 'Sign in first';end if;
 p:=public.la_portal('profile','{}'::jsonb);
 if coalesce((p->>'admission_required')::boolean,false) or coalesce((p->>'activation_required')::boolean,false) then raise exception 'Active Academy account required';end if;
 t:=coalesce((p->>'teacher')::boolean,false);em:=lower(p->>'email');
 if em is null then raise exception 'Profile required';end if;
 if p_action='inbox' then
   return coalesce((select jsonb_agg(jsonb_build_object('key',s.key,'subject',s.subject,'heading',s.heading,'send_at',s.send_at,'opened',exists(select 1 from la_assurance.seasonal_message_reads r where r.message_key=s.key and r.recipient=u)) order by s.send_at desc)
      from la_assurance.seasonal_messages s where s.state='scheduled' and s.send_at<=now_at and (s.audience='both' or s.audience=case when t then 'teachers' else 'students' end)),'[]'::jsonb);
 end if;
 k:=p_data->>'key';
 if p_action='open' then
   select * into m from la_assurance.seasonal_messages s where s.key=k and s.state='scheduled' and s.send_at<=now_at and (s.audience='both' or s.audience=case when t then 'teachers' else 'students' end);
   if not found then raise exception 'Message unavailable';end if;
   insert into la_assurance.seasonal_message_reads(message_key,recipient) values(k,u) on conflict do nothing;
   return jsonb_build_object('key',m.key,'subject',m.subject,'heading',m.heading,'body',m.body,'send_at',m.send_at,'includes_replay',m.includes_replay,
   'replay_ready',m.includes_replay and exists(select 1 from la_assurance.replays r where r.scope=case when t then 'teacher' else 'student' end and r.subject=case when t then 'academy' else em end and r.year=2026 and r.release_at<=now_at));
 end if;
 if not t then raise exception 'Teacher only';end if;
 if p_action='manage' then
   return coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('local_time',to_char(s.send_at at time zone 'Europe/Paris','YYYY-MM-DD"T"HH24:MI'),'published',s.state='scheduled' and s.send_at<=now_at,'opened_count',(select count(*) from la_assurance.seasonal_message_reads r where r.message_key=s.key)) order by s.send_at) from la_assurance.seasonal_messages s),'[]'::jsonb);
 end if;
 select * into m from la_assurance.seasonal_messages s where s.key=k for update;
 if not found then raise exception 'Message not found';end if;
 if m.state='scheduled' and m.send_at<=now_at then raise exception 'Published messages cannot be changed';end if;
 if p_action='cancel' then
   update la_assurance.seasonal_messages set state='cancelled',updated_at=now_at where key=k;return jsonb_build_object('ok',true);
 end if;
 if p_action not in ('save','schedule') or p_action is null then raise exception 'Invalid action';end if;
 title_text:=trim(p_data->>'subject');heading_text:=trim(p_data->>'heading');body_text:=trim(p_data->>'body');aud:=p_data->>'audience';local_time:=p_data->>'local_time';replay_flag:=coalesce((p_data->>'includes_replay')::boolean,false);
 if coalesce(char_length(title_text),0) not between 1 and 180 or coalesce(char_length(heading_text),0) not between 1 and 160 or coalesce(char_length(body_text),0) not between 1 and 6000 or aud is null or aud not in ('students','teachers','both') then raise exception 'Invalid message fields';end if;
 if local_time is null or local_time !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then raise exception 'Select a Paris date and time';end if;
 ts:=local_time::timestamp at time zone 'Europe/Paris';
 if to_char(ts at time zone 'Europe/Paris','YYYY-MM-DD"T"HH24:MI')<>local_time then raise exception 'Invalid Paris local time';end if;
 if p_action='schedule' and ts<=now_at then raise exception 'Schedule a future Paris time';end if;
 if replay_flag and (k<>'christmas-2026' or ts<'2026-12-25 00:00 Europe/Paris'::timestamptz) then raise exception 'Christmas Replay link must be scheduled at or after release';end if;
 update la_assurance.seasonal_messages set subject=title_text,heading=heading_text,body=body_text,audience=aud,send_at=ts,includes_replay=replay_flag,state=case when p_action='schedule' then 'scheduled' else 'draft' end,updated_at=now_at where key=k;
 return jsonb_build_object('ok',true,'send_at',ts,'state',case when p_action='schedule' then 'scheduled' else 'draft' end);
end $$;
revoke all on function la_assurance.seasonal_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_assurance.seasonal_dispatch(text,jsonb) to authenticated;
create function public.la_seasonal_messages(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select la_assurance.seasonal_dispatch(p_action,p_data) $$;
revoke all on function public.la_seasonal_messages(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_seasonal_messages(text,jsonb) to authenticated;
