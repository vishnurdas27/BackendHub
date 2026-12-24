const { withUser } = require('../lib/db');
const { cardsById, getCard } = require('./content.service');
const { nextState, waits, GRADES, NEW_PER_DAY, MASTERED_BOX } = require('../utils/srs');

// How many of the person's cards the dashboard lists as missed most.
const HARD_CARDS = 6;

// Per topic, from the person's card_reviews rows: cards seen, due now,
// mastered, and missed (last answered Again). Rows for cards no longer in the
// content are left out.
function cardCounts(rows, now = new Date()) {
  const bySlug = {};
  for (const row of rows) {
    const card = getCard(row.card_id);
    if (!card) continue;
    const counts = bySlug[card.slug] || (bySlug[card.slug] = { cardsSeen: 0, cardsDue: 0, cardsMastered: 0, cardsMissed: 0 });
    counts.cardsSeen++;
    if (new Date(row.due_at) <= now) counts.cardsDue++;
    if (row.box >= MASTERED_BOX) counts.cardsMastered++;
    if (row.box === 0) counts.cardsMissed++;
  }
  return bySlug;
}

// A card as the review page shows it, with how long it would wait after each
// answer (box is null for a card never reviewed).
function cardView(card, box, now) {
  return { id: card.id, slug: card.slug, front: card.front, back: card.back, isNew: box === null, wait: waits(box, now) };
}

// Today's review: the cards in the person's deck that are due (longest
// overdue first), then new ones in reading order, up to the day's limit of
// new cards. Also the numbers the page shows around it. One query.
async function getSession(userId, today) {
  const now = new Date();
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select
         (select coalesce(json_agg(slug), '[]') from public.topic_progress where user_id = $1 and in_deck) as deck,
         (select coalesce(json_agg(r), '[]') from (
            select card_id, box, due_at from public.card_reviews where user_id = $1) r) as reviews,
         (select count(*)::int from public.card_reviews where user_id = $1 and first_day = $2::date) as new_today`,
      [userId, today],
    );
    const { deck, reviews, new_today: newToday } = rows[0];
    const inDeck = new Set(deck);
    const reviewed = new Map(reviews.map((r) => [r.card_id, r]));

    const due = [];
    const fresh = [];
    let deckCards = 0;
    let mastered = 0;
    let nextDueAt = null;
    for (const card of cardsById().values()) {
      if (!inDeck.has(card.slug)) continue;
      deckCards++;
      const row = reviewed.get(card.id);
      if (!row) {
        fresh.push(card);
        continue;
      }
      if (row.box >= MASTERED_BOX) mastered++;
      const dueAt = new Date(row.due_at);
      if (dueAt <= now) due.push({ card, box: row.box, dueAt });
      else if (!nextDueAt || dueAt < nextDueAt) nextDueAt = dueAt;
    }
    due.sort((a, b) => a.dueAt - b.dueAt);

    const newLeft = Math.max(0, NEW_PER_DAY - newToday);
    const newCards = fresh.slice(0, newLeft);
    return {
      cards: [
        ...due.map((d) => cardView(d.card, d.box, now.getTime())),
        ...newCards.map((card) => cardView(card, null, now.getTime())),
      ],
      dueCount: due.length,
      newCount: newCards.length,
      newWaiting: fresh.length,
      newToday,
      newPerDay: NEW_PER_DAY,
      deckCards,
      mastered,
      nextDueAt,
    };
  });
}

// Records an answer (grade 0-3: again, hard, good, easy) and schedules the
// card. Counts as study activity for the streak. Returns the card's new
// state, its topic's counts and today's new-card count, so the browser can
// update its badges without loading everything again.
async function gradeCard(userId, cardId, grade, today) {
  const card = getCard(cardId);
  const now = Date.now();
  return withUser(userId, async (db) => {
    const { rows: before } = await db.query(
      'select box from public.card_reviews where user_id = $1 and card_id = $2 for update',
      [userId, cardId],
    );
    const box = before[0]?.box ?? null;
    const next = nextState(box, grade, now);
    const lapse = box !== null && grade === GRADES.again ? 1 : 0;

    await db.query(
      `with activity as (
         insert into public.study_days (user_id, day) values ($1, $5::date)
         on conflict (user_id, day) do update set actions = public.study_days.actions + 1
       ), usage as (
         insert into public.daily_usage (user_id, day, answers) values ($1, $5::date, 1)
         on conflict (user_id, day) do update set answers = public.daily_usage.answers + 1
       )
       insert into public.card_reviews (user_id, card_id, box, due_at, first_day)
       values ($1, $2, $3, $4, $5::date)
       on conflict (user_id, card_id) do update set
         box         = excluded.box,
         due_at      = excluded.due_at,
         reviews     = public.card_reviews.reviews + 1,
         lapses      = public.card_reviews.lapses + $6::int,
         reviewed_at = now()`,
      [userId, cardId, next.box, next.dueAt, today, lapse],
    );

    // Slugs hold only a-z, 0-9 and "-", so the pattern matches just this topic.
    const { rows } = await db.query(
      `select
         (select coalesce(json_agg(r), '[]') from (
            select card_id, box, due_at from public.card_reviews where user_id = $1 and card_id like $2) r) as topic_rows,
         (select count(*)::int from public.card_reviews where user_id = $1 and first_day = $3::date) as new_today`,
      [userId, `${card.slug}:%`, today],
    );
    const counts = cardCounts(rows[0].topic_rows, new Date(now))[card.slug];
    return {
      card: { id: cardId, box: next.box, dueAt: next.dueAt, wait: waits(next.box, now) },
      topic: { slug: card.slug, ...counts },
      newToday: rows[0].new_today,
    };
  });
}

// For the dashboard: how many answers the person has given in all, and the
// cards they miss most (missed at least once and not mastered since), with
// their questions. Most missed first, then the most recently answered.
async function getStats(userId) {
  return withUser(userId, async (db) => {
    const { rows } = await db.query(
      `select
         (select coalesce(sum(reviews), 0)::int from public.card_reviews where user_id = $1) as answered,
         (select coalesce(json_agg(r order by r.lapses desc, r.reviewed_at desc), '[]') from (
            select card_id, lapses, reviewed_at from public.card_reviews
            where user_id = $1 and lapses > 0 and box < $2
            order by lapses desc, reviewed_at desc
            limit $3) r) as missed`,
      // A few spare rows, in case some cards have left the content.
      [userId, MASTERED_BOX, HARD_CARDS * 3],
    );
    const hardCards = rows[0].missed
      .map((row) => ({ card: getCard(row.card_id), lapses: row.lapses }))
      .filter((h) => h.card)
      .slice(0, HARD_CARDS)
      .map(({ card, lapses }) => ({ id: card.id, slug: card.slug, front: card.front, lapses }));
    return { answered: rows[0].answered, hardCards };
  });
}

module.exports = { getSession, gradeCard, getStats, cardCounts };
