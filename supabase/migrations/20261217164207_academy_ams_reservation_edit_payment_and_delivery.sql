alter table la_ams.lessons add column payment_due_at timestamptz,add column email_sent_at timestamptz,add column email_message_id text;
create table la_ams.lesson_audit (
 id uuid primary key default gen_random_uuid(),
 lesson_id uuid not null,action text not null,reason text not null,actor uuid,
 snapshot jsonb not null,recorded_at timestamptz not null default now()
);
alter table la_ams.lesson_audit enable row level security;
revoke all on la_ams.lesson_audit from public,anon,authenticated;
create or replace function la_ams.dispatch(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); profile jsonb; is_teacher boolean; em text; target text; student text;
 lesson la_ams.lessons; hw la_ams.homework; sub la_ams.submissions;
 ident uuid; p date; items jsonb; cents int; receipt la_ams.receipts;
 questions jsonb; q jsonb; ans jsonb; n int:=0; correct int:=0;
 attachment text; submitted_mark int; start_at timestamptz; repeats int; i int; new_lessons jsonb:='[]'; ids jsonb; amount_rate int; due_time timestamptz; pay_time timestamptz; reason text;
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
 insert into la_ams.lessons(email,student_name,title,starts_at,duration,rate_cents,meet_url,payment_due_at)
 values(target,student,left(btrim(p_data->>'title'),200),((start_at at time zone 'Europe/Paris')+i*interval '7 days') at time zone 'Europe/Paris',(p_data->>'duration')::int,(p_data->>'rate_cents')::int,coalesce(btrim(p_data->>'meet_url'),''),case when nullif(p_data->>'payment_due_at','') is not null then (((p_data->>'payment_due_at')::timestamptz at time zone 'Europe/Paris')+i*interval '7 days') at time zone 'Europe/Paris' end) returning * into lesson;
 new_lessons:=new_lessons||jsonb_build_array(to_jsonb(lesson));
 end loop;
 return jsonb_build_object('lessons',new_lessons);
 elsif p_action='mail_sent' then
 ids:=p_data->'ids';
 if jsonb_typeof(ids)<>'array' or jsonb_array_length(ids) not between 1 and 12 or length(coalesce(p_data->>'message_id','')) not between 1 and 200 then raise exception 'Invalid delivery record';end if;
 if exists(select 1 from jsonb_array_elements_text(ids) as v where not exists(select 1 from la_ams.lessons l where l.id=v::uuid and l.email=lower(p_data->>'email'))) then raise exception 'Reservation email recipient mismatch';end if;
 update la_ams.lessons set email_sent_at=now(),email_message_id=left(p_data->>'message_id',200) where id in (select value::uuid from jsonb_array_elements_text(ids));
 return jsonb_build_object('ok',true);
 elsif p_action in ('edit','remove','correct_payment','void_payment') then
 select * into lesson from la_ams.lessons where id=(p_data->>'id')::uuid for update;
 if not found then raise exception 'Class not found';end if;
 if exists(select 1 from la_ams.receipt_items where lesson_id=lesson.id) then raise exception 'A receipt has been issued; this class and payment are locked to preserve the official financial record';end if;
 reason:=btrim(coalesce(p_data->>'reason',''));
 if length(reason) not between 3 and 500 then raise exception 'Enter a reason for the correction';end if;
 if p_action='remove' then
 if lesson.paid_at is not null then raise exception 'Correct or void an erroneous payment before deleting a class';end if;
 insert into la_ams.lesson_audit(lesson_id,action,reason,actor,snapshot) values(lesson.id,p_action,reason,u,to_jsonb(lesson));
 delete from la_ams.lessons where id=lesson.id;
 return jsonb_build_object('ok',true);
 elsif p_action='edit' then
 start_at:=(p_data->>'starts_at')::timestamptz;amount_rate:=(p_data->>'rate_cents')::int;
 if start_at is null or amount_rate is null then raise exception 'Date, duration and rate are required';end if;
 if lesson.status in ('completed','absent') and start_at>now() then raise exception 'A completed or missed class cannot be moved into the future';end if;
 if lesson.paid_at is not null and (amount_rate<>lesson.rate_cents or (p_data->>'duration')::int<>lesson.duration) then raise exception 'Paid price and duration are locked; void only an erroneous payment first';end if;
 insert into la_ams.lesson_audit(lesson_id,action,reason,actor,snapshot) values(lesson.id,p_action,reason,u,to_jsonb(lesson));
 update la_ams.lessons set title=left(btrim(p_data->>'title'),200),starts_at=start_at,duration=(p_data->>'duration')::int,rate_cents=amount_rate,meet_url=coalesce(btrim(p_data->>'meet_url'),''),payment_due_at=nullif(p_data->>'payment_due_at','')::timestamptz,email_sent_at=null,email_message_id=null where id=lesson.id returning * into lesson;
 return jsonb_build_object('lessons',jsonb_build_array(to_jsonb(lesson)));
 elsif p_action='correct_payment' then
 if lesson.paid_at is null then raise exception 'No payment recorded';end if;
 pay_time:=(p_data->>'paid_at')::timestamptz;
 if pay_time is null or pay_time>now() then raise exception 'Enter the actual past or present payment time';end if;
 if coalesce(p_data->>'method','') not in ('Bank transfer','Cash','Card','Other') then raise exception 'Choose payment method';end if;
 insert into la_ams.lesson_audit(lesson_id,action,reason,actor,snapshot) values(lesson.id,p_action,reason,u,to_jsonb(lesson));
 update la_ams.lessons set paid_at=pay_time,payment_method=p_data->>'method',payment_reference=left(coalesce(p_data->>'reference',''),150) where id=lesson.id;
 else
 if lesson.paid_at is null then raise exception 'No payment to void';end if;
 insert into la_ams.lesson_audit(lesson_id,action,reason,actor,snapshot) values(lesson.id,p_action,reason,u,to_jsonb(lesson));
 update la_ams.lessons set paid_at=null,payment_method=null,payment_reference=null where id=lesson.id;
 end if;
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
 pay_time:=coalesce(nullif(p_data->>'paid_at','')::timestamptz,now());
 if pay_time>now() then raise exception 'Payment time cannot be in the future';end if;
 update la_ams.lessons set paid_at=pay_time,payment_method=p_data->>'method',payment_reference=left(coalesce(p_data->>'reference',''),150) where id=lesson.id;
 elsif p_action='notes' then
 update la_ams.lessons set notes=left(coalesce(p_data->>'notes',''),40000) where id=lesson.id;
 elsif p_action='meet' then
 update la_ams.lessons set meet_url=coalesce(btrim(p_data->>'meet_url'),''),email_sent_at=null,email_message_id=null where id=lesson.id and status='reserved';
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
