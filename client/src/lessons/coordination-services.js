// Coordination Lab: leader election, fencing tokens, quorum size.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Leader election ──
  const log = LSN.log($('e-log'), 30);
  const watch = LSN.seg($('e-watch'), () => reset());
  const count = LSN.range('e-n', (v) => v, () => reset());
  let seq = 0;
  let nodes = [];
  let totalWakes = 0;
  const pad = (n) => `n_${String(n).padStart(10, '0')}`;
  function draw(flash = {}) {
    const alive = nodes.filter((n) => n.alive);
    $('e-nodes').innerHTML = nodes.map((n) => {
      const leader = alive[0] === n;
      const cls = !n.alive ? 'bad' : flash[n.id] ? 'warn pop' : leader ? 'good' : '';
      return `<span class="cell ${cls}" style="height:auto;padding:6px 8px;line-height:1.3">${n.name}<br><small style="font-weight:400">${n.alive ? (leader ? 'LEADER' : pad(n.seq).slice(-4)) : 'gone'}</small></span>`;
    }).join('');
  }
  function reset() {
    seq = 0;
    totalWakes = 0;
    nodes = Array.from({ length: count.get() }, (_, i) => ({ id: i, name: `w${i + 1}`, seq: ++seq, alive: true }));
    log.clear();
    nodes.forEach((n) => log.add(`${n.name}: create /election/${pad(n.seq)} (ephemeral, sequential)`, 'k'));
    log.add(`${nodes[0].name} has the lowest number: it is the leader`, 'good');
    $('e-res').hidden = true;
    draw();
  }
  const kill = LSN.scenario(async (s) => {
    const alive = nodes.filter((n) => n.alive);
    if (alive.length < 2) { log.add('Only one worker left. Start over.', 'warn'); return; }
    const leader = alive[0];
    leader.alive = false;
    log.add(`${leader.name} crashes; its session times out and ZooKeeper deletes /election/${pad(leader.seq)}`, 'bad');
    draw();
    await s.wait(500);
    const rest = alive.slice(1);
    const woken = watch.get() === 'all' ? rest : [rest[0]];
    totalWakes += woken.length;
    const flash = Object.fromEntries(woken.map((n) => [n.id, true]));
    draw(flash);
    woken.forEach((n) => log.add(`${n.name}: watch fired → getChildren(/election)`, 'warn'));
    await s.wait(700);
    log.add(`${rest[0].name} sees it is now the lowest: new leader`, 'good');
    if (watch.get() === 'all') log.add(`${rest.length - 1} other workers woke up, re-read the list, and went back to sleep`, 'bad');
    // a worker rejoins at the back of the line
    leader.alive = true;
    leader.seq = ++seq;
    nodes = [...nodes.filter((n) => n !== leader), leader];
    log.add(`${leader.name} restarts and joins again as /election/${pad(leader.seq)}`, 'k');
    draw();
    $('e-res').hidden = false;
    $('e-res').className = `verdict ${watch.get() === 'all' ? 'bad' : 'good'}`;
    $('e-res').innerHTML = watch.get() === 'all'
      ? `<b>Herd effect: ${woken.length} clients woke up</b> for one change (${totalWakes} so far). With thousands of clients, every leader change floods ZooKeeper with reads.`
      : `<b>Exactly one client woke up</b> (${totalWakes} so far): the next in line. Watching only your predecessor keeps every change O(1).`;
  });
  $('e-kill').addEventListener('click', () => kill());
  $('e-reset').addEventListener('click', () => reset());
  reset();

  // ── Fencing ──
  const f = LSN.flow($('f-flow'), {
    h: 240,
    nodes: [['a', 'Client A', 80, 55, 'worker', 110], ['b', 'Client B', 80, 185, 'worker', 110], ['zk', 'Lock service', 290, 120, 'store', 120], ['db', 'Storage', 490, 120, 'db', 110]],
  });
  const play = LSN.scenario(async (s) => {
    f.reset();
    $('f-res').hidden = true;
    const fence = $('f-fence').checked;
    await s.send(f, 'a', 'zk', 'acquire lock');
    await s.send(f, 'zk', 'a', 'granted, token 33', 'g');
    f.status('a', 'GC pause…');
    f.state('a', 'dim');
    f.status('zk', 'lease of A expires (10 s)');
    await s.wait(900);
    await s.send(f, 'b', 'zk', 'acquire lock');
    await s.send(f, 'zk', 'b', 'granted, token 34', 'g');
    await s.send(f, 'b', 'db', `write${fence ? ' (token 34)' : ''}`, 'a');
    f.status('db', fence ? 'highest token seen: 34' : 'B\'s data');
    f.state('a', '');
    f.status('a', 'wakes up: "I hold the lock"');
    await s.wait(400);
    if (fence) {
      await s.send(f, 'a', 'db', 'write (token 33)', 'w');
      await s.send(f, 'db', 'a', 'rejected: 33 < 34', 'b');
      f.status('db', 'B\'s data, intact');
      $('f-res').hidden = false;
      $('f-res').className = 'verdict good';
      $('f-res').innerHTML = '<b>Safe.</b> Every lock grant comes with a number that only goes up (in ZooKeeper, the zxid or node version). The storage remembers the highest token it has seen and refuses anything older, so a client that wakes up late cannot do harm.';
    } else {
      await s.send(f, 'a', 'db', 'write', 'b');
      f.state('db', 'down');
      f.status('db', 'A overwrote B: corrupted');
      $('f-res').hidden = false;
      $('f-res').className = 'verdict bad';
      $('f-res').innerHTML = '<b>Two clients both believed they held the lock.</b> A\'s pause outlived its lease, and nothing stopped its late write. A lease limits how long a lock lasts; it cannot stop a paused process from acting on stale beliefs.';
    }
  });
  $('f-go').addEventListener('click', () => play());

  // ── Quorum ──
  const size = LSN.seg($('q-size'), () => { downSet.clear(); quorum(); });
  const downSet = new Set();
  function quorum() {
    const n = +size.get();
    const need = Math.floor(n / 2) + 1;
    const up = n - [...downSet].filter((i) => i < n).length;
    $('q-nodes').innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" class="cell ${downSet.has(i) ? 'bad' : 'good'}" data-i="${i}" style="border:0;cursor:pointer;min-width:58px">${downSet.has(i) ? 'down' : i === 0 ? 'leader' : 'follower'}</button>`).join('');
    LSN.$$('[data-i]', $('q-nodes')).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.i; if (downSet.has(i)) downSet.delete(i); else downSet.add(i); quorum(); }));
    const ok = up >= need;
    $('q-res').className = `verdict ${ok ? 'good' : 'bad'}`;
    $('q-res').innerHTML = `${up} of ${n} up, majority is ${need}: <b>${ok ? 'writes and leader election work' : 'no quorum, so the ensemble stops accepting writes'}</b>. ${n} members tolerate ${n - need} failure${n - need === 1 ? '' : 's'}.${n % 2 === 0 ? ` An even size buys nothing: ${n} tolerates the same as ${n - 1}, with one more machine that can fail.` : ''}`;
  }
  quorum();

  LSN.quiz($('quiz'), [
    { q: 'Why are election nodes ephemeral?', opts: ['They are deleted automatically when the owner\'s session dies, so a crashed leader steps down', 'They are faster to read', 'They are encrypted', 'They survive restarts'], why: 'No one has to clean up after a crash; the session timeout does it.' },
    { q: 'Why should each worker watch only its predecessor?', opts: ['So one change wakes one client instead of all of them (no herd effect)', 'To save disk space', 'Watches on parents are not allowed', 'To make the leader faster'], why: 'Only the next in line needs to react when a node disappears.' },
    { q: 'What do fencing tokens protect against?', opts: ['A paused or slow client acting after its lock has expired', 'Network encryption failures', 'Disk failure on the lock service', 'Too many clients'], why: 'The resource rejects requests carrying an older token than one it has already seen.' },
    { q: 'How many failures does a 5-member ensemble tolerate?', opts: ['2', '1', '3', '4'], why: 'A majority of 5 is 3, so 2 members can be down.' },
  ]);
}
