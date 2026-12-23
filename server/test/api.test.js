const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const today = new Date().toISOString().slice(0, 10);

let t;
let alice;
let bob;

before(async () => {
  t = await startTestServer();
  await t.createUser(ALICE, { email: 'alice@example.com', name: 'Alice Mathew' });
  await t.createUser(BOB, { email: 'bob@example.com' });
  alice = await t.tokenFor(ALICE, { email: 'alice@example.com' });
  bob = await t.tokenFor(BOB, { email: 'bob@example.com' });
});

after(async () => {
  await t.close();
});

test('migrations apply once and are recorded', async () => {
  assert.deepEqual(t.migrated.applied, ['001_core']);
  const { migrate } = require('../lib/migrate');
  const client = await t.pool.connect();
  try {
    const again = await migrate(client);
    assert.deepEqual(again, { applied: [], alreadyApplied: ['001_core'] });
  } finally {
    client.release();
  }
});

test('health check reaches the database', async () => {
  const res = await t.request('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.db, 'connected');
});

test('content is public', async () => {
  const hub = await t.request('GET', '/content/hub');
  assert.equal(hub.status, 200);
  assert.equal(hub.body.topics.length, 67);
  assert.equal(hub.body.sections.length, 10);
  assert.equal(hub.body.roadmap.length, 8);

  const topic = await t.request('GET', '/content/topics/rest');
  assert.equal(topic.status, 200);
  assert.equal(topic.body.slug, 'rest');
  assert.ok(topic.body.notes.length > 1000);
  assert.ok(topic.body.cards.length > 0);

  const missing = await t.request('GET', '/content/topics/not-a-topic');
  assert.equal(missing.status, 404);
});

test('signed-in routes need a valid Supabase token', async () => {
  assert.equal((await t.request('GET', '/auth/me')).status, 401);
  assert.equal((await t.request('GET', '/auth/me', { token: 'not-a-jwt' })).status, 401);

  const forged = await t.tokenFor(ALICE, { key: t.otherKey });
  assert.equal((await t.request('GET', '/auth/me', { token: forged })).status, 401);

  const anon = await t.tokenFor(ALICE, { audience: 'anon' });
  assert.equal((await t.request('GET', '/auth/me', { token: anon })).status, 401);

  const expired = await t.tokenFor(ALICE, { expiresIn: '-1m' });
  assert.equal((await t.request('GET', '/auth/me', { token: expired })).status, 401);
});

test('the profile comes from the sign-up trigger', async () => {
  const res = await t.request('GET', '/auth/me', { token: alice });
  assert.equal(res.status, 200);
  assert.equal(res.body.id, ALICE);
  assert.equal(res.body.displayName, 'Alice Mathew');
  assert.equal(res.body.avatarUrl, 'https://example.com/a.png');
});

test('marking a topic studied, the deck and the streak', async () => {
  const put = await t.request('PUT', '/progress/topics/rest', { token: alice, body: { studied: true, inDeck: true, today } });
  assert.equal(put.status, 200);
  assert.equal(put.body.studied, true);
  assert.equal(put.body.inDeck, true);

  const progress = await t.request('GET', `/progress?today=${today}`, { token: alice });
  assert.equal(progress.status, 200);
  assert.equal(progress.body.topics.rest.studied, true);
  assert.equal(progress.body.streak, 1);
  assert.ok(progress.body.activity[today] >= 1);

  const unmark = await t.request('PUT', '/progress/topics/rest', { token: alice, body: { studied: false } });
  assert.equal(unmark.body.studied, false);
  assert.equal(unmark.body.inDeck, true, 'leaving studied out of the deck is a separate choice');
});

test('only the best quiz score is kept', async () => {
  await t.request('PUT', '/progress/topics/graphql', { token: alice, body: { quizScore: 2, quizTotal: 3 } });
  const worse = await t.request('PUT', '/progress/topics/graphql', { token: alice, body: { quizScore: 1, quizTotal: 3 } });
  assert.equal(worse.body.quizBest, 2);
  const better = await t.request('PUT', '/progress/topics/graphql', { token: alice, body: { quizScore: 3, quizTotal: 3 } });
  assert.equal(better.body.quizBest, 3);
});

test('bad progress requests are refused', async () => {
  const unknown = await t.request('PUT', '/progress/topics/not-a-topic', { token: alice, body: { studied: true } });
  assert.equal(unknown.status, 400);
  const noTotal = await t.request('PUT', '/progress/topics/rest', { token: alice, body: { quizScore: 2 } });
  assert.equal(noTotal.status, 400);
  const tooHigh = await t.request('PUT', '/progress/topics/rest', { token: alice, body: { quizScore: 5, quizTotal: 3 } });
  assert.equal(tooHigh.status, 400);
  const notBool = await t.request('PUT', '/progress/topics/rest', { token: alice, body: { studied: 'yes' } });
  assert.equal(notBool.status, 400);
});

test('the last topic opened is remembered', async () => {
  const res = await t.request('PUT', '/progress/last', { token: alice, body: { slug: 'redis' } });
  assert.equal(res.status, 200);
  const me = await t.request('GET', '/auth/me', { token: alice });
  assert.equal(me.body.lastSlug, 'redis');
});

test('notes are private to their writer', async () => {
  const saved = await t.request('PUT', '/notes/rest', { token: alice, body: { body: 'PUT replaces, PATCH changes part.' } });
  assert.equal(saved.status, 200);
  assert.equal((await t.request('GET', '/notes/rest', { token: alice })).body.body, 'PUT replaces, PATCH changes part.');
  assert.equal((await t.request('GET', '/notes/rest', { token: bob })).body.body, '');

  const cleared = await t.request('PUT', '/notes/rest', { token: alice, body: { body: '   ' } });
  assert.equal(cleared.body.updatedAt, null);
});

test('row-level security hides other people\'s rows even without a where clause', async () => {
  const rows = await t.withUser(BOB, async (db) => (await db.query('select user_id from public.topic_progress')).rows);
  assert.equal(rows.length, 0);

  const own = await t.withUser(ALICE, async (db) => (await db.query('select user_id from public.topic_progress')).rows);
  assert.ok(own.length > 0);
  assert.ok(own.every((r) => r.user_id === ALICE));

  await assert.rejects(
    t.withUser(BOB, (db) => db.query("insert into public.topic_notes (user_id, slug, body) values ($1, 'rest', 'x')", [ALICE])),
    /row-level security/,
  );
});
