// The admin check reads ADMIN_EMAILS when config/env.js is first required.
process.env.ADMIN_EMAILS = 'Boss@Example.com, other-admin@example.com';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const BOSS = '66666666-6666-4666-8666-666666666666';
const EVE = '77777777-7777-4777-8777-777777777777';
const today = new Date().toISOString().slice(0, 10);

let t;
let boss;
let bossByPassword;
let eve;

before(async () => {
  t = await startTestServer();
  await t.createUser(BOSS, { email: 'boss@example.com', name: 'Site Owner' });
  await t.createUser(EVE, { email: 'eve@example.com', name: 'Eve Learner' });
  boss = await t.tokenFor(BOSS, { email: 'boss@example.com' });
  // Same email, but signed up with email and password: not trusted as admin.
  bossByPassword = await t.tokenFor(BOSS, { email: 'boss@example.com', provider: 'email' });
  eve = await t.tokenFor(EVE, { email: 'eve@example.com' });
});

after(async () => {
  await t.close();
});

const usageRow = async (userId) =>
  (await t.pool.query('select seconds, answers from public.daily_usage where user_id = $1 and day = $2', [userId, today])).rows[0];

test('pings add active time and mark the person as seen', async () => {
  assert.equal((await t.request('POST', '/usage/ping', { body: { seconds: 30 } })).status, 401);
  for (const seconds of [121, -1, '30', 1.5]) {
    assert.equal((await t.request('POST', '/usage/ping', { token: eve, body: { seconds, today } })).status, 400, String(seconds));
  }

  assert.equal((await t.request('POST', '/usage/ping', { token: eve, body: { today } })).status, 200, 'seconds may be left out');
  await t.request('POST', '/usage/ping', { token: eve, body: { seconds: 60, today } });
  await t.request('POST', '/usage/ping', { token: eve, body: { seconds: 45, today } });
  assert.deepEqual(await usageRow(EVE), { seconds: 105, answers: 0 });

  const seen = (await t.pool.query('select last_seen_at from public.profiles where id = $1', [EVE])).rows[0].last_seen_at;
  assert.ok(Date.now() - new Date(seen) < 60 * 1000);

  // A day can't hold more than 24 hours.
  await t.pool.query('update public.daily_usage set seconds = 86390 where user_id = $1', [EVE]);
  await t.request('POST', '/usage/ping', { token: eve, body: { seconds: 60, today } });
  assert.equal((await usageRow(EVE)).seconds, 86400);
  await t.pool.query('update public.daily_usage set seconds = 105 where user_id = $1', [EVE]);
});

test('flashcard answers are counted per day', async () => {
  await t.request('PUT', '/progress/topics/redis', { token: eve, body: { inDeck: true, studied: true, today } });
  await t.request('POST', '/review/cards/redis:c0', { token: eve, body: { grade: 2, today } });
  await t.request('POST', '/review/cards/redis:c1', { token: eve, body: { grade: 0, today } });
  assert.equal((await usageRow(EVE)).answers, 2);
});

test('only an admin signed in with Google sees the usage page', async () => {
  assert.equal((await t.request('GET', `/admin/usage?today=${today}`)).status, 401);
  assert.equal((await t.request('GET', `/admin/usage?today=${today}`, { token: eve })).status, 403);
  assert.equal((await t.request('GET', `/admin/usage?today=${today}`, { token: bossByPassword })).status, 403);

  assert.equal((await t.request('GET', '/auth/me', { token: boss })).body.isAdmin, true, 'email matched without regard to case');
  assert.equal((await t.request('GET', '/auth/me', { token: eve })).body.isAdmin, false);
  assert.equal((await t.request('GET', '/auth/me', { token: bossByPassword })).body.isAdmin, false);
});

test('the admin usage numbers', async () => {
  await t.request('POST', '/usage/ping', { token: boss, body: { seconds: 20, today } });
  const res = await t.request('GET', `/admin/usage?today=${today}`, { token: boss });
  assert.equal(res.status, 200);
  const u = res.body;

  assert.deepEqual(u.users, { total: 2, new7d: 2 });
  assert.equal(u.active.now, 2);
  assert.equal(u.active.today, 2);
  assert.equal(u.active.last7d, 2);
  assert.equal(u.time.today, 125);
  assert.equal(u.time.total, 125);
  assert.deepEqual(u.answers, { today: 2, last7d: 2, total: 2 });
  assert.deepEqual(u.learning, {
    cardsStarted: 2, topicsStudied: 1, quizzesTaken: 0, notes: 0, interviewReady: 0, interviewWritten: 0, testsTaken: 0, projectSteps: 0, labPassed: 0,
  });

  assert.equal(u.days.length, 30);
  assert.deepEqual(u.days.at(-1), { day: today, active: 2, seconds: 125, answers: 2, joined: 2 });
  assert.deepEqual(u.days[0].day < today, true);

  const evesRow = u.people.find((p) => p.id === EVE);
  assert.equal(evesRow.name, 'Eve Learner');
  assert.equal(evesRow.email, 'eve@example.com');
  assert.equal(evesRow.seconds7d, 105);
  assert.equal(evesRow.answers7d, 2);
  assert.equal(evesRow.studied, 1);
  assert.equal(u.people[0].id, BOSS, 'most recently seen first');
  assert.deepEqual(u.topTopics, [{ slug: 'redis', studied: 1 }]);
});

test("nobody reads anyone else's usage", async () => {
  const rows = await t.withUser(EVE, async (db) => (await db.query('select user_id from public.daily_usage')).rows);
  assert.deepEqual(rows.map((r) => r.user_id), [EVE]);
  await assert.rejects(
    t.withUser(EVE, (db) => db.query('insert into public.daily_usage (user_id, day, seconds) values ($1, current_date - 1, 5)', [BOSS])),
    /row-level security/,
  );
});
