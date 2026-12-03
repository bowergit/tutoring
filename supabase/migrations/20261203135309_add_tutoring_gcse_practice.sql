create table public.tutoring_gcse_practice (
  student_id uuid not null references public.tutoring_students(id) on delete cascade,
  topic_id text not null check (topic_id ~ '^[0-9]{1,3}[a-z]?$'),
  practised_on date not null,
  outcome text not null check (outcome in ('independent', 'help', 'completed')),
  primary key (student_id, topic_id, practised_on)
);
alter table public.tutoring_gcse_practice enable row level security;
revoke all on public.tutoring_gcse_practice from public, anon, authenticated;
grant select, insert, update on public.tutoring_gcse_practice to service_role;
create view public.tutoring_gcse_latest_practice with (security_invoker = true) as
select distinct on (student_id, topic_id) student_id, topic_id, practised_on, outcome
from public.tutoring_gcse_practice
order by student_id, topic_id, practised_on desc;
revoke all on public.tutoring_gcse_latest_practice from public, anon, authenticated;
grant select on public.tutoring_gcse_latest_practice to service_role;
