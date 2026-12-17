alter table public.la_gmail_messages
  add column if not exists student_email text;

alter table public.la_gmail_threads
  add column if not exists student_email text;

create index if not exists la_gmail_messages_student_email_idx
  on public.la_gmail_messages(student_email);
create index if not exists la_gmail_messages_thread_id_idx
  on public.la_gmail_messages(thread_id);
create index if not exists la_gmail_messages_internal_date_idx
  on public.la_gmail_messages(internal_date desc);
create index if not exists la_gmail_threads_last_message_idx
  on public.la_gmail_threads(last_message_at desc);
