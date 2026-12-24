// The flashcard schedule, as on the original site's review page. A card climbs
// a box each time it is answered well; each box waits longer before the card
// comes back. "Again" drops it to box 0 and brings it back in 10 minutes.
const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_DAYS = [0, 1, 3, 7, 16, 35, 90]; // by box
const AGAIN_MINUTES = 10;
const TOP_BOX = INTERVAL_DAYS.length - 1;
const NEW_PER_DAY = 20; // new cards a person starts per day
const MASTERED_BOX = 4; // 16 days or more between reviews

const GRADES = { again: 0, hard: 1, good: 2, easy: 3 };

// box: the card's current box, or null for a new card. grade: 0-3.
// Returns the card's next box and when it is next due.
function nextState(box, grade, now = Date.now()) {
  const from = box ?? 0;
  if (grade === GRADES.again) return { box: 0, dueAt: new Date(now + AGAIN_MINUTES * 60 * 1000) };
  if (grade === GRADES.hard) {
    const to = Math.max(1, from);
    return { box: to, dueAt: new Date(now + Math.max(1, INTERVAL_DAYS[to] / 2) * DAY_MS) };
  }
  const to = Math.min(TOP_BOX, from + (grade === GRADES.good ? 1 : 2));
  return { box: to, dueAt: new Date(now + INTERVAL_DAYS[to] * DAY_MS) };
}

// How long the card would wait after each answer, in milliseconds. Sent with
// every card so the browser can label the answer buttons without keeping its
// own copy of the schedule.
function waits(box, now = Date.now()) {
  return Object.fromEntries(Object.entries(GRADES).map(([name, grade]) => [name, nextState(box, grade, now).dueAt - now]));
}

module.exports = { nextState, waits, GRADES, NEW_PER_DAY, MASTERED_BOX };
