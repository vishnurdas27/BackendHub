const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const ANA = '56565656-5656-4656-8656-565656565656';
const BOB = '78787878-7878-4878-8878-787878787878';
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

test('the lab home and every exercise are public content', async () => {
  const home = await t.request('GET', '/content/lab');
  assert.equal(home.status, 200);
  assert.equal(home.body.index.length, 30);
  assert.deepEqual(home.body.index[0], { id: 'first-routes', t: 'Your first Express routes', tr: 'foundations', n: 6 });
  assert.match(home.body.html, /href="\/lab\/first-routes"/);
  assert.doesNotMatch(home.body.html, /href="[a-z-]+\.html/);

  const one = await t.request('GET', '/content/lab/todo-api');
  assert.equal(one.status, 200);
  assert.equal(one.body.title, 'Capstone: the Todo API');
  assert.match(one.body.html, /data-lab="exercise"/);
  assert.match(one.body.html, /<script type="application\/json" id="lab-ch">/);

  const sandbox = await t.request('GET', '/content/lab/sandbox');
  assert.match(sandbox.body.html, /data-lab="sandbox"/);
  assert.match(sandbox.body.html, /id="lab-tpl"/);
  assert.equal((await t.request('GET', '/content/lab/nope')).status, 404);
});

test('a test run keeps the best result and when it first all passed', async () => {
  assert.equal((await t.request('GET', '/lab')).status, 401);
  assert.deepEqual((await t.request('GET', '/lab', { token: ana })).body, { results: {}, saves: {} });

  let res = await t.request('POST', '/lab/results/first-routes', { token: ana, body: { passing: 4, today } });
  assert.equal(res.status, 200);
  assert.equal(res.body.best, 4);
  assert.equal(res.body.total, 6);
  assert.equal(res.body.passed, false);

  res = await t.request('POST', '/lab/results/first-routes', { token: ana, body: { passing: 6, today } });
  assert.equal(res.body.passed, true);
  const passedAt = res.body.passedAt;
  res = await t.request('POST', '/lab/results/first-routes', { token: ana, body: { passing: 2, today } });
  assert.equal(res.body.best, 6);
  assert.equal(res.body.passedAt, passedAt);

  const days = await t.pool.query('select actions from public.study_days where user_id = $1 and day = $2', [ANA, today]);
  assert.equal(days.rows[0].actions, 3);

  assert.equal((await t.request('POST', '/lab/results/first-routes', { token: ana, body: { passing: 7 } })).status, 400);
  assert.equal((await t.request('POST', '/lab/results/first-routes', { token: ana, body: { passing: -1 } })).status, 400);
  assert.equal((await t.request('POST', '/lab/results/nope', { token: ana, body: { passing: 1 } })).status, 400);
});

test('lab code is saved by key, and checked', async () => {
  const project = { n: 'My API', c: 'module.exports = app;', s: 'create table x (id int);', r: [], u: 1 };
  for (const [key, value] of [['ex:todo-api', 'const app = 1;'], ['ex:todo-api~bak', 'old'], ['proj:p1abc', project], ['cur', 'p1abc']]) {
    const res = await t.request('PUT', `/lab/saves/${key}`, { token: ana, body: { value } });
    assert.equal(res.status, 200, key);
  }
  await t.request('PUT', '/lab/saves/ex:todo-api', { token: ana, body: { value: 'const app = 2;' } });
  let lab = (await t.request('GET', '/lab', { token: ana })).body;
  assert.deepEqual(lab.saves, { 'ex:todo-api': 'const app = 2;', 'ex:todo-api~bak': 'old', 'proj:p1abc': project, cur: 'p1abc' });
  assert.deepEqual(lab.results['first-routes'].best, 6);

  assert.equal((await t.request('DELETE', '/lab/saves/ex:todo-api~bak', { token: ana })).status, 200);
  lab = (await t.request('GET', '/lab', { token: ana })).body;
  assert.equal(lab.saves['ex:todo-api~bak'], undefined);

  const bad = [
    ['ex:nope', 'x'], ['ex:todo-api', { a: 1 }], ['proj:p1', 'text'], ['proj:P1', {}], ['cur', 5], ['other', 'x'],
    ['ex:todo-api', 'x'.repeat(100001)],
  ];
  for (const [key, value] of bad) {
    const res = await t.request('PUT', `/lab/saves/${key}`, { token: ana, body: { value } });
    assert.ok([400, 413].includes(res.status), `${key} → ${res.status}`);
  }
});

test('people only see their own lab work', async () => {
  assert.deepEqual((await t.request('GET', '/lab', { token: bob })).body, { results: {}, saves: {} });
  const seen = await t.withUser(BOB, (db) => db.query('select user_id from public.lab_results union all select user_id from public.lab_saves'));
  assert.equal(seen.rows.length, 0);
});
