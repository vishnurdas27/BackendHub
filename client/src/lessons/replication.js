// Replication Lab: lag anomalies, acknowledgement modes, and quorum overlap.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Lag anomalies ──
  const lag = LSN.range('l-lag', (v) => `${v} s`, () => { f.reset(); $('l-res').hidden = true; });
  const mode = LSN.seg($('l-mode'), () => { f.reset(); $('l-res').hidden = true; });
  const f = LSN.flow($('l-flow'), {
    h: 240,
    nodes: [['u', 'You', 70, 120, 'user', 90], ['b', 'Bob', 70, 215, 'user', 90], ['l', 'Leader', 260, 40, 'db', 110], ['f1', 'Follower 1 (0.2 s)', 470, 120, 'db', 150], ['f2', 'Follower 2', 470, 215, 'db', 150]],
  });
  const res = (cls, html) => { $('l-res').hidden = false; $('l-res').className = `verdict ${cls}`; $('l-res').innerHTML = html; };
  const runA = LSN.scenario(async (s) => {
    f.reset();
    $('l-res').hidden = true;
    const m = mode.get();
    const L = lag.get();
    f.label('f2', `Follower 2 (${L} s)`);
    await s.send(f, 'u', 'l', 'INSERT comment "Nice post!"');
    await s.send(f, 'l', 'u', 'OK', 'g');
    f.status('u', 'reloads 0.5 s later');
    const target = m === 'ryw' ? 'l' : 'f2'; // without RYW, this reload lands on the lagging follower
    const seen = target === 'l' || L <= 0.5;
    await s.send(f, 'u', target, 'SELECT comments');
    if (target !== 'l') f.status(target, seen ? 'has it' : `still ${L} s behind`);
    await s.send(f, target, 'u', seen ? '…, "Nice post!"' : 'no new comment', seen ? 'g' : 'b');
    f.status('u', seen ? 'sees own comment' : 'where did my comment go?');
    res(seen ? 'good' : 'bad', seen
      ? (m === 'ryw' ? '<b>Read-your-writes:</b> for a short time after you write, your reads go to the leader (or to a follower known to be caught up), so you always see your own changes.' : 'The follower had caught up this time. Raise the lag above 0.5 s.')
      : `<b>Your own comment vanished.</b> The reload went to a follower ${L} s behind. Users read this as "the site lost my post" and post it again. ${m === 'sticky' ? 'Sticky routing gives consistent reads, not fresh ones: it does not help here. ' : ''}Switch to read-your-writes.`);
  });
  const runB = LSN.scenario(async (s) => {
    f.reset();
    $('l-res').hidden = true;
    const m = mode.get();
    const L = lag.get();
    f.label('f2', `Follower 2 (${L} s)`);
    await s.send(f, 'b', 'l', 'INSERT comment "First!"');
    f.status('b', 'posted at t = 0');
    const first = m === 'sticky' ? 'f2' : 'f1'; // sticky: this user always reads follower 2
    const second = 'f2';
    const sees = (node, t) => (node === 'f1' ? t >= 0.2 : node === 'f2' ? t >= L : true);
    await s.send(f, 'u', first, 'SELECT at t = 0.6 s');
    const a = sees(first, 0.6);
    await s.send(f, first, 'u', a ? 'Bob: "First!"' : 'no comments', a ? 'g' : 'k');
    await s.send(f, 'u', second, 'SELECT at t = 0.9 s');
    const b = sees(second, 0.9);
    await s.send(f, second, 'u', b ? 'Bob: "First!"' : 'no comments', b ? 'g' : 'b');
    const backwards = a && !b;
    f.status('u', backwards ? 'the comment disappeared!' : b ? 'consistent' : 'not yet, but consistent');
    res(backwards ? 'bad' : 'good', backwards
      ? `<b>Time went backwards:</b> the first reload hit the fresh follower and showed Bob's comment; the second hit follower 2 (${L} s behind), and it vanished. ${m === 'ryw' ? 'Read-your-writes does not cover <i>other people\'s</i> writes. ' : ''}Monotonic reads (always the same follower for each user) prevent this.`
      : m === 'sticky' ? '<b>Monotonic reads:</b> both reads went to the same follower, so you may see old data, but never newer-then-older. Hash the user id to pick the follower.' : 'Both followers were caught up this time. Raise the lag.');
  });
  $('l-a').addEventListener('click', () => runA());
  $('l-b').addEventListener('click', () => runB());

  // ── Ack modes ──
  const am = LSN.seg($('a-mode'), () => { g.reset(); acks(); });
  $('a-down').addEventListener('change', () => { g.reset(); acks(); });
  const g = LSN.flow($('a-flow'), {
    h: 210,
    nodes: [['c', 'App', 70, 105, 'server', 90], ['l', 'Leader', 230, 105, 'db', 100], ['f1', 'Follower 1 (1 ms)', 440, 45, 'db', 150], ['f2', 'Follower 2 (80 ms)', 440, 170, 'db', 150]],
  });
  function numbers() {
    const m = am.get();
    const down = $('a-down').checked;
    const lat = m === 'async' ? 2 : m === 'semi' ? 2 + 2 : down ? Infinity : 2 + 160;
    const loss = m === 'async' ? 1000 : 0;
    const avail = !(m === 'sync' && down);
    return { m, down, lat, loss, avail };
  }
  function acks() {
    const { m, down, lat, loss, avail } = numbers();
    LSN.stat('a-t-lat', lat === Infinity ? 'blocked' : `${lat} <small>ms</small>`, lat > 100 ? 'bad' : 'good');
    LSN.stat('a-t-loss', loss ? `~${LSN.fmt(loss, 0)}` : '0', loss ? 'bad' : 'good');
    LSN.stat('a-t-avail', avail ? 'yes' : 'no', avail ? 'good' : 'bad');
    g.state('f2', down ? 'down' : '');
    const NOTE = {
      async: '<b>Fast, but the leader says OK before anyone else has the data.</b> If it dies now, about half a second of acknowledged writes (≈1,000) are gone when a follower is promoted. Most default MySQL and PostgreSQL setups work like this.',
      semi: '<b>The usual compromise:</b> wait for one nearby follower. Writes stay fast, and a promoted follower is guaranteed to have every acknowledged write. If that follower fails, another one (or async mode) takes over its role.',
      sync: down ? '<b>Every write is now blocked.</b> Fully synchronous replication needs every follower, so one dead follower stops the whole database. This is why nobody waits for all replicas.' : '<b>No data loss, but every write waits for the slowest follower</b>, 80 ms away in another region, and any follower outage blocks writes.',
    };
    $('a-res').className = `verdict ${m === 'semi' ? 'good' : m === 'sync' && down ? 'bad' : 'warn'}`;
    $('a-res').innerHTML = NOTE[m];
  }
  const write = LSN.scenario(async (s) => {
    g.reset();
    const { m, down } = numbers();
    g.state('f2', down ? 'down' : '');
    await s.send(g, 'c', 'l', 'INSERT');
    g.status('l', 'written to its WAL');
    const r1 = s.send(g, 'l', 'f1', 'WAL record').then(() => s.send(g, 'f1', 'l', 'ack', 'g'));
    const r2 = s.send(g, 'l', 'f2', 'WAL record', 'a', down ? { lost: true, lostText: 'down' } : { dur: 1500 }).then(() => (down ? null : s.send(g, 'f2', 'l', 'ack', 'g', { dur: 1500 })));
    if (m === 'async') { await s.send(g, 'l', 'c', 'OK (nobody else has it yet)', 'g'); await Promise.all([r1, r2]); return; }
    if (m === 'semi') { await r1; await s.send(g, 'l', 'c', 'OK (follower 1 has it)', 'g'); await r2; return; }
    await Promise.all([r1, r2]);
    if (down) { g.status('l', 'waiting for follower 2… forever'); g.state('l', 'on'); return; }
    await s.send(g, 'l', 'c', 'OK (everyone has it)', 'g');
  });
  $('a-go').addEventListener('click', () => write());
  acks();

  // ── Quorums ──
  const n = LSN.range('q-n', (v) => v, () => quorum());
  const w = LSN.range('q-w', (v) => v, () => quorum());
  const r = LSN.range('q-r', (v) => v, () => quorum());
  function quorum() {
    const N = n.get();
    const W = Math.min(w.get(), N);
    const R = Math.min(r.get(), N);
    $('q-cells').innerHTML = Array.from({ length: N }, (_, i) => {
      const inW = i < W;
      const inR = i >= N - R;
      const cls = inW && inR ? 'good' : inW ? 'on' : inR ? 'warn' : '';
      return `<span class="cell ${cls} pop" style="min-width:76px">replica ${i + 1}<br><small>${inW && inR ? 'write + read' : inW ? 'written' : inR ? 'read (stale)' : '–'}</small></span>`;
    }).join('');
    const ok = W + R > N;
    $('q-res').className = `verdict ${ok ? 'good' : 'bad'}`;
    $('q-res').innerHTML = `${ok ? `<b>W + R = ${W + R} &gt; ${N}: every read overlaps the latest write</b> (green).` : `<b>W + R = ${W + R} ≤ ${N}: a read can miss the latest write entirely.</b> Fast, but only eventually consistent.`} Writes survive ${N - W} replica${N - W === 1 ? '' : 's'} down, reads survive ${N - R}. ${N === 3 && W === 2 && R === 2 ? 'N=3, W=2, R=2 is the classic balanced choice.' : ''}${W === N ? ' W = N means one dead replica blocks all writes.' : ''}`;
  }
  quorum();

  LSN.quiz($('quiz'), [
    { q: 'You post a comment, reload, and it is missing. Which guarantee was violated?', opts: ['Read-your-writes', 'Monotonic reads', 'Durability', 'Atomicity'], why: 'The read went to a follower that had not applied your write.' },
    { q: 'What is the risk of asynchronous replication?', opts: ['Acknowledged writes can be lost when the leader fails', 'Writes are slow', 'Followers cannot serve reads', 'It needs a quorum'], why: 'The leader confirms before any follower has the data.' },
    { q: 'Why is "wait for every follower" rarely used?', opts: ['One slow or dead follower slows or blocks every write', 'It loses data', 'It is not supported by databases', 'It makes reads slower'], why: 'Semi-synchronous replication waits for just one.' },
    { q: 'N = 5, W = 3. What is the smallest R that guarantees reads see the latest write?', opts: ['3', '1', '2', '5'], why: 'W + R must exceed N: 3 + 3 = 6 > 5.' },
  ]);
}
