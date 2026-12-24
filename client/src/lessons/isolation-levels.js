// isolation-levels lab lesson: simulators and quiz.
// Ported from prototype/site/isolation-levels-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
export default function mount(lessonRoot, LSN) {
var L = LSN, $ = L.$;
var LV = ['RU', 'RC', 'RR', 'SER'];
// res: [text, cls] or {RU:[..], RC:[..], ...}; db: string or per-level object (state after this step)
function all(t, c){ return { RU: [t, c], RC: [t, c], RR: [t, c], SER: [t, c] }; }
function split(lo, hi, from){ var o = {}; LV.forEach(function(l, i){ o[l] = i < from ? lo : hi; }); return o; }
var SC = [
 { id: 'dirty', name: 'Dirty read', story: 'Account 1 has ₹100. T1 starts a ₹50 withdrawal but then fails and rolls back. Meanwhile T2 reads the balance.',
   db0: 'balance = 100',
   steps: [
    { t: 1, sql: 'BEGIN;' },
    { t: 1, sql: 'UPDATE accounts SET balance = balance - 50 WHERE id = 1;', res: all('1 row changed, not committed yet', ''), db: 'balance = 100 (T1 holds an uncommitted 50)' },
    { t: 2, sql: 'BEGIN;' },
    { t: 2, sql: 'SELECT balance FROM accounts WHERE id = 1;', res: { RU: ['→ 50. Dirty read: T1 has not committed!', 'bad'], RC: ['→ 100, the last committed value', 'good'], RR: ['→ 100, the last committed value', 'good'], SER: ['→ 100, the last committed value', 'good'] } },
    { t: 1, sql: 'ROLLBACK;', res: all('Undone. The 50 never officially existed.', ''), db: 'balance = 100' },
    { t: 2, sql: 'COMMIT;', res: split(['T2 already acted on 50, a value that never existed', 'bad'], ['Done. T2 only ever saw real data.', 'good'], 1) }
   ],
   v: split(['bad', 'T2 made a decision from data that was rolled back. PostgreSQL never allows this: its READ UNCOMMITTED behaves like READ COMMITTED. MySQL and SQL Server do allow dirty reads at this level.'], ['good', 'Uncommitted changes are invisible to other transactions. Every level from Read committed up prevents dirty reads.'], 1) },
 { id: 'nrr', name: 'Non-repeatable read', story: 'T1 builds an invoice and reads the product price twice. Between the two reads, an admin (T2) changes the price and commits.',
   db0: 'price = 100',
   steps: [
    { t: 1, sql: 'BEGIN;' },
    { t: 1, sql: 'SELECT price FROM products WHERE id = 7;', res: all('→ 100', '') },
    { t: 2, sql: 'UPDATE products SET price = 120 WHERE id = 7;  -- auto-commits', res: all('Committed', ''), db: 'price = 120' },
    { t: 1, sql: 'SELECT price FROM products WHERE id = 7;', res: split(['→ 120. Same query, different answer!', 'bad'], ['→ 100. Still reading the snapshot taken at the first query', 'good'], 2) },
    { t: 1, sql: 'COMMIT;' }
   ],
   v: split(['bad', 'Inside one transaction the price changed under T1. Line items use 100 and the total uses 120, so the invoice does not add up.'], ['good', 'The transaction sees one frozen snapshot. T1 does not see the new price until its next transaction.'], 2) },
 { id: 'phantom', name: 'Phantom', story: 'T1 counts pending orders, then lists them for a report. Meanwhile a customer (T2) places a new order.',
   db0: '3 pending orders',
   steps: [
    { t: 1, sql: 'BEGIN;' },
    { t: 1, sql: "SELECT count(*) FROM orders WHERE status = 'pending';", res: all('→ 3', '') },
    { t: 2, sql: "INSERT INTO orders (status) VALUES ('pending');  -- auto-commits", res: all('Committed', ''), db: '4 pending orders' },
    { t: 1, sql: "SELECT id FROM orders WHERE status = 'pending';", res: split(['→ 4 rows. A phantom row appeared!', 'bad'], ['→ 3 rows, matching the count', 'good'], 2) },
    { t: 1, sql: 'COMMIT;' }
   ],
   v: split(['bad', 'A new row matched the WHERE clause halfway through. The report says "3 pending" above a list of 4.'], ['good', 'The snapshot hides rows inserted after it was taken. (The SQL standard allows phantoms at Repeatable read; PostgreSQL prevents them.)'], 2) },
 { id: 'lost', name: 'Lost update', story: 'Stock is 10. Two customers buy the same item at the same moment. The API reads the stock, subtracts 1 in JavaScript, and writes it back.',
   db0: 'stock = 10',
   steps: [
    { t: 1, sql: 'BEGIN;' }, { t: 2, sql: 'BEGIN;' },
    { t: 1, sql: 'SELECT stock FROM items WHERE id = 1;', res: all('→ 10', '') },
    { t: 2, sql: 'SELECT stock FROM items WHERE id = 1;', res: all('→ 10', '') },
    { t: 1, sql: 'UPDATE items SET stock = 9 WHERE id = 1;  -- 10 - 1 in JS', res: all('1 row changed (T1 now holds the row lock)', '') },
    { t: 2, sql: 'UPDATE items SET stock = 9 WHERE id = 1;  -- 10 - 1 in JS', res: all('…waiting for T1 to finish (row is locked)', 'warn') },
    { t: 1, sql: 'COMMIT;', res: all('Committed', ''), db: 'stock = 9' },
    { t: 2, sql: '(T2’s UPDATE wakes up)', res: split(['UPDATE 1: stock = 9. It overwrote T1’s change.', 'bad'], ['ERROR 40001: could not serialize access due to concurrent update', 'good'], 2) },
    { t: 2, sql: 'COMMIT;', res: split(['Committed', 'bad'], ['Transaction was aborted. The app retries: reads 9, writes 8.', 'good'], 2), db: split('stock = 9 (should be 8!)', 'stock = 8 after the retry', 2) }
   ],
   v: split(['bad', 'Two items sold, but stock only dropped by one. The fix at Read committed: UPDATE items SET stock = stock - 1 (one atomic statement) or SELECT ... FOR UPDATE.'], ['good', 'PostgreSQL notices that T2 is about to overwrite a row changed after its snapshot and aborts it. Your code must catch 40001 and retry.'], 2) },
 { id: 'skew', name: 'Write skew', story: 'Alice and Bob are the two doctors on call. The rule: at least one must stay on call. Both ask to go off call at the same moment. Each request checks the rule first.',
   db0: 'on call: Alice, Bob',
   steps: [
    { t: 1, sql: 'BEGIN;' }, { t: 2, sql: 'BEGIN;' },
    { t: 1, sql: 'SELECT count(*) FROM doctors WHERE on_call;', res: all('→ 2, so Alice may leave', '') },
    { t: 2, sql: 'SELECT count(*) FROM doctors WHERE on_call;', res: all('→ 2, so Bob may leave', '') },
    { t: 1, sql: "UPDATE doctors SET on_call = false WHERE name = 'Alice';", res: all('1 row changed', '') },
    { t: 2, sql: "UPDATE doctors SET on_call = false WHERE name = 'Bob';", res: all('1 row changed. Different row, so no lock conflict.', '') },
    { t: 1, sql: 'COMMIT;', res: all('Committed', ''), db: 'on call: Bob' },
    { t: 2, sql: 'COMMIT;', res: split(['Committed', 'bad'], ['ERROR 40001: could not serialize access due to read/write dependencies among transactions', 'good'], 3), db: split('on call: nobody!', 'on call: Bob', 3) }
   ],
   v: split(['bad', 'Each transaction kept the rule on its own, but together they broke it. The two writes touched different rows, so not even Repeatable read sees a conflict. Fix: SERIALIZABLE, or SELECT ... FOR UPDATE on the rows you checked.'], ['good', 'Serializable tracks what each transaction read. T2 read rows that T1 then changed, and vice versa, so no one-at-a-time order explains the result. T2 is aborted; on retry it sees only Bob on call and refuses.'], 3) }
];
var host = $('#iso-sc');
host.innerHTML = SC.map(function(s, i){ return '<button data-v="' + s.id + '"' + (i === 3 ? ' aria-pressed="true"' : '') + '>' + s.name + '</button>'; }).join('');
var sc = L.seg(host, reset), lv = L.seg($('#iso-lv'), reset);
var pos = 0, timer = null;
function cur(){ return SC.filter(function(s){ return s.id === sc.get(); })[0]; }
function pick(x){ return x && typeof x === 'object' && !Array.isArray(x) ? x[lv.get()] : x; }
function reset(){
  clearInterval(timer); timer = null; pos = 0; var S = cur();
  $('#iso-story').textContent = S.story;
  var g = '<div class="txn-col"><h4><i style="background:#2347C9"></i>T1</h4></div><div class="txn-col"><h4><i style="background:#B46A00"></i>T2</h4></div>';
  S.steps.forEach(function(st, i){
    var cell = '<div class="stmt" data-i="' + i + '"><span class="t">' + (i + 1) + '</span>' + L.esc(st.sql) + '<span class="res" hidden></span></div>';
    g += st.t === 1 ? cell + '<div></div>' : '<div></div>' + cell;
  });
  $('#iso-grid').innerHTML = g; $('#iso-db').textContent = S.db0; $('#iso-v').hidden = true;
  $('#iso-next').disabled = false; $('#iso-all').disabled = false;
}
function next(){
  var S = cur(); if(pos >= S.steps.length) return;
  L.$$('.stmt.now').forEach(function(e){ e.classList.remove('now'); });
  var st = S.steps[pos], el = $('.stmt[data-i="' + pos + '"]');
  el.classList.add('done', 'now');
  var r = pick(st.res); if(r){ var rs = $('.res', el); rs.hidden = false; rs.textContent = r[0]; rs.className = 'res' + (r[1] ? ' ' + r[1] : ''); }
  // a later step can settle an earlier "waiting" line
  if(st.db){ $('#iso-db').textContent = pick(st.db); }
  pos++;
  if(pos >= S.steps.length){ var v = pick(S.v), box = $('#iso-v'); box.hidden = false; box.className = 'verdict ' + v[0]; box.innerHTML = '<b>' + (v[0] === 'bad' ? 'Anomaly. ' : 'Safe. ') + '</b>' + L.esc(v[1]); $('#iso-next').disabled = true; $('#iso-all').disabled = true; clearInterval(timer); timer = null; }
}
$('#iso-next').addEventListener('click', next);
$('#iso-reset').addEventListener('click', reset);
$('#iso-all').addEventListener('click', function(){ if(timer) return; if(L.reduced){ while(pos < cur().steps.length) next(); return; } next(); timer = LSN.setInterval(next, 700); });
reset();

/* summary table */
var ROWS = [['Dirty read', 'dirty'], ['Non-repeatable read', 'nrr'], ['Phantom', 'phantom'], ['Lost update (read, then write)', 'lost'], ['Write skew', 'skew']];
var NAMES = { RU: 'Read uncommitted*', RC: 'Read committed', RR: 'Repeatable read', SER: 'Serializable' };
$('#iso-sum').innerHTML = '<tr><th>Problem</th>' + LV.map(function(l){ return '<th>' + NAMES[l] + '</th>'; }).join('') + '</tr>' + ROWS.map(function(r){
  var S = SC.filter(function(s){ return s.id === r[1]; })[0];
  return '<tr><td>' + r[0] + '</td>' + LV.map(function(l){ var bad = S.v[l][0] === 'bad'; if(l === 'RU' && r[1] === 'dirty') bad = false;
    return '<td style="color:var(--' + (bad ? 'bad' : 'good') + ');font-weight:700">' + (bad ? 'possible' : 'prevented') + '</td>'; }).join('') + '</tr>';
}).join('') + '<tr><td colspan="5" style="color:var(--muted)">* In PostgreSQL, Read uncommitted behaves exactly like Read committed. In the stepper above it shows the textbook (MySQL / SQL Server) dirty read.</td></tr>';

L.quiz($('#iso-quiz'), [
  { q: 'What is PostgreSQL’s default isolation level?', opts: ['Read committed', 'Repeatable read', 'Serializable', 'Read uncommitted'], why: 'Every statement sees data committed before it began. It is fast and blocks little, but allows non-repeatable reads, phantoms and lost updates.' },
  { q: 'Two requests run <code>SELECT stock</code>, subtract 1 in JavaScript, then <code>UPDATE ... SET stock = $1</code>. At Read committed, what can happen?', opts: ['A lost update: two sales, but stock only drops by one', 'A deadlock every time', 'A dirty read', 'Nothing, row locks prevent it'], why: 'The second UPDATE waits for the first, then overwrites it with a value computed from an old read. Use SET stock = stock - 1, FOR UPDATE, or a stronger level.' },
  { q: 'Your transaction fails with SQLSTATE 40001 at Serializable. What should the app do?', opts: ['Roll back and run the whole transaction again', 'Retry only the last statement', 'Lower the isolation level for that query', 'Ignore it, the data was saved'], why: 'The database aborted the transaction to keep results correct. Nothing was saved. Rerun everything from BEGIN, since the reads may now return different values.' },
  { q: 'Which anomaly does Repeatable read in PostgreSQL still allow?', opts: ['Write skew', 'Dirty read', 'Non-repeatable read', 'Lost update on the same row'], why: 'Snapshot isolation only catches two writers changing the same row. Write skew is two transactions changing different rows based on reads that together break a rule.' },
  { q: 'Why not run everything at Serializable?', opts: ['More transactions abort under contention, so you must retry and throughput drops', 'It disables indexes', 'It allows dirty reads', 'PostgreSQL does not support it'], why: 'Serializable is correct and often fast enough, but it tracks reads and aborts on conflicts. Busy hot rows mean many retries. Many teams use Read committed plus atomic updates and FOR UPDATE where needed.' }
]);
}
