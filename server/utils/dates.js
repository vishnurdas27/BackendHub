const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

// The person's own date ("today" where they are), sent by the browser as
// YYYY-MM-DD so a streak follows their midnight, not the server's. Anything
// missing, malformed or more than two days from the server's date falls back
// to the server's date (UTC).
function clientToday(value, now = new Date()) {
  const serverDay = isoDay(now);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return serverDay;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || isoDay(parsed) !== value) return serverDay;
  return Math.abs(parsed - new Date(`${serverDay}T00:00:00Z`)) <= 2 * DAY_MS ? value : serverDay;
}

function previousDay(day) {
  return isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() - DAY_MS));
}

// Days in a row with activity, ending today (or yesterday, so the streak
// survives until the person studies today).
function streakFrom(days, today) {
  const set = new Set(days);
  let day = set.has(today) ? today : previousDay(today);
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day = previousDay(day);
  }
  return streak;
}

module.exports = { clientToday, streakFrom, isoDay };
