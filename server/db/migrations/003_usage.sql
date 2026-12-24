-- Usage, for the admin page: time on the site and flashcard answers per
-- person per day, and when each person was last seen (for "active now").

create table public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The person's own date, as their browser gives it.
  day     date not null,
  -- Seconds with the site open in front of them and in use (idle and
  -- background time are not counted).
  seconds integer not null default 0 check (seconds between 0 and 86400),
  answers integer not null default 0 check (answers >= 0),
  primary key (user_id, day)
);

create index daily_usage_day on public.daily_usage (day);
create index study_days_day on public.study_days (day);

alter table public.profiles add column last_seen_at timestamptz;
create index profiles_last_seen on public.profiles (last_seen_at desc);

alter table public.daily_usage enable row level security;

create policy daily_usage_own on public.daily_usage
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.daily_usage from anon;
grant select, insert, update on public.daily_usage to authenticated;
