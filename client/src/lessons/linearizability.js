// Linearizability Lab: a brute-force history checker and follower reads.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── History checker ──
  // Each op: client lane, kind, value written (or read), start, end (time 0..10).
  const OPS = [
    { id: 'w1', lane: 'A', kind: 'w', v: 1, s: 0.5, e: 4 },
    { id: 'r1', lane: 'B', kind: 'r', v: 0, s: 1, e: 2.5 },
    { id: 'r2', lane: 'C', kind: 'r', v: 1, s: 3, e: 5.5 },
    { id: 'w2', lane: 'A', kind: 'w', v: 2, s: 6, e: 8.5 },
    { id: 'r3', lane: 'B', kind: 'r', v: 1, s: 5, e: 7 },
    { id: 'r4', lane: 'C', kind: 'r', v: 2, s: 9, e: 9.8 },
  ];
  const reads = OPS.filter((o) => o.kind === 'r');
  // Search all orders that respect real time; return one that obeys register semantics.
  function check() {
    const order = [];
    const used = new Set();
    let found = null;
    const rec = (val) => {
      if (found) return;
      if (order.length === OPS.length) { found = order.slice(); return; }
      for (const op of OPS) {
        if (used.has(op.id)) continue;
        // op may go next only if no unused op finished before op started
        if (OPS.some((o) => !used.has(o.id) && o !== op && o.e < op.s)) continue;
        if (op.kind === 'r' && op.v !== val) continue;
        used.add(op.id);
        order.push(op);
        rec(op.kind === 'w' ? op.v : val);
        order.pop();
        used.delete(op.id);
      }
    };
    rec(0);
    return found;
  }
  function explain() {
    // Find a pair of reads (or read vs write) that cannot both hold, for a readable reason.
    for (const a of reads) {
      const w = OPS.find((o) => o.kind === 'w' && o.v === a.v);
      if (w && a.e < w.s) return `${a.lane}'s read returned ${a.v} before anyone had started writing ${a.v}. A read cannot see the future.`;
    }
    for (const a of reads) {
      for (const b of reads) {
        if (a.e < b.s && a.v > b.v) return `${a.lane}'s read returned ${a.v} and finished before ${b.lane}'s read started, yet ${b.lane} got the older ${b.v}. Once any reader has seen a new value, every later read must too.`;
      }
    }
    for (const a of reads) {
      const newer = OPS.find((o) => o.kind === 'w' && o.v > a.v && o.e < a.s);
      if (newer) return `${a.lane}'s read returned ${a.v}, but the write of ${newer.v} had already finished before that read began.`;
    }
    return 'No single order of these operations explains every result.';
  }
  function draw() {
    const lanes = ['A', 'B', 'C'];
    const pos = (t) => `${t * 10}%`;
    const lin = check();
    const points = {};
    if (lin) {
      // place each op's point inside its interval, increasing along the order
      let t = 0;
      lin.forEach((op) => { t = Math.max(t + 0.05, op.s + 0.1); t = Math.min(t, op.e - 0.05); points[op.id] = t; });
    }
    $('h-timeline').innerHTML = lanes.map((ln) => `<div style="display:grid;grid-template-columns:62px 1fr;gap:8px;align-items:center;margin:8px 0"><b style="font-size:13px">Client ${ln}</b><div style="position:relative;height:34px;background:var(--tint);border-radius:8px">${
      OPS.filter((o) => o.lane === ln).map((o) => `<${o.kind === 'r' ? 'button type="button"' : 'div'} data-op="${o.id}" style="position:absolute;top:4px;bottom:4px;left:${pos(o.s)};width:calc(${pos(o.e - o.s)});border-radius:6px;border:0;font:600 12px var(--f-mono);color:#fff;background:${o.kind === 'w' ? 'var(--ink)' : 'var(--sc, var(--accent))'};${o.kind === 'r' ? 'cursor:pointer;' : ''}display:grid;place-items:center;white-space:nowrap;overflow:hidden">${o.kind === 'w' ? `write ${o.v}` : `read → ${o.v}`}</${o.kind === 'r' ? 'button' : 'div'}>${points[o.id] != null ? `<i style="position:absolute;left:${pos(points[o.id])};top:-3px;bottom:-3px;width:2px;background:var(--good)"></i>` : ''}`).join('')
    }</div></div>`).join('') + '<div style="display:grid;grid-template-columns:62px 1fr;gap:8px"><span></span><div style="display:flex;justify-content:space-between;font:11px var(--f-mono);color:var(--muted)"><span>time 0</span><span>10</span></div></div>';
    LSN.$$('[data-op]', $('h-timeline')).forEach((b) => {
      if (b.tagName !== 'BUTTON') return;
      b.addEventListener('click', () => { const o = OPS.find((x) => x.id === b.dataset.op); o.v = (o.v + 1) % 3; draw(); });
    });
    $('h-res').className = `verdict ${lin ? 'good' : 'bad'}`;
    $('h-res').innerHTML = lin
      ? `<b>Linearizable.</b> One valid order: ${lin.map((o) => `${o.lane}:${o.kind === 'w' ? `write ${o.v}` : `read ${o.v}`}`).join(' → ')}. The green ticks mark an instant inside each operation where it could have taken effect.`
      : `<b>Not linearizable.</b> ${explain()}`;
  }
  LSN.$$('#h-presets button').forEach((b) => b.addEventListener('click', () => {
    b.dataset.p.split(',').map(Number).forEach((v, i) => { reads[i].v = v; });
    draw();
  }));
  draw();

  // ── Follower reads ──
  const f = LSN.flow($('f-flow'), {
    h: 240,
    nodes: [['ref', 'Referee app', 80, 40, 'client', 120], ['lead', 'Leader', 290, 40, 'db', 110], ['fol', 'Follower', 290, 200, 'db', 110], ['alice', 'Alice', 490, 40, 'user', 100], ['bob', 'Bob', 490, 200, 'user', 100]],
  });
  const mode = LSN.seg($('f-mode'), () => { f.reset(); $('f-res').hidden = true; });
  const lag = LSN.range('f-lag', (v) => `${v} ms`);
  const go = LSN.scenario(async (s) => {
    f.reset();
    $('f-res').hidden = true;
    const m = mode.get();
    const lagMs = lag.get();
    f.status('lead', 'score 1–1');
    f.status('fol', 'score 1–1');
    await s.send(f, 'ref', 'lead', 'score = 2–1');
    f.status('lead', 'score 2–1 (log #42)');
    const repl = s.send(f, 'lead', 'fol', 'replicate #42', 'k', { dur: 700 + lagMs });
    await s.send(f, 'alice', 'lead', 'GET score');
    await s.send(f, 'lead', 'alice', '2–1', 'g');
    f.status('alice', 'saw 2–1, tells Bob');
    let seen;
    let latency;
    if (m === 'leader') {
      await s.send(f, 'bob', 'lead', 'GET score');
      await s.send(f, 'lead', 'bob', '2–1', 'g');
      seen = '2–1';
      latency = 40;
    } else if (m === 'readindex') {
      await s.send(f, 'bob', 'fol', 'GET score');
      await s.send(f, 'fol', 'lead', 'commit index?', 'k');
      await s.send(f, 'lead', 'fol', '#42', 'k');
      f.status('fol', 'waits until it has #42');
      await repl;
      f.status('fol', 'score 2–1 (log #42)');
      await s.send(f, 'fol', 'bob', '2–1', 'g');
      seen = '2–1';
      latency = 40 + Math.max(0, lagMs - 300);
    } else {
      await s.send(f, 'bob', 'fol', 'GET score');
      const caught = lagMs < 400;
      seen = caught ? '2–1' : '1–1';
      await s.send(f, 'fol', 'bob', seen, caught ? 'g' : 'b');
      latency = 2;
      await repl;
      f.status('fol', 'score 2–1 (log #42)');
    }
    f.status('bob', `sees ${seen}`);
    LSN.stat('f-t-lat', `${latency} <small>ms</small>`, latency > 100 ? 'warn' : 'good');
    LSN.stat('f-t-seen', seen, seen === '2–1' ? 'good' : 'bad');
    $('f-res').hidden = false;
    $('f-res').className = `verdict ${seen === '2–1' ? 'good' : 'bad'}`;
    $('f-res').innerHTML = seen !== '2–1'
      ? '<b>Not linearizable.</b> Bob read after Alice (he heard it from her!) but saw the older score. The follower answered from stale data. Fast, local reads; no guarantee.'
      : m === 'leader' ? '<b>Linearizable</b>, at the price of sending every read to the leader, possibly in another region. (The leader must also confirm it is still the leader, or a deposed one could answer stale.)'
        : m === 'readindex' ? '<b>Linearizable from a follower.</b> It asks the leader for the latest commit index, waits until it has applied that much, then answers. One round trip plus the wait: consistent reads are not free.'
          : '<b>Lucky this time:</b> the follower had caught up. Raise the lag and try again.';
  });
  $('f-go').addEventListener('click', () => go());

  LSN.quiz($('quiz'), [
    { q: 'What does linearizability promise?', opts: ['The system behaves like a single copy; once a read sees a value, later reads never see an older one', 'Transactions run one at a time', 'All replicas are updated at the same physical instant', 'Writes are never lost'], why: 'It is a recency guarantee on single objects, defined by real-time order.' },
    { q: 'How is it different from serializability?', opts: ['Serializability is about transactions over many objects; linearizability is about recency of single-object operations', 'They are the same', 'Serializability is weaker in every way', 'Linearizability only applies to SQL'], why: 'A system can have one without the other; having both is strict serializability.' },
    { q: 'Under a network partition, a linearizable system must…', opts: ['refuse some requests on the side that cannot reach a majority', 'accept all writes on both sides', 'switch to eventual consistency silently', 'crash'], why: 'That is the CAP trade-off: consistency means giving up availability during a partition.' },
    { q: 'Why can reading from any follower break linearizability?', opts: ['The follower may not have applied the latest writes yet', 'Followers are read-only', 'Followers use a different schema', 'Followers do not store data'], why: 'Replication is asynchronous, so a follower can lag behind the leader.' },
  ]);
}
