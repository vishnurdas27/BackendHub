-- 002_card_reviews: the flashcard review schedule (spaced repetition).
--
-- One row per card the person has reviewed at least once. Which topics' cards
-- come up for review is topic_progress.in_deck (001); a card with no row here
-- is new. card_id is a card from the content files, the topic's slug and the
-- card's key ('redis:c3'), checked by the API, so it is not a foreign key.
-- Never edit this file once it has run anywhere: add 003 instead.

create table public.card_reviews (
  user_id     uuid not null references auth.users (id) on delete cascade,
  card_id     text not null check (card_id ~ '^[a-z0-9-]{1,80}:[a-z][0-9]{1,4}$'),
  -- Step on the schedule: 0 (just missed) to 6 (90 days between reviews).
  -- utils/srs.js has the intervals.
  box         smallint not null check (box between 0 and 6),
  due_at      timestamptz not null,
  -- The person's own date when they first reviewed the card, for the daily
  -- limit on new cards.
  first_day   date not null,
  reviews     integer not null default 1 check (reviews > 0),
  -- Times they answered "Again" after having seen the card before.
  lapses      integer not null default 0 check (lapses >= 0),
  reviewed_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

alter table public.card_reviews enable row level security;

create policy card_reviews_own on public.card_reviews
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.card_reviews from anon;
grant select, insert, update, delete on public.card_reviews to authenticated;
