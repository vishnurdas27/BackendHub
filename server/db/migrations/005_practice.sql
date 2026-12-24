-- 005_practice: section tests and practice projects.
--
-- test_results: one row per section test the person has finished, with their
-- best and latest score. test_id is the section's id ('01'…'10').
-- project_steps: one row per project step they've ticked off. step_id is the
-- project's key and the step's place in it ('rest:0', 'sec-03:9').
-- Both ids come from the content files and are checked by the API, so they
-- are not foreign keys.
-- Never edit this file once it has run anywhere: add 006 instead.

create table public.test_results (
  user_id    uuid not null references auth.users (id) on delete cascade,
  test_id    text not null check (test_id ~ '^[0-9]{2}$'),
  best       smallint not null check (best >= 0),
  last       smallint not null check (last >= 0),
  total      smallint not null check (total > 0 and best <= total and last <= total),
  attempts   integer not null default 1 check (attempts > 0),
  taken_at   timestamptz not null default now(),
  primary key (user_id, test_id)
);

create table public.project_steps (
  user_id  uuid not null references auth.users (id) on delete cascade,
  step_id  text not null check (step_id ~ '^[a-z0-9-]{1,40}:[0-9]{1,3}$'),
  done_at  timestamptz not null default now(),
  primary key (user_id, step_id)
);

alter table public.test_results enable row level security;
alter table public.project_steps enable row level security;

create policy test_results_own on public.test_results
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy project_steps_own on public.project_steps
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.test_results, public.project_steps from anon;
grant select, insert, update, delete on public.test_results, public.project_steps to authenticated;
