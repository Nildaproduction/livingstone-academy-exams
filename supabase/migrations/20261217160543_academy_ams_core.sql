create schema la_ams;
revoke all on schema la_ams from public, anon, authenticated;
grant usage on schema la_ams to authenticated;

create table la_ams.lessons (
 id uuid primary key default gen_random_uuid(),
 email text not null check (email=lower(email)),
 student_name text not null,
 title text not null check (length(title) between 1 and 200),
 starts_at timestamptz not null,
 duration integer not null check(duration between 15 and 480),
 rate_cents integer not null check(rate_cents between 0 and 100000),
 amount_cents integer generated always as (round(rate_cents::numeric*duration/60)::int) stored,
 meet_url text not null default '' check(meet_url='' or meet_url ~ '^https://meet[.]google[.]com/[a-zA-Z0-9-]+$'),
 status text not null default 'reserved' check(status in ('reserved','completed','absent','cancelled')),
 notes text not null default '' check(length(notes)<=40000),
 paid_at timestamptz,
 payment_method text,
 payment_reference text,
 created_at timestamptz not null default now(),
 unique(email,starts_at)
);
create index la_ams_lessons_email_start on la_ams.lessons(email,starts_at);
create table la_ams.receipts (
 id uuid primary key default gen_random_uuid(),
 number text not null unique,
 email text not null,
 student_name text not null,
 payer text not null,
 address text not null default '',
 period date not null check(extract(day from period)=1),
 items jsonb not null check(jsonb_typeof(items)='array'),
 total_cents integer not null check(total_cents>=0),
 issued_at timestamptz not null default now()
);
create table la_ams.receipt_items (
 lesson_id uuid primary key references la_ams.lessons(id),
 receipt_id uuid not null references la_ams.receipts(id)
);
create index la_ams_receipts_email on la_ams.receipts(email);
create table la_ams.homework (
 id uuid primary key default gen_random_uuid(),
 email text not null,
 student_name text not null,
 title text not null,
 instructions text not null default '',
 due_at timestamptz not null,
 questions jsonb not null check(jsonb_typeof(questions)='array'),
 term text not null default '',
 created_at timestamptz not null default now()
);
create index la_ams_homework_email on la_ams.homework(email,due_at);
create table la_ams.submissions (
 homework_id uuid primary key references la_ams.homework(id),
 student_uid uuid not null,
 answers jsonb not null,
 attachment text,
 suggested integer,
 final_mark integer check(final_mark between 0 and 100),
 feedback text not null default '',
 submitted_at timestamptz not null default now(),
 released_at timestamptz
);
alter table la_ams.lessons enable row level security;
alter table la_ams.receipts enable row level security;
alter table la_ams.receipt_items enable row level security;
alter table la_ams.homework enable row level security;
alter table la_ams.submissions enable row level security;
revoke all on all tables in schema la_ams from public,anon,authenticated;

-- Private homework files. Students can upload and read only files under their UID;
-- teacher may read submissions. No public bucket or overwrite/delete access.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('la-ams-homework','la-ams-homework',false,5242880,array['application/pdf','image/jpeg','image/png','text/plain'])
on conflict(id) do nothing;
create policy la_ams_student_upload on storage.objects for insert to authenticated
with check(bucket_id='la-ams-homework' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy la_ams_student_teacher_read on storage.objects for select to authenticated
using(bucket_id='la-ams-homework' and ((storage.foldername(name))[1]=(select auth.uid())::text or (select auth.uid())='15f5a049-cca6-425d-bfc6-0a0fc1b6742a'::uuid));

create function la_ams.dispatch(p_action text,p_data jsonb default '{}'::jsonb)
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
 'homework',coalesce((select jsonb_agg((to_jsonb(h)-'questions')||jsonb_build_object('questions',case when is_teacher then h.questions else coalesce((select jsonb_agg(value-'answer' order by ordinality) from jsonb_array_elements(h.questions) with ordinality),'[]') end,'submission',case when s.homework_id is null then null when is_teacher then to_jsonb(s) else (to_jsonb(s)-'suggested'-'final_mark'-'feedback')||jsonb_build_object('final_mark',case when s.released_at is not null then s.final_mark end,'feedback',case when s.released_at is not null then s.feedback end) end) order by h.due_at desc) from la_ams.homework h left join la_ams.submissions s on s.homework_id=h.id where is_teacher or h.email=em),'[]'));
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
 insert into la_ams.homework(email,student_name,title,instructions,due_at,questions,term)
 values(target,student,left(p_data->>'title',200),left(coalesce(p_data->>'instructions',''),40000),(p_data->>'due_at')::timestamptz,questions,left(coalesce(p_data->>'term',''),80));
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
revoke all on function la_ams.dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function la_ams.dispatch(text,jsonb) to authenticated;
create function public.la_ams_portal(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select la_ams.dispatch(p_action,p_data)$$;
revoke all on function public.la_ams_portal(text,jsonb) from public,anon,authenticated;
grant execute on function public.la_ams_portal(text,jsonb) to authenticated;
