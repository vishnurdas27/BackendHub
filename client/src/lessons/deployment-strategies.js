// Rollout Strategies Lab: four strategies on ten servers, and feature flags.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const N = 10;
  const REQ = 1000; // requests per step (one simulated minute)
  const strat = LSN.seg($('r-strat'), () => idle());
  const ROLLBACK = { rollback: true };
  const fresh = () => Array.from({ length: N }, () => ({ ver: 'v1', st: 'up' }));
  let blue = fresh();
  let green = [];
  let liveGroup = 'blue';

  function draw() {
    const row = (name, list, isLive) => `<div style="display:flex;align-items:center;gap:8px;margin:4px 0${isLive ? '' : ';opacity:.5'}"><b style="width:52px;font-size:12px">${name}</b><div class="cells">${list.map((sv) => {
      const cls = sv.st === 'down' ? '' : sv.st === 'starting' ? 'warn' : sv.ver === 'v2' ? ($('r-bug').checked ? 'bad' : 'good') : 'on';
      return `<span class="cell ${cls}">${sv.st === 'down' ? '–' : sv.ver}</span>`;
    }).join('')}</div>${isLive ? '<small>← traffic</small>' : ''}</div>`;
    $('r-servers').innerHTML = row(green.length ? 'Blue' : 'Fleet', blue, liveGroup === 'blue') + (green.length ? row('Green', green, liveGroup === 'green') : '');
  }
  function errRate() {
    const rot = (liveGroup === 'blue' ? blue : green).filter((sv) => sv.st === 'up');
    if (!rot.length) return 1;
    const bug = $('r-bug').checked;
    return rot.filter((sv) => sv.ver === 'v2' && bug).length * 0.4 / rot.length;
  }
  // Canary analysis looks at the new version's own error rate, not the average.
  const v2ErrRate = () => {
    const v2 = (liveGroup === 'blue' ? blue : green).filter((sv) => sv.st === 'up' && sv.ver === 'v2');
    return v2.length && $('r-bug').checked ? 0.4 : 0;
  };
  function idle() {
    blue = fresh();
    green = [];
    liveGroup = 'blue';
    draw();
    LSN.chart($('r-chart'), [{ data: [0], color: LSN.css('--bad') || '#c33' }], { max: 100, n: 30, fmt: (v) => `${Math.round(v)}%` });
  }
  const run = LSN.scenario(async (s) => {
    blue = fresh();
    green = [];
    liveGroup = 'blue';
    $('r-res').hidden = true;
    const kind = strat.get();
    const auto = $('r-auto').checked;
    const series = [];
    let failed = 0;
    let down = 0;
    let back = null;
    let rolling = false;
    let rbStart;
    const frame = async () => {
      const e = errRate();
      series.push(e * 100);
      failed += Math.round(REQ * e);
      if (e === 1) down++;
      draw();
      LSN.chart($('r-chart'), [{ data: series, color: LSN.css('--bad') || '#c33', fill: true }], { max: 100, n: 30, fmt: (v) => `${Math.round(v)}%`, xlab: ['release', `${series.length} min`] });
      LSN.stat('r-t-down', `${down} <small>min</small>`, down ? 'bad' : 'good');
      LSN.stat('r-t-fail', LSN.fmt(failed, 0), failed > 2000 ? 'bad' : failed ? 'warn' : 'good');
      await s.wait(420);
      const watched = kind === 'canary' ? v2ErrRate() : e;
      if (auto && !rolling && watched > 0.05 && e < 1) throw ROLLBACK;
    };
    const roll = async (list, ver, batch) => {
      for (let i = 0; i < list.length; i += batch) {
        list.slice(i, i + batch).forEach((sv) => { sv.st = 'starting'; sv.ver = ver; });
        await frame();
        list.slice(i, i + batch).forEach((sv) => { sv.st = 'up'; });
        await frame();
      }
    };
    LSN.stat('r-t-cap', kind === 'bluegreen' ? '20 <small>(2×)</small>' : '10', kind === 'bluegreen' ? 'warn' : 'good');
    LSN.stat('r-t-back', '–');
    try {
      await frame();
      if (kind === 'recreate') {
        blue.forEach((sv) => { sv.st = 'down'; });
        await frame();
        blue.forEach((sv) => { sv.st = 'starting'; sv.ver = 'v2'; });
        await frame();
        await frame();
        blue.forEach((sv) => { sv.st = 'up'; });
      } else if (kind === 'rolling') {
        await roll(blue, 'v2', 2);
      } else if (kind === 'bluegreen') {
        green = Array.from({ length: N }, () => ({ ver: 'v2', st: 'starting' }));
        await frame();
        await frame();
        green.forEach((sv) => { sv.st = 'up'; });
        await frame();
        liveGroup = 'green';
      } else {
        const steps = [1, 3, 5, 10];
        let done = 0;
        for (const k of steps) {
          const batch = blue.slice(done, k);
          batch.forEach((sv) => { sv.st = 'starting'; sv.ver = 'v2'; });
          await frame();
          batch.forEach((sv) => { sv.st = 'up'; });
          done = k;
          await frame();
          if (k < N) await frame();
        }
      }
      for (let i = 0; i < 4; i++) await frame();
    } catch (err) {
      if (err !== ROLLBACK) throw err;
      rolling = true;
      rbStart = series.length;
      if (kind === 'recreate') {
        blue.forEach((sv) => { sv.st = 'down'; });
        await frame();
        blue.forEach((sv) => { sv.st = 'starting'; sv.ver = 'v1'; });
        await frame();
        blue.forEach((sv) => { sv.st = 'up'; });
      } else if (kind === 'bluegreen') {
        liveGroup = 'blue';
      } else if (kind === 'canary') {
        const bad = blue.filter((sv) => sv.ver === 'v2');
        bad.forEach((sv) => { sv.st = 'starting'; sv.ver = 'v1'; });
        await frame();
        bad.forEach((sv) => { sv.st = 'up'; });
      } else {
        await roll(blue.filter((sv) => sv.ver === 'v2').reverse(), 'v1', 2);
      }
      await frame();
      back = series.length - rbStart;
      for (let i = 0; i < 2; i++) await frame();
    }
    LSN.stat('r-t-back', back == null ? '–' : `${back} <small>min</small>`, back == null ? '' : back > 3 ? 'warn' : 'good');
    const bug = $('r-bug').checked;
    const NOTES = {
      recreate: 'Recreate stops everything before starting the new version: simple, but users get errors during the switch, and a rollback means another outage.',
      rolling: 'Rolling replaces a couple of servers at a time with no extra machines, but for a while two versions serve traffic, and a rollback has to roll back the same way.',
      bluegreen: 'Blue-green runs the new version beside the old one and flips all traffic at once. Rollback is a flip back, but you pay for twice the servers during the release.',
      canary: 'Canary sends a small slice of traffic to the new version first and compares its error rate with the old version\'s before going further, so a bad build hurts only a few users.',
    };
    $('r-res').hidden = false;
    $('r-res').className = `verdict ${down || (bug && failed > 2000) ? 'bad' : failed ? 'warn' : 'good'}`;
    $('r-res').innerHTML = `<b>${bug ? (back != null ? `Rolled back after ${LSN.fmt(failed, 0)} failed requests.` : `${LSN.fmt(failed, 0)} failed requests${auto ? '' : ', and nobody rolled back'}.`) : down ? `${down} minutes of downtime.` : 'Released with zero errors.'}</b> ${NOTES[kind]}`;
  });
  $('r-go').addEventListener('click', () => run());
  $('r-bug').addEventListener('change', draw);
  idle();

  // ── Feature flags ──
  const pct = LSN.range('f-pct', (v) => `${v}%`, () => users());
  const fmode = LSN.seg($('f-mode'), () => users());
  const bucket = (id) => {
    let h = 2166136261;
    for (const c of `checkout-v2:${id}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0) % 100;
  };
  let prev = new Set();
  let flips = 0;
  function users(reload) {
    const p = pct.get();
    const sticky = fmode.get() === 'sticky';
    const on = new Set();
    for (let i = 0; i < 100; i++) if (sticky ? bucket(i) < p : Math.random() * 100 < p) on.add(i);
    if (reload) flips = [...Array(100).keys()].filter((i) => on.has(i) !== prev.has(i)).length;
    $('f-users').innerHTML = [...Array(100).keys()].map((i) => `<span class="cell ${on.has(i) ? 'good' : ''}${reload && on.has(i) !== prev.has(i) ? ' pop' : ''}" style="min-width:22px;height:22px;padding:0" title="user ${i}"></span>`).join('');
    $('f-res').className = `verdict ${reload && flips && !sticky ? 'bad' : 'good'}`;
    $('f-res').innerHTML = `<b>${on.size} of 100 users</b> see the new checkout.${reload ? (sticky ? ' After the reload, the same users still see it: the hash of their id decides, so each person gets a consistent experience.' : ` After the reload, ${flips} users switched between old and new checkout mid-session. Confusing, and impossible to measure.`) : ''}${p === 0 ? ' The feature is off for everyone, without a deploy.' : ''}`;
    prev = on;
  }
  $('f-refresh').addEventListener('click', () => users(true));
  $('f-kill').addEventListener('click', () => { pct.el.value = 0; pct.el.dispatchEvent(new Event('input')); });
  users();

  LSN.sorter($('s-sort'), ['Rolling', 'Blue-green', 'Canary', 'Recreate', 'Feature flag'], [
    ['A routine weekly release of a stateless API on Kubernetes', 0, 'Rolling updates are the default and need no extra servers.'],
    ['You must be able to switch back instantly, and can afford double the servers for an hour', 1, 'Keep the old environment running and flip traffic back if needed.'],
    ['A risky change to payments: watch real error rates on 5% of traffic before going further', 2, 'Expose a small slice, compare metrics, then continue.'],
    ['v1 and v2 cannot run at the same time, and a maintenance window is acceptable', 3, 'Stop everything, then start the new version.'],
    ['The code is deployed; marketing wants the feature visible at 9:00 on launch day', 4, 'Releasing is a configuration change, separate from deploying.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Which strategy gives the fastest rollback?', opts: ['Blue-green: flip traffic back to the old environment', 'Recreate', 'Rolling', 'Deploying a hotfix'], why: 'The old version is still running, so rollback is a routing change.' },
    { q: 'What is the main cost of blue-green deployment?', opts: ['Double the infrastructure during the release', 'Downtime', 'It cannot roll back', 'Users see two versions for hours'], why: 'Two full environments run side by side.' },
    { q: 'Why assign flag users by a hash of their id instead of randomly per request?', opts: ['Each user gets a consistent experience across requests', 'Hashing is more secure', 'Random numbers are slow', 'It turns the feature on for everyone'], why: 'Sticky assignment avoids users flipping between versions and keeps experiments measurable.' },
    { q: 'What makes a canary release safer?', opts: ['A bad version only reaches a small share of users before metrics stop it', 'It needs no monitoring', 'It skips testing', 'It runs on separate hardware'], why: 'It limits the blast radius while you watch error rates and latency.' },
  ]);
}
