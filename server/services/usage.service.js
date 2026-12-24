const { pool, withUser } = require('../lib/db');

// The most active seconds one ping may add (the browser sends one a minute).
const MAX_PING_SECONDS = 120;
// Seen this recently counts as on the site now.
const ACTIVE_NOW_MINUTES = 5;
const DAYS = 30;
const PEOPLE = 25;

// A ping from a signed-in browser: marks the person as seen now and adds the
// seconds they spent using the site since the last ping to today's total.
async function ping(userId, seconds, today) {
  return withUser(userId, async (db) => {
    await db.query(
      `with seen as (
         update public.profiles set last_seen_at = now() where id = $1
       )
       insert into public.daily_usage (user_id, day, seconds) values ($1, $3::date, $2)
       on conflict (user_id, day) do update set seconds = least(86400, public.daily_usage.seconds + excluded.seconds)`,
      [userId, seconds, today],
    );
    return { ok: true };
  });
}

const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

// Everyone's usage, for the admin page. Reads across all accounts, so it runs
// as the database owner (not withUser): only call it for an admin. A person
// is active on a day when they used the site or studied that day. One query.
async function getUsage(today) {
  const { rows } = await pool.query(
    `with days as (
       select g::date as day from generate_series($1::date - ($2::int - 1), $1::date, interval '1 day') g
     ), active as (
       select user_id, day from public.daily_usage
       union
       select user_id, day from public.study_days
     )
     select
       (select count(*)::int from public.profiles) as users,
       (select count(*)::int from public.profiles where created_at > now() - interval '7 days') as new_7d,
       (select count(*)::int from public.profiles where last_seen_at > now() - make_interval(mins => $3::int)) as active_now,
       (select count(*)::int from public.profiles where last_seen_at > now() - interval '24 hours') as active_24h,
       (select count(distinct user_id)::int from active where day > $1::date - 7) as active_7d,
       (select count(distinct user_id)::int from active where day > $1::date - 30) as active_30d,
       (select coalesce(sum(seconds), 0)::bigint::text from public.daily_usage) as seconds_total,
       (select coalesce(sum(reviews), 0)::bigint::text from public.card_reviews) as answers_total,
       (select count(*)::int from public.card_reviews) as cards_started,
       (select count(*)::int from public.topic_progress where studied_at is not null) as topics_studied,
       (select count(*)::int from public.topic_progress where quiz_best is not null) as quizzes_taken,
       (select count(*)::int from public.topic_notes where body <> '') as notes,
       (select count(*)::int from public.interview_answers where confident) as interview_ready,
       (select count(*)::int from public.interview_answers where answer <> '') as interview_written,
       (select coalesce(sum(attempts), 0)::int from public.test_results) as tests_taken,
       (select count(*)::int from public.project_steps) as project_steps,
       (select count(*)::int from public.lab_results where passed_at is not null) as lab_passed,
       (select coalesce(json_agg(d order by d.day), '[]') from (
          select to_char(days.day, 'YYYY-MM-DD') as day,
            (select count(distinct a.user_id)::int from active a where a.day = days.day) as active,
            (select coalesce(sum(u.seconds), 0)::int from public.daily_usage u where u.day = days.day) as seconds,
            (select coalesce(sum(u.answers), 0)::int from public.daily_usage u where u.day = days.day) as answers,
            (select count(*)::int from public.profiles p where p.created_at::date = days.day) as joined
          from days) d) as days,
       (select coalesce(json_agg(p), '[]') from (
          select p.id, p.display_name as name, p.email, p.created_at as joined_at, p.last_seen_at,
            (select coalesce(sum(u.seconds), 0)::int from public.daily_usage u where u.user_id = p.id and u.day > $1::date - 7) as seconds_7d,
            (select coalesce(sum(u.answers), 0)::int from public.daily_usage u where u.user_id = p.id and u.day > $1::date - 7) as answers_7d,
            (select count(*)::int from public.topic_progress t where t.user_id = p.id and t.studied_at is not null) as studied
          from public.profiles p
          order by p.last_seen_at desc nulls last, p.created_at desc
          limit $4) p) as people,
       (select coalesce(json_agg(t), '[]') from (
          select slug, count(*)::int as studied from public.topic_progress
          where studied_at is not null
          group by slug order by count(*) desc, slug limit 8) t) as top_topics`,
    [today, DAYS, ACTIVE_NOW_MINUTES, PEOPLE],
  );
  const r = rows[0];
  const week = r.days.slice(-7);
  const last = r.days[r.days.length - 1];
  return {
    users: { total: r.users, new7d: r.new_7d },
    active: { now: r.active_now, last24h: r.active_24h, today: last.active, last7d: r.active_7d, last30d: r.active_30d },
    time: { today: last.seconds, last7d: sum(week, 'seconds'), last30d: sum(r.days, 'seconds'), total: Number(r.seconds_total) },
    answers: { today: last.answers, last7d: sum(week, 'answers'), total: Number(r.answers_total) },
    learning: {
      cardsStarted: r.cards_started,
      topicsStudied: r.topics_studied,
      quizzesTaken: r.quizzes_taken,
      notes: r.notes,
      interviewReady: r.interview_ready,
      interviewWritten: r.interview_written,
      testsTaken: r.tests_taken,
      projectSteps: r.project_steps,
      labPassed: r.lab_passed,
    },
    days: r.days,
    people: r.people.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      joinedAt: new Date(p.joined_at),
      lastSeenAt: p.last_seen_at && new Date(p.last_seen_at),
      seconds7d: p.seconds_7d,
      answers7d: p.answers_7d,
      studied: p.studied,
    })),
    topTopics: r.top_topics,
    activeNowMinutes: ACTIVE_NOW_MINUTES,
  };
}

module.exports = { ping, getUsage, MAX_PING_SECONDS };
