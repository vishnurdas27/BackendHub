const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const ANA = '12121212-1212-4212-8212-121212121212';
const BOB = '34343434-3434-4434-8434-343434343434';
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

test('tests and projects are public content', async () => {
  const list = await t.request('GET', '/content/tests');
  assert.equal(list.status, 200);
  assert.equal(list.body.tests.length, 10);
  assert.deepEqual(list.body.tests[0], {
    id: '01', section: '01', title: 'API Design section test', description: list.body.tests[0].description, questionCount: 15,
  });

  const one = await t.request('GET', '/content/tests/04');
  assert.equal(one.status, 200);
  assert.equal(one.body.questions.length, 15);
  assert.deepEqual(Object.keys(one.body.questions[0]), ['topic', 'question', 'options', 'answer', 'why']);
  assert.equal((await t.request('GET', '/content/tests/11')).status, 404);

  const projects = await t.request('GET', '/content/projects');
  assert.equal(projects.body.projects.length, 12);
  assert.equal(projects.body.projects[0].key, 'rest');
  assert.equal(projects.body.projects[0].steps.length, 10);
  assert.deepEqual(Object.keys(projects.body.projects[0].steps[0]), ['title', 'detail']);
});

test('code examples and labs: a list, then each body on its own', async () => {
  for (const [name, count] of [['code', 46], ['labs', 13]]) {
    const list = await t.request('GET', `/content/${name}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, count);
    assert.deepEqual(Object.keys(list.body.items[0]), ['id', 'section', 'title', 'description']);
    const one = await t.request('GET', `/content/${name}/${list.body.items[0].id}`);
    assert.equal(one.status, 200);
    assert.ok(one.body.html.length > 100);
    assert.equal((await t.request('GET', `/content/${name}/nope`)).status, 404);
  }
  assert.equal((await t.request('GET', '/content/code')).body.items[0].section, '01');
});

test('test scores keep the best, the latest and the number of tries', async () => {
  assert.equal((await t.request('GET', '/practice')).status, 401);
  assert.deepEqual((await t.request('GET', '/practice', { token: ana })).body, { tests: {}, steps: [] });

  let res = await t.request('POST', '/practice/tests/02', { token: ana, body: { score: 9, today } });
  assert.equal(res.status, 200);
  assert.deepEqual({ ...res.body, takenAt: undefined }, { best: 9, last: 9, total: 15, attempts: 1, takenAt: undefined });
  res = await t.request('POST', '/practice/tests/02', { token: ana, body: { score: 7, today } });
  assert.equal(res.body.best, 9);
  assert.equal(res.body.last, 7);
  assert.equal(res.body.attempts, 2);
  res = await t.request('POST', '/practice/tests/02', { token: ana, body: { score: 14, today } });
  assert.equal(res.body.best, 14);
  assert.equal(await studyActions(ANA), 3, 'each finished test counts');

  const practice = (await t.request('GET', '/practice', { token: ana })).body;
  assert.deepEqual(Object.keys(practice.tests), ['02']);
  assert.equal(practice.tests['02'].best, 14);
  assert.ok(practice.tests['02'].takenAt);

  for (const [path, body] of [
    ['/practice/tests/02', { score: 16 }],
    ['/practice/tests/02', { score: -1 }],
    ['/practice/tests/02', { score: '9' }],
    ['/practice/tests/02', {}],
    ['/practice/tests/99', { score: 1 }],
  ]) {
    assert.equal((await t.request('POST', path, { token: ana, body })).status, 400, `${path} ${JSON.stringify(body)}`);
  }
});

test('project steps tick on and off', async () => {
  const before = await studyActions(BOB);
  let res = await t.request('PUT', '/practice/steps/rest:0', { token: bob, body: { done: true, today } });
  assert.deepEqual(res.body, { id: 'rest:0', done: true });
  await t.request('PUT', '/practice/steps/rest:0', { token: bob, body: { done: true, today } });
  assert.equal(await studyActions(BOB), before + 1, 'ticking the same step twice counts once');
  await t.request('PUT', '/practice/steps/sec-10:9', { token: bob, body: { done: true, today } });
  await t.request('PUT', '/practice/steps/rest:4', { token: bob, body: { done: true, today } });
  res = await t.request('PUT', '/practice/steps/rest:4', { token: bob, body: { done: false, today } });
  assert.deepEqual(res.body, { id: 'rest:4', done: false });
  assert.deepEqual((await t.request('GET', '/practice', { token: bob })).body.steps, ['rest:0', 'sec-10:9']);

  for (const step of ['rest:10', 'rest:-1', 'nope:0', 'rest', 'rest:1:2']) {
    assert.equal((await t.request('PUT', `/practice/steps/${step}`, { token: bob, body: { done: true } })).status, 400, step);
  }
  assert.equal((await t.request('PUT', '/practice/steps/rest:1', { token: bob, body: { done: 'yes' } })).status, 400);
});

test('people only see their own practice', async () => {
  assert.deepEqual((await t.request('GET', '/practice', { token: bob })).body.tests, {});
  const seen = await t.withUser(ANA, (db) => db.query('select user_id from public.project_steps union all select user_id from public.test_results'));
  assert.ok(seen.rows.every((r) => r.user_id === ANA));
});
