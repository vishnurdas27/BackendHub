// Transactions Lab: isolation anomalies step by step, and two-phase commit.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const LV = { ru: 'Read uncommitted', rc: 'Read committed', rr: 'Repeatable read', ser: 'Serializable' };
  const low = (l) => l === 'ru' || l === 'rc';
  // step: [tx, sql, (level) => [output, tone]]
  const SC = {
    dirty: {
      name: 'Dirty read',
      steps: [
        [1, 'BEGIN; UPDATE accounts SET balance = 0 WHERE id = 1;', () => ['1 row updated (not committed)', '']],
        [2, 'SELECT balance FROM accounts WHERE id = 1;', (l) => (l === 'ru' ? ['→ 0   (read a value that was never committed)', 'bad'] : ['→ 100', 'good'])],
        [1, 'ROLLBACK;', () => ['the 0 never existed', '']],
      ],
      bad: (l) => l === 'ru',
      why: (l) => (l === 'ru' ? 'Transaction 2 acted on a balance of 0 that was rolled back. (PostgreSQL never allows this: it treats READ UNCOMMITTED as READ COMMITTED; SQL Server and MySQL do allow it.)' : 'Only committed data is visible, so the uncommitted 0 was never seen.'),
    },
    nonrep: {
      name: 'Non-repeatable read',
      steps: [
        [1, 'BEGIN; SELECT balance FROM accounts WHERE id = 1;', () => ['→ 100', '']],
        [2, 'UPDATE accounts SET balance = 50 WHERE id = 1; COMMIT;', () => ['committed', '']],
        [1, 'SELECT balance FROM accounts WHERE id = 1;', (l) => (low(l) ? ['→ 50   (changed inside my transaction)', 'bad'] : ['→ 100   (same snapshot as before)', 'good'])],
      ],
      bad: low,
      why: (l) => (low(l) ? 'Each statement sees the latest committed data, so the same query gave two answers. A report that reads a balance twice can disagree with itself.' : 'The whole transaction reads from one snapshot taken at its first query.'),
    },
    phantom: {
      name: 'Phantom',
      steps: [
        [1, 'BEGIN; SELECT count(*) FROM doctors WHERE on_call;', () => ['→ 2', '']],
        [2, "INSERT INTO doctors (name, on_call) VALUES ('Eve', true); COMMIT;", () => ['committed', '']],
        [1, 'SELECT count(*) FROM doctors WHERE on_call;', (l) => (low(l) ? ['→ 3   (a new row appeared)', 'bad'] : ['→ 2', 'good'])],
      ],
      bad: low,
      why: (l) => (low(l) ? 'A row matching the condition appeared between two identical queries.' : l === 'ser' ? 'SERIALIZABLE rules out phantoms by definition: the result must match some one-at-a-time order.' : 'The SQL standard still allows phantoms at REPEATABLE READ, but PostgreSQL and MySQL (for plain SELECTs) read from a snapshot, so the new row stays invisible.'),
    },
    lost: {
      name: 'Lost update',
      steps: [
        [1, 'BEGIN; SELECT stock FROM items WHERE id = 7;', () => ['→ 10', '']],
        [2, 'BEGIN; SELECT stock FROM items WHERE id = 7;', () => ['→ 10', '']],
        [1, 'UPDATE items SET stock = 9 WHERE id = 7; COMMIT;', () => ['committed: stock = 9', 'good']],
        [2, 'UPDATE items SET stock = 9 WHERE id = 7; COMMIT;', (l) => (low(l) ? ['committed: stock = 9   (two sales, one decrement)', 'bad'] : ['ERROR: could not serialize access due to concurrent update', 'warn'])],
      ],
      bad: low,
      why: (l) => (low(l) ? 'Both read 10 and wrote 9: one sale vanished. Fix with an atomic UPDATE … SET stock = stock - 1, or SELECT … FOR UPDATE.' : 'PostgreSQL notices the row changed after transaction 2\'s snapshot and aborts it; the app retries and reads 9. (MySQL\'s REPEATABLE READ does <i>not</i> catch this.)'),
    },
    skew: {
      name: 'Write skew',
      steps: [
        [1, 'BEGIN; SELECT count(*) FROM doctors WHERE on_call;', () => ['→ 2, so Alice may go home', '']],
        [2, 'BEGIN; SELECT count(*) FROM doctors WHERE on_call;', () => ['→ 2, so Bob may go home', '']],
        [1, "UPDATE doctors SET on_call = false WHERE name = 'Alice'; COMMIT;", () => ['committed', 'good']],
        [2, "UPDATE doctors SET on_call = false WHERE name = 'Bob'; COMMIT;", (l) => (l === 'ser' ? ['ERROR: could not serialize access due to read/write dependencies', 'warn'] : ['committed   (nobody is on call now)', 'bad'])],
      ],
      bad: (l) => l !== 'ser',
      why: (l) => (l === 'ser' ? 'SERIALIZABLE tracks what each transaction read. Running them one after the other would have let only one doctor leave, so it aborts transaction 2.' : 'Each transaction checked the rule on its own snapshot and updated a different row, so no write conflicted, yet together they broke the rule. Only SERIALIZABLE (or an explicit lock) prevents this.'),
    },
  };
  const sc = LSN.seg($('i-sc'), () => reset());
  const lvl = LSN.seg($('i-lvl'), () => reset());
  let i = 0;
  function table() {
    const cur = sc.get();
    $('i-tbl').innerHTML = `<tr><th>Anomaly</th>${Object.entries(LV).map(([k, v]) => `<th${k === lvl.get() ? ' style="color:var(--ink)"' : ''}>${v}</th>`).join('')}</tr>${Object.entries(SC).map(([k, s]) => `<tr${k === cur ? ' style="font-weight:700"' : ''}><td>${s.name}</td>${Object.keys(LV).map((l) => `<td><span class="tag ${s.bad(l) ? 'bad' : 'good'}"${k === cur && l === lvl.get() ? ' style="outline:2px solid var(--ink)"' : ''}>${s.bad(l) ? 'happens' : 'prevented'}</span></td>`).join('')}</tr>`).join('')}`;
  }
  function reset() {
    i = 0;
    $('i-t1').innerHTML = '';
    $('i-t2').innerHTML = '';
    $('i-res').hidden = true;
    $('i-step').disabled = false;
    table();
  }
  function step() {
    const s = SC[sc.get()];
    if (i >= s.steps.length) return false;
    const [tx, sql, fx] = s.steps[i++];
    const [out, tone] = fx(lvl.get());
    $(tx === 1 ? 'i-t1' : 'i-t2').insertAdjacentHTML('beforeend', `<div class="brow" style="animation:lg-in .3s both"><span class="tag ${tone}">${i}</span><span><code style="font-size:12px">${LSN.esc(sql)}</code><br><small>${LSN.esc(out)}</small></span></div>`);
    $(tx === 1 ? 'i-t2' : 'i-t1').insertAdjacentHTML('beforeend', '<div class="brow" style="opacity:.25"><span class="tag">·</span><span><small>…</small></span></div>');
    if (i >= s.steps.length) {
      $('i-step').disabled = true;
      const bad = s.bad(lvl.get());
      $('i-res').hidden = false;
      $('i-res').className = `verdict ${bad ? 'bad' : 'good'}`;
      $('i-res').innerHTML = `<b>${s.name} ${bad ? 'happened' : 'prevented'} at ${LV[lvl.get()]}.</b> ${s.why(lvl.get())}`;
    }
    return true;
  }
  $('i-step').addEventListener('click', step);
  $('i-reset').addEventListener('click', reset);
  const play = LSN.scenario(async (s) => { reset(); while (step()) await s.wait(650); });
  $('i-all').addEventListener('click', () => play());
  reset();

  // ── Two-phase commit ──
  const c2 = LSN.seg($('c-sc'), () => { f.reset(); $('c-res').hidden = true; });
  const f = LSN.flow($('c-flow'), {
    h: 230,
    nodes: [['co', 'Coordinator', 110, 115, 'server', 120], ['a', 'Orders DB', 440, 50, 'db', 120], ['b', 'Payments DB', 440, 180, 'db', 120]],
  });
  const run = LSN.scenario(async (s) => {
    f.reset();
    $('c-res').hidden = true;
    const m = c2.get();
    f.status('co', 'phase 1: prepare');
    await Promise.all([s.send(f, 'co', 'a', 'PREPARE'), s.send(f, 'co', 'b', 'PREPARE')]);
    f.status('a', 'writes to disk, holds locks');
    f.status('b', m === 'no' ? 'card declined' : 'writes to disk, holds locks');
    if (m === 'no') f.state('b', 'down');
    await Promise.all([s.send(f, 'a', 'co', 'YES', 'g'), s.send(f, 'b', 'co', m === 'no' ? 'NO' : 'YES', m === 'no' ? 'b' : 'g')]);
    if (m === 'crash') {
      f.state('co', 'down');
      f.status('co', 'crashed before deciding');
      f.status('a', 'in doubt: locks held');
      f.status('b', 'in doubt: locks held');
      f.state('a', 'on');
      f.state('b', 'on');
      await s.wait(1600);
      f.state('co', '');
      f.status('co', 'restarts, reads its log');
      await Promise.all([s.send(f, 'co', 'a', 'COMMIT (from log)', 'g'), s.send(f, 'co', 'b', 'COMMIT (from log)', 'g')]);
      f.state('a', '');
      f.state('b', '');
      f.status('a', 'committed');
      f.status('b', 'committed');
    } else {
      const ok = m === 'ok';
      f.status('co', `phase 2: ${ok ? 'COMMIT' : 'ABORT'}`);
      await Promise.all([s.send(f, 'co', 'a', ok ? 'COMMIT' : 'ROLLBACK', ok ? 'g' : 'b'), s.send(f, 'co', 'b', ok ? 'COMMIT' : 'ROLLBACK', ok ? 'g' : 'b')]);
      f.status('a', ok ? 'committed' : 'rolled back');
      f.status('b', ok ? 'committed' : 'rolled back');
    }
    $('c-res').hidden = false;
    $('c-res').className = `verdict ${m === 'crash' ? 'warn' : 'good'}`;
    $('c-res').innerHTML = m === 'ok' ? '<b>Both committed.</b> A YES vote is a promise: once prepared, a participant must be able to commit even after its own crash, which is why it writes everything to disk first.'
      : m === 'no' ? '<b>One NO aborts everything.</b> The Orders database rolls back its prepared work, so there is no order without a payment.'
        : '<b>2PC is a blocking protocol.</b> Having voted YES, neither database may decide on its own, so they sit "in doubt", holding row locks, until the coordinator comes back. That is why many systems prefer sagas: local transactions with compensating actions.';
  });
  $('c-go').addEventListener('click', () => run());

  LSN.quiz($('quiz'), [
    { q: 'Which isolation level prevents write skew?', opts: ['Serializable', 'Repeatable read', 'Read committed', 'Read uncommitted'], why: 'Only serializability checks that the combined result matches some serial order.' },
    { q: 'Two transactions read stock = 10 and both write 9. What is this called?', opts: ['A lost update', 'A dirty read', 'A phantom', 'A deadlock'], why: 'One decrement overwrote the other.' },
    { q: 'What does the "A" in ACID guarantee?', opts: ['All of a transaction\'s changes happen, or none do', 'Transactions run one at a time', 'Data is always available', 'Changes survive a crash'], why: 'Atomicity. Durability is the D.' },
    { q: 'What is the main weakness of two-phase commit?', opts: ['If the coordinator fails after prepare, participants are stuck holding locks', 'It cannot roll back', 'It needs three databases', 'It only works on one machine'], why: 'Prepared participants cannot decide alone.' },
  ]);
}
