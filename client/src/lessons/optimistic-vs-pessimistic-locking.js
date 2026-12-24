// Locking Lab: step-through booking race, contention model, deadlock.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Booking race ──
  // Each step: [who, sql, apply(db) → {out, tone}]
  const SCRIPTS = {
    none: [
      ['A', 'SELECT seats_left FROM flights WHERE id = 7', (d) => ({ out: `→ ${d.seats}`, mem: d.seats })],
      ['B', 'SELECT seats_left FROM flights WHERE id = 7', (d) => ({ out: `→ ${d.seats}`, mem: d.seats })],
      ['A', 'UPDATE flights SET seats_left = 0 WHERE id = 7; INSERT INTO bookings …; COMMIT', (d) => { d.seats = 0; d.book.push('Alice'); return { out: '→ 1 row, booked', tone: 'good' }; }],
      ['B', 'UPDATE flights SET seats_left = 0 WHERE id = 7; INSERT INTO bookings …; COMMIT', (d) => { d.seats = 0; d.book.push('Bob'); return { out: '→ 1 row, booked', tone: 'bad' }; }],
    ],
    opt: [
      ['A', 'SELECT seats_left, version FROM flights WHERE id = 7', (d) => ({ out: `→ ${d.seats}, v${d.ver}` })],
      ['B', 'SELECT seats_left, version FROM flights WHERE id = 7', (d) => ({ out: `→ ${d.seats}, v${d.ver}` })],
      ['A', 'UPDATE flights SET seats_left = 0, version = 8 WHERE id = 7 AND version = 7; INSERT …; COMMIT', (d) => { d.seats = 0; d.ver = 8; d.book.push('Alice'); return { out: '→ 1 row updated, booked', tone: 'good' }; }],
      ['B', 'UPDATE flights SET seats_left = 0, version = 8 WHERE id = 7 AND version = 7', () => ({ out: '→ 0 rows updated: someone changed it. ROLLBACK', tone: 'warn' })],
      ['B', 'retry: SELECT seats_left, version FROM flights WHERE id = 7', (d) => ({ out: `→ ${d.seats}, v${d.ver}: sold out`, tone: 'good' })],
    ],
    pes: [
      ['A', 'BEGIN; SELECT seats_left FROM flights WHERE id = 7 FOR UPDATE', (d) => { d.lock = 'Alice'; return { out: `→ ${d.seats}, row locked`, tone: 'good' }; }],
      ['B', 'BEGIN; SELECT seats_left FROM flights WHERE id = 7 FOR UPDATE', () => ({ out: '… waiting for Alice\'s lock', tone: 'warn' })],
      ['A', 'UPDATE flights SET seats_left = 0 WHERE id = 7; INSERT …; COMMIT', (d) => { d.seats = 0; d.book.push('Alice'); d.lock = 'Bob'; return { out: '→ booked, lock released', tone: 'good' }; }],
      ['B', '(unblocked) the SELECT returns', (d) => { d.lock = null; return { out: `→ ${d.seats}: sold out. ROLLBACK`, tone: 'good' }; }],
    ],
  };
  const mode = LSN.seg($('s-mode'), () => reset());
  let db;
  let i;
  function draw() {
    const over = db.book.length > 1;
    $('s-db').innerHTML = `<span class="cell ${db.seats ? 'on' : ''}">seats_left = ${db.seats}</span>${mode.get() === 'opt' ? `<span class="cell">version = ${db.ver}</span>` : ''}${mode.get() === 'pes' ? `<span class="cell ${db.lock ? 'warn' : ''}">row lock: ${db.lock || 'free'}</span>` : ''}<span class="cell ${over ? 'bad' : db.book.length ? 'good' : ''}">bookings: ${db.book.join(', ') || 'none'}</span>`;
  }
  function reset() {
    db = { seats: 1, ver: 7, book: [], lock: null };
    i = 0;
    $('s-t1').innerHTML = '';
    $('s-t2').innerHTML = '';
    $('s-res').hidden = true;
    $('s-step').disabled = false;
    draw();
  }
  function step() {
    const script = SCRIPTS[mode.get()];
    if (i >= script.length) return false;
    const [who, sql, fx] = script[i++];
    const r = fx(db);
    const box = $(who === 'A' ? 's-t1' : 's-t2');
    const other = $(who === 'A' ? 's-t2' : 's-t1');
    box.insertAdjacentHTML('beforeend', `<div class="brow"><span class="tag ${r.tone || ''}">${i}</span><span><code style="font-size:12px">${LSN.esc(sql)}</code><br><small>${LSN.esc(r.out)}</small></span></div>`);
    other.insertAdjacentHTML('beforeend', '<div class="brow" style="opacity:.25"><span class="tag">·</span><span><small>…</small></span></div>');
    draw();
    if (i >= script.length) {
      $('s-step').disabled = true;
      const m = mode.get();
      $('s-res').hidden = false;
      $('s-res').className = `verdict ${db.book.length > 1 ? 'bad' : 'good'}`;
      $('s-res').innerHTML = m === 'none'
        ? '<b>Overbooked: two bookings for one seat.</b> Both read 1, both wrote 0. Bob\'s write was based on a value that was already out of date: the classic lost update.'
        : m === 'opt' ? '<b>One booking.</b> Bob\'s update matched no row because the version had moved on, so his app knew to re-read and found the flight full. Nobody waited, and Bob only lost one round trip.'
          : '<b>One booking.</b> Bob\'s SELECT … FOR UPDATE blocked until Alice committed, then saw the new value. Correct, but Bob waited the whole time Alice held the lock.';
    }
    return true;
  }
  $('s-step').addEventListener('click', step);
  $('s-reset').addEventListener('click', reset);
  const playAll = LSN.scenario(async (s) => { reset(); while (step()) await s.wait(600); });
  $('s-all').addEventListener('click', () => playAll());
  reset();

  // ── Contention model ──
  const users = LSN.range('c-users', (v) => v, () => model());
  const rows = LSN.range('c-rows', (v) => v, () => model());
  function model() {
    const u = users.get();
    const r = rows.get();
    const T = 0.05; // seconds per transaction
    // chance another active user hits the same row during my transaction
    const p = Math.min(0.97, 1 - (1 - 1 / r) ** (u - 1));
    const attempts = 1 / (1 - p);
    const optRate = u / (T * attempts);
    const busyRows = Math.min(u, r);
    const pesRate = busyRows / (T * 1.15);
    const waitMs = Math.max(0, (u / busyRows - 1) / 2) * T * 1000;
    LSN.bars($('c-bars'), [
      { label: 'Optimistic: commits/s', value: optRate, color: 'var(--good)', note: `${((attempts - 1) * 100).toFixed(0)}% extra attempts` },
      { label: 'Optimistic: wasted retries/s', value: optRate * (attempts - 1), color: 'var(--bad)', note: `conflict chance ${(p * 100).toFixed(0)}%` },
      { label: 'Pessimistic: commits/s', value: pesRate, color: 'var(--sc, var(--accent))', note: `avg wait ${waitMs.toFixed(0)} ms` },
    ], { max: Math.max(optRate, pesRate, optRate * (attempts - 1)) * 1.1, fmt: (v) => LSN.fmt(v, 0) });
    const optWins = optRate > pesRate;
    $('c-res').className = `verdict ${p > 0.5 ? 'warn' : 'good'}`;
    $('c-res').innerHTML = optWins
      ? `<b>Optimistic wins here.</b> Conflicts are ${p < 0.1 ? 'rare' : 'occasional'} (${(p * 100).toFixed(0)}%), so skipping locks pays off. Typical of user profiles, settings and most CRUD.`
      : `<b>Pessimistic wins here.</b> With ${u} users fighting over ${r} row${r > 1 ? 's' : ''}, optimistic attempts mostly fail and retry. Lock the hot row and queue instead: think seat maps, inventory counters, account balances.`;
  }
  model();

  // ── Deadlock ──
  const f = LSN.flow($('d-flow'), {
    h: 230,
    nodes: [['t1', 'Transfer 1 (A→B)', 100, 50, 'worker', 150], ['t2', 'Transfer 2 (B→A)', 100, 185, 'worker', 150], ['a', 'Account A', 440, 50, 'db', 120], ['b', 'Account B', 440, 185, 'db', 120]],
  });
  const run = LSN.scenario(async (s) => {
    f.reset();
    $('d-res').hidden = true;
    const ordered = $('d-order').checked;
    await Promise.all([s.send(f, 't1', 'a', 'lock A', 'a'), s.send(f, 't2', ordered ? 'a' : 'b', `lock ${ordered ? 'A' : 'B'}`, ordered ? 'w' : 'a')]);
    f.status('a', 'locked by T1');
    if (ordered) {
      f.status('t2', 'waits for A');
      await s.send(f, 't1', 'b', 'lock B', 'a');
      f.status('b', 'locked by T1');
      f.status('t1', 'debit A, credit B, COMMIT');
      await s.wait(600);
      f.status('a', 'free');
      f.status('b', 'free');
      f.status('t1', 'done');
      await s.send(f, 't2', 'a', 'lock A', 'g');
      await s.send(f, 't2', 'b', 'lock B', 'g');
      f.status('t2', 'debit B, credit A, COMMIT');
      $('d-res').hidden = false;
      $('d-res').className = 'verdict good';
      $('d-res').innerHTML = '<b>No deadlock.</b> Both transfers lock A first, so the second simply waits for the first to finish. A cycle of waits is impossible when everyone takes locks in the same global order.';
      return;
    }
    f.status('b', 'locked by T2');
    await Promise.all([s.send(f, 't1', 'b', 'lock B', 'w'), s.send(f, 't2', 'a', 'lock A', 'w')]);
    f.status('t1', 'waits for B (held by T2)');
    f.status('t2', 'waits for A (held by T1)');
    f.state('t1', 'on');
    f.state('t2', 'on');
    await s.wait(1100);
    f.status('t2', 'ERROR: deadlock detected, rolled back');
    f.state('t2', 'down');
    f.status('b', 'free');
    await s.send(f, 't1', 'b', 'lock B', 'g');
    f.status('t1', 'COMMIT');
    f.state('t1', '');
    $('d-res').hidden = false;
    $('d-res').className = 'verdict bad';
    $('d-res').innerHTML = '<b>Deadlock.</b> Each transaction holds the lock the other needs. The database detects the cycle and aborts one of them; your code must catch that error and retry. Locking rows in a consistent order prevents it.';
  });
  $('d-go').addEventListener('click', () => run());

  LSN.quiz($('quiz'), [
    { q: 'How does optimistic locking detect a conflict?', opts: ['The UPDATE includes WHERE version = <the version I read>, and affects 0 rows if it changed', 'It locks the row on read', 'The database blocks the second writer', 'It compares timestamps on the client'], why: 'A version (or timestamp) column makes a stale write match nothing.' },
    { q: 'When is pessimistic locking the better choice?', opts: ['When many transactions compete for the same few rows', 'When conflicts are rare', 'For read-only queries', 'When transactions take hours'], why: 'Under heavy contention, optimistic retries waste more work than waiting does.' },
    { q: 'Two transactions each hold a lock the other needs. What happens?', opts: ['The database detects a deadlock and aborts one', 'Both wait forever, always', 'Both commit', 'The database merges them'], why: 'Postgres and MySQL detect wait cycles and roll one transaction back.' },
    { q: 'What prevents deadlocks between transfers?', opts: ['Acquiring locks in a consistent order, such as by account id', 'Shorter account numbers', 'Using optimistic reads only', 'More database replicas'], why: 'With a global order, a cycle of waits cannot form.' },
  ]);
}
