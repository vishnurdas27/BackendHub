-- 004_interview: interview practice.
--
-- One row per interview question the person has written an answer to or
-- marked "I can answer this". question_id is a question from the content
-- files, the topic's slug and the question's key ('redis:i0'), checked by the
-- API, so it is not a foreign key. A question with neither an answer nor the
-- mark has no row.
-- Never edit this file once it has run anywhere: add 005 instead.

create table public.interview_answers (
  user_id     uuid not null references auth.users (id) on delete cascade,
  question_id text not null check (question_id ~ '^[a-z0-9-]{1,80}:i[0-9]{1,4}$'),
  answer      text not null default '' check (char_length(answer) <= 6000),
  confident   boolean not null default false,
  updated_at  timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.interview_answers enable row level security;

create policy interview_answers_own on public.interview_answers
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.interview_answers from anon;
grant select, insert, update, delete on public.interview_answers to authenticated;
