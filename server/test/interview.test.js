const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const ANA = '88888888-8888-4888-8888-888888888888';
const BOB = '99999999-9999-4999-8999-999999999999';
const today = new Date().toISOString().slice(0, 10);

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

const studyActions = async (userId) =>
  (await t.pool.query('select actions from public.study_days where user_id = $1 and day = $2', [userId, today])).rows[0]?.actions ?? 0;

test('every interview question is public, with its model answer', async () => {
  const res = await t.request('GET', '/content/interview');
  assert.equal(res.status, 200);
  const { questions } = res.body;
  assert.equal(questions.length, 283);
  assert.deepEqual(Object.keys(questions[0]), ['id', 'slug', 'section', 'level', 'question', 'model']);
  assert.ok(questions.some((q) => q.id === 'redis:i0' && q.slug === 'redis' && q.model.length > 20));
  assert.equal(new Set(questions.map((q) => q.id)).size, 283, 'ids are unique');
});

test('answers and "I can answer this" are saved separately', async () => {
  assert.equal((await t.request('GET', '/interview')).status, 401);
  assert.equal((await t.request('PUT', '/interview/redis:i0', { body: { confident: true } })).status, 401);

  let res = await t.request('PUT', '/interview/redis:i0', { token: ana, body: { answer: 'It keeps data in memory.', today } });
  assert.equal(res.status, 200);
  assert.equal(res.body.answer, 'It keeps data in memory.');
  assert.equal(res.body.confident, false);
  assert.equal(await studyActions(ANA), 0, 'writing an answer alone is not a study action');

  res = await t.request('PUT', '/interview/redis:i0', { token: ana, body: { confident: true, today } });
  assert.equal(res.body.answer, 'It keeps data in memory.', 'the answer is kept');
  assert.equal(res.body.confident, true);
  assert.equal(await studyActions(ANA), 1);

  // Marking it again (or saving the answer) doesn't count twice.
  await t.request('PUT', '/interview/redis:i0', { token: ana, body: { confident: true, answer: 'Memory, one thread.', today } });
  assert.equal(await studyActions(ANA), 1);

  await t.request('PUT', '/interview/rest:i1', { token: ana, body: { confident: true, today } });
  res = await t.request('GET', '/interview', { token: ana });
  assert.equal(res.status, 200);
  const byId = Object.fromEntries(res.body.answers.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(byId).sort(), ['redis:i0', 'rest:i1']);
  assert.equal(byId['redis:i0'].answer, 'Memory, one thread.');
  assert.equal(byId['rest:i1'].answer, '');
  assert.ok(byId['rest:i1'].updatedAt);

  // Nothing left: the row goes.
  res = await t.request('PUT', '/interview/rest:i1', { token: ana, body: { confident: false, today } });
  assert.deepEqual(res.body, { id: 'rest:i1', answer: '', confident: false, updatedAt: null });
  res = await t.request('PUT', '/interview/redis:i0', { token: ana, body: { answer: '   ', confident: false } });
  assert.equal(res.body.updatedAt, null);
  assert.deepEqual((await t.request('GET', '/interview', { token: ana })).body.answers, []);
});

test('bad requests are refused', async () => {
  const bad = [
    ['/interview/redis:i999', { confident: true }],
    ['/interview/not-a-topic:i0', { confident: true }],
    ['/interview/redis:c1', { confident: true }],
    ['/interview/redis:i0', {}],
    ['/interview/redis:i0', { confident: 'yes' }],
    ['/interview/redis:i0', { answer: 42 }],
    ['/interview/redis:i0', { answer: 'x'.repeat(6001) }],
  ];
  for (const [path, body] of bad) {
    assert.equal((await t.request('PUT', path, { token: ana, body })).status, 400, `${path} ${JSON.stringify(body).slice(0, 40)}`);
  }
});

test('people only see their own answers', async () => {
  await t.request('PUT', '/interview/grpc:i0', { token: ana, body: { answer: 'Ana wrote this', confident: true } });
  await t.request('PUT', '/interview/grpc:i0', { token: bob, body: { answer: 'Bob wrote this' } });
  const mine = (await t.request('GET', '/interview', { token: bob })).body.answers;
  assert.deepEqual(mine.map((a) => [a.id, a.answer, a.confident]), [['grpc:i0', 'Bob wrote this', false]]);

  // Row-level security holds even if a query forgets the user filter.
  const seen = await t.withUser(BOB, (db) => db.query('select user_id from public.interview_answers'));
  assert.deepEqual(seen.rows.map((r) => r.user_id), [BOB]);
});
