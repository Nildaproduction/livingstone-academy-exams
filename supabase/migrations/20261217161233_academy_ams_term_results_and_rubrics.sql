alter table la_ams.homework add column rubric text not null default '' check(length(rubric)<=40000);
create or replace function la_ams.dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); profile jsonb; is_teacher boolean; em text; target text; student text;
 lesson la_ams.lessons; hw la_ams.homework; sub la_ams.submissions;
 ident uuid; p date; items jsonb; cents int; receipt la_ams.receipts;
 questions jsonb; q jsonb; ans jsonb; n int:=0; correct int:=0;
 attachment text; submitted_mark int; start_at timestamptz; repeats int; i int;
begin
 if u is null then raise exception 'Sign in first'; end if;
 profile:=public.la_portal('profile','{}');
 em:=profile->>'email'; is_teacher:=coalesce((profile->>'teacher')::boolean,false);
 if em is null then raise exception 'Verified account required';end if;
 if p_action='home' then
 return jsonb_build_object(
 'teacher',is_teacher,
 'lessons',coalesce((select jsonb_agg(to_jsonb(l) order by l.starts_at desc) from la_ams.lessons l where is_teacher or l.email=em),'[]'),
 'receipts',coalesce((select jsonb_agg(to_jsonb(r) order by r.issued_at desc) from la_ams.receipts r where is_teacher or r.email=em),'[]'),
 'homework',coalesce((select jsonb_agg((to_jsonb(h)-'questions'-'rubric')||jsonb_build_object('rubric',case when is_teacher then h.rubric else null end,'questions',case when is_teacher then h.questions else coalesce((select jsonb_agg(value-'answer' order by ordinality) from jsonb_array_elements(h.questions) with ordinality),'[]') end,'submission',case when s.homework_id is null then null when is_teacher then to_jsonb(s) else (to_jsonb(s)-'suggested'-'final_mark'-'feedback')||jsonb_build_object('final_mark',case when s.released_at is not null then s.final_mark end,'feedback',case when s.released_at is not null then s.feedback end) end) order by h.due_at desc) from la_ams.homework h left join la_ams.submissions s on s.homework_id=h.id where is_teacher or h.email=em),'[]'));
 end if;
 if p_action='submit' then
 if is_teacher then raise exception 'Student only';end if;
 ident:=(p_data->>'id')::uuid;
 select * into hw from la_ams.homework where id=ident and email=em for update;
 if not found then raise exception 'Homework not available';end if;
 if exists(select 1 from la_ams.submissions where homework_id=ident) then raise exception 'Already submitted';end if;
 ans:=coalesce(p_data->'answers','{}');
 if jsonb_typeof(ans)<>'object' or length(ans::text)>40000 then raise exception 'Invalid answers';end if;
 attachment:=nullif(p_data->>'attachment','');
 if attachment is not null and (split_part(attachment,'/',1)<>u::text or split_part(attachment,'/',2)<>ident::text or not exists(select 1 from storage.objects where bucket_id='la-ams-homework' and name=attachment)) then raise exception 'Invalid attachment';end if;
 if attachment is null and jsonb_array_length(hw.questions)=0 then raise exception 'Upload homework';end if;
 for q in select value from jsonb_array_elements(hw.questions) loop
 if lower(btrim(coalesce(ans->>n::text,'')))=lower(btrim(q->>'answer')) then correct:=correct+1;end if;
 n:=n+1;end loop;
 insert into la_ams.submissions(homework_id,student_uid,answers,attachment,suggested) values(ident,u,ans,attachment,case when n>0 then round(correct::numeric*100/n)::int end);
 return jsonb_build_object('submitted',true);
 end if;
 if not is_teacher then raise exception 'Teacher only';end if;
 if p_action in ('reserve','assign','receipt') then
 target:=lower(btrim(coalesce(p_data->>'email','')));
 select s.name into student from la_private.students s join auth.users a on a.id=s.uid where lower(a.email)=target limit 1;
 if student is null then select r.name into student from la_private.roster r where lower(r.email)=target limit 1;end if;
 if student is null then select l.student_name into student from public.la_exam_sessions l where lower(l.email)=target and l.exam_version=3 and l.student_name is not null limit 1;end if;
 if student is null or target=em or target='' then raise exception 'Select an Academy student';end if;
 end if;
 if p_action='reserve' then
 start_at:=(p_data->>'starts_at')::timestamptz; repeats:=coalesce((p_data->>'repeats')::int,1);
 if repeats not between 1 and 12 or start_at is null then raise exception 'Choose 1–12 lessons and a date';end if;
 for i in 0..repeats-1 loop
 insert into la_ams.lessons(email,student_name,title,starts_at,duration,rate_cents,meet_url)
 values(target,student,left(btrim(p_data->>'title'),200),((start_at at time zone 'Europe/Paris')+i*interval '7 days') at time zone 'Europe/Paris',(p_data->>'duration')::int,(p_data->>'rate_cents')::int,coalesce(btrim(p_data->>'meet_url'),''));
 end loop;
 elsif p_action in ('status','pay','notes','meet') then
 select * into lesson from la_ams.lessons where id=(p_data->>'id')::uuid for update;
 if not found then raise exception 'Lesson not found';end if;
 if p_action='status' then
 if lesson.status<>'reserved' or p_data->>'status' not in ('completed','cancelled','absent') then raise exception 'Only a reserved lesson can be closed';end if;
 if lesson.paid_at is not null and p_data->>'status'<>'completed' then raise exception 'Paid lessons require a refund review before changing status';end if;
 if p_data->>'status' in ('completed','absent') and lesson.starts_at>now() then raise exception 'Lesson has not started';end if;
 update la_ams.lessons set status=p_data->>'status' where id=lesson.id;
 elsif p_action='pay' then
 if lesson.paid_at is not null or lesson.status not in ('reserved','completed') or lesson.amount_cents<=0 then raise exception 'Payment not eligible or already confirmed';end if;
 if coalesce(p_data->>'method','') not in ('Bank transfer','Cash','Card','Other') then raise exception 'Select payment method';end if;
 update la_ams.lessons set paid_at=now(),payment_method=p_data->>'method',payment_reference=left(coalesce(p_data->>'reference',''),150) where id=lesson.id;
 elsif p_action='notes' then
 update la_ams.lessons set notes=left(coalesce(p_data->>'notes',''),40000) where id=lesson.id;
 elsif p_action='meet' then
 update la_ams.lessons set meet_url=coalesce(btrim(p_data->>'meet_url'),'') where id=lesson.id and status='reserved';
 end if;
 elsif p_action='receipt' then
 p:=(p_data->>'period')::date;
 if p is null or extract(day from p)<>1 then raise exception 'Choose a month';end if;
 if p>date_trunc('month',now() at time zone 'Europe/Paris')::date then raise exception 'Future month';end if;
 -- Serialize issuance for the student/month; receipt items have unique lesson IDs.
 perform pg_advisory_xact_lock(hashtextextended(target||p::text,0));
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'starts_at',l.starts_at,'duration',l.duration,'rate_cents',l.rate_cents,'amount_cents',l.amount_cents,'paid_at',l.paid_at,'payment_method',l.payment_method) order by l.starts_at),'[]'),coalesce(sum(l.amount_cents),0)::int
 into items,cents from la_ams.lessons l where l.email=target and l.status='completed' and l.paid_at is not null and (l.starts_at at time zone 'Europe/Paris')::date>=p and (l.starts_at at time zone 'Europe/Paris')::date<(p+interval '1 month')::date and not exists(select 1 from la_ams.receipt_items ri where ri.lesson_id=l.id);
 if jsonb_array_length(items)=0 then raise exception 'No new completed and paid classes for this month';end if;
 insert into la_ams.receipts(number,email,student_name,payer,address,period,items,total_cents)
 values('LA-'||to_char(now(),'YYYY')||'-'||upper(replace(gen_random_uuid()::text,'-','')),target,student,left(coalesce(nullif(btrim(p_data->>'payer'),''),student),200),left(coalesce(p_data->>'address',''),500),p,items,cents) returning * into receipt;
 insert into la_ams.receipt_items(lesson_id,receipt_id) select (value->>'id')::uuid,receipt.id from jsonb_array_elements(items);
 return to_jsonb(receipt);
 elsif p_action='assign' then
 questions:=coalesce(p_data->'questions','[]');
 if jsonb_typeof(questions)<>'array' or jsonb_array_length(questions)>50 or length(questions::text)>30000 then raise exception 'Invalid questions';end if;
 for q in select value from jsonb_array_elements(questions) loop
 if length(btrim(coalesce(q->>'prompt',''))) not between 1 and 1000 or length(btrim(coalesce(q->>'answer',''))) not between 1 and 500 then raise exception 'Question and answer required';end if;
 end loop;
 if length(btrim(coalesce(p_data->>'title',''))) not between 1 and 200 then raise exception 'Title required';end if;
 insert into la_ams.homework(email,student_name,title,instructions,due_at,questions,term,rubric)
 values(target,student,left(p_data->>'title',200),left(coalesce(p_data->>'instructions',''),40000),(p_data->>'due_at')::timestamptz,questions,left(btrim(coalesce(p_data->>'term','')),80),left(coalesce(p_data->>'rubric',''),40000));
 elsif p_action='review' then
 select * into sub from la_ams.submissions where homework_id=(p_data->>'id')::uuid for update;
 if not found then raise exception 'Submission unavailable';end if;
 if sub.released_at is not null then raise exception 'Grade already released';end if;
 submitted_mark:=(p_data->>'mark')::int;
 if submitted_mark is null or submitted_mark not between 0 and 100 then raise exception 'Mark must be between 0 and 100';end if;
 update la_ams.submissions set final_mark=submitted_mark,feedback=left(coalesce(p_data->>'feedback',''),4000),released_at=case when coalesce((p_data->>'release')::boolean,false) then now() else null end where homework_id=sub.homework_id;
 else raise exception 'Unknown AMS action';end if;
 return jsonb_build_object('ok',true);
end;
$$;
create table la_ams.term_results(
 id uuid primary key default gen_random_uuid(),
 email text not null,
 student_name text not null,
 term text not null,
 exam_id uuid not null,
 exam_kind text not null check(exam_kind in ('attempt','legacy')),
 exam_title text not null,
 exam_percent numeric(5,2) not null check(exam_percent between 0 and 100),
 homework_percent numeric(5,2) not null check(homework_percent between 0 and 100),
 homework_count integer not null check(homework_count>0),
 homework_weight integer not null check(homework_weight between 1 and 99),
 combined_percent numeric(5,2) generated always as (round((exam_percent*(100-homework_weight)+homework_percent*homework_weight)/100,2)) stored,
 feedback text not null default '',
 released_at timestamptz not null default now(),
 unique(email,term)
);
alter table la_ams.term_results enable row level security;
revoke all on la_ams.term_results from public,anon,authenticated;

create function la_ams.term_dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare profile jsonb; t boolean; em text; target text; student text; kind text; eid uuid; title text;
 marks jsonb; questions jsonb; possible numeric; achieved numeric; ep numeric; hp numeric; count_all int; count_released int; weight int; period text; result la_ams.term_results;
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 profile:=public.la_portal('profile','{}');t:=coalesce((profile->>'teacher')::boolean,false);em:=profile->>'email';
 if p_action='home' then return coalesce((select jsonb_agg(to_jsonb(r) order by released_at desc) from la_ams.term_results r where t or r.email=em),'[]');end if;
 if not t then raise exception 'Teacher only';end if;
 if p_action not in ('preview','release') then raise exception 'Unknown term action';end if;
 kind:=p_data->>'exam_kind';eid:=(p_data->>'exam_id')::uuid;period:=btrim(coalesce(p_data->>'term',''));weight:=(p_data->>'homework_weight')::int;
 if length(period) not between 1 and 80 or weight is null or weight not between 1 and 99 then raise exception 'Choose a term and homework weight from 1 to 99';end if;
 if kind='attempt' then
 select lower(u.email),a.name,e.title,a.marks,e.questions into target,student,title,marks,questions from la_private.attempts a join la_private.exams e on e.id=a.exam_id join auth.users u on u.id=a.uid where a.id=eid and a.released and not a.practice and a.submitted_at is not null;
 elsif kind='legacy' then
 select lower(l.email),l.student_name,'English Progress Assessment',l.marks,(select b.questions from la_private.bank b where b.id=1) into target,student,title,marks,questions from public.la_exam_sessions l where l.id=eid and l.released and l.submitted_at is not null and l.exam_version=3;
 else raise exception 'Invalid exam type';end if;
 if target is null or student is null or marks is null or questions is null then raise exception 'Select a published official examination';end if;
 select sum((value->>'marks')::numeric) into possible from jsonb_array_elements(questions);
 select sum(value::numeric) into achieved from jsonb_each_text(marks);
 if possible is null or possible<=0 or achieved is null or achieved<0 or achieved>possible then raise exception 'Invalid exam mark';end if;
 ep:=round(100*achieved/possible,2);
 select count(*),count(s.released_at),avg(s.final_mark) filter(where s.released_at is not null) into count_all,count_released,hp from la_ams.homework h left join la_ams.submissions s on s.homework_id=h.id where h.email=target and h.term=period;
 if count_all=0 or count_released<>count_all or hp is null then raise exception 'All homework for this student and term must be graded and released first';end if;
 hp:=round(hp,2);
 if exists(select 1 from la_ams.term_results r where r.email=target and r.term=period) then raise exception 'A term result has already been released';end if;
 if p_action='preview' then return jsonb_build_object('student_name',student,'term',period,'exam_title',title,'exam_percent',ep,'homework_percent',hp,'homework_count',count_all,'homework_weight',weight,'combined_percent',round((ep*(100-weight)+hp*weight)/100,2));end if;
 insert into la_ams.term_results(email,student_name,term,exam_id,exam_kind,exam_title,exam_percent,homework_percent,homework_count,homework_weight,feedback) values(target,student,period,eid,kind,title,ep,hp,count_all,weight,left(coalesce(p_data->>'feedback',''),4000)) returning * into result;
 return to_jsonb(result);
end $$;
revoke all on function la_ams.term_dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_ams.term_dispatch(text,jsonb) to authenticated;
create function public.la_ams_terms(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select la_ams.term_dispatch(p_action,p_data)$$;
revoke all on function public.la_ams_terms(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_ams_terms(text,jsonb) to authenticated;
