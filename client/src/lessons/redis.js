// Redis Lab: an in-browser command emulator, persistence crash model, cluster slots.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Emulator ──
  const db = new Map(); // key -> { t: 'string'|'list'|'set'|'zset'|'hash', v, exp }
  const now = () => Date.now();
  const live = (k) => { const e = db.get(k); if (e && e.exp && e.exp <= now()) { db.delete(k); return undefined; } return e; };
  class RErr extends Error {}
  const WRONG = 'WRONGTYPE Operation against a key holding the wrong kind of value';
  const get = (k, t) => { const e = live(k); if (e && e.t !== t) throw new RErr(WRONG); return e; };
  const make = (k, t, v) => { let e = get(k, t); if (!e) { e = { t, v }; db.set(k, e); } return e; };
  const int = (x) => { if (!/^-?\d+$/.test(x)) throw new RErr('ERR value is not an integer or out of range'); return parseInt(x, 10); };
  const num = (x) => { const n = Number(x); if (Number.isNaN(n)) throw new RErr('ERR value is not a valid float'); return n; };
  const glob = (p) => new RegExp(`^${p.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
  const I = (n) => ({ int: n });
  const zsorted = (e) => [...e.v.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const range = (arr, a, b) => { const n = arr.length; let s = int(a); let t = int(b); if (s < 0) s += n; if (t < 0) t += n; return arr.slice(Math.max(0, s), Math.min(n - 1, t) + 1); };
  const argc = (args, n) => { if (args.length < n) throw new RErr('ERR wrong number of arguments'); };
  const CMDS = {
    PING: () => 'PONG',
    FLUSHALL: () => { db.clear(); return 'OK'; },
    SET: ([k, v, ...o]) => {
      argc([k, v], 2);
      const up = o.map((x) => x.toUpperCase());
      if (up.includes('NX') && live(k)) return null;
      const ex = up.indexOf('EX');
      db.set(k, { t: 'string', v, exp: ex >= 0 ? now() + int(o[ex + 1]) * 1000 : 0 });
      return 'OK';
    },
    GET: ([k]) => { const e = get(k, 'string'); return e ? e.v : null; },
    DEL: (ks) => I(ks.filter((k) => live(k) && db.delete(k)).length),
    EXISTS: (ks) => I(ks.filter((k) => live(k)).length),
    EXPIRE: ([k, s]) => { const e = live(k); if (!e) return I(0); e.exp = now() + int(s) * 1000; return I(1); },
    TTL: ([k]) => { const e = live(k); if (!e) return I(-2); if (!e.exp) return I(-1); return I(Math.ceil((e.exp - now()) / 1000)); },
    INCRBY: ([k, by]) => { const e = get(k, 'string'); const v = (e ? int(e.v) : 0) + int(by); if (e) e.v = String(v); else db.set(k, { t: 'string', v: String(v), exp: 0 }); return I(v); },
    INCR: ([k]) => CMDS.INCRBY([k, '1']),
    DECR: ([k]) => CMDS.INCRBY([k, '-1']),
    TYPE: ([k]) => { const e = live(k); return { status: e ? e.t : 'none' }; },
    KEYS: ([p]) => [...db.keys()].filter((k) => live(k) && glob(p || '*').test(k)).sort(),
    LPUSH: ([k, ...vs]) => { argc(vs, 1); const e = make(k, 'list', []); vs.forEach((v) => e.v.unshift(v)); return I(e.v.length); },
    RPUSH: ([k, ...vs]) => { argc(vs, 1); const e = make(k, 'list', []); e.v.push(...vs); return I(e.v.length); },
    LPOP: ([k]) => { const e = get(k, 'list'); if (!e) return null; const v = e.v.shift(); if (!e.v.length) db.delete(k); return v; },
    RPOP: ([k]) => { const e = get(k, 'list'); if (!e) return null; const v = e.v.pop(); if (!e.v.length) db.delete(k); return v; },
    LRANGE: ([k, a, b]) => { const e = get(k, 'list'); return e ? range(e.v, a, b) : []; },
    LLEN: ([k]) => { const e = get(k, 'list'); return I(e ? e.v.length : 0); },
    SADD: ([k, ...ms]) => { argc(ms, 1); const e = make(k, 'set', new Set()); const n = e.v.size; ms.forEach((m) => e.v.add(m)); return I(e.v.size - n); },
    SREM: ([k, ...ms]) => { const e = get(k, 'set'); if (!e) return I(0); const n = ms.filter((m) => e.v.delete(m)).length; if (!e.v.size) db.delete(k); return I(n); },
    SMEMBERS: ([k]) => { const e = get(k, 'set'); return e ? [...e.v] : []; },
    SISMEMBER: ([k, m]) => { const e = get(k, 'set'); return I(e && e.v.has(m) ? 1 : 0); },
    SCARD: ([k]) => { const e = get(k, 'set'); return I(e ? e.v.size : 0); },
    SINTER: (ks) => { const sets = ks.map((k) => get(k, 'set')); if (sets.some((x) => !x)) return []; return [...sets[0].v].filter((m) => sets.every((x) => x.v.has(m))); },
    ZADD: ([k, ...sm]) => { if (!sm.length || sm.length % 2) throw new RErr('ERR syntax error'); const e = make(k, 'zset', new Map()); let added = 0; for (let i = 0; i < sm.length; i += 2) { if (!e.v.has(sm[i + 1])) added++; e.v.set(sm[i + 1], num(sm[i])); } return I(added); },
    ZINCRBY: ([k, inc, m]) => { const e = make(k, 'zset', new Map()); const v = (e.v.get(m) || 0) + num(inc); e.v.set(m, v); return String(v); },
    ZSCORE: ([k, m]) => { const e = get(k, 'zset'); return e && e.v.has(m) ? String(e.v.get(m)) : null; },
    ZRANK: ([k, m]) => { const e = get(k, 'zset'); if (!e || !e.v.has(m)) return null; return I(zsorted(e).findIndex(([x]) => x === m)); },
    ZRANGE: ([k, a, b, w], rev) => { const e = get(k, 'zset'); if (!e) return []; let arr = zsorted(e); if (rev) arr = arr.reverse(); const sel = range(arr, a, b); return w && w.toUpperCase() === 'WITHSCORES' ? sel.flatMap(([m, s]) => [m, String(s)]) : sel.map(([m]) => m); },
    ZREVRANGE: (args) => CMDS.ZRANGE(args, true),
    HSET: ([k, ...fv]) => { if (!fv.length || fv.length % 2) throw new RErr('ERR wrong number of arguments for \'hset\' command'); const e = make(k, 'hash', new Map()); let added = 0; for (let i = 0; i < fv.length; i += 2) { if (!e.v.has(fv[i])) added++; e.v.set(fv[i], fv[i + 1]); } return I(added); },
    HGET: ([k, f]) => { const e = get(k, 'hash'); return e && e.v.has(f) ? e.v.get(f) : null; },
    HGETALL: ([k]) => { const e = get(k, 'hash'); return e ? [...e.v].flat() : []; },
    HDEL: ([k, ...fs]) => { const e = get(k, 'hash'); if (!e) return I(0); const n = fs.filter((x) => e.v.delete(x)).length; if (!e.v.size) db.delete(k); return I(n); },
    HINCRBY: ([k, f, by]) => { const e = make(k, 'hash', new Map()); const v = int(e.v.get(f) || '0') + int(by); e.v.set(f, String(v)); return I(v); },
  };
  const tokenize = (line) => {
    const out = [];
    const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(line))) out.push(m[1] != null ? m[1].replace(/\\(.)/g, '$1') : m[2] != null ? m[2] : m[3]);
    return out;
  };
  const show = (r) => {
    if (r === null || r === undefined) return '(nil)';
    if (typeof r === 'object' && 'int' in r) return `(integer) ${r.int}`;
    if (typeof r === 'object' && 'status' in r) return r.status;
    if (Array.isArray(r)) return r.length ? r.map((x, i) => `${i + 1}) "${x}"`).join('\n') : '(empty array)';
    if (r === 'OK' || r === 'PONG') return r;
    return `"${r}"`;
  };
  const out = $('c-out');
  function exec(line) {
    const [cmd, ...args] = tokenize(line);
    if (!cmd) return;
    let text;
    let err = false;
    try {
      const fn = CMDS[cmd.toUpperCase()];
      if (!fn) throw new RErr(`ERR unknown command '${cmd}'`);
      text = show(fn(args));
    } catch (e) {
      if (!(e instanceof RErr)) throw e;
      text = `(error) ${e.message}`;
      err = true;
    }
    out.insertAdjacentHTML('beforeend', `<div style="animation:lg-in .25s both"><span style="color:var(--muted)">&gt; </span><b>${LSN.esc(line)}</b>\n<span style="color:${err ? 'var(--bad)' : 'inherit'}">${LSN.esc(text)}</span></div>`);
    out.scrollTop = out.scrollHeight;
  }
  $('c-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('c-in').value.trim(); if (v) exec(v); $('c-in').value = ''; });
  const PRE = {
    cache: ['SET product:42 \'{"name":"Lamp","price":499}\' EX 30', 'GET product:42', 'TTL product:42', 'GET product:99'],
    rate: ['INCR rate:ana:1204', 'EXPIRE rate:ana:1204 60', 'INCR rate:ana:1204', 'INCR rate:ana:1204', 'TTL rate:ana:1204'],
    board: ['ZADD board 120 ana 95 ben 180 chen 60 dev', 'ZINCRBY board 100 ben', 'ZREVRANGE board 0 2 WITHSCORES', 'ZRANK board dev'],
    queue: ['RPUSH jobs email:1 email:2 email:3', 'LPOP jobs', 'LRANGE jobs 0 -1', 'LLEN jobs'],
    session: ['HSET session:9f2c user ana cart_items 3 theme dark', 'EXPIRE session:9f2c 1800', 'HINCRBY session:9f2c cart_items 1', 'HGETALL session:9f2c', 'GET session:9f2c'],
    clear: ['FLUSHALL', 'KEYS *'],
  };
  const NOTE = {
    cache: 'A cached value that deletes itself after 30 s. GET on a missing key returns (nil): a cache miss, so the app would read the database and SET it again.',
    rate: 'One counter per user per minute. INCR is atomic, so concurrent requests never lose a count; EXPIRE cleans up old windows. Block the request when the count passes the limit.',
    board: 'A sorted set keeps members ordered by score. ZINCRBY updates a score in O(log n), and the top 3 is one command, however many players there are.',
    queue: 'A list as a FIFO queue: producers RPUSH, workers LPOP (or BLPOP to wait). For durable queues with acknowledgements, use Streams.',
    session: 'A hash stores fields under one key. Note the last command: GET on a hash is a WRONGTYPE error, because every key has exactly one type.',
    clear: '',
  };
  $('c-pre').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b) return;
    PRE[b.dataset.p].forEach(exec);
    if (NOTE[b.dataset.p]) { out.insertAdjacentHTML('beforeend', `<div style="color:var(--muted);font-family:var(--f-body,inherit);margin:4px 0 10px"># ${NOTE[b.dataset.p]}</div>`); out.scrollTop = out.scrollHeight; }
  });
  exec('PING');

  // ── Persistence ──
  const pm = LSN.seg($('p-mode'), () => persist());
  const pt = LSN.range('p-t', (v) => `${v} s`, () => persist());
  const RATE = 1000;
  const risk = (m, t) => {
    if (m === 'none') return t * RATE;
    if (m === 'rdb') return (t % 60) * RATE;
    if (m === 'aofno') return (t % 30) * RATE;
    if (m === 'aofsec') return Math.min(1, t % 1 || 1) * RATE;
    return 0;
  };
  function persist() {
    const m = pm.get();
    const T = pt.get();
    const series = Array.from({ length: 300 }, (_, t) => risk(m, t));
    LSN.chart($('p-chart'), [{ data: series, color: LSN.css('--bad'), fill: true }], { max: m === 'none' ? 300000 : 60000, xlab: ['0 s', '300 s'], marks: [{ x: T, label: 'crash', color: LSN.css('--ink') || '#000' }] });
    const lost = Math.round(risk(m, T));
    LSN.stat('p-t-lost', LSN.fmt(lost, 0), lost > 5000 ? 'bad' : lost ? 'warn' : 'good');
    LSN.stat('p-t-max', m === 'aofall' ? '~5k <small>/s on SSD</small>' : '100k+ <small>/s</small>', m === 'aofall' ? 'warn' : 'good');
    LSN.stat('p-t-boot', m === 'none' ? 'empty' : m === 'rdb' ? '~1 min' : '~4 min <small>(replays the log)</small>', m === 'none' ? 'bad' : 'good');
    const NOTE = {
      none: '<b>Everything since start-up is gone.</b> Fine for a pure cache that can be rebuilt from the database; never for data that only lives in Redis.',
      rdb: `<b>Up to a minute of writes lost</b> (here ${LSN.fmt(lost, 0)}). Snapshots are compact and load fast, and the fork that writes them barely slows Redis down. Good for backups and caches.`,
      aofno: '<b>The OS flushes when it likes (about every 30 s on Linux)</b>, so a power cut can lose that much. Fast, but not much safer than snapshots.',
      aofsec: '<b>At most about one second of writes lost</b>, with almost no throughput cost. The usual production choice, often combined with RDB for fast restarts and backups.',
      aofall: '<b>Nothing acknowledged is lost</b>, because every write waits for the disk. Throughput drops to what the disk can fsync. Use only when you truly cannot lose a write; often a real database fits better.',
    };
    $('p-res').className = `verdict ${lost > 5000 ? 'bad' : lost ? 'warn' : 'good'}`;
    $('p-res').innerHTML = NOTE[m];
  }
  persist();

  // ── Cluster slots ──
  const crc16 = (s) => { let c = 0; for (const b of new TextEncoder().encode(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; };
  const hashPart = (k) => { const a = k.indexOf('{'); if (a < 0) return k; const b = k.indexOf('}', a + 1); return b > a + 1 ? k.slice(a + 1, b) : k; };
  const slot = (k) => crc16(hashPart(k)) % 16384;
  const NODES = [['Node A', 0, 5460], ['Node B', 5461, 10922], ['Node C', 10923, 16383]];
  const node = (s) => NODES.findIndex(([, a, b]) => s >= a && s <= b);
  function slots() {
    const ka = $('k-a').value.trim();
    const kb = $('k-b').value.trim();
    const sa = slot(ka);
    const sb = slot(kb);
    $('k-nodes').innerHTML = NODES.map(([name, a, b], i) => `<div class="col"><h4>${name}</h4><small>slots ${LSN.fmt(a, 0)}–${LSN.fmt(b, 0)}</small><div class="cells" style="margin-top:6px">${[[ka, sa], [kb, sb]].filter(([, s]) => node(s) === i).map(([k, s]) => `<span class="cell on pop">${LSN.esc(k)}<br><small>slot ${s}${hashPart(k) !== k ? ` (hashed "${LSN.esc(hashPart(k))}")` : ''}</small></span>`).join('') || '<small>–</small>'}</div></div>`).join('');
    const same = sa === sb;
    $('k-res').className = `verdict ${same ? 'good' : 'bad'}`;
    $('k-res').innerHTML = same
      ? `<b>Same slot (${sa}).</b> <code>MSET</code>, <code>MULTI</code> transactions and Lua scripts over both keys work, because one node owns both.`
      : `<code>MSET ${LSN.esc(ka)} … ${LSN.esc(kb)} …</code> → <b>(error) CROSSSLOT Keys in request don't hash to the same slot.</b> Slots ${sa} and ${sb}${node(sa) !== node(sb) ? ' even live on different nodes' : ''}. Click "Use hash tags".`;
  }
  ['k-a', 'k-b'].forEach((id) => $(id).addEventListener('input', slots));
  $('k-tag').addEventListener('click', () => { $('k-a').value = '{user:42}:profile'; $('k-b').value = '{user:42}:cart'; slots(); });
  slots();

  LSN.quiz($('quiz'), [
    { q: 'Which Redis structure suits a live leaderboard?', opts: ['Sorted set', 'List', 'Plain string', 'Set'], why: 'Members stay ordered by score; top-N is one command.' },
    { q: 'Why is INCR safe for a rate limiter with many app servers?', opts: ['Redis runs commands one at a time, so each increment is atomic', 'It uses a lock file', 'Each server has its own counter', 'It retries on conflict'], why: 'No read-modify-write race in the application.' },
    { q: 'With AOF and appendfsync everysec, how much can a crash lose?', opts: ['About one second of writes', 'Nothing', 'Everything since the last snapshot', 'The whole dataset'], why: 'The log is flushed to disk once a second.' },
    { q: 'How do you make two keys land in the same Redis Cluster slot?', opts: ['Give them the same hash tag, like {user:42}:cart', 'Use the same TTL', 'Put them in one database number', 'Use SELECT'], why: 'Only the part inside the braces is hashed.' },
  ]);
}
