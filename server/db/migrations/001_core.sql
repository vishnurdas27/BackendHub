-- 001_core: profiles, topic progress, study activity and personal notes, with
-- row-level security.
--
-- Every table carries user_id, and a signed-in user sees and changes only their
-- own rows. The API runs each request as the user (lib/db.js withUser), so
-- these policies hold even if a query forgets its "where user_id = ...".
--
-- Runs on Supabase, where the auth schema, auth.uid() and the anon and
-- authenticated roles already exist. test/supabase-stub.sql makes the same for
-- tests. Never edit this file once it has run anywhere: add 002 instead.

-- Profiles ------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text,
  display_name text,
  avatar_url   text,
  -- The topic the person opened last, for "Continue where you left off".
  last_slug    text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- A profile is made the moment the account is, whichever way they sign in, so
-- the API never has to check. Google puts the name and picture in the metadata.
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Topic progress --------------------------------------------------------------

-- One row per topic the person has touched. slug is a topic from the content
-- files (server/content), so it is checked by the API, not a foreign key.
create table public.topic_progress (
  user_id    uuid not null references auth.users (id) on delete cascade,
  slug       text not null check (slug ~ '^[a-z0-9-]{1,80}$'),
  studied_at timestamptz,
  -- The topic's flashcards are in the person's review deck.
  in_deck    boolean not null default false,
  -- Best quiz score, as questions right out of quiz_total.
  quiz_best  smallint check (quiz_best >= 0),
  quiz_total smallint check (quiz_total > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, slug)
);

-- Study activity: one row per person per day, for the streak. ------------------

create table public.study_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  actions integer not null default 1 check (actions > 0),
  primary key (user_id, day)
);

-- Personal notes on a topic ------------------------------------------------------

create table public.topic_notes (
  user_id    uuid not null references auth.users (id) on delete cascade,
  slug       text not null check (slug ~ '^[a-z0-9-]{1,80}$'),
  body       text not null default '' check (char_length(body) <= 20000),
  updated_at timestamptz not null default now(),
  primary key (user_id, slug)
);

-- Row-level security ----------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.topic_progress enable row level security;
alter table public.study_days     enable row level security;
alter table public.topic_notes    enable row level security;

create policy profiles_own on public.profiles
  for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy topic_progress_own on public.topic_progress
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy study_days_own on public.study_days
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy topic_notes_own on public.topic_notes
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Signed-out visitors (anon) get nothing; signed-in users get only what the
-- policies above allow. The trigger normally makes the profile; insert is
-- allowed too so an account made before this migration ran still gets one
-- (the API adds it on first sign-in). Deleting the account removes it.
revoke all on public.profiles, public.topic_progress, public.study_days, public.topic_notes from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.topic_progress, public.study_days, public.topic_notes to authenticated;
