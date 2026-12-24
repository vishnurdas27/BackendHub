const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');
const { nextState, waits } = require('../utils/srs');

const CAROL = '33333333-3333-4333-8333-333333333333';
const DAVE = '44444444-4444-4444-8444-444444444444';
const today = new Date().toISOString().slice(0, 10);
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

let t;
let carol;
let dave;

before(async () => {
  t = await startTestServer();
  await t.createUser(CAROL, { email: 'carol@example.com' });
  await t.createUser(DAVE, { email: 'dave@example.com' });
  carol = await t.tokenFor(CAROL, { email: 'carol@example.com' });
  dave = await t.tokenFor(DAVE, { email: 'dave@example.com' });
});

after(async () => {
  await t.close();
});

const near = (actual, expected, slack = MIN) => Math.abs(actual - expected) <= slack;

test('the schedule: each answer moves the card a box and sets its wait', () => {
  const now = 0;
  assert.deepEqual(nextState(null, 0, now), { box: 0, dueAt: new Date(10 * MIN) });
  assert.deepEqual(nextState(null, 1, now), { box: 1, dueAt: new Date(DAY) });
  assert.deepEqual(nextState(null, 2, now), { box: 1, dueAt: new Date(DAY) });
  assert.deepEqual(nextState(null, 3, now), { box: 2, dueAt: new Date(3 * DAY) });
  assert.deepEqual(nextState(3, 1, now), { box: 3, dueAt: new Date(3.5 * DAY) }, 'hard keeps the box, half the wait');
  assert.deepEqual(nextState(3, 2, now), { box: 4, dueAt: new Date(16 * DAY) });
  assert.deepEqual(nextState(5, 3, now), { box: 6, dueAt: new Date(90 * DAY) }, 'the top box is 90 days');
  assert.deepEqual(nextState(6, 2, now), { box: 6, dueAt: new Date(90 * DAY) });
  assert.deepEqual(nextState(6, 0, now), { box: 0, dueAt: new Date(10 * MIN) });
  assert.deepEqual(waits(2, now), { again: 10 * MIN, hard: 1.5 * DAY, good: 7 * DAY, easy: 16 * DAY });
});

test('review needs sign-in; the cards themselves are public', async () => {
  assert.equal((await t.request('GET', '/review')).status, 401);
  assert.equal((await t.request('POST', '/review/cards/redis:c0', { body: { grade: 2 } })).status, 401);

  const cards = await t.request('GET', '/content/cards/redis');
  assert.equal(cards.status, 200);
  assert.equal(cards.body.cards.length, 10);
  assert.deepEqual(Object.keys(cards.body.cards[0]), ['id', 'front', 'back']);
  assert.equal((await t.request('GET', '/content/cards/not-a-topic')).status, 404);
});

test('an empty deck has nothing to review', async () => {
  const res = await t.request('GET', `/review?today=${today}`, { token: carol });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.cards, []);
  assert.equal(res.body.deckCards, 0);
  assert.equal(res.body.nextDueAt, null);
});

test('new cards, answers and cards coming due', async () => {
  await t.request('PUT', '/progress/topics/redis', { token: carol, body: { inDeck: true } });
  const first = await t.request('GET', `/review?today=${today}`, { token: carol });
  assert.equal(first.body.deckCards, 10);
  assert.equal(first.body.newCount, 10);
  assert.equal(first.body.dueCount, 0);
  assert.deepEqual(first.body.cards.map((c) => c.id).slice(0, 3), ['redis:c0', 'redis:c1', 'redis:c2'], 'new cards come in reading order');
  assert.ok(first.body.cards.every((c) => c.isNew && c.front && c.back && c.wait.good === DAY));

  const good = await t.request('POST', '/review/cards/redis:c0', { token: carol, body: { grade: 2, today } });
  assert.equal(good.status, 200);
  assert.equal(good.body.card.box, 1);
  assert.ok(near(new Date(good.body.card.dueAt) - Date.now(), DAY));
  assert.deepEqual(good.body.topic, { slug: 'redis', cardsSeen: 1, cardsDue: 0, cardsMastered: 0, cardsMissed: 0 });
  assert.equal(good.body.newToday, 1);

  const again = await t.request('POST', '/review/cards/redis:c1', { token: carol, body: { grade: 0, today } });
  assert.equal(again.body.card.box, 0);
  assert.equal(again.body.topic.cardsMissed, 1, 'a card answered Again counts as missed');
  assert.ok(near(new Date(again.body.card.dueAt) - Date.now(), 10 * MIN));

  const later = await t.request('GET', `/review?today=${today}`, { token: carol });
  assert.ok(!later.body.cards.some((c) => c.id === 'redis:c0' || c.id === 'redis:c1'), 'answered cards wait');
  assert.equal(later.body.newToday, 2);
  assert.equal(later.body.newCount, 8);
  assert.ok(near(new Date(later.body.nextDueAt) - Date.now(), 10 * MIN));

  // Ten minutes pass for the missed card: it comes back first, before new cards.
  await t.pool.query("update public.card_reviews set due_at = now() - interval '1 minute' where user_id = $1 and card_id = 'redis:c1'", [CAROL]);
  const due = await t.request('GET', `/review?today=${today}`, { token: carol });
  assert.equal(due.body.dueCount, 1);
  assert.equal(due.body.cards[0].id, 'redis:c1');
  assert.equal(due.body.cards[0].isNew, false);

  const missedAgain = await t.request('POST', '/review/cards/redis:c1', { token: carol, body: { grade: 0, today } });
  assert.equal(missedAgain.body.newToday, 2, 'a card seen before is not new again');
  const row = (await t.pool.query("select reviews, lapses from public.card_reviews where user_id = $1 and card_id = 'redis:c1'", [CAROL])).rows[0];
  assert.deepEqual(row, { reviews: 2, lapses: 1 });

  const progress = await t.request('GET', `/progress?today=${today}`, { token: carol });
  assert.equal(progress.body.topics.redis.cardsSeen, 2);
  assert.equal(progress.body.topics.redis.cardsDue, 0);
  assert.equal(progress.body.topics.redis.cardsMissed, 1);
  assert.equal(progress.body.topics.redis.inDeck, true);
  assert.deepEqual(progress.body.review, { newToday: 2, newPerDay: 20 });
  assert.ok(progress.body.activity[today] >= 3, 'answers count toward the streak');
});

test('leaving a topic out of the deck keeps its schedule but stops its cards', async () => {
  await t.request('PUT', '/progress/topics/redis', { token: carol, body: { inDeck: false } });
  const res = await t.request('GET', `/review?today=${today}`, { token: carol });
  assert.deepEqual(res.body.cards, []);
  const progress = await t.request('GET', `/progress?today=${today}`, { token: carol });
  assert.equal(progress.body.topics.redis.cardsSeen, 2);
});

test('at most 20 new cards a day', async () => {
  for (const slug of ['redis', 'memcached', 'caching-strategies']) {
    await t.request('PUT', `/progress/topics/${slug}`, { token: dave, body: { inDeck: true } });
  }
  const start = await t.request('GET', `/review?today=${today}`, { token: dave });
  assert.equal(start.body.deckCards, 30);
  assert.equal(start.body.newCount, 20);
  assert.equal(start.body.newWaiting, 30);

  for (const card of start.body.cards) {
    const res = await t.request('POST', `/review/cards/${encodeURIComponent(card.id)}`, { token: dave, body: { grade: 2, today } });
    assert.equal(res.status, 200, card.id);
  }
  const done = await t.request('GET', `/review?today=${today}`, { token: dave });
  assert.deepEqual(done.body.cards, []);
  assert.equal(done.body.newToday, 20);
  assert.equal(done.body.newWaiting, 10, 'the rest wait for tomorrow');
});

test('stats: answers given and the cards missed most', async () => {
  assert.equal((await t.request('GET', '/review/stats')).status, 401);

  // Carol so far: redis:c0 answered once, redis:c1 twice and missed once.
  // Add a card missed three times, one missed but mastered since, and one
  // whose topic has left the content.
  await t.pool.query(
    `insert into public.card_reviews (user_id, card_id, box, due_at, first_day, reviews, lapses, reviewed_at) values
       ($1, 'redis:c5', 2, now() + interval '3 days', current_date - 30, 4, 3, now() - interval '1 day'),
       ($1, 'redis:c6', 5, now() + interval '35 days', current_date - 30, 3, 2, now() - interval '2 days'),
       ($1, 'gone-topic:c1', 0, now(), current_date - 30, 10, 9, now())`,
    [CAROL],
  );
  const res = await t.request('GET', '/review/stats', { token: carol });
  assert.equal(res.status, 200);
  assert.equal(res.body.answered, 20);
  assert.deepEqual(res.body.hardCards.map((c) => [c.id, c.lapses]), [['redis:c5', 3], ['redis:c1', 1]],
    'most missed first; mastered and removed cards left out');
  assert.deepEqual(Object.keys(res.body.hardCards[0]), ['id', 'slug', 'front', 'lapses']);
  assert.ok(res.body.hardCards[0].front.length > 0);

  const progress = await t.request('GET', `/progress?today=${today}`, { token: carol });
  assert.equal(progress.body.topics.redis.cardsMastered, 1);
  assert.equal(progress.body.topics['gone-topic'], undefined);

  const fresh = await t.request('GET', '/review/stats', { token: dave });
  assert.deepEqual(fresh.body.hardCards, [], "someone else's misses aren't listed");
});

test('bad review requests are refused', async () => {
  const send = (id, body) => t.request('POST', `/review/cards/${id}`, { token: carol, body });
  assert.equal((await send('redis:c99', { grade: 2 })).status, 400);
  assert.equal((await send('not-a-card', { grade: 2 })).status, 400);
  assert.equal((await send('redis:c0', { grade: 4 })).status, 400);
  assert.equal((await send('redis:c0', { grade: '2' })).status, 400);
  assert.equal((await send('redis:c0', {})).status, 400);
  assert.equal((await send('redis:c0', { grade: 2, today: 'yesterday' })).status, 400);
});

test('nobody sees anyone else\'s schedule', async () => {
  const daves = await t.withUser(DAVE, async (db) => (await db.query('select user_id from public.card_reviews')).rows);
  assert.equal(daves.length, 20);
  assert.ok(daves.every((r) => r.user_id === DAVE));

  await assert.rejects(
    t.withUser(DAVE, (db) => db.query("insert into public.card_reviews (user_id, card_id, box, due_at, first_day) values ($1, 'rest:c0', 1, now(), current_date)", [CAROL])),
    /row-level security/,
  );
});
