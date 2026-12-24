// Stream Processing Lab: windows, watermarks, checkpoints.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const SPAN = 60;

  // ── Windows ──
  const type = LSN.seg($('v-type'), () => draw());
  const size = LSN.range('v-size', (v) => `${v} s`, () => draw());
  let seed = 3;
  let events = [];
  const makeEvents = () => {
    const r = LSN.rng(seed);
    events = [];
    let t = r() * 3;
    while (t < SPAN) {
      events.push(t);
      t += r() < 0.18 ? 6 + r() * 7 : 0.4 + r() * 2.2; // bursts with quiet gaps
    }
  };
  function windows() {
    const sz = size.get();
    const t = type.get();
    if (t === 'tumbling') return Array.from({ length: Math.ceil(SPAN / sz) }, (_, i) => [i * sz, Math.min(SPAN, (i + 1) * sz)]);
    if (t === 'sliding') {
      const step = Math.max(1, Math.round(sz / 2));
      const out = [];
      for (let s = 0; s < SPAN; s += step) out.push([s, Math.min(SPAN, s + sz)]);
      return out;
    }
    const sorted = [...events].sort((a, b) => a - b);
    const out = [];
    sorted.forEach((e) => {
      const last = out[out.length - 1];
      if (last && e - last[2] <= sz) { last[1] = e; last[2] = e; } else out.push([e, e, e]);
    });
    return out.map(([a, b]) => [a, Math.min(SPAN, b + 0.6)]);
  }
  function draw() {
    const tl = $('v-tl');
    const t = type.get();
    $('v-size-l').textContent = t === 'session' ? 'Gap' : 'Size';
    const ws = windows();
    const rows = t === 'sliding' ? 2 : 1;
    tl.style.height = `${48 + rows * 28 + 18}px`;
    const x = (v) => `${(v / SPAN) * 100}%`;
    const r = LSN.rng(9);
    let html = events.map((e) => `<i class="tl-dot" style="left:${x(e)};top:${10 + r() * 24}px"></i>`).join('');
    ws.forEach(([a, b], i) => {
      const n = events.filter((e) => e >= a && e < b + (t === 'session' ? 0.01 : 0)).length;
      html += `<span class="tl-win" style="left:calc(${x(a)} + 1px);width:calc(${x(b - a)} - 2px);top:${48 + (i % rows) * 28}px" title="${a.toFixed(0)}–${b.toFixed(0)} s">${n}</span>`;
    });
    for (let s = 0; s <= SPAN; s += 10) html += `<span class="tl-axis" style="left:${x(s)}${s === 0 ? ';transform:none;padding-left:4px' : s === SPAN ? ';transform:translateX(-100%);padding-right:4px' : ''}">${s}s</span>`;
    tl.innerHTML = html;
    const counted = ws.reduce((n, [a, b]) => n + events.filter((e) => e >= a && e < b + 0.01).length, 0);
    $('v-note').textContent = t === 'tumbling'
      ? `${ws.length} windows, ${events.length} clicks: each click counted once.`
      : t === 'sliding'
        ? `${ws.length} overlapping windows. ${counted} counts from ${events.length} clicks: most clicks fall in two windows.`
        : `${ws.length} sessions: a new one starts after ${size.get()} s of silence. Windows are as long as the activity.`;
  }
  $('v-new').addEventListener('click', () => { seed += 1; makeEvents(); draw(); });
  $('v-burst').addEventListener('click', () => {
    const at = 38 + (seed % 10);
    for (let i = 0; i < 8; i++) events.push(Math.min(SPAN - 0.5, at + i * 0.35));
    draw();
  });
  makeEvents();
  draw();

  // ── Watermarks ──
  const delay = LSN.range('l-delay', (v) => `${v} s`, () => late());
  const lag = LSN.range('l-lag', (v) => `${v} s`, () => late());
  let lseed = 11;
  function late() {
    const r = LSN.rng(lseed);
    const evts = Array.from({ length: 60 }, () => {
      const t = r() * SPAN;
      const d = delay.get() * (r() < 0.75 ? r() * 0.4 : r());
      return { t, arr: t + d };
    }).sort((a, b) => a.arr - b.arr);
    const W = 10;
    const truth = new Array(6).fill(0);
    const counted = new Array(6).fill(0);
    const closedAt = new Array(6).fill(null);
    let maxT = 0;
    let dropped = 0;
    evts.forEach((e) => {
      const w = Math.min(5, Math.floor(e.t / W));
      truth[w] += 1;
      if (closedAt[w] != null) dropped += 1; else counted[w] += 1;
      maxT = Math.max(maxT, e.t);
      const wm = maxT - lag.get();
      for (let i = 0; i < 6; i++) if (closedAt[i] == null && (i + 1) * W <= wm) closedAt[i] = e.arr;
    });
    const last = evts.length ? evts[evts.length - 1].arr : SPAN;
    closedAt.forEach((c, i) => { if (c == null) closedAt[i] = Math.max(last, (i + 1) * W + lag.get()); });
    const exact = truth.filter((n, i) => n === counted[i]).length;
    const waits = closedAt.map((c, i) => c - (i + 1) * W);
    const avgWait = waits.reduce((a, b) => a + b, 0) / 6;
    LSN.stat('l-t-late', dropped, dropped ? 'bad' : 'good');
    LSN.stat('l-t-acc', `${exact} / 6`, exact === 6 ? 'good' : exact >= 4 ? 'warn' : 'bad');
    LSN.stat('l-t-wait', `${avgWait.toFixed(1)} s`, avgWait > 8 ? 'warn' : '');
    LSN.bars($('l-bars'), truth.map((n, i) => ({ label: `${i * W}–${(i + 1) * W} s`, value: counted[i], color: counted[i] < n ? 'var(--bad)' : 'var(--good)', note: `/ ${n}` })), { max: Math.max(...truth, 1) });
  }
  $('l-new').addEventListener('click', () => { lseed += 1; late(); });
  late();

  // ── Checkpoints ──
  const cf = LSN.flow($('c-flow'), {
    h: 240,
    nodes: [['log', 'page-views (Kafka)', 98, 95, 'queue', 150], ['op', 'Count job', 300, 95, 'worker'], ['cp', 'checkpoints', 300, 205, 'store'], ['out', 'Dashboard', 485, 95, 'db']],
  });
  const PAGES = ['home', 'cart', 'home', 'pay', 'home', 'cart', 'home', 'pay'];
  const verdict = $('c-verdict');
  const show = (st) => Object.entries(st).map(([k, v]) => `${k} ${v}`).join(' · ') || 'empty';
  const runC = LSN.scenario(async (s) => {
    const on = $('c-on').checked;
    cf.reset();
    verdict.hidden = true;
    let state = {};
    let saved = null;
    const process = async (i) => {
      await s.send(cf, 'log', 'op', `${PAGES[i]} @${i + 1}`);
      state[PAGES[i]] = (state[PAGES[i]] || 0) + 1;
      cf.status('op', show(state));
      cf.status('log', `offset ${i + 1}`);
    };
    for (let i = 0; i < 6; i++) {
      await process(i);
      if (on && i === 3) {
        saved = { offset: 4, state: { ...state } };
        await s.send(cf, 'op', 'cp', 'state @4', 'k');
        cf.status('cp', `@4: ${show(saved.state)}`);
      }
    }
    cf.state('op', 'down');
    cf.status('op', 'crashed: state lost');
    await s.wait(900);
    cf.state('op', '');
    let from;
    if (saved) {
      await s.send(cf, 'cp', 'op', 'restore @4', 'g');
      state = { ...saved.state };
      from = saved.offset;
      cf.status('op', show(state));
    } else {
      state = {};
      from = 6; // the consumer had already committed offset 6
      cf.status('op', 'started empty');
    }
    await s.wait(300);
    for (let i = from; i < PAGES.length; i++) await process(i);
    await s.send(cf, 'op', 'out', 'totals', 'g');
    const right = state.home === 4 && state.cart === 2 && state.pay === 2;
    cf.status('out', show(state));
    verdict.hidden = false;
    verdict.className = `verdict ${right ? 'good' : 'bad'}`;
    verdict.innerHTML = right
      ? '<b>Correct totals: home 4 · cart 2 · pay 2.</b> The job restored its state from offset 4 and replayed events 5 and 6 again. Because the state and the offset were saved together, nothing was counted twice or missed.'
      : `<b>Wrong totals: ${show(state)}.</b> The counts lived only in memory. The restarted job began from the last committed offset with empty state, so the first six events vanished from the totals.`;
  });
  $('c-run').addEventListener('click', () => runC());

  LSN.sorter($('s-sort'), ['Tumbling', 'Sliding', 'Session'], [
    ['Page views per minute for a traffic chart', 0, 'Fixed, back-to-back buckets: each view counts once.'],
    ['Average CPU over the last 5 minutes, refreshed every 10 seconds', 1, 'A 5-minute window that moves forward every 10 s.'],
    ['Group a shopper\'s clicks into visits that end after 30 minutes idle', 2, 'Visit length depends on the shopper, not the clock.'],
    ['Hourly totals for a billing report', 0, 'Non-overlapping hours, each charge counted once.'],
    ['Alert if any 1-minute span has more than 5 failed logins', 1, 'Overlapping windows catch a burst that straddles a minute boundary.'],
    ['How long do people spend in the app per sitting?', 2, 'Each sitting is a session that closes after a gap.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'An event can be counted in more than one window. Which window type is this?', opts: ['Sliding', 'Tumbling', 'Session', 'None: every event is counted once'], why: 'Sliding windows overlap, so one event falls inside several of them.' },
    { q: 'What does a watermark of "10:05" tell the job?', opts: ['No more events from before 10:05 are expected, so windows ending by then can close', 'The job was started at 10:05', 'Every event now has a timestamp of 10:05', 'The broker was last restarted at 10:05'], why: 'Watermarks track event-time progress and decide when a window is complete.' },
    { q: 'You make the watermark wait longer. What do you trade?', opts: ['Fewer dropped late events, but results arrive later', 'Faster results, but more dropped events', 'Less memory, but wrong totals', 'Nothing changes'], why: 'Waiting longer catches stragglers at the cost of latency.' },
    { q: 'Why save the stream offset together with the state in a checkpoint?', opts: ['So a restart restores the totals and replays exactly the events after them', 'To make the broker delete old events', 'Because offsets are needed for windows', 'To encrypt the state'], why: 'State from offset 4 plus a replay from offset 5 gives exact results, with nothing counted twice or skipped.' },
  ]);
}
