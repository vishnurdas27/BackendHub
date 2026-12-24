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
  assert.deepEqual(t.migrated.applied, ['001_core', '002_card_reviews', '003_usage', '004_interview', '005_practice', '006_lab']);
  const { migrate } = require('../lib/migrate');
  const client = await t.pool.connect();
  try {
    const again = await migrate(client);
    assert.deepEqual(again, { applied: [], alreadyApplied: ['001_core', '002_card_reviews', '003_usage', '004_interview', '005_practice', '006_lab'] });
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

test('every lesson can be opened, and every topic has one', async () => {
  const hub = await t.request('GET', '/content/hub');
  const all = hub.body.allLessons;
  assert.equal(hub.body.lessons.length, 8);
  for (const { href } of hub.body.lessons) assert.ok(all.some((l) => l.href === href), `featured ${href} is listed`);
  assert.equal(new Set(all.map((l) => l.name)).size, all.length);
  for (const { name, href, topic, section } of all) {
    assert.equal(href, `/lessons/${name}`);
    const lesson = await t.request('GET', `/content/lessons/${name}`);
    assert.equal(lesson.status, 200, name);
    assert.equal(lesson.body.name, name);
    assert.equal(lesson.body.topic, topic, name);
    assert.equal(lesson.body.section, section, name);
    assert.ok(['lab', 'notebook'].includes(lesson.body.kind), name);
    assert.ok(hub.body.topics.some((tp) => tp.slug === topic), `${name}: topic ${topic}`);
    assert.ok(lesson.body.html.length > 1000, name);
    assert.doesNotMatch(lesson.body.html, /<script/i, name);
  }
  // A lesson can cover two topics (TCP & HTTP), so check the topics' own links.
  for (const { slug, hasLesson } of hub.body.topics) {
    assert.ok(hasLesson, `${slug} has a lesson`);
    const topic = await t.request('GET', `/content/topics/${slug}`);
    assert.ok(all.some((l) => l.href === topic.body.lesson?.href), `${slug}: banner points at a real lesson`);
  }
  assert.equal((await t.request('GET', '/content/lessons/not-a-lesson')).status, 404);
  assert.equal((await t.request('GET', '/content/lessons/..%2Fhub')).status, 404);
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

test('requests run as the user, and the role ends with the request', async () => {
  const inside = await t.withUser(ALICE, async (db) => (await db.query('select current_user as role, auth.uid() as uid')).rows[0]);
  assert.deepEqual(inside, { role: 'authenticated', uid: ALICE });

  // The test pool has one connection, so these reuse the connection above.
  const after = (await t.pool.query('select current_user as role, auth.uid() as uid')).rows[0];
  assert.notEqual(after.role, 'authenticated');
  assert.equal(after.uid, null);

  await assert.rejects(t.withUser(ALICE, (db) => db.query('select no_such_column from public.profiles')));
  const afterError = (await t.pool.query('select current_user as role')).rows[0];
  assert.notEqual(afterError.role, 'authenticated');

  await assert.rejects(t.withUser("x'; drop table public.profiles; --", async () => {}), /uuid/);
});

test('deleting an account removes it and everything saved to it, and nothing else', async () => {
  const CAROL = '33333333-3333-4333-8333-333333333333';
  await t.createUser(CAROL, { email: 'carol@example.com', name: 'Carol' });
  const carol = await t.tokenFor(CAROL, { email: 'carol@example.com' });
  assert.equal((await t.request('PUT', '/progress/topics/rest', { token: carol, body: { studied: true, today } })).status, 200);
  assert.equal((await t.request('PUT', '/notes/rest', { token: carol, body: { body: 'mine' } })).status, 200);

  assert.equal((await t.request('DELETE', '/auth/me')).status, 401);
  assert.equal((await t.request('DELETE', '/auth/me', { token: carol })).status, 204);

  const left = (await t.pool.query(
    `select (select count(*)::int from auth.users where id = $1) as users,
            (select count(*)::int from public.profiles where id = $1) as profiles,
            (select count(*)::int from public.topic_progress where user_id = $1) as progress,
            (select count(*)::int from public.topic_notes where user_id = $1) as notes,
            (select count(*)::int from public.study_days where user_id = $1) as days`,
    [CAROL],
  )).rows[0];
  assert.deepEqual(left, { users: 0, profiles: 0, progress: 0, notes: 0, days: 0 });

  const others = (await t.pool.query('select count(*)::int as n from auth.users where id = any($1)', [[ALICE, BOB]])).rows[0];
  assert.equal(others.n, 2);
});

