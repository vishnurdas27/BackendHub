// Algorithms Lab: Bloom filter, consistent hashing ring, token vs leaky bucket.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const fnv = (s, seed = 2166136261) => {
    let h = seed >>> 0;
    for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
    return h >>> 0;
  };

  // ── Bloom filter ──
  const m = LSN.range('b-m', (v) => v, () => rebuild());
  const k = LSN.range('b-k', (v) => v, () => rebuild());
  let words = [];
  let bits = [];
  const FRUITS = ['banana', 'cherry', 'grape', 'lemon', 'mango', 'melon', 'orange', 'peach', 'pear', 'plum'];
  const PROBES = ['kiwi', 'lime', 'fig', 'date', 'guava', 'papaya', 'apricot', 'olive', 'quince', 'carrot', 'onion', 'leek', 'bean', 'pea', 'corn', 'kale', 'beet', 'yam', 'okra', 'chard', 'radish', 'turnip', 'squash', 'pumpkin', 'potato', 'tomato', 'garlic', 'ginger', 'celery', 'fennel'];
  // Double hashing: positions h1 + i*h2 (mod m).
  const positions = (w) => {
    const h1 = fnv(w);
    const h2 = (fnv(w, 0x9747b28c) | 1) >>> 0;
    return Array.from({ length: k.get() }, (_, i) => (h1 + i * h2) % m.get());
  };
  function draw(hl = [], tone = 'warn') {
    $('b-bits').innerHTML = bits.map((b, i) => `<span class="cell ${hl.includes(i) ? `${tone} pop` : b ? 'on' : ''}" style="min-width:26px;height:26px;padding:0;font-size:10px">${i}</span>`).join('');
    const n = words.length;
    const set = bits.filter(Boolean).length;
    const fp = (1 - Math.exp(-k.get() * n / m.get())) ** k.get();
    LSN.stat('b-t-n', n);
    LSN.stat('b-t-fill', `${Math.round(set / m.get() * 100)}%`);
    LSN.stat('b-t-fp', `${(fp * 100).toFixed(fp < 0.01 ? 2 : 1)}%`, fp > 0.2 ? 'bad' : fp > 0.05 ? 'warn' : 'good');
  }
  function rebuild() {
    bits = Array(m.get()).fill(false);
    words.forEach((w) => positions(w).forEach((p) => { bits[p] = true; }));
    draw();
  }
  const res = (cls, html) => { $('b-res').hidden = false; $('b-res').className = `verdict ${cls}`; $('b-res').innerHTML = html; };
  const word = () => $('b-word').value.trim().toLowerCase();
  function add(w) {
    if (!w) return;
    if (!words.includes(w)) words.push(w);
    const pos = positions(w);
    pos.forEach((p) => { bits[p] = true; });
    draw(pos, 'good');
    res('good', `Added <b>${LSN.esc(w)}</b>: set bits ${pos.join(', ')}.`);
  }
  function check(w) {
    const pos = positions(w);
    const all = pos.every((p) => bits[p]);
    const really = words.includes(w);
    draw(pos, all ? (really ? 'good' : 'bad') : 'warn');
    if (!all) res('good', `<b>${LSN.esc(w)}: definitely not in the set.</b> Bit${pos.filter((p) => !bits[p]).length > 1 ? 's' : ''} ${pos.filter((p) => !bits[p]).join(', ')} ${pos.filter((p) => !bits[p]).length > 1 ? 'are' : 'is'} clear. No false negatives, ever.`);
    else if (really) res('good', `<b>${LSN.esc(w)}: probably in the set</b>, and it really is.`);
    else res('bad', `<b>False positive!</b> All of ${pos.join(', ')} were set by other words, so the filter says "probably yes" for ${LSN.esc(w)}, which was never added. A database would do one unnecessary disk read. More bits, or a well-chosen k, make this rarer.`);
    return all && !really;
  }
  $('b-add').addEventListener('click', () => add(word()));
  $('b-check').addEventListener('click', () => check(word()));
  $('b-fill').addEventListener('click', () => { FRUITS.forEach((w) => { if (!words.includes(w)) words.push(w); }); rebuild(); res('good', 'Added 10 fruits.'); });
  $('b-hunt').addEventListener('click', () => {
    const hit = PROBES.find((w) => !words.includes(w) && positions(w).every((p) => bits[p]));
    if (hit) { $('b-word').value = hit; check(hit); } else res('good', `None of ${PROBES.length} vegetables triggered a false positive with ${m.get()} bits and ${words.length} items. Add more items or use fewer bits.`);
  });
  $('b-clear').addEventListener('click', () => { words = []; rebuild(); $('b-res').hidden = true; });
  words = ['apple'];
  rebuild();

  // ── Consistent hashing ──
  const vn = LSN.range('r-v', (v) => v, () => ring(null));
  const KEYS = Array.from({ length: 120 }, (_, i) => `user:${i * 7919 % 100000}`);
  const COLORS = ['#2F6BD8', '#1E8E5A', '#C2571A', '#7A3FC4', '#B8326A', '#0E8A9A', '#7A6A12', '#444'];
  let servers = ['s1', 's2', 's3', 's4'];
  const owners = (list, v) => {
    const points = list.flatMap((s) => Array.from({ length: v }, (_, i) => ({ s, h: fnv(`${s}#${i}`) }))).sort((a, b) => a.h - b.h);
    const own = (key) => { const h = fnv(key); const p = points.find((x) => x.h >= h) || points[0]; return p.s; };
    return { points, map: Object.fromEntries(KEYS.map((key) => [key, own(key)])) };
  };
  const modOwners = (list) => Object.fromEntries(KEYS.map((key) => [key, list[fnv(key) % list.length]]));
  function ring(before) {
    const v = vn.get();
    const { points, map } = owners(servers, v);
    const col = (s) => COLORS[(+s.slice(1) - 1) % COLORS.length];
    const xy = (h, r) => { const a = h / 4294967296 * 2 * Math.PI - Math.PI / 2; return [130 + r * Math.cos(a), 130 + r * Math.sin(a)]; };
    $('r-svg').innerHTML = `<circle cx="130" cy="130" r="100" fill="none" stroke="var(--line)" stroke-width="6"/>${KEYS.map((key) => { const [x, y] = xy(fnv(key), 84); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${col(map[key])}"/>`; }).join('')}${points.map((p) => { const [x, y] = xy(p.h, 100); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${v > 10 ? 3.5 : 6}" fill="${col(p.s)}" stroke="#fff" stroke-width="1.5"/>`; }).join('')}<text x="130" y="134" text-anchor="middle" font-size="12" fill="var(--muted)">${KEYS.length} keys</text>`;
    const counts = servers.map((s) => ({ s, n: KEYS.filter((key) => map[key] === s).length }));
    LSN.bars($('r-bars'), counts.map(({ s, n }) => ({ label: s, value: n, color: col(s), note: `${Math.round(n / KEYS.length * 100)}%` })), { max: KEYS.length / 2, fmt: (x) => `${x} keys` });
    const ideal = KEYS.length / servers.length;
    const worst = Math.max(...counts.map((c) => c.n));
    let text = `Busiest server has ${worst} keys, ${(worst / ideal).toFixed(1)}× its fair share.${v === 1 ? ' With one point per server the ring is lumpy: raise the virtual nodes.' : ''}`;
    if (before) {
      const movedRing = KEYS.filter((key) => before.ring[key] !== map[key]).length;
      const movedMod = KEYS.filter((key) => before.mod[key] !== modOwners(servers)[key]).length;
      text = `<b>Keys that moved: ring ${movedRing} of ${KEYS.length} (${Math.round(movedRing / KEYS.length * 100)}%), hash mod N ${movedMod} (${Math.round(movedMod / KEYS.length * 100)}%).</b> ${text}`;
    }
    $('r-res').className = `verdict ${worst / ideal > 1.6 ? 'warn' : 'good'}`;
    $('r-res').innerHTML = text;
  }
  const snapshot = () => ({ ring: owners(servers, vn.get()).map, mod: modOwners(servers) });
  $('r-add').addEventListener('click', () => {
    if (servers.length >= 8) return;
    const before = snapshot();
    const free = [1, 2, 3, 4, 5, 6, 7, 8].find((i) => !servers.includes(`s${i}`));
    servers = [...servers, `s${free}`];
    ring(before);
  });
  $('r-rm').addEventListener('click', () => {
    if (servers.length <= 2) return;
    const before = snapshot();
    servers = servers.slice(0, -1);
    ring(before);
  });
  ring(null);

  // ── Token vs leaky bucket ──
  const rate = LSN.range('t-rate', (v) => `${v} req/s`, () => buckets());
  const cap = LSN.range('t-cap', (v) => v, () => buckets());
  const rnd = LSN.rng(11);
  const ARR = Array.from({ length: 60 }, (_, t) => {
    const burst = (t >= 8 && t < 11) || (t >= 30 && t < 32) || (t >= 47 && t < 52);
    return burst ? 12 + Math.floor(rnd() * 8) : Math.floor(rnd() * 4);
  });
  function buckets() {
    const r = rate.get();
    const c = cap.get();
    let tokens = c;
    let queue = 0;
    let tokDrop = 0;
    let leakDrop = 0;
    let maxWait = 0;
    const tok = [];
    const leak = [];
    ARR.forEach((a) => {
      tokens = Math.min(c, tokens + r);
      const ok = Math.min(a, Math.floor(tokens));
      tokens -= ok;
      tokDrop += a - ok;
      tok.push(ok);
      const room = c - queue;
      const enq = Math.min(a, room);
      leakDrop += a - enq;
      queue += enq;
      const out = Math.min(queue, r);
      queue -= out;
      leak.push(out);
      maxWait = Math.max(maxWait, queue / r);
    });
    LSN.chart($('t-chart'), [
      { data: ARR, color: LSN.css('--line'), bars: true },
      { data: tok, color: LSN.css('--good'), width: 2.5 },
      { data: leak, color: LSN.css('--sc') || LSN.css('--accent'), width: 2.5 },
    ], { max: 20, xlab: ['0 s', '60 s'] });
    const total = ARR.reduce((x, y) => x + y, 0);
    LSN.stat('t-t-tok', `${tokDrop} <small>of ${total}</small>`, tokDrop / total > 0.25 ? 'bad' : 'good');
    LSN.stat('t-t-leak', `${leakDrop} <small>of ${total}</small>`, leakDrop / total > 0.25 ? 'bad' : 'good');
    LSN.stat('t-t-delay', `${maxWait.toFixed(1)} <small>s</small>`, maxWait > 2 ? 'warn' : 'good');
  }
  buckets();

  LSN.sorter($('s-sort'), ['Bloom filter', 'Consistent hashing', 'Token bucket', 'Geohash / Quadtree', 'HyperLogLog', 'Merkle tree'], [
    ['Skip disk reads for keys that are definitely not in an SSTable', 0, 'Cassandra and RocksDB keep a Bloom filter per file.'],
    ['Spread cache keys over servers so adding one does not reshuffle everything', 1, 'Only the neighbour\'s keys move.'],
    ['Allow short bursts but cap an API client at 100 requests per minute', 2, 'Saved tokens absorb the burst; the refill rate caps the average.'],
    ['Find restaurants within 2 km of the user', 3, 'Nearby places share a prefix or tree cell.'],
    ['Count unique visitors per day using 12 KB of memory', 4, 'An estimate with about 1% error instead of storing every id.'],
    ['Find which blocks differ between two replicas without sending all the data', 5, 'Compare hashes from the root down; only differing branches are explored.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'A Bloom filter says an item is not present. How sure is that?', opts: ['Certain: Bloom filters have no false negatives', 'About 99%', 'It depends on k', 'Not at all'], why: 'If the item had been added, all its bits would be set.' },
    { q: 'You add a 5th server. Roughly what share of keys moves with consistent hashing?', opts: ['About 1/5', 'About 4/5', 'All of them', 'None'], why: 'Only the keys the new server takes over move; with hash mod N most keys move.' },
    { q: 'What do virtual nodes fix?', opts: ['Uneven load caused by too few points on the ring', 'Hash collisions', 'Network partitions', 'Slow lookups'], why: 'Many points per server average out the gaps.' },
    { q: 'Token bucket vs leaky bucket: which lets a burst through immediately?', opts: ['Token bucket, up to the tokens saved', 'Leaky bucket', 'Both equally', 'Neither'], why: 'A leaky bucket always drains at a fixed pace, so bursts wait in the queue.' },
  ]);
}
