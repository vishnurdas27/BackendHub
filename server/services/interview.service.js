const { withUser } = require('../lib/db');

// Interview practice: what the person wrote for each question and whether
// they marked it "I can answer this". The questions are content
// (content.service getInterview); only these two things are theirs.

function toAnswer(row) {
  return { id: row.question_id, answer: row.answer, confident: row.confident, updatedAt: row.updated_at };
}

async function listAnswers(userId) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select question_id, answer, confident, updated_at from public.interview_answers
       where user_id = $1 order by updated_at desc`,
      [userId],
    );
    return rows.map(toAnswer);
  });
}

// changes: { answer?, confident? }; what isn't sent stays as it was. With
// neither an answer nor the mark left, the row goes. Marking a question
// "I can answer this" counts as studying today (the streak and calendar).
async function saveAnswer(userId, questionId, changes, today) {
  return withUser(userId, async (db) => {
    const answer = changes.answer === undefined ? null : changes.answer.trim() ? changes.answer : '';
    const confident = changes.confident === undefined ? null : changes.confident;
    const { rows } = await db.query(
      `with before as (
         select confident from public.interview_answers where user_id = $1 and question_id = $2
       ), saved as (
         insert into public.interview_answers (user_id, question_id, answer, confident)
         values ($1, $2, coalesce($3, ''), coalesce($4, false))
         on conflict (user_id, question_id) do update set
           answer = coalesce($3, public.interview_answers.answer),
           confident = coalesce($4, public.interview_answers.confident),
           updated_at = now()
         returning question_id, answer, confident, updated_at
       ), activity as (
         insert into public.study_days (user_id, day)
         select $1, $5::date where $4 is true and not coalesce((select confident from before), false)
         on conflict (user_id, day) do update set actions = public.study_days.actions + 1
       )
       select * from saved`,
      [userId, questionId, answer, confident, today],
    );
    const row = rows[0];
    if (!row.answer && !row.confident) {
      await db.query('delete from public.interview_answers where user_id = $1 and question_id = $2', [userId, questionId]);
      return { id: questionId, answer: '', confident: false, updatedAt: null };
    }
    return toAnswer(row);
  });
}

module.exports = { listAnswers, saveAnswer };
