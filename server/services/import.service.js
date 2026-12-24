const { withUser } = require('../lib/db');
const content = require('./content.service');

// Brings progress over from the original static site, which kept it in the
// browser under localStorage 'hub-v2':
//   p: done, deck, quiz, tests, act, srs, proj, conf, last, lab
//   n: notes, ans
//   l: code, proj, cur          (the API Lab)
// Card, interview-question and project-step ids are the same in both sites.
//
// Importing only adds: it never lowers a score, unticks a step, or replaces
// a note or code written here. A note or answer that differs from the one
// here is added below it. So importing the same file twice changes nothing.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const entries = (v) => (isObj(v) ? Object.entries(v) : []);
const int = (v) => (Number.isInteger(v) ? v : Number.isFinite(v) ? Math.round(v) : null);
const text = (v, max) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null);

function topicQuizCounts() {
  return new Map(content.getHub().topics.map((t) => [t.slug, t.quizCount]));
}

// Keeps only what the new site knows about, in its own terms.
function normalize(state, today) {
  const p = isObj(state?.p) ? state.p : {};
  const n = isObj(state?.n) ? state.n : {};
  const l = isObj(state?.l) ? state.l : {};
  const quizCounts = topicQuizCounts();
  const latest = new Date(`${today}T00:00:00Z`);
  latest.setUTCDate(latest.getUTCDate() + 1);

  const topics = new Map();
  const topic = (slug) => {
    if (!topics.has(slug)) topics.set(slug, { slug, studied: false, inDeck: false, quiz: null, quizTotal: null });
    return topics.get(slug);
  };
  for (const [slug, v] of entries(p.done)) if (v && quizCounts.has(slug)) topic(slug).studied = true;
  for (const [slug, v] of entries(p.deck)) if (v && quizCounts.has(slug)) topic(slug).inDeck = true;
  for (const [slug, v] of entries(p.quiz)) {
    const total = quizCounts.get(slug);
    const score = int(v);
    if (total && score !== null && score >= 0) Object.assign(topic(slug), { quiz: Math.min(score, total), quizTotal: total });
  }

  const days = entries(p.act)
    .filter(([day, v]) => DATE.test(day) && !Number.isNaN(Date.parse(day)) && new Date(`${day}T00:00:00Z`) <= latest && int(v) > 0)
    .map(([day, v]) => ({ day, actions: Math.min(int(v), 1000) }));

  const cards = entries(p.srs)
    .filter(([id, r]) => content.getCard(id) && isObj(r) && int(r.b) !== null && int(r.b) >= 0 && int(r.b) <= 6
      && Number.isFinite(r.d) && !Number.isNaN(new Date(r.d).getTime()))
    .map(([id, r]) => ({ id, box: int(r.b), dueAt: new Date(r.d).toISOString() }));

  const tests = entries(p.tests)
    .map(([id, v]) => ({ id, test: content.getTest(id), score: int(v) }))
    .filter((t) => t.test && t.score !== null && t.score >= 0)
    .map((t) => ({ id: t.id, score: Math.min(t.score, t.test.questions.length), total: t.test.questions.length }));

  const steps = entries(p.proj).filter(([id, v]) => v && content.hasProjectStep(id)).map(([id]) => id);

  const answers = new Map();
  const answer = (id) => {
    if (!answers.has(id)) answers.set(id, { id, answer: '', confident: false });
    return answers.get(id);
  };
  for (const [id, v] of entries(p.conf)) if (v && content.hasQuestion(id)) answer(id).confident = true;
  for (const [id, v] of entries(n.ans)) {
    const body = text(v, 6000);
    if (body && content.hasQuestion(id)) answer(id).answer = body;
  }

  const notes = entries(n.notes)
    .map(([slug, v]) => ({ slug, body: text(isObj(v) ? v.t : v, 20000) }))
    .filter((x) => x.body && quizCounts.has(x.slug));

  const lab = entries(p.lab)
    .map(([id, r]) => ({ id, ex: content.labExercise(id), r }))
    .filter(({ ex, r }) => ex && isObj(r) && (r.ok || (int(r.b) !== null && int(r.b) >= 0)))
    .map(({ id, ex, r }) => ({ id, best: r.ok ? ex.tests : Math.min(int(r.b), ex.tests), total: ex.tests }));

  const saves = [];
  const fits = (v) => JSON.stringify(v).length <= 100000;
  for (const [key, code] of entries(l.code)) {
    const m = /^([a-z0-9-]{1,40})(~bak)?$/.exec(key);
    if (m && content.labExercise(m[1]) && typeof code === 'string' && fits(code)) saves.push({ key: `ex:${key}`, value: code });
  }
  const projects = new Set();
  for (const [id, project] of entries(l.proj)) {
    if (/^[a-z0-9]{1,40}$/.test(id) && isObj(project) && fits(project)) {
      saves.push({ key: `proj:${id}`, value: project });
      projects.add(id);
    }
  }
  if (typeof l.cur === 'string' && projects.has(l.cur)) saves.push({ key: 'cur', value: l.cur });

  const last = typeof p.last === 'string' && quizCounts.has(p.last) ? p.last : null;
  return { topics: [...topics.values()], days, cards, tests, steps, answers: [...answers.values()], notes, lab, saves, last };
}

// Adds b under a when it's new; keeps a when b is already in it or won't fit.
const APPEND = (table, col, max) => `case
  when public.${table}.${col} = '' then excluded.${col}
  when strpos(public.${table}.${col}, excluded.${col}) > 0 then public.${table}.${col}
  when char_length(public.${table}.${col}) + char_length(excluded.${col}) + 2 <= ${max}
    then public.${table}.${col} || E'\\n\\n' || excluded.${col}
  else public.${table}.${col} end`;

async function importOldSite(userId, state, today) {
  const d = normalize(state, today);
  await withUser(userId, async (db) => {
    const col = (list, key) => list.map((x) => x[key]);
    if (d.topics.length) {
      await db.query(
        `insert into public.topic_progress (user_id, slug, studied_at, in_deck, quiz_best, quiz_total)
         select $1, t.slug, case when t.studied then now() end, t.in_deck, t.quiz, t.quiz_total
         from unnest($2::text[], $3::boolean[], $4::boolean[], $5::smallint[], $6::smallint[])
           as t(slug, studied, in_deck, quiz, quiz_total)
         on conflict (user_id, slug) do update set
           studied_at = coalesce(public.topic_progress.studied_at, excluded.studied_at),
           in_deck = public.topic_progress.in_deck or excluded.in_deck,
           quiz_best = case when excluded.quiz_best is null then public.topic_progress.quiz_best
                            else greatest(public.topic_progress.quiz_best, excluded.quiz_best) end,
           quiz_total = coalesce(excluded.quiz_total, public.topic_progress.quiz_total),
           updated_at = now()`,
        [userId, col(d.topics, 'slug'), col(d.topics, 'studied'), col(d.topics, 'inDeck'), col(d.topics, 'quiz'), col(d.topics, 'quizTotal')],
      );
    }
    if (d.last) {
      await db.query('update public.profiles set last_slug = $2 where id = $1 and last_slug is null', [userId, d.last]);
    }
    if (d.days.length) {
      await db.query(
        `insert into public.study_days (user_id, day, actions)
         select $1, t.day, t.actions from unnest($2::date[], $3::integer[]) as t(day, actions)
         on conflict (user_id, day) do update set actions = greatest(public.study_days.actions, excluded.actions)`,
        [userId, col(d.days, 'day'), col(d.days, 'actions')],
      );
    }
    if (d.cards.length) {
      // first_day only feeds the daily limit on new cards; yesterday keeps
      // imported cards from using up today's.
      await db.query(
        `insert into public.card_reviews (user_id, card_id, box, due_at, first_day)
         select $1, t.id, t.box, t.due_at, $5::date - 1 from unnest($2::text[], $3::smallint[], $4::timestamptz[]) as t(id, box, due_at)
         on conflict (user_id, card_id) do nothing`,
        [userId, col(d.cards, 'id'), col(d.cards, 'box'), col(d.cards, 'dueAt'), today],
      );
    }
    if (d.tests.length) {
      await db.query(
        `insert into public.test_results (user_id, test_id, best, last, total)
         select $1, t.id, t.score, t.score, t.total from unnest($2::text[], $3::smallint[], $4::smallint[]) as t(id, score, total)
         on conflict (user_id, test_id) do update set best = greatest(public.test_results.best, excluded.best)`,
        [userId, col(d.tests, 'id'), col(d.tests, 'score'), col(d.tests, 'total')],
      );
    }
    if (d.steps.length) {
      await db.query(
        `insert into public.project_steps (user_id, step_id) select $1, unnest($2::text[])
         on conflict (user_id, step_id) do nothing`,
        [userId, d.steps],
      );
    }
    if (d.answers.length) {
      await db.query(
        `insert into public.interview_answers (user_id, question_id, answer, confident)
         select $1, t.id, t.answer, t.confident from unnest($2::text[], $3::text[], $4::boolean[]) as t(id, answer, confident)
         on conflict (user_id, question_id) do update set
           answer = ${APPEND('interview_answers', 'answer', 6000)},
           confident = public.interview_answers.confident or excluded.confident,
           updated_at = now()`,
        [userId, col(d.answers, 'id'), col(d.answers, 'answer'), col(d.answers, 'confident')],
      );
    }
    if (d.notes.length) {
      await db.query(
        `insert into public.topic_notes (user_id, slug, body)
         select $1, t.slug, t.body from unnest($2::text[], $3::text[]) as t(slug, body)
         on conflict (user_id, slug) do update set body = ${APPEND('topic_notes', 'body', 20000)}, updated_at = now()`,
        [userId, col(d.notes, 'slug'), col(d.notes, 'body')],
      );
    }
    if (d.lab.length) {
      await db.query(
        `insert into public.lab_results (user_id, exercise_id, best, total, passed_at)
         select $1, t.id, t.best, t.total, case when t.best = t.total then now() end
         from unnest($2::text[], $3::smallint[], $4::smallint[]) as t(id, best, total)
         on conflict (user_id, exercise_id) do update set
           best = greatest(public.lab_results.best, excluded.best),
           passed_at = coalesce(public.lab_results.passed_at, excluded.passed_at),
           updated_at = now()`,
        [userId, col(d.lab, 'id'), col(d.lab, 'best'), col(d.lab, 'total')],
      );
    }
    if (d.saves.length) {
      await db.query(
        `insert into public.lab_saves (user_id, key, value)
         select $1, t.key, t.value from unnest($2::text[], $3::jsonb[]) as t(key, value)
         on conflict (user_id, key) do nothing`,
        [userId, col(d.saves, 'key'), d.saves.map((s) => JSON.stringify(s.value))],
      );
    }
  });

  return {
    topicsStudied: d.topics.filter((t) => t.studied).length,
    topicsInDeck: d.topics.filter((t) => t.inDeck).length,
    quizScores: d.topics.filter((t) => t.quiz !== null).length,
    studyDays: d.days.length,
    cards: d.cards.length,
    tests: d.tests.length,
    projectSteps: d.steps.length,
    interviewReady: d.answers.filter((a) => a.confident).length,
    interviewAnswers: d.answers.filter((a) => a.answer).length,
    notes: d.notes.length,
    labResults: d.lab.length,
    labSaves: d.saves.length,
  };
}

module.exports = { importOldSite, normalize };
