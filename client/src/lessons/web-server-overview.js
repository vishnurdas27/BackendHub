// Server Architecture Lab: tier scaling and hosting choices.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Tier scaling ──
  const rps = LSN.range('t-rps', (v) => `${LSN.fmt(v, 0)} req/s`, () => tiers());
  const TIERS = [
    { id: 'web', name: 'Web (Nginx)', cap: 8000, cost: 20, n: 1, min: 1, max: 4, unit: 'req/s' },
    { id: 'app', name: 'App (Node.js)', cap: 500, cost: 40, n: 2, min: 1, max: 30, unit: 'req/s' },
    { id: 'db', name: 'DB primary', cap: 3000, cost: 250, n: 1, min: 1, max: 1, unit: 'queries/s' },
    { id: 'rep', name: 'DB read replicas', cap: 3000, cost: 250, n: 0, min: 0, max: 6, unit: 'reads/s' },
  ];
  function tiers() {
    const r = rps.get();
    const q = r * 2;
    const writes = q * 0.15;
    const reads = q * 0.85;
    const [web, app, db, rep] = TIERS;
    // reads spread evenly over primary + replicas; writes only on the primary
    const readNodes = 1 + rep.n;
    const primaryLoad = writes + reads / readNodes;
    const replicaLoad = rep.n ? reads / readNodes : 0;
    const util = {
      web: r / (web.cap * web.n),
      app: r / (app.cap * app.n),
      db: primaryLoad / db.cap,
      rep: rep.n ? replicaLoad / rep.cap : 0,
    };
    const worst = Math.max(...Object.values(util));
    const served = worst > 1 ? r / worst : r;
    const bott = Object.entries(util).sort((a, b) => b[1] - a[1])[0][0];
    $('t-tbl').innerHTML = `<tr><th>Tier</th><th>Machines</th><th>Each handles</th><th>Load</th></tr>${TIERS.map((t) => {
      const u = util[t.id];
      const tone = u > 1 ? 'bad' : u > 0.75 ? 'warn' : 'good';
      return `<tr><td>${t.name}</td><td><span class="btns" style="gap:4px;flex-wrap:nowrap"><button class="btn-s" data-t="${t.id}" data-d="-1" type="button"${t.n <= t.min ? ' disabled' : ''} aria-label="Remove one">−</button><b style="min-width:22px;text-align:center">${t.n}</b><button class="btn-s" data-t="${t.id}" data-d="1" type="button"${t.n >= t.max ? ' disabled' : ''} aria-label="Add one">+</button></span></td><td><small>${LSN.fmt(t.cap, 0)} ${t.unit}</small></td><td>${t.id === 'rep' && !t.n ? '<small>none</small>' : `<span class="tag ${tone}">${Math.round(u * 100)}%</span>`}</td></tr>`;
    }).join('')}`;
    const cost = TIERS.reduce((a, t) => a + t.n * t.cost, 0);
    LSN.stat('t-t-served', `${LSN.fmt(Math.round(served), 0)} <small>of ${LSN.fmt(r, 0)}</small>`, worst > 1 ? 'bad' : 'good');
    LSN.stat('t-t-bot', worst > 0.75 ? TIERS.find((t) => t.id === bott).name : 'none yet', worst > 1 ? 'bad' : worst > 0.75 ? 'warn' : 'good');
    LSN.stat('t-t-cost', `$${LSN.fmt(cost, 0)}`);
    const msg = worst <= 0.75 ? 'Every tier has headroom.'
      : bott === 'app' ? '<b>The app tier is the bottleneck.</b> App servers are stateless, so adding more is easy: press + on that row.'
        : bott === 'db' ? `<b>The database primary is the bottleneck.</b> It takes every write and ${rep.n ? 'its share of' : 'all'} the reads. You cannot just add primaries: add read replicas to offload reads${writes > db.cap * 0.75 ? ', though here the writes alone nearly fill it: time to cache, batch writes, or shard' : ''}.`
          : bott === 'rep' ? '<b>The read replicas are full.</b> Add another, or put a cache in front of the database.'
            : '<b>The web tier is the bottleneck.</b> Nginx is rarely the limit; add a second one behind a load balancer.';
    $('t-res').className = `verdict ${worst > 1 ? 'bad' : worst > 0.75 ? 'warn' : 'good'}`;
    $('t-res').innerHTML = `${msg} ${worst > 1 ? `${LSN.fmt(Math.round(r - served), 0)} requests a second are failing or timing out.` : ''}`;
  }
  $('t-tbl').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    const t = TIERS.find((x) => x.id === b.dataset.t);
    t.n = Math.max(t.min, Math.min(t.max, t.n + +b.dataset.d));
    tiers();
  });
  tiers();

  // ── Hosting ──
  const load = LSN.seg($('h-load'), () => hosting());
  const host = LSN.seg($('h-host'), () => hosting());
  const HOURS = 720;
  function traffic(kind) {
    const rnd = LSN.rng(4);
    return Array.from({ length: HOURS }, (_, h) => {
      const hr = h % 24;
      const noise = 0.9 + rnd() * 0.2;
      if (kind === 'steady') return 1.6 * noise;
      const day = Math.max(0, Math.sin(((hr - 6) / 24) * 2 * Math.PI));
      if (kind === 'daily') return (0.6 + 4.2 * day ** 2) * noise;
      const spike = h >= 288 && h < 300 ? 22 * Math.exp(-((h - 290) ** 2) / 18) : 0;
      return (0.8 + 1.2 * day ** 2 + spike) * noise;
    });
  }
  const PLANS = {
    ded: { name: 'Dedicated', cap: () => 8, per: 400 / HOURS, note: '8 units fixed, $400/month' },
    vps: { name: 'VPS', cap: () => 2.5, per: 60 / HOURS, note: '2.5 units fixed, $60/month' },
    cloud: { name: 'Cloud, autoscaling', cap: null, per: null, note: '$0.13 per unit-hour, scales with a one-hour lag' },
  };
  function run(kind, plan) {
    const t = traffic(kind);
    const caps = [];
    let cost = 0;
    let dropped = 0;
    let idle = 0;
    const total = t.reduce((a, b) => a + b, 0);
    t.forEach((x, h) => {
      let c;
      if (plan === 'cloud') {
        c = Math.max(1, Math.ceil((h ? t[h - 1] : x) * 1.25));
        cost += c * 0.13;
      } else {
        c = PLANS[plan].cap();
        cost += PLANS[plan].per;
      }
      caps.push(c);
      dropped += Math.max(0, x - c);
      idle += Math.max(0, c - x);
    });
    return { t, caps, cost, drop: dropped / total, idle: idle / caps.reduce((a, b) => a + b, 0) };
  }
  function hosting() {
    const kind = load.get();
    const all = Object.keys(PLANS).map((p) => [p, run(kind, p)]);
    const mine = all.find(([p]) => p === host.get())[1];
    LSN.chart($('h-chart'), [
      { data: mine.t, color: LSN.css('--sc') || LSN.css('--accent'), fill: true, width: 1.2 },
      { data: mine.caps, color: LSN.css('--good'), width: 2 },
    ], { xlab: ['day 1', 'day 30'], fmt: (v) => `${Math.round(v)}k` });
    $('h-tbl').innerHTML = `<tr><th>Hosting</th><th>Month</th><th>Requests dropped</th><th>Paid-for capacity unused</th></tr>${all.map(([p, r]) => `<tr${p === host.get() ? ' style="font-weight:700"' : ''}><td>${PLANS[p].name}<br><small style="font-weight:400">${PLANS[p].note}</small></td><td>$${Math.round(r.cost)}</td><td><span class="tag ${r.drop > 0.01 ? 'bad' : 'good'}">${(r.drop * 100).toFixed(r.drop && r.drop < 0.01 ? 2 : 1)}%</span></td><td>${Math.round(r.idle * 100)}%</td></tr>`).join('')}`;
    const NOTE = {
      steady: 'With steady, predictable traffic, a fixed server you size once is cheapest. Autoscaling just adds cost per unit.',
      daily: 'Daily peaks are where autoscaling shines: you only pay for peak capacity at peak hours. A VPS sized for the average falls over every evening.',
      spike: 'A launch spike is 10× normal for a few hours. Only autoscaling survives it, and even then the one-hour lag drops requests as it ramps. Real setups add warm spare capacity or scale on a schedule before a launch.',
    };
    $('h-res').className = 'verdict good';
    $('h-res').innerHTML = NOTE[kind];
  }
  hosting();

  LSN.sorter($('s-sort'), ['Presentation', 'Application', 'Data'], [
    ['React pages rendered in the browser', 0, 'What the user sees and interacts with.'],
    ['Checking that a coupon is valid before applying it', 1, 'Business rules belong in the middle tier.'],
    ['PostgreSQL storing orders', 2, 'Durable storage.'],
    ['An Express route that calculates shipping cost', 1, 'Logic between the UI and the data.'],
    ['Redis holding cached product lists', 2, 'A data-tier component, even though it is a cache.'],
    ['HTML/CSS served by Nginx', 0, 'Static presentation assets.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why is a three-tier architecture easier to scale than two-tier?', opts: ['Each tier can be scaled independently, and stateless app servers can simply be added', 'It has fewer servers', 'Clients connect straight to the database', 'It avoids the network'], why: 'Separating tiers lets you add capacity exactly where the bottleneck is.' },
    { q: 'The database primary is at 100% and most queries are reads. First fix?', opts: ['Add read replicas (or a cache) to take the reads', 'Add more app servers', 'Add a second primary that also takes writes', 'Restart it'], why: 'More app servers only send more queries to the same database.' },
    { q: 'When is a fixed dedicated server the best value?', opts: ['When traffic is steady and predictable', 'When traffic spikes 10× without warning', 'When you need to scale to zero', 'Never'], why: 'You pay for capacity you actually use all month.' },
    { q: 'What does autoscaling still struggle with?', opts: ['Sudden spikes faster than new machines can start', 'Steady traffic', 'Static files', 'Daily peaks'], why: 'Scaling reacts to load, so the first minutes of a spike hit old capacity.' },
  ]);
}
