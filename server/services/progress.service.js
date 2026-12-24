const { withUser } = require('../lib/db');
const { streakFrom } = require('../utils/dates');
const { NEW_PER_DAY } = require('../utils/srs');
const { cardCounts } = require('./review.service');

// How far back activity is sent to the browser (for the streak and the
// dashboard's calendar).
const ACTIVITY_DAYS = 400;

const NO_TOPIC = { studied_at: null, in_deck: false, quiz_best: null, quiz_total: null };

function toTopic(row) {
  return {
    studied: row.studied_at !== null,
    // A Date from a column, or an ISO string from json_agg; send one format.
    studiedAt: row.studied_at === null ? null : new Date(row.studied_at),
    inDeck: row.in_deck,
    quizBest: row.quiz_best,
    quizTotal: row.quiz_total,
  };
}

// Everything the browser needs to paint progress: per-topic state (with how
// many of the topic's flashcards were seen, are due, are mastered and were
// missed last time), the
// topic opened last, recent activity with the current streak, and how many new
// cards were started today. One query, so it costs one round trip.
async function getProgress(userId, today) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select
         (select coalesce(json_agg(t), '[]') from (
            select slug, studied_at, in_deck, quiz_best, quiz_total
            from public.topic_progress where user_id = $1) t) as topics,
         (select last_slug from public.profiles where id = $1) as last_slug,
         (select coalesce(json_agg(d order by d.day desc), '[]') from (
            select to_char(day, 'YYYY-MM-DD') as day, actions from public.study_days
            where user_id = $1 and day > $2::date - $3::int) d) as days,
         (select coalesce(json_agg(r), '[]') from (
            select card_id, box, due_at from public.card_reviews where user_id = $1) r) as cards,
         (select count(*)::int from public.card_reviews where user_id = $1 and first_day = $2::date) as new_today`,
      [userId, today, ACTIVITY_DAYS],
    );
    const { topics, last_slug: lastSlug, days, cards, new_today: newToday } = rows[0];

    const counts = cardCounts(cards);
    const bySlug = new Map(topics.map((r) => [r.slug, r]));
    const slugs = new Set([...bySlug.keys(), ...Object.keys(counts)]);
    const activity = Object.fromEntries(days.map((r) => [r.day, r.actions]));
    return {
      topics: Object.fromEntries([...slugs].map((slug) => [
        slug,
        { ...toTopic(bySlug.get(slug) || NO_TOPIC), cardsSeen: 0, cardsDue: 0, cardsMastered: 0, cardsMissed: 0, ...counts[slug] },
      ])),
      lastSlug: lastSlug ?? null,
      activity,
      streak: streakFrom(Object.keys(activity), today),
      review: { newToday, newPerDay: NEW_PER_DAY },
    };
  });
}

// Changes one topic. Each field is optional: studied (true marks it studied,
// keeping the first date; false clears it), inDeck, and a quiz result, of
// which only the best is kept. The same statement counts today's activity
// (for the streak), so a save is one round trip.
async function updateTopic(userId, slug, { studied, inDeck, quizScore, quizTotal }, today) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `with activity as (
         insert into public.study_days (user_id, day) values ($1, $7::date)
         on conflict (user_id, day) do update set actions = public.study_days.actions + 1
       )
       insert into public.topic_progress (user_id, slug, studied_at, in_deck, quiz_best, quiz_total)
       values ($1, $2, case when $3::boolean then now() end, coalesce($4::boolean, false), $5::smallint, $6::smallint)
       on conflict (user_id, slug) do update set
         studied_at = case
           when $3::boolean is null then public.topic_progress.studied_at
           when $3::boolean then coalesce(public.topic_progress.studied_at, now())
           else null end,
         in_deck    = coalesce($4::boolean, public.topic_progress.in_deck),
         quiz_best  = case when $5::smallint is null then public.topic_progress.quiz_best
                      else greatest(coalesce(public.topic_progress.quiz_best, 0), $5::smallint) end,
         quiz_total = coalesce($6::smallint, public.topic_progress.quiz_total),
         updated_at = now()
       returning studied_at, in_deck, quiz_best, quiz_total`,
      [userId, slug, studied ?? null, inDeck ?? null, quizScore ?? null, quizTotal ?? null, today],
    );
    return toTopic(rows[0]);
  });
}

// Remembers the topic opened last, for "Continue where you left off".
async function setLastTopic(userId, slug) {
  return withUser(userId, async (db) => {
    await db.query('update public.profiles set last_slug = $2, updated_at = now() where id = $1', [userId, slug]);
    return { lastSlug: slug };
  });
}

module.exports = { getProgress, updateTopic, setLastTopic };
