-- 006_lab: the API Lab.
--
-- lab_results: one row per exercise the person has run the tests on, with
-- their best count of passing tests. passed_at is when every test first passed.
-- lab_saves: the code they write in the lab, one row per thing saved:
--   'ex:<exercise>'      their app.js for an exercise
--   'ex:<exercise>~bak'  the code they had before "Reset to starter"
--   'proj:<id>'          a sandbox project (name, app.js, schema, requests)
--   'cur'                the sandbox project they had open last
-- Exercise ids come from the content files and are checked by the API, so
-- they are not foreign keys.
-- Never edit this file once it has run anywhere: add 007 instead.

create table public.lab_results (
  user_id     uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null check (exercise_id ~ '^[a-z0-9-]{1,40}$'),
  best        smallint not null check (best >= 0),
  total       smallint not null check (total > 0 and best <= total),
  passed_at   timestamptz,
  updated_at  timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create table public.lab_saves (
  user_id    uuid not null references auth.users (id) on delete cascade,
  key        text not null check (key ~ '^(ex:[a-z0-9-]{1,40}(~bak)?|proj:[a-z0-9]{1,40}|cur)$'),
  value      jsonb not null check (octet_length(value::text) <= 100000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.lab_results enable row level security;
alter table public.lab_saves enable row level security;

create policy lab_results_own on public.lab_results
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy lab_saves_own on public.lab_saves
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.lab_results, public.lab_saves from anon;
grant select, insert, update, delete on public.lab_results, public.lab_saves to authenticated;
