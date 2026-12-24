// In-Process Cache Lab: eviction policies under scan pollution, and multi-instance coherence.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Workload ──
  const KEYS = 20000;
  const N = 60000;
  const SCAN_AT = 30000;
  const SCAN = 6000;
  const trace = (() => {
    const rnd = LSN.rng(31);
    const cdf = [];
    let acc = 0;
    for (let i = 1; i <= KEYS; i++) { acc += 1 / i ** 0.9; cdf.push(acc); }
    const pick = () => { const x = rnd() * acc; let lo = 0; let hi = KEYS - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < x) lo = mid + 1; else hi = mid; } return lo; };
    const out = [];
    let s = 0;
    for (let i = 0; i < N; i++) {
      // during the export, every other request is a cold, never-repeated key
      if (i >= SCAN_AT && s < SCAN && i % 2) out.push(100000 + s++);
      else out.push(pick());
    }
    return out;
  })();

  // ── Policies ──
  function fifo(size) { const m = new Map(); return (k) => { if (m.has(k)) return true; m.set(k, 1); if (m.size > size) m.delete(m.keys().next().value); return false; }; }
  function lru(size) { const m = new Map(); return (k) => { if (m.has(k)) { m.delete(k); m.set(k, 1); return true; } m.set(k, 1); if (m.size > size) m.delete(m.keys().next().value); return false; }; }
  function lfu(size) {
    const freq = new Map();
    const buckets = new Map();
    let min = 0;
    const add = (k, f) => { if (!buckets.has(f)) buckets.set(f, new Map()); buckets.get(f).set(k, 1); };
    return (k) => {
      if (freq.has(k)) {
        const f = freq.get(k);
        buckets.get(f).delete(k);
        if (!buckets.get(f).size) { buckets.delete(f); if (min === f) min = f + 1; }
        freq.set(k, f + 1);
        add(k, f + 1);
        return true;
      }
      if (freq.size >= size) {
        const b = buckets.get(min);
        const victim = b.keys().next().value;
        b.delete(victim);
        if (!b.size) buckets.delete(min);
        freq.delete(victim);
      }
      freq.set(k, 1);
      add(k, 1);
      min = 1;
      return false;
    };
  }
  // TinyLFU-style: an LRU whose newcomers must beat the victim's (decaying) popularity to get in
  function tiny(size) {
    const m = new Map();
    const seen = new Map();
    let ops = 0;
    return (k) => {
      seen.set(k, (seen.get(k) || 0) + 1);
      if (++ops % (size * 10) === 0) seen.forEach((v, key) => { if (v > 1) seen.set(key, v >> 1); else seen.delete(key); });
      if (m.has(k)) { m.delete(k); m.set(k, 1); return true; }
      if (m.size < size) { m.set(k, 1); return false; }
      const victim = m.keys().next().value;
      if ((seen.get(k) || 0) > (seen.get(victim) || 0)) { m.delete(victim); m.set(k, 1); }
      return false;
    };
  }
  const POL = [['FIFO', fifo, '#8A94A6'], ['LRU', lru, '#2F6BD8'], ['LFU', lfu, '#C2571A'], ['TinyLFU (Caffeine)', tiny, '#1E8E5A']];
  const size = LSN.range('e-size', (v) => `${LSN.fmt(v, 0)} entries`, () => evict());
  $('e-leg').innerHTML = POL.map(([name, , c]) => `<span><i style="background:${c}"></i>${name}</span>`).join('');
  function evict() {
    const sz = size.get();
    const W = 2000;
    const results = POL.map(([name, make, color]) => {
      const get = make(sz);
      // hit ratio of regular requests only: the export's one-off keys can never hit under any policy
      let hits = 0;
      let reg = 0;
      let win = 0;
      let winN = 0;
      const series = [];
      trace.forEach((k, i) => {
        const h = get(k);
        if (k < KEYS) { reg++; winN++; if (h) { hits++; win++; } }
        if ((i + 1) % W === 0) { series.push(win / winN * 100); win = 0; winN = 0; }
      });
      return { name, color, series, overall: hits / reg };
    });
    LSN.chart($('e-chart'), results.map((r) => ({ data: r.series, color: r.color })), { max: 100, min: 0, fmt: (v) => `${Math.round(v)}%`, xlab: ['start', `${N / 1000}k requests`], marks: [{ x: SCAN_AT / W, label: 'export starts', color: LSN.css('--muted') }] });
    LSN.bars($('e-bars'), results.map((r) => ({ label: r.name, value: r.overall * 100, color: r.color, note: 'of regular requests hit' })), { max: 100, fmt: (v) => `${v.toFixed(1)}%` });
    const lruR = results[1];
    const lfuR = results[2];
    const tinyR = results[3];
    $('e-res').className = 'verdict good';
    $('e-res').innerHTML = `The lines show how often <i>regular</i> requests hit. During the export, LRU and FIFO fill up with one-off keys, so regular requests start missing too. LFU ignores the scan (one-off keys have a count of 1) but can hold on to keys that were popular long ago. TinyLFU only admits a new key if it is more popular than the one it would evict, so the scan barely touches it: <b>${(tinyR.overall * 100).toFixed(1)}% vs ${(lruR.overall * 100).toFixed(1)}% for LRU</b>${lfuR.overall > tinyR.overall ? ' (LFU edges ahead on this stable workload)' : ''}. This is the policy Caffeine uses. ${sz >= 2000 ? 'With a big cache the gap narrows: capacity covers mistakes.' : ''}`;
  }
  evict();

  // ── Coherence ──
  const cm = LSN.seg($('c-mode'), () => { f.reset(); coh(); });
  const f = LSN.flow($('c-flow'), {
    h: 240,
    nodes: [['i1', 'Instance 1', 80, 40, 'server', 110], ['i2', 'Instance 2', 80, 125, 'server', 110], ['i3', 'Instance 3', 80, 210, 'server', 110], ['r', 'Redis', 300, 125, 'cache', 100], ['db', 'Database', 480, 125, 'db', 110]],
  });
  const NUM = {
    ttl: { stale: 2 * 300 * 30, win: '60 s', hop: '~0.001 ms' },
    pubsub: { stale: 2 * 300 * 0.005, win: '~5 ms (if the message arrives)', hop: '~0.001 ms' },
    l2: { stale: 2 * 300 * 2.5, win: '5 s', hop: '~0.001 ms (L1), ~0.5 ms (L2)' },
  };
  function coh() {
    const m = cm.get();
    const n = NUM[m];
    LSN.stat('c-t-stale', LSN.fmt(Math.round(n.stale), 0), n.stale > 5000 ? 'bad' : n.stale > 100 ? 'warn' : 'good');
    LSN.stat('c-t-win', n.win, m === 'ttl' ? 'bad' : 'good');
    LSN.stat('c-t-hop', n.hop);
    const NOTE = {
      ttl: '<b>Instance 1 updates its own cache, but instances 2 and 3 keep serving the old price until their copies expire</b>, on average 30 s later. Two users refreshing the same page can see two prices.',
      pubsub: '<b>Instance 1 publishes "product 7 changed"; every instance evicts its copy within milliseconds.</b> Keep a TTL anyway: pub/sub messages are fire-and-forget, and an instance that was briefly disconnected misses them.',
      l2: '<b>A tiny L1 TTL bounds staleness to 5 s</b>, and the shared Redis (L2) is invalidated on write, so after an L1 miss everyone gets the new price. Most reads still never leave the process.',
    };
    $('c-res').className = `verdict ${m === 'ttl' ? 'bad' : 'good'}`;
    $('c-res').innerHTML = NOTE[m];
  }
  const go = LSN.scenario(async (s) => {
    f.reset();
    const m = cm.get();
    ['i1', 'i2', 'i3'].forEach((i) => f.status(i, 'cache: ₹499'));
    await s.send(f, 'i1', 'db', 'UPDATE price = 549');
    f.status('i1', 'cache: ₹549');
    if (m === 'ttl') {
      f.status('i2', 'cache: ₹499 (stale)');
      f.status('i3', 'cache: ₹499 (stale)');
      f.state('i2', 'on');
      f.state('i3', 'on');
      return;
    }
    if (m === 'l2') await s.send(f, 'i1', 'r', 'DEL product:7', 'b');
    await s.send(f, 'i1', 'r', 'PUBLISH invalidate product:7', 'a');
    if (m === 'l2') {
      f.status('i2', '₹499 for ≤ 5 s');
      f.status('i3', '₹499 for ≤ 5 s');
      await s.wait(900);
      await Promise.all(['i2', 'i3'].map((i) => s.send(f, i, 'r', 'L1 expired: GET').then(() => s.send(f, 'r', i, 'miss → load ₹549', 'g')).then(() => f.status(i, 'cache: ₹549'))));
      return;
    }
    await Promise.all(['i2', 'i3'].map((i) => s.send(f, 'r', i, 'evict product:7', 'a').then(() => f.status(i, 'evicted → reloads ₹549'))));
  });
  $('c-go').addEventListener('click', () => go());
  coh();

  LSN.quiz($('quiz'), [
    { q: 'Why does a one-off scan hurt an LRU cache?', opts: ['Each new key becomes "most recently used" and pushes popular keys out', 'LRU cannot store cold keys', 'Scans are slower than reads', 'LRU counts frequency'], why: 'Recency alone cannot tell one-hit wonders from popular keys.' },
    { q: 'What does TinyLFU add on top of LRU?', opts: ['An admission check: a newcomer must be more popular than the entry it would evict', 'A bigger cache', 'Write-behind', 'Replication'], why: 'Frequency estimates keep one-off keys out.' },
    { q: 'Three instances each cache data in memory. What is the main risk?', opts: ['They serve different, stale values after a write', 'They use too little memory', 'They cannot share CPU', 'They block each other'], why: 'Local caches need invalidation messages or short TTLs.' },
    { q: 'What is a two-tier (L1 + L2) cache?', opts: ['A small in-process cache in front of a shared cache like Redis', 'Two Redis clusters', 'A cache with two TTLs per key', 'Browser and CDN caches'], why: 'L1 avoids network hops; L2 is shared and easy to invalidate.' },
  ]);
}
