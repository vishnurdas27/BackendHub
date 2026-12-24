// indexes lab lesson: simulators and quiz.
// Ported from prototype/site/indexes-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
export default function mount(lessonRoot, LSN) {
var L = LSN, $ = L.$;
/* ---------- data: 100,000 orders ---------- */
var NR = 100000, r = L.rng(2026);
var cust = new Int32Array(NR), st = new Uint8Array(NR), ts = new Float64Array(NR), tot = new Float32Array(NR);
var STAT = ['delivered', 'shipped', 'cancelled', 'processing', 'pending'], SHARE = [.70, .15, .08, .05, .02];
var T0 = Date.UTC(2025, 0, 1), T1 = Date.UTC(2026, 11, 22, 12);
for(var i = 0; i < NR; i++){
  cust[i] = 1 + Math.floor(r() * 20000);
  ts[i] = T0 + (T1 - T0) * (i + r()) / NR;
  // recent orders are more likely to still be in flight
  var age = (T1 - ts[i]) / 86400000, x = r(), s;
  if(age < 3) s = x < .35 ? 4 : x < .6 ? 3 : x < .9 ? 1 : 2;
  else if(age < 12) s = x < .05 ? 4 : x < .12 ? 3 : x < .55 ? 1 : x < .62 ? 2 : 0;
  else { var a = 0; s = 0; for(var k = 0; k < 5; k++){ a += SHARE[k]; if(x < a){ s = k; break; } } }
  st[i] = s; tot[i] = Math.round((200 + r() * r() * 9000) * 100) / 100;
}
var DAY = 86400000;
var DATES = [['last 24 hours', T1 - DAY], ['last 7 days', T1 - 7 * DAY], ['last 30 days', T1 - 30 * DAY], ['since 1 Jan 2026', Date.UTC(2026, 0, 1)], ['since 1 Jul 2025', Date.UTC(2025, 6, 1)]];
var CUSTS = [4821, 177, 15003, 9090];
function d(t){ return new Date(t).toISOString().slice(0, 16).replace('T', ' '); }
function q(s){ return "'" + s + "'"; }
var QUERIES = [
  { k: 'id', label: 'One order by id', params: [[1, '42'], [1, '73190'], [1, '99999']].map(function(p){ return [p[1], +p[1]]; }),
    sql: function(v){ return 'SELECT * FROM orders WHERE id = ' + v + ';'; } },
  { k: 'cust', label: 'Orders for one customer', params: CUSTS.map(function(c){ return ['customer ' + c, c]; }),
    sql: function(v){ return 'SELECT * FROM orders WHERE customer_id = ' + v + ';'; } },
  { k: 'custst', label: 'Delivered orders for one customer', params: CUSTS.map(function(c){ return ['customer ' + c, c]; }),
    sql: function(v){ return "SELECT * FROM orders\nWHERE customer_id = " + v + " AND status = 'delivered';"; } },
  { k: 'top', label: 'Latest 20 orders with a status', params: [4, 3, 1, 0].map(function(s){ return [STAT[s], s]; }),
    sql: function(v){ return 'SELECT * FROM orders WHERE status = ' + q(STAT[v]) + '\nORDER BY created_at DESC LIMIT 20;'; } },
  { k: 'status', label: 'All orders with a status', params: [4, 3, 2, 1, 0].map(function(s){ return [STAT[s] + ' (' + Math.round(SHARE[s] * 100) + '%)', s]; }),
    sql: function(v){ return 'SELECT * FROM orders WHERE status = ' + q(STAT[v]) + ';'; } },
  { k: 'recent', label: 'Recent orders (date range)', params: DATES.map(function(p){ return [p[0], p[1]]; }),
    sql: function(v){ return "SELECT * FROM orders WHERE created_at >= '" + d(v) + "';"; } },
  { k: 'pendrecent', label: 'Pending orders in a date range', params: DATES.slice(0, 3).map(function(p){ return [p[0], p[1]]; }),
    sql: function(v){ return "SELECT * FROM orders\nWHERE status = 'pending' AND created_at >= '" + d(v) + "';"; } }
];
var qs = $('#i-q'), ps = $('#i-p');
qs.innerHTML = QUERIES.map(function(x, i){ return '<option value="' + i + '">' + x.label + '</option>'; }).join('');
qs.value = 1;
function fillP(){ var Q = QUERIES[+qs.value]; ps.innerHTML = Q.params.map(function(p, i){ return '<option value="' + i + '">' + p[0] + '</option>'; }).join(''); }
qs.addEventListener('change', function(){ fillP(); run(); }); ps.addEventListener('change', run);
L.$$('[data-ix]').forEach(function(c){ c.addEventListener('change', run); });
function has(ix){ var c = $('[data-ix="' + ix + '"]'); return c && c.checked; }

/* cost model, PostgreSQL-flavoured: seq page 1, random page 4, cpu per row 0.01, per index entry 0.005 */
var PAGES = 1000, SEQ = PAGES + NR * .01;
function pagesOf(list){ var seen = {}, n = 0; list.forEach(function(i){ var pg = (i / 100) | 0; if(!seen[pg]){ seen[pg] = 1; n++; } }); return n; }
var FULL = { sc: 'idx_status_created', pend: 'idx_pending', cr: 'idx_created', cust: 'idx_customer', pk: 'orders_pkey' };
function run(){
  var Q = QUERIES[+qs.value], v = Q.params[+ps.value][1];
  var rows = [], i;
  var pred = {
    id: function(i){ return i + 1 === v; }, cust: function(i){ return cust[i] === v; },
    custst: function(i){ return cust[i] === v && st[i] === 0; }, top: function(i){ return st[i] === v; },
    status: function(i){ return st[i] === v; }, recent: function(i){ return ts[i] >= v; },
    pendrecent: function(i){ return st[i] === 4 && ts[i] >= v; }
  }[Q.k];
  for(i = 0; i < NR; i++) if(pred(i)) rows.push(i);
  if(Q.k === 'top') rows.sort(function(a, b){ return ts[b] - ts[a]; });
  var nMatch = rows.length, out = Q.k === 'top' ? rows.slice(0, 20) : rows;
  var P = [{ cost: SEQ + (Q.k === 'top' ? nMatch * .02 : 0), exam: NR, pages: PAGES, name: 'seq', lines: Q.k === 'top' ?
      ['Limit', '  ->  Sort  (top-N heapsort, Sort Key: created_at DESC)', '        ->  Seq Scan on orders', '              Filter: (status = ' + q(STAT[v]) + ')', '              Rows Removed by Filter: ' + (NR - nMatch).toLocaleString('en-IN')] :
      ['Seq Scan on orders', '  Filter: ' + filt(Q, v), '  Rows Removed by Filter: ' + (NR - nMatch).toLocaleString('en-IN')] }];
  // exam: list of heap rows the index leads us to; ordered: index order follows table order (reads pages in sequence)
  function add(ix, exam, ordered, lines){
    var D = pagesOf(exam), k = exam.length;
    P.push({ name: ix, exam: k, pages: 3 + Math.ceil(k / 300) + D, lines: lines, cost: 8 + k / 300 + (ordered ? D : D * 4) + k * .015 - (ix === 'pend' ? .5 : 0) });
    if(!ordered && k > 1) P.push({ name: ix, bmp: true, exam: k, pages: 3 + Math.ceil(k / 300) + D, cost: 28 + k / 300 + D * 2 + k * .015,
      lines: ['Bitmap Heap Scan on orders', '  Recheck Cond: ' + lines[1].replace(/^\s*Index Cond: /, '')].concat(lines.slice(2)).concat(['  ->  Bitmap Index Scan on ' + FULL[ix], '        Index Cond: ' + lines[1].replace(/^\s*Index Cond: /, '')]) });
  }
  function sel(f){ var l = []; for(var j = 0; j < NR; j++) if(f(j)) l.push(j); return l; }
  if(Q.k === 'id') add('pk', rows, true, ['Index Scan using orders_pkey on orders', '  Index Cond: (id = ' + v + ')']);
  if((Q.k === 'cust' || Q.k === 'custst') && has('cust')){
    var ex = sel(function(j){ return cust[j] === v; });
    add('cust', ex, false, ['Index Scan using idx_customer on orders', '  Index Cond: (customer_id = ' + v + ')'].concat(Q.k === 'custst' ? ["  Filter: (status = 'delivered')", '  Rows Removed by Filter: ' + (ex.length - nMatch)] : []));
  }
  if(Q.k === 'top'){
    if(has('sc')) add('sc', out, true, ['Limit', '  ->  Index Scan Backward using idx_status_created on orders', '        Index Cond: (status = ' + q(STAT[v]) + ')', '        (rows come out already sorted, so there is no Sort step)']);
    if(has('pend') && v === 4) add('pend', out, true, ['Limit', '  ->  Index Scan Backward using idx_pending on orders', '        (small partial index: only pending rows, already sorted)']);
    if(has('cr')){ var walked = [], got = 0; for(i = NR - 1; i >= 0 && got < 20; i--){ walked.push(i); if(st[i] === v) got++; }
      add('cr', walked, true, ['Limit', '  ->  Index Scan Backward using idx_created on orders', '        Filter: (status = ' + q(STAT[v]) + ')', '        Rows Removed by Filter: ' + (walked.length - got)]); }
  }
  if(Q.k === 'status' && has('sc')) add('sc', rows, false, ['Index Scan using idx_status_created on orders', '  Index Cond: (status = ' + q(STAT[v]) + ')']);
  if(Q.k === 'recent' && has('cr')) add('cr', rows, true, ['Index Scan using idx_created on orders', "  Index Cond: (created_at >= '" + d(v) + "')"]);
  if(Q.k === 'pendrecent'){
    if(has('pend')) add('pend', rows, true, ['Index Scan using idx_pending on orders', "  Index Cond: (created_at >= '" + d(v) + "')", '  (partial index: holds only pending rows)']);
    if(has('sc')) add('sc', rows, true, ['Index Scan using idx_status_created on orders', "  Index Cond: ((status = 'pending') AND (created_at >= '" + d(v) + "'))"]);
    if(has('cr')){ var ex2 = sel(function(j){ return ts[j] >= v; });
      add('cr', ex2, true, ['Index Scan using idx_created on orders', "  Index Cond: (created_at >= '" + d(v) + "')", "  Filter: (status = 'pending')", '  Rows Removed by Filter: ' + (ex2.length - nMatch)]); }
  }
  P.sort(function(a, b){ return a.cost - b.cost; });
  var best = P[0], ms = best.pages * (best.name === 'seq' ? .008 : .02) + best.exam * .0004 + .03;
  $('#i-sql').innerHTML = '<span class="k">' + L.esc(Q.sql(v)) + '</span>';
  $('#i-plan').innerHTML = best.lines.map(function(l, j){ return j === 0 || /->/.test(l) ? '<span class="' + (best.name === 'seq' && /Seq Scan|Sort/.test(l) ? 'b' : 'g') + '">' + L.esc(l) + (j === 0 ? '  (cost=' + best.cost.toFixed(2) + ' rows=' + out.length + ')' : '') + '</span>' : L.esc(l); }).join('\n');
  function T(id, txt, cls){ var t = $(id); t.className = 'tile2' + (cls ? ' ' + cls : ''); $('b', t).innerHTML = txt; }
  T('#i-rows', out.length.toLocaleString('en-IN'));
  T('#i-exam', best.exam.toLocaleString('en-IN'), best.exam > 20000 ? 'bad' : best.exam > out.length * 3 + 50 ? 'warn' : 'good');
  T('#i-pages', best.pages.toLocaleString('en-IN') + '<small> (table: 1,000)</small>', best.pages > 500 ? 'bad' : best.pages > 100 ? 'warn' : 'good');
  T('#i-time', ms < 1 ? ms.toFixed(2) + '<small> ms</small>' : ms.toFixed(1) + '<small> ms</small>', ms > 5 ? 'bad' : ms > 1 ? 'warn' : 'good');
  function nm(p){ return p.name === 'seq' ? 'seq scan' : (p.bmp ? 'bitmap on ' : '') + FULL[p.name]; }
  var others = P.slice(1);
  var why = best.name === 'seq' ? (P.length > 1 ? 'An index exists, but the planner priced it higher than reading the whole table (' + P.filter(function(p){ return p.name !== 'seq'; }).map(function(p){ return nm(p) + ' ' + p.cost.toFixed(0); }).join(', ') + ' vs ' + best.cost.toFixed(0) + '). Too many rows match, so jumping around the heap is slower than one sequential read.' : 'No index matches this WHERE clause, so every row is checked. ' + hint(Q)) :
    'Chosen because it is the cheapest path (cost ' + best.cost.toFixed(0) + '). ' + (others.length ? 'Other options: ' + others.map(function(p){ return nm(p) + ' ' + p.cost.toFixed(0); }).join(', ') + '.' : '');
  $('#i-why').textContent = why;
  $('#i-res').innerHTML = '<tr><th>id</th><th>customer_id</th><th>status</th><th>created_at</th><th>total</th></tr>' + out.slice(0, 5).map(function(i){ return '<tr><td>' + (i + 1) + '</td><td>' + cust[i] + '</td><td>' + STAT[st[i]] + '</td><td>' + d(ts[i]) + '</td><td>' + tot[i].toFixed(2) + '</td></tr>'; }).join('') + (out.length > 5 ? '<tr><td colspan="5">… ' + (out.length - 5).toLocaleString('en-IN') + ' more rows</td></tr>' : out.length ? '' : '<tr><td colspan="5">(0 rows)</td></tr>');
}
function filt(Q, v){ return { id: '(id = ' + v + ')', cust: '(customer_id = ' + v + ')', custst: "((customer_id = " + v + ") AND (status = 'delivered'))", status: '(status = ' + q(STAT[v]) + ')', recent: "(created_at >= '" + d(v) + "')", pendrecent: "((status = 'pending') AND (created_at >= '" + d(v) + "'))" }[Q.k]; }
function hint(Q){ return { cust: 'Tick idx_customer.', custst: 'Tick idx_customer: it narrows to a handful of rows, then the status filter runs on those.', status: 'idx_status_created starts with status, so it can serve this.', recent: 'idx_created fits. idx_status_created cannot help: created_at is its second column.', pendrecent: 'idx_status_created or the small idx_pending both fit.' }[Q.k] || ''; }
fillP(); run();

/* ---------- B-tree walk ---------- */
var KEYS = [3, 8, 12, 17, 21, 25, 30, 34, 38, 42, 47, 51, 55, 58, 63, 67, 71, 76, 80, 84, 88, 90, 93, 95, 96, 98, 99];
var leaves = [], ints = [], svg = $('#b-svg');
for(i = 0; i < 9; i++) leaves.push({ keys: KEYS.slice(i * 3, i * 3 + 3), x: 6 + i * 70, y: 160, w: 64 });
for(i = 0; i < 3; i++){ var ch = leaves.slice(i * 3, i * 3 + 3); ints.push({ keys: [ch[1].keys[0], ch[2].keys[0]], kids: ch, x: ch[1].x + 31 - 48, y: 88, w: 96 }); }
var root = { keys: [ints[1].kids[0].keys[0], ints[2].kids[0].keys[0]], kids: ints, x: 320 - 48, y: 10, w: 96 };
var all = [root].concat(ints, leaves), H = 34;
function line(a, b, id){ return '<line id="' + id + '" x1="' + (a.x + a.w / 2) + '" y1="' + (a.y + H) + '" x2="' + (b.x + b.w / 2) + '" y2="' + b.y + '"/>'; }
var sv = '';
root.kids.forEach(function(c, j){ sv += line(root, c, 'e-r' + j); c.kids.forEach(function(l, m){ sv += line(c, l, 'e-' + ints.indexOf(c) + m); }); });
leaves.forEach(function(l, j){ if(j < 8) sv += '<line x1="' + (l.x + l.w) + '" y1="' + (l.y + H / 2) + '" x2="' + (l.x + 70) + '" y2="' + (l.y + H / 2) + '" stroke-dasharray="3 3"/>'; });
all.forEach(function(n, j){ n.id = 'bn' + j; sv += '<g class="nd" id="' + n.id + '"><rect x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + H + '" rx="6"/><text x="' + (n.x + n.w / 2) + '" y="' + (n.y + 22) + '" text-anchor="middle">' + n.keys.join(n.kids ? ' · ' : ' ') + '</text></g>'; });
sv += '<text x="4" y="30" style="fill:var(--muted);font-size:11px">root</text><text x="4" y="214" style="fill:var(--muted);font-size:11px">leaf pages, linked left to right (dashed)</text>';
svg.innerHTML = sv;
var timers = [];
function clear(){ timers.forEach(clearTimeout); timers = []; L.$$('.nd', svg).forEach(function(g){ g.classList.remove('on', 'hit'); }); L.$$('line', svg).forEach(function(l){ l.classList.remove('on'); }); }
function child(n, k){ var c = 0; n.keys.forEach(function(s){ if(k >= s) c++; }); return c; }
function walk(k, range){
  clear(); var steps = [], n = root, log = [], depth = 1;
  while(n.kids){ var c = child(n, k); steps.push({ n: n, e: n === root ? 'e-r' + c : 'e-' + ints.indexOf(n) + c });
    log.push('Page ' + depth + ' (' + (n === root ? 'root' : 'internal') + ') keys [' + n.keys.join(', ') + ']: ' + k + (c === 0 ? ' < ' + n.keys[0] : ' ≥ ' + n.keys[c - 1]) + ' → child ' + (c + 1)); n = n.kids[c]; depth++; }
  steps.push({ n: n, leaf: true });
  if(!range){ var f = n.keys.indexOf(k) >= 0; log.push('Page ' + depth + ' (leaf) keys [' + n.keys.join(', ') + ']: ' + (f ? 'found ' + k + ' → fetch that row from the table' : k + ' is not here, so it does not exist')); log.push((f ? 'Total: ' : 'Done: ') + depth + ' page reads. A seq scan would read all 1,000 table pages.'); }
  else {
    var li = leaves.indexOf(n), got = [];
    while(li < 9){ var lf = leaves[li], stop = false; lf.keys.forEach(function(x){ if(x >= 30 && x <= 60) got.push(x); if(x > 60) stop = true; }); if(lf !== n) steps.push({ n: lf, leaf: true }); log.push('Leaf [' + lf.keys.join(', ') + ']' + (stop ? ': passed 60, stop' : ': keep, follow the link →')); if(stop) break; li++; }
    log.push('Found ' + got.join(', ') + ' with ' + (depth + steps.length - 3) + ' page reads.');
  }
  var out = $('#b-log'); out.textContent = '';
  steps.forEach(function(s, j){ timers.push(LSN.setTimeout(function(){
    $('#' + s.n.id).classList.add(s.leaf ? 'hit' : 'on'); if(s.e) timers.push(LSN.setTimeout(function(){ $('#' + s.e).classList.add('on'); }, 250));
    out.textContent = log.slice(0, j + 1).join('\n') + (j === steps.length - 1 ? '\n' + log.slice(j + 1).join('\n') : '');
  }, L.reduced ? 0 : j * 650)); });
}
$('#b-go').addEventListener('click', function(){ var k = Math.max(1, Math.min(99, +$('#b-k').value || 1)); walk(k, false); });
$('#b-k').addEventListener('keydown', function(e){ if(e.key === 'Enter') $('#b-go').click(); });
$('#b-range').addEventListener('click', function(){ walk(30, true); });

/* ---------- leftmost prefix trainer ---------- */
var PQ = [
  ["WHERE status = 'pending' AND created_at > now() - interval '7 days'", 'both', 'Both columns: jump to <i>pending</i>, then to the date inside it. The ideal case.'],
  ["WHERE status = 'pending'", 'first', 'The first column alone works, like looking up a surname without a first name.'],
  ["WHERE created_at > now() - interval '7 days'", 'none', 'created_at is sorted only <i>inside</i> each status, so there is no single range to read. You need an index that starts with created_at.'],
  ["WHERE status = 'pending' ORDER BY created_at DESC LIMIT 20", 'both', 'Filter on the first column, sorted by the second: rows come out in order and Postgres stops after 20.'],
  ["WHERE lower(status) = 'pending'", 'none', 'Wrapping a column in a function hides it from the index. Use an expression index: <code>CREATE INDEX ON orders (lower(status))</code>.'],
  ["WHERE status <> 'delivered' AND created_at > now() - interval '1 day'", 'none', 'Not-equal matches most of the index, so the planner will normally skip it. A partial index such as <code>WHERE status &lt;&gt; \'delivered\'</code> fits this better.']
];
var LBL = { both: 'Both columns', first: 'status only', none: "Can't really use it" };
$('#p-list').innerHTML = '<p class="note">Index: <code>CREATE INDEX idx_status_created ON orders (status, created_at);</code></p>' + PQ.map(function(p, j){ return '<div class="pq" data-j="' + j + '"><code>' + L.esc(p[0]) + '</code><br><div class="seg">' + ['both', 'first', 'none'].map(function(o){ return '<button type="button" data-o="' + o + '">' + LBL[o] + '</button>'; }).join('') + '</div><p class="why" hidden></p></div>'; }).join('');
L.$$('.pq').forEach(function(box){ L.$$('button', box).forEach(function(b){ b.addEventListener('click', function(){
  var p = PQ[+box.dataset.j], ok = b.dataset.o === p[1];
  L.$$('button', box).forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
  box.classList.toggle('ok', ok); box.classList.toggle('no', !ok);
  var w = $('.why', box); w.hidden = false; w.innerHTML = '<b>' + (ok ? 'Right. ' : 'Answer: ' + LBL[p[1]] + '. ') + '</b>' + p[2];
}); }); });

/* ---------- write cost ---------- */
L.range('w-n', null, wc);
function wc(n){ if(n == null) n = +$('#w-n').value; $('output[for="w-n"]').textContent = n;
  var t = .045 + n * .028, disk = 14 + n * 2.6;
  function T(id, txt, cls){ var e = $(id); e.className = 'tile2' + (cls ? ' ' + cls : ''); $('b', e).innerHTML = txt; }
  T('#w-ins', (n + 2) + '<small> (heap + pkey' + (n ? ' + ' + n : '') + ')</small>', n > 6 ? 'bad' : n > 3 ? 'warn' : 'good');
  T('#w-t', t.toFixed(3) + '<small> ms</small>', n > 6 ? 'bad' : n > 3 ? 'warn' : 'good');
  T('#w-disk', disk.toFixed(0) + '<small> MB (' + Math.round((disk - 14) / disk * 100) + '% indexes)</small>');
  T('#w-tp', Math.round(1000 / t).toLocaleString('en-IN'));
}
wc();

L.quiz($('#i-quiz'), [
  { q: 'A query filters on <code>status = \'delivered\'</code>, which matches 70% of rows. There is an index on status, but EXPLAIN shows a Seq Scan. Why?', opts: ['Reading the whole table in order is cheaper than 70,000 random index lookups', 'The index is corrupted and needs REINDEX', 'Postgres never uses indexes on text columns', 'The query needs a LIMIT before an index can be used'], why: 'Indexes win when they skip most of the table. When most rows match, jumping from the index to each row costs more than one sequential pass.' },
  { q: 'You have an index on <code>(customer_id, created_at)</code>. Which query can use it fully?', opts: ['WHERE customer_id = 7 ORDER BY created_at DESC', 'WHERE created_at > now() - interval \'1 day\'', 'ORDER BY created_at DESC LIMIT 10', 'WHERE created_at = \'2026-01-01\' AND total > 100'], why: 'The leftmost column is filtered with equality, and the second column gives the sort order for free. The other queries skip the first column.' },
  { q: 'Why does a B-tree find one row among 100 million in only a few page reads?', opts: ['Each page holds hundreds of keys, so the tree is only 4 or 5 levels deep', 'It keeps the whole table in RAM', 'It hashes the key straight to the row', 'It reads pages in parallel'], why: 'With hundreds of keys per page, each level divides the search space by hundreds. Four levels already cover billions of keys.' },
  { q: '<code>WHERE lower(email) = \'a@b.com\'</code> ignores your index on <code>email</code>. The fix?', opts: ['CREATE INDEX ON users (lower(email))', 'Add LIMIT 1', 'Run ANALYZE', 'Switch the column type to varchar'], why: 'The index stores email as written, not lower(email). An expression index stores the computed value, so the planner can match it.' },
  { q: 'Your table has 12 indexes and inserts are slow. What is a sensible first step?', opts: ['Find indexes with zero scans in pg_stat_user_indexes and drop them', 'Add a 13th index', 'Turn off autovacuum', 'Convert every index to a composite index'], why: 'Every index is written on every insert. Unused ones cost writes and disk and give nothing back.' }
]);
}
