// Memcached Lab: slab classes and waste, get/set vs gets/cas, server loss under two hashing schemes.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Slabs ──
  const fac = LSN.range('m-f', (v) => v.toFixed(2), () => slabs());
  const mix = LSN.seg($('m-mix'), () => slabs());
  const ITEM_OVERHEAD = 48; // key + item header, roughly
  function sizes(kind) {
    const rnd = LSN.rng(5);
    return Array.from({ length: 5000 }, () => {
      if (kind === 'small') return 300 + Math.floor(rnd() * 400);
      if (kind === 'pages') return 8000 + Math.floor(rnd() * 6000);
      return Math.floor(50 * (400 ** rnd())); // log-uniform 50 B – 20 KB
    });
  }
  function slabs() {
    const f = fac.get();
    const classes = [];
    for (let c = 96; c < 1048576; c = Math.ceil((c * f) / 8) * 8) classes.push(c);
    classes.push(1048576);
    const used = new Map();
    let total = 0;
    let wasted = 0;
    sizes(mix.get()).forEach((v) => {
      const need = v + ITEM_OVERHEAD;
      const chunk = classes.find((c) => c >= need);
      const u = used.get(chunk) || { n: 0, waste: 0 };
      u.n++;
      u.waste += chunk - need;
      used.set(chunk, u);
      total += chunk;
      wasted += chunk - need;
    });
    const top = [...used.entries()].sort((a, b) => a[0] - b[0]);
    const show = top.length > 12 ? top.filter((_, i) => i % Math.ceil(top.length / 12) === 0) : top;
    const kb = (b) => (b >= 1024 ? `${(b / 1024).toFixed(b >= 10240 ? 0 : 1)} KB` : `${b} B`);
    LSN.bars($('m-bars'), show.map(([chunk, u]) => ({ label: `${kb(chunk)} chunks`, value: u.n, color: u.waste / (u.n * chunk) > 0.15 ? 'var(--warn)' : 'var(--good)', note: `${Math.round(u.waste / (u.n * chunk) * 100)}% wasted` })), { fmt: (v) => `${LSN.fmt(v, 0)} items` });
    LSN.stat('m-t-cls', classes.length, classes.length > 60 ? 'warn' : 'good');
    const w = wasted / total;
    LSN.stat('m-t-waste', `${Math.round(w * 100)}%`, w > 0.15 ? 'bad' : w > 0.08 ? 'warn' : 'good');
    $('m-res').className = `verdict ${w > 0.15 ? 'warn' : 'good'}`;
    $('m-res').innerHTML = f >= 1.5
      ? `<b>Few, widely spaced classes waste ${Math.round(w * 100)}% of memory</b>: an item just over a chunk size jumps to one ${f.toFixed(2)}× bigger.`
      : f <= 1.1
        ? `<b>Tight classes waste little (${Math.round(w * 100)}%), but there are ${classes.length} of them.</b> Each class gets its own 1 MB pages, so memory spreads thin, and when your value sizes shift, pages stuck in old classes ("slab calcification") cause evictions while memory sits idle. Modern memcached can move pages between classes (slab_reassign/automove).`
        : `${Math.round(w * 100)}% of memory is lost inside chunks. ${mix.get() === 'small' ? 'Values of a predictable size suit a smaller growth factor.' : 'Wide-ranging sizes are where the growth factor matters most.'}`;
  }
  slabs();

  // ── CAS ──
  const cm = LSN.seg($('c-mode'), () => resetC());
  const SC = {
    set: [
      ['a', 'get cart:9 → ["book"]', 'good', (s) => { s.a = ['book']; }],
      ['b', 'get cart:9 → ["book"]', 'good', (s) => { s.b = ['book']; }],
      ['a', 'set cart:9 ["book","lamp"] → STORED', 'good', (s) => { s.val = ['book', 'lamp']; }],
      ['b', 'set cart:9 ["book","mug"] → STORED', 'bad', (s) => { s.val = ['book', 'mug']; }],
    ],
    cas: [
      ['a', 'gets cart:9 → ["book"], cas 41', 'good', (s) => { s.a = ['book']; }],
      ['b', 'gets cart:9 → ["book"], cas 41', 'good', (s) => { s.b = ['book']; }],
      ['a', 'cas cart:9 41 ["book","lamp"] → STORED (now cas 42)', 'good', (s) => { s.val = ['book', 'lamp']; s.cas = 42; }],
      ['b', 'cas cart:9 41 ["book","mug"] → EXISTS (someone changed it)', 'warn', () => {}],
      ['b', 'gets cart:9 → ["book","lamp"], cas 42', 'good', () => {}],
      ['b', 'cas cart:9 42 ["book","lamp","mug"] → STORED', 'good', (s) => { s.val = ['book', 'lamp', 'mug']; s.cas = 43; }],
    ],
  };
  let cs;
  let ci;
  function drawC() { $('c-val').innerHTML = `<span class="cell on pop">cart:9 = [${cs.val.map((x) => `"${x}"`).join(', ')}]${cm.get() === 'cas' ? ` <small>cas ${cs.cas}</small>` : ''}</span>`; }
  function resetC() { cs = { val: ['book'], cas: 41 }; ci = 0; $('c-a').innerHTML = ''; $('c-b').innerHTML = ''; $('c-res').hidden = true; $('c-step').disabled = false; drawC(); }
  function stepC() {
    const sc = SC[cm.get()];
    if (ci >= sc.length) return false;
    const [who, text, tone, fx] = sc[ci++];
    fx(cs);
    $(who === 'a' ? 'c-a' : 'c-b').insertAdjacentHTML('beforeend', `<div class="brow" style="animation:lg-in .3s both"><span class="tag ${tone}">${ci}</span><span class="mono" style="font-size:12px">${LSN.esc(text)}</span></div>`);
    $(who === 'a' ? 'c-b' : 'c-a').insertAdjacentHTML('beforeend', '<div class="brow" style="opacity:.25"><span class="tag">·</span><span><small>…</small></span></div>');
    drawC();
    if (ci >= sc.length) {
      $('c-step').disabled = true;
      const lost = !cs.val.includes('lamp') || !cs.val.includes('mug');
      $('c-res').hidden = false;
      $('c-res').className = `verdict ${lost ? 'bad' : 'good'}`;
      $('c-res').innerHTML = lost
        ? '<b>The lamp vanished.</b> Both apps read the same cart and each wrote back its own version; the last write won. Nothing told App 2 that its copy was out of date.'
        : '<b>Both items kept.</b> The cas token is a version number. App 2\'s write was refused because the cart had changed, so it re-read and retried. This is optimistic locking, built into memcached.';
    }
    return true;
  }
  $('c-step').addEventListener('click', stepC);
  $('c-reset').addEventListener('click', resetC);
  const playC = LSN.scenario(async (s) => { resetC(); while (stepC()) await s.wait(650); });
  $('c-all').addEventListener('click', () => playC());
  resetC();

  // ── Server loss ──
  const lm = LSN.seg($('l-mode'), () => lost());
  const fnv = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
  const KEYS = Array.from({ length: 1000 }, (_, i) => `user:${i}`);
  const COL = ['#2F6BD8', '#1E8E5A', '#C2571A', '#7A3FC4'];
  function owners(servers, mode) {
    if (mode === 'mod') return KEYS.map((k) => servers[fnv(k) % servers.length]);
    const pts = servers.flatMap((s) => Array.from({ length: 100 }, (_, i) => [fnv(`s${s}-${i}`), s])).sort((a, b) => a[0] - b[0]);
    return KEYS.map((k) => { const h = fnv(k); const p = pts.find((x) => x[0] >= h) || pts[0]; return p[1]; });
  }
  function lost() {
    const m = lm.get();
    const before = owners([0, 1, 2, 3], m);
    const after = owners([0, 1, 3], m);
    const moved = KEYS.filter((_, i) => before[i] !== after[i]).length;
    $('l-cells').innerHTML = KEYS.slice(0, 400).map((_, i) => `<span title="${KEYS[i]}" style="width:9px;height:9px;border-radius:2px;background:${before[i] !== after[i] ? 'var(--bad)' : COL[after[i]]}"></span>`).join('');
    LSN.stat('l-t-miss', `${Math.round(moved / 10)}%`, moved > 400 ? 'bad' : 'warn');
    LSN.stat('l-t-db', `${LSN.fmt(Math.round(50000 * moved / 1000), 0)}/s`, moved > 400 ? 'bad' : 'warn');
    const onDead = before.filter((s) => s === 2).length;
    $('l-res').className = `verdict ${moved > 400 ? 'bad' : 'good'}`;
    $('l-res').innerHTML = m === 'mod'
      ? `<b>${Math.round(moved / 10)}% of keys now map to a different server</b> (red), not just the ${Math.round(onDead / 10)}% that lived on the dead one. N changed from 4 to 3, so almost every key's "mod N" changed. The cache is effectively empty and the database takes the full load.`
      : `<b>Only the keys that lived on server 3 move</b> (${Math.round(moved / 10)}%, red). Everything else still hits. This is why memcached clients use consistent hashing (ketama).`;
  }
  lost();

  LSN.quiz($('quiz'), [
    { q: 'Why does memcached use slab classes?', opts: ['Fixed-size chunks avoid memory fragmentation from many allocations', 'To compress values', 'To replicate data', 'To sort keys'], why: 'The trade-off is some wasted space inside each chunk.' },
    { q: 'What does a cas command do?', opts: ['Stores the value only if it has not changed since your gets', 'Compresses and stores', 'Sets a value in all servers', 'Deletes a key safely'], why: 'Check-and-set, using the token gets returned.' },
    { q: 'Who decides which memcached server holds a key?', opts: ['The client library, by hashing the key', 'The servers, by voting', 'A central coordinator', 'DNS'], why: 'Servers are independent and unaware of each other.' },
    { q: 'Redis vs memcached: which is true?', opts: ['Memcached is a simpler, multi-threaded cache of strings; Redis adds data types, persistence and replication', 'Memcached persists to disk', 'Redis has no expiry', 'Memcached supports sorted sets'], why: 'Pick memcached for plain, very large caches; Redis when you need its features.' },
  ]);
}
