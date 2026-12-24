// Gossip Lab: epidemic spreading and SWIM indirect probes.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const N = 64;

  // ── Spreading ──
  const mode = LSN.seg($('g-mode'), () => idle());
  const fan = LSN.range('g-fan', (v) => v, () => idle());
  const loss = LSN.range('g-loss', (v) => `${v}%`, () => idle());
  const pick = (rnd, self) => { let p; do { p = Math.floor(rnd() * N); } while (p === self); return p; };
  // One gossip round: returns the new knowledge array and messages sent.
  function round(know, rnd) {
    const next = know.slice();
    let msgs = 0;
    const m = mode.get();
    const lost = () => rnd() * 100 < loss.get();
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < fan.get(); k++) {
        if ((m === 'push' || m === 'pushpull') && know[i]) { msgs++; if (!lost()) next[pick(rnd, i)] = true; }
        if ((m === 'pull' || m === 'pushpull') && !know[i]) { msgs++; const p = pick(rnd, i); if (know[p] && !lost()) next[i] = true; }
      }
    }
    return { next, msgs };
  }
  function draw(know, fresh = []) {
    $('g-grid').innerHTML = know.map((k, i) => `<span class="cell ${k ? 'good' : ''}${fresh.includes(i) ? ' pop' : ''}" style="min-width:34px;height:34px;padding:0;font-size:10px">${i === 0 ? '★' : ''}</span>`).join('');
  }
  function idle() {
    const know = Array(N).fill(false);
    know[0] = true;
    draw(know);
    LSN.stat('g-t-round', 0);
    LSN.stat('g-t-know', `1 <small>/ ${N}</small>`);
    LSN.stat('g-t-msg', 0);
    LSN.stat('g-t-avg', '–');
    LSN.chart($('g-chart'), [{ data: [1], color: LSN.css('--good') }], { max: N, n: 16, xlab: ['round 0', 'round 15'] });
  }
  const spread = LSN.scenario(async (s) => {
    let know = Array(N).fill(false);
    know[0] = true;
    const rnd = LSN.rng(Date.now() % 100000);
    const hist = [1];
    let msgs = 0;
    let r = 0;
    draw(know);
    while (know.some((k) => !k) && r < 40) {
      await s.wait(420);
      const out = round(know, rnd);
      const fresh = out.next.map((k, i) => (k && !know[i] ? i : -1)).filter((i) => i >= 0);
      know = out.next;
      msgs += out.msgs;
      r++;
      const n = know.filter(Boolean).length;
      hist.push(n);
      draw(know, fresh);
      LSN.stat('g-t-round', r, r <= 8 ? 'good' : 'warn');
      LSN.stat('g-t-know', `${n} <small>/ ${N}</small>`, n === N ? 'good' : '');
      LSN.stat('g-t-msg', LSN.fmt(msgs, 0));
      LSN.chart($('g-chart'), [{ data: hist, color: LSN.css('--good'), fill: true }], { max: N, n: Math.max(16, hist.length), xlab: ['round 0', `round ${Math.max(15, hist.length - 1)}`] });
    }
  });
  $('g-go').addEventListener('click', () => spread());
  $('g-many').addEventListener('click', () => {
    const rnd = LSN.rng(42);
    let rounds = 0;
    let msgs = 0;
    for (let t = 0; t < 200; t++) {
      let know = Array(N).fill(false);
      know[0] = true;
      let r = 0;
      while (know.some((k) => !k) && r < 60) { const o = round(know, rnd); know = o.next; msgs += o.msgs; r++; }
      rounds += r;
    }
    LSN.stat('g-t-avg', `${(rounds / 200).toFixed(1)} <small>rounds, ${LSN.fmt(msgs / 200, 0)} msgs</small>`, rounds / 200 <= 8 ? 'good' : 'warn');
  });
  idle();

  // ── SWIM ──
  const f = LSN.flow($('s-flow'), {
    h: 240,
    nodes: [['a', 'A', 90, 120, 'node', 90], ['b', 'B', 470, 120, 'node', 90], ['c', 'C', 280, 40, 'node', 90], ['d', 'D', 280, 200, 'node', 90]],
  });
  const kase = LSN.seg($('s-case'), () => { f.reset(); $('s-res').hidden = true; });
  const probe = LSN.scenario(async (s) => {
    f.reset();
    $('s-res').hidden = true;
    const dead = kase.get() === 'dead';
    const indirect = $('s-indirect').checked;
    if (dead) f.state('b', 'down');
    await s.send(f, 'a', 'b', 'ping', 'a', { lost: true, lostText: dead ? 'no reply' : 'link down' });
    f.status('a', 'no ack within 200 ms');
    let alive = false;
    if (indirect) {
      await Promise.all([s.send(f, 'a', 'c', 'ping-req B', 'w'), s.send(f, 'a', 'd', 'ping-req B', 'w')]);
      if (dead) {
        await Promise.all([s.send(f, 'c', 'b', 'ping', 'a', { lost: true }), s.send(f, 'd', 'b', 'ping', 'a', { lost: true })]);
      } else {
        await Promise.all([s.send(f, 'c', 'b', 'ping'), s.send(f, 'd', 'b', 'ping')]);
        await Promise.all([s.send(f, 'b', 'c', 'ack', 'g'), s.send(f, 'b', 'd', 'ack', 'g')]);
        await Promise.all([s.send(f, 'c', 'a', 'B is alive', 'g'), s.send(f, 'd', 'a', 'B is alive', 'g')]);
        alive = true;
      }
    }
    if (alive) {
      f.status('a', 'B is alive');
      f.status('b', 'alive (reached via C, D)');
    } else {
      f.status('a', 'marks B suspect');
      await Promise.all([s.send(f, 'a', 'c', 'gossip: B suspect', 'k'), s.send(f, 'a', 'd', 'gossip: B suspect', 'k')]);
      f.status('b', dead ? 'suspect → dead' : 'suspect → dead (wrongly!)');
      f.state('b', 'down');
    }
    $('s-res').hidden = false;
    const wrong = !dead && !alive;
    $('s-res').className = `verdict ${wrong ? 'bad' : 'good'}`;
    $('s-res').innerHTML = alive
      ? '<b>No false alarm.</b> C and D could reach B, so only A\'s path was broken. Indirect probes keep one bad link from evicting a healthy node.'
      : wrong ? '<b>False positive:</b> a healthy node was declared dead because one network path failed. Turn indirect probes back on.'
        : '<b>Correctly detected.</b> Nobody could reach B. A marks it <i>suspect</i> first (B gets a chance to refute it), and the news spreads by piggybacking on normal gossip messages.';
  });
  $('s-go').addEventListener('click', () => probe());

  LSN.sorter($('s-sort'), ['Anti-entropy', 'Rumor mongering'], [
    ['Periodically compare the whole dataset (via Merkle trees) with a random peer and fix differences', 0, 'Anti-entropy repairs anything that differs, however old.'],
    ['Spread a new membership change fast, then stop once most peers already know', 1, 'Rumors are hot for a while and then die out.'],
    ['Guarantees that even a long-missed update is eventually repaired', 0, 'Full comparisons catch everything; rumors may die before reaching everyone.'],
    ['A message is no longer forwarded after a node has seen it several times', 1, 'That is how a rumor stops spreading.'],
    ['Cassandra\'s repair process', 0, 'It compares Merkle trees between replicas.'],
    ['Uses little bandwidth per round, but may miss a node', 1, 'Only new updates are sent, so it is cheap.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Roughly how many rounds does gossip need to reach N nodes?', opts: ['About log N', 'About N', 'About N²', 'Always exactly 1'], why: 'The number of informed nodes roughly multiplies each round.' },
    { q: 'Why is push-pull faster at the end than push alone?', opts: ['Uninformed nodes ask actively, so the last few are found quickly', 'It uses fewer nodes', 'Pull messages are smaller', 'Push messages are often lost'], why: 'With push, the last nodes are only found by chance; with pull they go looking.' },
    { q: 'What do indirect probes in SWIM prevent?', opts: ['Declaring a healthy node dead because one network path failed', 'Message loss', 'Split brain in databases', 'Slow convergence'], why: 'Other members confirm before a node is accused.' },
    { q: 'Which is a well-known use of gossip?', opts: ['Cluster membership and failure detection in Cassandra and Consul', 'Encrypting HTTP traffic', 'Sorting arrays', 'Compiling code'], why: 'Gossip spreads membership and health information without a central coordinator.' },
  ]);
}
