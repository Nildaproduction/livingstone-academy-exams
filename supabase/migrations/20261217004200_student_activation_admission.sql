create or replace function public.la_next_student_admission_number(admission_year integer)
returns text
language sql
security definer
set search_path = public
as $$
  select 'LA-' || admission_year::text || '-' || lpad(nextval('public.la_student_admission_number_seq')::text, 6, '0');
$$;
revoke all on function public.la_next_student_admission_number(integer) from public, anon, authenticated;
grant execute on function public.la_next_student_admission_number(integer) to service_role;
revoke all on sequence public.la_student_admission_number_seq from public, anon, authenticated;
