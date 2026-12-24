const { withUser } = require('../lib/db');

// The API Lab: each person's test results per exercise, and the code they've
// written (lab_saves; the keys are described in migration 006). The exercises
// themselves are content (content.service).

const ACTIVITY = `
  insert into public.study_days (user_id, day) values ($1, $2::date)
  on conflict (user_id, day) do update set actions = public.study_days.actions + 1`;

function toResult(row) {
  return { best: row.best, total: row.total, passed: Boolean(row.passed_at), passedAt: row.passed_at, updatedAt: row.updated_at };
}

// { results: { 'todo-api': { best, total, passed, passedAt, updatedAt } },
//   saves: { 'ex:todo-api': '…', 'proj:p1': {…}, cur: 'p1' } }
async function getLab(userId) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select
         (select coalesce(json_object_agg(exercise_id, json_build_object(
            'best', best, 'total', total, 'passed', passed_at is not null, 'passedAt', passed_at, 'updatedAt', updated_at)), '{}')
          from public.lab_results where user_id = $1) as results,
         (select coalesce(json_object_agg(key, value), '{}') from public.lab_saves where user_id = $1) as saves`,
      [userId],
    );
    return { results: rows[0].results, saves: rows[0].saves };
  });
}

// A test run: keeps the best number of passing tests, and when they first all
// passed. Every run counts as studying today.
async function saveResult(userId, exerciseId, passing, total, today) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into public.lab_results (user_id, exercise_id, best, total, passed_at)
       values ($1, $2, $3::smallint, $4::smallint, case when $3::smallint = $4::smallint then now() end)
       on conflict (user_id, exercise_id) do update set
         best = greatest(public.lab_results.best, excluded.best),
         total = excluded.total,
         passed_at = coalesce(public.lab_results.passed_at, excluded.passed_at),
         updated_at = now()
       returning best, total, passed_at, updated_at`,
      [userId, exerciseId, passing, total],
    );
    await db.query(ACTIVITY, [userId, today]);
    return toResult(rows[0]);
  });
}

async function putSave(userId, key, value) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `insert into public.lab_saves (user_id, key, value) values ($1, $2, $3::jsonb)
       on conflict (user_id, key) do update set value = excluded.value, updated_at = now()
       returning updated_at`,
      [userId, key, JSON.stringify(value)],
    );
    return { key, updatedAt: rows[0].updated_at };
  });
}

async function deleteSave(userId, key) {
  return withUser(userId, async (db) => {
    await db.query('delete from public.lab_saves where user_id = $1 and key = $2', [userId, key]);
    return { key, deleted: true };
  });
}

module.exports = { getLab, saveResult, putSave, deleteSave, toResult };
