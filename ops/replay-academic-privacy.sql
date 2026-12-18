begin;
-- Student Replay contains academic information only, even for a stale snapshot.
create or replace function la_assurance.student_academic_stats(s jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) from jsonb_each(coalesce(s,'{}'::jsonb)) j(k,v)
 where k in ('recorded_lessons','completed','minutes','reserved','absent','cancelled','homework','submissions','released_homework','attendance_percent','released_exam_records','latest_exam_percent','released_term_results','latest_term_percent')
$$;
revoke all on function la_assurance.student_academic_stats(jsonb) from public,anon,authenticated;

create or replace function la_assurance.period_stats(p_scope text,p_subject text,p_end timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
 with lessons as (
   select l.* from la_ams.lessons l where l.starts_at>='2026-01-01 00:00:00+01'::timestamptz and l.starts_at<p_end and (p_scope<>'student' or lower(l.email)=p_subject)
 ), payments as (
   select l.* from la_ams.lessons l where l.paid_at>='2026-01-01 00:00:00+01'::timestamptz and l.paid_at<p_end and p_scope<>'student'
 ), homework as (
   select h.id from la_ams.homework h where h.created_at>='2026-01-01 00:00:00+01'::timestamptz and h.created_at<p_end and (p_scope<>'student' or lower(h.email)=p_subject)
 ), submitted as (
   select s.* from la_ams.submissions s join homework h on h.id=s.homework_id where s.submitted_at<p_end
     and (p_scope<>'student' or exists(select 1 from auth.users u where u.id=s.student_uid and lower(u.email)=p_subject))
 ), assessments as (
   select a.submitted_at,a.id,a.marks,
     (select sum(case when q->>'marks' ~ '^[0-9]+(\.[0-9]+)?$' then (q->>'marks')::numeric end) from jsonb_array_elements(case when jsonb_typeof(e.questions)='array' then e.questions else '[]'::jsonb end) q) as max_points
   from la_private.attempts a join la_private.exams e on e.id=a.exam_id join auth.users u on u.id=a.uid
   where a.released and not a.practice and a.submitted_at>='2026-01-01 00:00:00+01'::timestamptz and a.submitted_at<p_end and (p_scope<>'student' or lower(u.email)=p_subject)
   union all
   select l.submitted_at,l.id,l.marks,
     (select sum(case when q->>'marks' ~ '^[0-9]+(\.[0-9]+)?$' then (q->>'marks')::numeric end) from la_private.bank b cross join lateral jsonb_array_elements(case when jsonb_typeof(b.questions)='array' then b.questions else '[]'::jsonb end) q where b.id=1)
   from public.la_exam_sessions l where l.exam_version=3 and l.released and l.submitted_at>='2026-01-01 00:00:00+01'::timestamptz and l.submitted_at<p_end and (p_scope<>'student' or lower(l.email)=p_subject)
 ), scored as (
   select a.submitted_at,a.id,case when a.max_points>0 and sum_mark between 0 and a.max_points and mark_count>0 and mark_count=numeric_count then round(100*sum_mark/a.max_points,1) end as percent
   from assessments a cross join lateral (
     select count(*) as mark_count,count(*) filter(where jsonb_typeof(v)='number') as numeric_count,
     sum(case when jsonb_typeof(v)='number' then (v::text)::numeric end) as sum_mark
     from jsonb_each(case when jsonb_typeof(a.marks)='object' then a.marks else '{}'::jsonb end) m(k,v)
   ) calc
 ), terms as (
   select t.id,t.combined_percent,t.released_at from la_ams.term_results t where t.released_at>='2026-01-01 00:00:00+01'::timestamptz and t.released_at<p_end and (p_scope<>'student' or lower(t.email)=p_subject)
 )
 select jsonb_build_object(
   'recorded_lessons',(select count(*) from lessons),
   'completed',(select count(*) from lessons where status='completed'),
   'minutes',(select coalesce(sum(duration),0) from lessons where status='completed'),
   'reserved',(select count(*) from lessons where status='reserved'),
   'absent',(select count(*) from lessons where status='absent'),
   'cancelled',(select count(*) from lessons where status='cancelled'),
   'attendance_percent',(select round(100.0*count(*) filter(where status='completed')/nullif(count(*) filter(where status in ('completed','absent')),0),1) from lessons),
   'homework',(select count(*) from homework),
   'submissions',(select count(*) from submitted),
   'released_homework',(select count(*) from submitted where final_mark is not null and released_at<p_end),
   'released_exam_records',(select count(*) from assessments),
   'latest_exam_percent',case when p_scope='student' then (select percent from scored order by submitted_at desc,id desc limit 1) end,
   'released_term_results',(select count(*) from terms),
   'latest_term_percent',case when p_scope='student' then (select combined_percent from terms where combined_percent between 0 and 100 order by released_at desc,id desc limit 1) end
 ) || case when p_scope='student' then '{}'::jsonb else jsonb_build_object(
   'recorded_payments',(select count(*) from payments),
   'received_cents',(select coalesce(sum(amount_cents),0) from payments),
   'outstanding_cents',(select coalesce(sum(amount_cents),0) from lessons where status='completed' and (paid_at is null or paid_at>=p_end)),
   'receipts_count',(select count(*) from la_ams.receipts r where r.issued_at>='2026-01-01 00:00:00+01'::timestamptz and r.issued_at<p_end),
   'receipts_cents',(select coalesce(sum(total_cents),0) from la_ams.receipts r where r.issued_at>='2026-01-01 00:00:00+01'::timestamptz and r.issued_at<p_end),
   'roster_count',(select count(*) from la_private.roster),
   'portal_profiles',(select count(*) from la_private.students)
 ) end
$$;
revoke all on function la_assurance.period_stats(text,text,timestamptz) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION la_assurance.dispatch(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); profile jsonb; em text; teacher boolean; target text; sc text; r la_assurance.replays;
  c jsonb; clean_cards jsonb:='[]'::jsonb; now_at timestamptz:=clock_timestamp();
  release_time constant timestamptz:='2026-12-25 00:00:00+01'; a text; cat text; ln int;
  finding text; incident bigint; request_id bigint;
begin
 if u is null then raise exception 'Sign in first'; end if;
 profile:=public.la_portal('profile','{}'::jsonb);
 if coalesce((profile->>'admission_required')::boolean,false) or coalesce((profile->>'activation_required')::boolean,false) then raise exception 'Active account required'; end if;
 em:=lower(profile->>'email');teacher:=coalesce((profile->>'teacher')::boolean,false);
 if em is null then raise exception 'Verified account required'; end if;
 if p_action='report_incident' then
   -- Never accept exception messages, request bodies, email addresses, stack traces or tokens.
   a:=p_data->>'asset';cat:=p_data->>'category';ln:=least(greatest(coalesce((p_data->>'line')::int,0),0),100000);
   if a not in ('portal-v4.js','ams.js','academy-classroom.js','communication-centre.js','academy-emblem.js','academy-confirm.js','academy-assurance.js','academy-replay.js','unknown') or a is null
     or cat not in ('script_error','unhandled_rejection') or cat is null then raise exception 'Invalid incident'; end if;
   if (select count(*) from la_assurance.incidents where reporter=u and first_seen>now_at-interval '1 hour')>=10 then return jsonb_build_object('logged',false,'reason','rate_limited');end if;
   insert into la_assurance.incidents(reporter,asset,category,line_no,first_seen,last_seen) values(u,a,cat,ln,now_at,now_at)
   on conflict(reporter,asset,category,line_no) do update set last_seen=excluded.last_seen,occurrences=least(la_assurance.incidents.occurrences+1,1000000),status=case when la_assurance.incidents.status='resolved' then 'open' else la_assurance.incidents.status end
   where la_assurance.incidents.last_seen<now_at-interval '1 minute';
   return jsonb_build_object('logged',true);
 end if;
 if p_action='student_status' then
   if teacher then raise exception 'Student only'; end if;
   select * into r from la_assurance.replays where scope='student' and subject=em and year=2026;
   if not found then return jsonb_build_object('generated',false,'server_time',now_at,'release_at',release_time);end if;
   return jsonb_build_object('generated',true,'snapshot_at',r.snapshot_at,'release_at',r.release_at,'server_time',now_at,
   'released',now_at>=r.release_at,'cards',case when now_at>=r.release_at then (select coalesce(jsonb_agg(value-'source'),'[]'::jsonb) from jsonb_array_elements(r.cards)) else null end,
   'stats',case when now_at>=r.release_at then la_assurance.student_academic_stats(r.live_stats) else null end);
 end if;
 if not teacher then raise exception 'Teacher only'; end if;
 if p_action='audit' then return la_assurance.audit_now(); end if;
 if p_action='operations' then
   return jsonb_build_object('audit',la_assurance.audit_now(),
     'incidents',coalesce((select jsonb_agg(to_jsonb(i)-'reporter' order by i.last_seen desc) from (select * from la_assurance.incidents order by last_seen desc limit 50) i),'[]'::jsonb),
     'requests',coalesce((select jsonb_agg(to_jsonb(q)-'requested_by' order by q.created_at desc) from (select * from la_assurance.repair_requests order by created_at desc limit 50) q),'[]'::jsonb),
     'cron_installed',exists(select 1 from pg_extension where extname='pg_cron'),
     'email_status','manual_review_only','repair_status','approval_required_no_auto_execution');
 end if;
 if p_action='repair_request' then
   if coalesce(auth.jwt()->>'aal','aal1')<>'aal2' then raise exception 'Authenticator verification required'; end if;
   -- Verify a recent MFA authentication method timestamp rather than relying on a stale aal2 session.
   if not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method' in ('totp','mfa/totp') and
     (m->>'timestamp') ~ '^[0-9]{1,12}$' and to_timestamp((m->>'timestamp')::double precision) between now_at-interval '5 minutes' and now_at+interval '1 minute') then raise exception 'Fresh authenticator code required';end if;
   finding:=p_data->>'finding';incident:=nullif(p_data->>'incident_id','')::bigint;
   if finding not in ('code_error','receipt_review','attendance_review','security_review','improvement_review') or finding is null then raise exception 'Unknown proposal';end if;
   if finding='code_error' and (incident is null or not exists(select 1 from la_assurance.incidents where id=incident)) then raise exception 'Incident not found';end if;
   if finding<>'code_error' then incident:=null;end if;
   insert into la_assurance.repair_requests(incident_id,finding,requested_by,approval_level,note)
     values(incident,finding,u,'aal2','Approval to investigate and stage a repair only. No financial record or deployed code changed.') returning id into request_id;
   return jsonb_build_object('id',request_id,'status','approved_for_review','changed_production',false);
 end if;
 if p_action in ('get_replay','generate','refresh_replay') then
   sc:=p_data->>'scope';
   if sc not in ('student','teacher','academy') or sc is null then raise exception 'Invalid edition'; end if;
   target:=case when sc='student' then lower(trim(p_data->>'subject')) else 'academy' end;
   if sc='student' and (target is null or not exists(select 1 from la_private.roster where lower(email)=target)) then raise exception 'Student not found';end if;
   if p_action='generate' then
     if now_at>=release_time then raise exception 'Replay period closed; no changes permitted';end if;
     if jsonb_typeof(p_data->'cards') is distinct from 'array' or jsonb_array_length(p_data->'cards') not between 1 and 50 or octet_length((p_data->'cards')::text)>100000 then raise exception 'Invalid reviewed card file';end if;
     for c in select value from jsonb_array_elements(p_data->'cards') loop
       if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(c->'heading') is distinct from 'string' or length(c->>'heading')>150
         or length(coalesce(c->>'value',''))>60 or length(coalesce(c->>'detail',''))>500 or length(coalesce(c->>'eyebrow',''))>100 or length(coalesce(c->>'source',''))>250 then raise exception 'Invalid card';end if;
       -- All imported cards are private by default: no automatic permission to publish grades/names.
       clean_cards:=clean_cards||jsonb_build_array(jsonb_build_object('eyebrow',coalesce(c->>'eyebrow','ACADEMY REPLAY'),'value',coalesce(c->>'value',''),'heading',c->>'heading','detail',coalesce(c->>'detail',''),'source',coalesce(c->>'source',''),'public',false));
     end loop;
     insert into la_assurance.replays(scope,subject,year,cards,live_stats,release_at,generated_at,snapshot_at,generated_by)
       values(sc,target,2026,clean_cards,la_assurance.period_stats(sc,target,now_at),release_time,now_at,now_at,u)
       on conflict(scope,subject,year) do update set cards=excluded.cards,live_stats=excluded.live_stats,snapshot_at=excluded.snapshot_at,generated_by=excluded.generated_by
       where la_assurance.replays.release_at>clock_timestamp();
   elsif p_action='refresh_replay' then
     if now_at>=release_time then raise exception 'Replay is frozen';end if;
     update la_assurance.replays set live_stats=la_assurance.period_stats(sc,target,now_at),snapshot_at=now_at where scope=sc and subject=target and year=2026 and release_at>clock_timestamp();
   end if;
   select * into r from la_assurance.replays where scope=sc and subject=target and year=2026;
   if not found then return jsonb_build_object('generated',false,'release_at',release_time,'server_time',now_at);end if;
   return (to_jsonb(r)-'subject'-'generated_by')||jsonb_build_object('generated',true,'server_time',now_at,'frozen',now_at>=r.release_at);
 end if;
 raise exception 'Unknown action';
end $function$
;
revoke all on function la_assurance.dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_assurance.dispatch(text,jsonb) to authenticated;
do $verify$
declare s jsonb; a jsonb; t text;
begin
 select lower(email) into t from la_private.roster limit 1;
 s:=la_assurance.period_stats('student',t,clock_timestamp());
 a:=la_assurance.period_stats('academy','academy',clock_timestamp());
 if s ?| array['received_cents','outstanding_cents','receipts_cents','recorded_payments','receipts_count'] or not a ? 'received_cents' or not s ? 'released_exam_records' then raise exception 'Replay privacy check failed';end if;
 if la_assurance.student_academic_stats('{"received_cents":100,"completed":1,"other":9}'::jsonb) <> '{"completed":1}'::jsonb then raise exception 'Student response allowlist failed';end if;
end $verify$;
select la_assurance.refresh_due();
commit;