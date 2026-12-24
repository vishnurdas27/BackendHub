const { withUser } = require('../lib/db');

// Section tests and practice projects: each person's best test scores and the
// project steps they've ticked off. The tests and projects themselves are
// content (content.service).

const ACTIVITY = `
  insert into public.study_days (user_id, day) values ($1, $2::date)
  on conflict (user_id, day) do update set actions = public.study_days.actions + 1`;

function toResult(row) {
  return { best: row.best, last: row.last, total: row.total, attempts: row.attempts, takenAt: row.taken_at };
}

// { tests: { '01': { best, last, total, attempts, takenAt } }, steps: ['rest:0', …] }
async function getPractice(userId) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select
         (select coalesce(json_object_agg(test_id, json_build_object(
            'best', best, 'last', last, 'total', total, 'attempts', attempts, 'takenAt', taken_at)), '{}')
          from public.test_results where user_id = $1) as tests,
         (select coalesce(json_agg(step_id order by step_id), '[]') from public.project_steps where user_id = $1) as steps`,
      [userId],
    );
    return { tests: rows[0].tests, steps: rows[0].steps };
  });
}

// A finished test: keeps the best score, the latest and how many tries.
// Finishing a test counts as studying today.
async function saveTestResult(userId, testId, score, total, today) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into public.test_results (user_id, test_id, best, last, total)
       values ($1, $2, $3, $3, $4)
       on conflict (user_id, test_id) do update set
         best = greatest(public.test_results.best, excluded.best),
         last = excluded.last,
         total = excluded.total,
         attempts = public.test_results.attempts + 1,
         taken_at = now()
       returning best, last, total, attempts, taken_at`,
      [userId, testId, score, total],
    );
    await db.query(ACTIVITY, [userId, today]);
    return toResult(rows[0]);
  });
}

// Ticks a project step off, or un-ticks it. Ticking one off counts as
// studying today (once per step).
async function setStep(userId, stepId, done, today) {
  return withUser(userId, async (db) => {
    if (!done) {
      await db.query('delete from public.project_steps where user_id = $1 and step_id = $2', [userId, stepId]);
      return { id: stepId, done: false };
    }
    const { rowCount } = await db.query(
      `insert into public.project_steps (user_id, step_id) values ($1, $2)
       on conflict (user_id, step_id) do nothing`,
      [userId, stepId],
    );
    if (rowCount) await db.query(ACTIVITY, [userId, today]);
    return { id: stepId, done: true };
  });
}

module.exports = { getPractice, saveTestResult, setStep };
