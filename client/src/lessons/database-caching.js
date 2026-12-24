// Database Caching Lab: cache stampede defences, and cache-aside invalidation races.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Stampede ──
  const RPS = 2000;
  // Outcomes of one expiry, per strategy.
  const OUT = {
    none: { name: 'Plain cache-aside', db: '~10,000', wait: '~10,000', waitMs: 'up to 5 s (timeouts)', stale: 0, bad: true },
    lock: { name: 'Single-flight lock', db: '1', wait: `${LSN.fmt(RPS * 0.8, 0)}`, waitMs: '≤ 0.8 s', stale: 0 },
    early: { name: 'Early refresh', db: '1', wait: '0', waitMs: '–', stale: 0 },
    swr: { name: 'Stale-while-revalidate', db: '1', wait: '0', waitMs: '–', stale: RPS * 0.8 },
  };
  const sm = LSN.seg($('s-mode'), () => { f.reset(); table(); });
  const f = LSN.flow($('s-flow'), {
    h: 240,
    nodes: [['a1', 'App 1', 80, 40, 'server', 90], ['a2', 'App 2', 80, 120, 'server', 90], ['a3', 'App 3', 80, 200, 'server', 90], ['c', 'Redis', 290, 45, 'cache', 100], ['db', 'Database', 470, 175, 'db', 120]],
  });
  function table() {
    const m = sm.get();
    $('s-tbl').innerHTML = `<tr><th>Strategy</th><th>DB queries for this one expiry</th><th>Requests that waited</th><th>Worst wait</th><th>Served slightly stale</th></tr>${Object.entries(OUT).map(([k, o]) => `<tr${k === m ? ' style="font-weight:700"' : ''}><td>${o.name}</td><td><span class="tag ${o.bad ? 'bad' : 'good'}">${o.db}</span></td><td>${o.wait}</td><td>${o.waitMs}</td><td>${o.stale ? LSN.fmt(o.stale, 0) : '0'}</td></tr>`).join('')}`;
    const NOTE = {
      none: '<b>A stampede.</b> Every request that arrives while the value is being recomputed also misses and also runs the 800 ms query. Thousands of identical queries pile onto the database, each one slows the others, and the "800 ms" recompute now takes seconds, so even more requests miss.',
      lock: '<b>Only one request recomputes</b> (it takes a short lock, e.g. SET lock NX EX 5); the rest wait briefly and then read the new value. The database sees one query, but 1,600 users wait up to 0.8 s.',
      early: '<b>Refresh before it expires.</b> Each read near the end of the TTL has a small, rising chance of refreshing the value early (the "XFetch" idea), or a background job refreshes hot keys on a schedule. Nobody waits and there is never a gap.',
      swr: '<b>Serve the old value while one request refreshes it in the background.</b> No waiting and one query; the cost is that for under a second users see data up to 60 s old. For "top products" that is perfectly fine.',
    };
    $('s-res').className = `verdict ${m === 'none' ? 'bad' : 'good'}`;
    $('s-res').innerHTML = NOTE[m];
  }
  const go = LSN.scenario(async (s) => {
    f.reset();
    const m = sm.get();
    const apps = ['a1', 'a2', 'a3'];
    f.status('c', 'top_products: expired');
    if (m === 'early') {
      f.status('c', 'TTL 2 s left');
      await s.send(f, 'a2', 'c', 'GET (refresh early: lucky draw)');
      await s.send(f, 'a2', 'db', 'SELECT … (800 ms)');
      await s.send(f, 'db', 'a2', 'rows', 'g');
      await s.send(f, 'a2', 'c', 'SET, TTL 60 s', 'g');
      f.status('c', 'fresh, never expired');
      await Promise.all(apps.map((a) => s.send(f, a, 'c', 'GET').then(() => s.send(f, 'c', a, 'hit', 'g'))));
      return;
    }
    await Promise.all(apps.map((a) => s.send(f, a, 'c', 'GET')));
    if (m === 'swr') {
      await Promise.all(apps.map((a) => s.send(f, 'c', a, 'stale value', 'w')));
      apps.forEach((a) => f.status(a, 'answers at once'));
      await s.send(f, 'a1', 'db', 'one background refresh');
      await s.send(f, 'db', 'a1', 'rows', 'g');
      await s.send(f, 'a1', 'c', 'SET', 'g');
      f.status('c', 'fresh again');
      return;
    }
    await Promise.all(apps.map((a) => s.send(f, 'c', a, 'miss', 'b')));
    if (m === 'lock') {
      await Promise.all(apps.map((a) => s.send(f, a, 'c', a === 'a1' ? 'SET lock NX → OK' : 'SET lock NX → taken', a === 'a1' ? 'g' : 'w')));
      f.status('a2', 'waits 0.8 s');
      f.status('a3', 'waits 0.8 s');
      await s.send(f, 'a1', 'db', 'SELECT … (800 ms)');
      await s.send(f, 'db', 'a1', 'rows', 'g');
      await s.send(f, 'a1', 'c', 'SET value', 'g');
      await Promise.all(['a2', 'a3'].map((a) => s.send(f, a, 'c', 'GET').then(() => s.send(f, 'c', a, 'hit', 'g'))));
      return;
    }
    f.state('db', 'on');
    for (let wave = 0; wave < 3; wave++) {
      f.status('db', `${LSN.fmt([1600, 5200, 10000][wave], 0)} queries running`);
      await Promise.all(apps.map((a) => s.send(f, a, 'db', 'SELECT … (800 ms)', 'b', { dur: 500 })));
    }
    f.state('db', 'down');
    f.status('db', 'CPU 100%, queries time out');
  });
  $('s-go').addEventListener('click', () => go());
  table();

  // ── Invalidation races ──
  const rm = LSN.seg($('r-mode'), () => reset());
  // Each step: [actor, text, (state) => void]
  const SCRIPTS = {
    update: [
      ['Writer A', 'UPDATE price = 120 in the database', (st) => { st.db = 120; }],
      ['Writer B', 'UPDATE price = 150 in the database', (st) => { st.db = 150; }],
      ['Writer B', 'SET cache = 150', (st) => { st.cache = 150; }],
      ['Writer A', 'SET cache = 120 (its request was slower)', (st) => { st.cache = 120; }],
    ],
    delete: [
      ['Reader', 'GET cache → miss', () => {}],
      ['Reader', 'SELECT price → 100', (st) => { st.mem = 100; }],
      ['Writer', 'UPDATE price = 150 in the database', (st) => { st.db = 150; }],
      ['Writer', 'DEL cache (nothing there yet)', (st) => { st.cache = null; }],
      ['Reader', 'SET cache = 100 (the value it read earlier)', (st) => { st.cache = 100; }],
    ],
    lease: [
      ['Reader', 'GET cache → miss, receives lease token L1', (st) => { st.lease = 'L1'; }],
      ['Reader', 'SELECT price → 100', (st) => { st.mem = 100; }],
      ['Writer', 'UPDATE price = 150 in the database', (st) => { st.db = 150; }],
      ['Writer', 'DEL cache → also invalidates lease L1', (st) => { st.cache = null; st.lease = null; }],
      ['Reader', 'SET cache = 100 with lease L1 → rejected', () => {}],
      ['Next reader', 'GET → miss, SELECT → 150, SET with a new lease', (st) => { st.cache = 150; }],
    ],
  };
  let st;
  let i;
  function draw() {
    const stale = st.cache != null && st.cache !== st.db;
    $('r-state').innerHTML = `<span class="cell on">Database: ₹${st.db}</span><span class="cell ${st.cache == null ? '' : stale ? 'bad' : 'good'} pop">Cache: ${st.cache == null ? 'empty' : `₹${st.cache}`}</span>${st.lease ? `<span class="cell warn">lease ${st.lease} outstanding</span>` : ''}`;
  }
  function reset() {
    st = { db: 100, cache: null, mem: null, lease: null };
    i = 0;
    $('r-log').innerHTML = '';
    $('r-res').hidden = true;
    $('r-step').disabled = false;
    draw();
  }
  function step() {
    const script = SCRIPTS[rm.get()];
    if (i >= script.length) return false;
    const [who, text, fx] = script[i++];
    fx(st);
    $('r-log').insertAdjacentHTML('beforeend', `<div class="brow" style="animation:lg-in .3s both"><span class="tag">${i}</span><span><b>${who}:</b> ${text}</span></div>`);
    draw();
    if (i >= script.length) {
      $('r-step').disabled = true;
      const stale = st.cache != null && st.cache !== st.db;
      const m = rm.get();
      $('r-res').hidden = false;
      $('r-res').className = `verdict ${stale ? 'bad' : 'good'}`;
      $('r-res').innerHTML = m === 'update'
        ? '<b>The cache says ₹120, the database ₹150, and it stays that way until the key expires.</b> Two writers raced, and the slower one overwrote the cache with an older value. Updating the cache on write is fragile; prefer deleting the key.'
        : m === 'delete'
          ? '<b>Stale again, even with delete-on-write.</b> A reader fetched the old price before the write, and put it in the cache <i>after</i> the delete. Rare, but real at scale. Always keep a TTL as a safety net; leases or versioned writes close the gap.'
          : '<b>Correct.</b> The delete invalidated the reader\'s lease, so its late SET with the old value was refused, and the next reader filled the cache with ₹150. Facebook described this lease mechanism for memcache in 2013.';
    }
    return true;
  }
  $('r-step').addEventListener('click', step);
  $('r-reset').addEventListener('click', reset);
  const play = LSN.scenario(async (s) => { reset(); while (step()) await s.wait(700); });
  $('r-all').addEventListener('click', () => play());
  reset();

  LSN.quiz($('quiz'), [
    { q: 'What is a cache stampede?', opts: ['Many requests miss the same expired key at once and all hit the database', 'The cache running out of memory', 'Two caches disagreeing', 'A cache that never expires'], why: 'Also called the thundering herd or dog-piling.' },
    { q: 'Which approach serves a slightly old value while one request refreshes it?', opts: ['Stale-while-revalidate', 'Write-through', 'Single-flight lock', 'Cache-aside without TTL'], why: 'Nobody waits, at the cost of brief staleness.' },
    { q: 'Why is "delete the key on write" preferred over "update the cache on write"?', opts: ['Concurrent writers can leave an older value in the cache when updating', 'Deleting is faster', 'Updating is not supported', 'It avoids the database'], why: 'Deletes are idempotent; the next read loads the latest value.' },
    { q: 'Why keep a TTL even with careful invalidation?', opts: ['Races and missed deletes eventually heal when the key expires', 'TTLs make reads faster', 'Redis requires one', 'To save memory only'], why: 'The TTL bounds how long any inconsistency can last.' },
  ]);
}
