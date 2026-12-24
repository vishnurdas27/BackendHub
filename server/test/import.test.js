const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const ANA = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';
const BOB = 'b0b0b0b0-b0b0-40b0-80b0-b0b0b0b0b0b0';
const today = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const due = Date.now() + 3 * 864e5;

let t;
let ana;
let bob;

before(async () => {
  t = await startTestServer();
  await t.createUser(ANA, { email: 'ana@example.com', name: 'Ana' });
  await t.createUser(BOB, { email: 'bob@example.com', name: 'Bob' });
  ana = await t.tokenFor(ANA, { email: 'ana@example.com' });
  bob = await t.tokenFor(BOB, { email: 'bob@example.com' });
});

after(async () => {
  await t.close();
});

// What the old site kept in localStorage 'hub-v2', with some entries the new
// site doesn't know (they are skipped).
const OLD = {
  p: {
    done: { rest: 1, redis: 1, 'not-a-topic': 1 },
    deck: { rest: 1 },
    quiz: { rest: 2, redis: 999, nope: 3 },
    tests: { '04': 9, 99: 3 },
    last: 'redis',
    act: { [yesterday]: 4, 'not-a-date': 2, '2999-01-01': 3 },
    srs: { 'rest:c0': { b: 2, d: due }, 'rest:c999': { b: 1, d: due }, 'redis:c0': { b: 9, d: due } },
    proj: { 'rest:0': 1, 'rest:1': 1, 'rest:99': 1 },
    conf: { 'redis:i0': 1, 'nope:i0': 1 },
    lab: { 'first-routes': { b: 6, t: 6, ok: 1 }, 'todo-api': { b: 5, t: 13 }, nope: { b: 1 } },
    nt: { d: '', n: 0 },
    u: 1,
  },
  n: {
    notes: { rest: { t: 'REST notes from the old site', hl: [] }, redis: { t: '  ', hl: [] }, nope: { t: 'x' } },
    ans: { 'redis:i0': 'In-memory store with persistence options', 'rest:i0': '' },
    u: 1,
  },
  l: {
    code: { 'todo-api': 'const app = old();', 'todo-api~bak': 'older', nope: 'x' },
    proj: { p1abc: { n: 'Old project', c: 'x', s: '', r: [], u: 1 }, 'Bad Id': {} },
    cur: 'p1abc',
    u: 1,
  },
};

const rows = async (sql) => (await t.pool.query(sql, [ANA])).rows;

test('imports what the new site knows and skips the rest', async () => {
  assert.equal((await t.request('POST', '/import', { body: { state: OLD } })).status, 401);
  assert.equal((await t.request('POST', '/import', { token: ana, body: { state: 'nope' } })).status, 400);
  assert.equal((await t.request('POST', '/import', { token: ana, body: { state: { a: 1 } } })).status, 400);

  // Something written here first: kept, with the old note added under it.
  await t.request('PUT', '/notes/rest', { token: ana, body: { body: 'Written in the new site' } });

  const res = await t.request('POST', '/import', { token: ana, body: { state: OLD, today } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.imported, {
    topicsStudied: 2, topicsInDeck: 1, quizScores: 2, studyDays: 1, cards: 1, tests: 1, projectSteps: 2,
    interviewReady: 1, interviewAnswers: 1, notes: 1, labResults: 2, labSaves: 4,
  });

  const hub = (await t.request('GET', '/content/hub')).body;
  const quizCount = (slug) => hub.topics.find((x) => x.slug === slug).quizCount;
  const topics = await rows('select slug, studied_at is not null as studied, in_deck, quiz_best, quiz_total from public.topic_progress where user_id = $1 order by slug');
  assert.deepEqual(topics, [
    { slug: 'redis', studied: true, in_deck: false, quiz_best: quizCount('redis'), quiz_total: quizCount('redis') },
    { slug: 'rest', studied: true, in_deck: true, quiz_best: 2, quiz_total: quizCount('rest') },
  ]);
  assert.equal((await rows('select last_slug from public.profiles where id = $1'))[0].last_slug, 'redis');
  assert.deepEqual((await rows('select day::text, actions from public.study_days where user_id = $1')), [{ day: yesterday, actions: 4 }]);
  const cards = await rows('select card_id, box, first_day::text from public.card_reviews where user_id = $1');
  assert.deepEqual(cards, [{ card_id: 'rest:c0', box: 2, first_day: yesterday }]);
  assert.deepEqual(await rows('select test_id, best, total from public.test_results where user_id = $1'), [{ test_id: '04', best: 9, total: 15 }]);
  assert.deepEqual((await rows('select step_id from public.project_steps where user_id = $1 order by 1')).map((r) => r.step_id), ['rest:0', 'rest:1']);
  assert.deepEqual(await rows('select question_id, answer, confident from public.interview_answers where user_id = $1'), [
    { question_id: 'redis:i0', answer: 'In-memory store with persistence options', confident: true },
  ]);
  assert.deepEqual(await rows('select body from public.topic_notes where user_id = $1'), [
    { body: 'Written in the new site\n\nREST notes from the old site' },
  ]);
  const lab = (await t.request('GET', '/lab', { token: ana })).body;
  assert.equal(lab.results['first-routes'].passed, true);
  assert.equal(lab.results['todo-api'].best, 5);
  assert.deepEqual(lab.saves, {
    'ex:todo-api': 'const app = old();', 'ex:todo-api~bak': 'older', 'proj:p1abc': OLD.l.proj.p1abc, cur: 'p1abc',
  });
});

test('importing again changes nothing, and never lowers or replaces', async () => {
  const snapshot = async () => Promise.all([
    'select slug, in_deck, quiz_best from public.topic_progress where user_id = $1 order by 1',
    'select day, actions from public.study_days where user_id = $1 order by 1',
    'select card_id, box, due_at from public.card_reviews where user_id = $1 order by 1',
    'select body from public.topic_notes where user_id = $1',
    'select question_id, answer from public.interview_answers where user_id = $1',
    'select key, value from public.lab_saves where user_id = $1 order by 1',
  ].map(rows));
  const before = await snapshot();
  await t.request('PUT', '/lab/saves/ex:todo-api', { token: ana, body: { value: 'newer code' } });
  await t.request('POST', '/import', { token: ana, body: { state: OLD, today } });
  const afterImport = await snapshot();
  before[5].find((r) => r.key === 'ex:todo-api').value = 'newer code';
  assert.deepEqual(afterImport, before);
});

test('a large import fits, and only touches the person who sent it', async () => {
  const big = { l: { code: { 'todo-api': 'x'.repeat(90000), 'first-routes': 'y'.repeat(90000), 'auth-jwt': 'z'.repeat(90000) } } };
  const res = await t.request('POST', '/import', { token: bob, body: { state: big, today } });
  assert.equal(res.status, 200);
  assert.equal(res.body.imported.labSaves, 3);
  const theirs = await t.withUser(BOB, (db) => db.query('select key from public.lab_saves'));
  assert.equal(theirs.rows.length, 3);
  assert.equal((await rows('select count(*)::int as n from public.lab_saves where user_id = $1'))[0].n, 4);
});
