// Kubernetes Lab: a tiny Deployment controller and an HPA.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Deployment controller ──
  const log = LSN.log($('k-log'), 14);
  const nodes = [{ name: 'node-1', up: true }, { name: 'node-2', up: true }, { name: 'node-3', up: true }];
  let pods = [];
  let seq = 0;
  let version = 1;
  let image = 'shop:v1';
  const history = ['shop:v1'];
  const rep = LSN.range('k-rep', (v) => v, () => { spec(); log.add(`replicas set to ${rep.get()}`, 'k'); });
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36).slice(-5);
  const live = () => pods.filter((p) => p.phase !== 'terminating');
  function spec() {
    $('k-spec').innerHTML = `<span class="k">kind:</span> Deployment\n<span class="k">spec:</span>\n  replicas: <span class="w">${rep.get()}</span>\n  strategy: RollingUpdate (maxSurge 1, maxUnavailable 0)\n  template: image <span class="w">${image}</span>, readinessProbe /healthz`;
  }
  function place() {
    const up = nodes.filter((n) => n.up);
    if (!up.length) return null;
    // Spread pods of the current version first, then all pods.
    const count = (n, f) => live().filter((p) => p.node === n.name && f(p)).length;
    return up.map((n) => ({ n, c: count(n, (p) => p.image === image), t: count(n, () => true) })).sort((a, b) => a.c - b.c || a.t - b.t)[0].n.name;
  }
  function create() {
    const node = place();
    const p = { id: `shop-${hash(image)}-${(++seq).toString(36).padStart(3, 'x').slice(-3)}`, node, image, phase: node ? 'starting' : 'pending', age: 0 };
    pods.push(p);
    log.add(`created pod ${p.id}${node ? ` on ${node}` : ': Pending, no node available'}`, node ? 'k' : 'warn');
  }
  function kill(p, why) {
    p.phase = 'terminating';
    p.age = 0;
    log.add(`deleting ${p.id} (${why})`, 'warn');
  }
  function tick() {
    // advance pod lifecycles
    pods = pods.filter((p) => !(p.phase === 'terminating' && p.age >= 1));
    pods.forEach((p) => {
      p.age++;
      if (p.phase === 'pending') { const n = place(); if (n) { p.node = n; p.phase = 'starting'; p.age = 0; } }
      else if (p.phase === 'starting' && p.age >= 2) {
        if (p.image.endsWith('-broken')) { p.phase = 'crash'; log.add(`${p.id}: CrashLoopBackOff (exit code 1)`, 'bad'); } else { p.phase = 'ready'; log.add(`${p.id} is Ready`, 'good'); }
      }
    });
    const want = rep.get();
    const all = live();
    const cur = all.filter((p) => p.image === image);
    const old = all.filter((p) => p.image !== image);
    const ready = all.filter((p) => p.phase === 'ready').length;
    if (old.length) {
      // Rolling update with maxSurge 1, maxUnavailable 0: at most one extra pod,
      // and an old Ready pod goes only when the rest still cover the replicas.
      if (cur.length < want && all.length < want + 1) create();
      const victim = old.find((p) => p.phase !== 'ready') || (ready - 1 >= want ? old.find((p) => p.phase === 'ready') : null);
      if (victim) kill(victim, 'replaced by the new version');
    } else if (cur.length < want) create();
    else if (cur.length > want) kill(cur.find((p) => p.phase !== 'ready') || cur[cur.length - 1], 'scaled down');
    draw();
  }
  const TAG = { ready: 'good', starting: 'warn', pending: '', crash: 'bad', terminating: 'k' };
  function draw() {
    $('k-nodes').innerHTML = nodes.map((n, i) => `<div class="col"${n.up ? '' : ' style="opacity:.55"'}><h4>${n.name} <span class="tag ${n.up ? 'good' : 'bad'}">${n.up ? 'Ready' : 'NotReady'}</span></h4><div class="cells">${
      pods.filter((p) => p.node === n.name).map((p) => `<span class="cell ${TAG[p.phase]}" title="${p.id} ${p.phase}">${p.image.replace('shop:', '').replace('-broken', '✗')}</span>`).join('') || '<small>no pods</small>'
    }</div><button class="btn-s" type="button" data-node="${i}" style="margin-top:8px">${n.up ? 'Take node down' : 'Bring node back'}</button></div>`).join('')
      + (pods.some((p) => !p.node) ? `<div class="col"><h4>Unscheduled</h4><div class="cells">${pods.filter((p) => !p.node).map((p) => `<span class="cell">${p.image.replace('shop:', '')}</span>`).join('')}</div></div>` : '');
    LSN.$$('[data-node]', $('k-nodes')).forEach((b) => b.addEventListener('click', () => {
      const n = nodes[+b.dataset.node];
      n.up = !n.up;
      log.add(`${n.name} is ${n.up ? 'back' : 'down: its pods are lost'}`, n.up ? 'good' : 'bad');
      if (!n.up) pods = pods.filter((p) => p.node !== n.name);
      draw();
    }));
    const eps = pods.filter((p) => p.phase === 'ready');
    $('k-svc').innerHTML = `<b>Service shop</b> sends traffic to ${eps.length} Ready pod${eps.length === 1 ? '' : 's'}: ${eps.map((p) => `<code>${p.image.replace('shop:', '')}</code>`).join(' ') || '<b style="color:var(--bad)">none: users get errors</b>'}`;
  }
  const rollTo = (img) => { image = img; history.push(img); spec(); log.add(`template changed to ${img}: rolling update starts`, 'k'); };
  $('k-kill').addEventListener('click', () => {
    const p = live().filter((x) => x.phase === 'ready');
    if (!p.length) return;
    kill(p[Math.floor(Math.random() * p.length)], 'kubectl delete pod');
    draw();
  });
  $('k-v2').addEventListener('click', () => { version++; rollTo(`shop:v${version}`); });
  $('k-bad').addEventListener('click', () => rollTo(`shop:v${version + 1}-broken`));
  $('k-undo').addEventListener('click', () => {
    if (history.length < 2) { log.add('no previous revision', 'warn'); return; }
    history.pop();
    image = history[history.length - 1];
    spec();
    log.add(`rollout undo: back to ${image}`, 'good');
  });
  spec();
  for (let i = 0; i < 3; i++) { create(); pods[i].phase = 'ready'; }
  log.clear();
  draw();
  LSN.setInterval(tick, LSN.reduced ? 1500 : 900);

  // ── HPA ──
  const rps = LSN.range('h-rps', (v) => `${v} req/s`);
  const h = { replicas: 2, starting: [], cpu: [], lowStreak: 0, t: 0, acc: 0 };
  const hp = LSN.loop($('h-chart'), (dt) => {
    h.acc += dt;
    if (h.acc < 700) return;
    h.acc = 0;
    h.t += 15;
    h.starting = h.starting.map((x) => x - 1);
    const readyNew = h.starting.filter((x) => x <= 0).length;
    h.replicas += readyNew;
    h.starting = h.starting.filter((x) => x > 0);
    const cpu = Math.min(100, (rps.get() / (h.replicas * 200)) * 100);
    h.cpu.push(cpu);
    if (h.cpu.length > 60) h.cpu.shift();
    const total = h.replicas + h.starting.length;
    const desired = Math.max(2, Math.min(10, Math.ceil(h.replicas * cpu / 60)));
    let decision;
    if (desired > total) {
      for (let i = total; i < desired; i++) h.starting.push(2);
      decision = `ceil(${h.replicas} × ${Math.round(cpu)} / 60) = ${desired}: scale up`;
      h.lowStreak = 0;
    } else if (desired < h.replicas) {
      h.lowStreak++;
      if (h.lowStreak >= 5) { h.replicas = Math.max(desired, h.replicas - 1); decision = `${desired} wanted for 5 checks: scale down by 1`; h.lowStreak = 0; } else decision = `${desired} wanted: waiting (${h.lowStreak}/5) to avoid flapping`;
    } else { decision = `${desired} wanted: no change`; h.lowStreak = 0; }
    LSN.stat('h-t-cpu', `${Math.round(cpu)}%`, cpu >= 95 ? 'bad' : cpu > 70 ? 'warn' : 'good');
    LSN.stat('h-t-rep', `${h.replicas}${h.starting.length ? ` <small>+${h.starting.length} starting</small>` : ''}`);
    $('h-t-calc').querySelector('b').innerHTML = `<small>${decision}</small>`;
    $('h-pods').innerHTML = Array.from({ length: h.replicas }, () => `<span class="cell ${cpu >= 95 ? 'bad' : 'good'}">pod</span>`).join('') + h.starting.map(() => '<span class="cell warn">starting</span>').join('');
    LSN.chart($('h-chart'), [{ data: h.cpu, color: LSN.css('--sc') || LSN.css('--accent'), fill: true }], { max: 100, n: 60, fmt: (v) => `${Math.round(v)}%`, marks: [], xlab: ['15 min ago', 'now'] });
    const c = $('h-chart').getContext('2d');
    const y = 10 + ($('h-chart').clientHeight - 32) * 0.4;
    c.strokeStyle = LSN.css('--muted');
    c.setLineDash([4, 4]);
    c.beginPath(); c.moveTo(44, y); c.lineTo($('h-chart').clientWidth - 10, y); c.stroke();
    c.setLineDash([]);
  });
  $('h-go').addEventListener('click', () => {
    if (hp.running) { hp.stop(); $('h-go').textContent = 'Run'; } else { hp.start(); $('h-go').textContent = 'Pause'; }
  });

  LSN.sorter($('s-sort'), ['Deployment', 'Service', 'Ingress', 'ConfigMap / Secret', 'StatefulSet'], [
    ['Keep 4 copies of the API running and replace them one by one on upgrade', 0, 'Deployments manage ReplicaSets and rolling updates for stateless apps.'],
    ['Give the API pods one stable internal address and load-balance across them', 1, 'Pods come and go; the Service\'s name and IP stay.'],
    ['Route shop.example.com/api to one service and / to another, with TLS', 2, 'Ingress handles HTTP routing from outside the cluster.'],
    ['Provide LOG_LEVEL and a database password to the pods', 3, 'Config and sensitive values are kept out of the image.'],
    ['Run a 3-node database where each member keeps its name and its own disk', 4, 'StatefulSets give stable identities and per-pod volumes.'],
    ['Scale the web frontend from 2 to 6 copies', 0, 'Change replicas on the Deployment (or let an HPA do it).'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'A pod managed by a Deployment is deleted. What happens?', opts: ['The controller notices fewer replicas than desired and creates a new pod', 'It stays deleted until you redeploy', 'The whole Deployment restarts', 'The node reboots'], why: 'Controllers keep reconciling actual state towards desired state.' },
    { q: 'During a rolling update the new pods never become Ready. With maxUnavailable 0, users…', opts: ['keep being served by the old pods; the rollout just stalls', 'get errors until you roll back', 'see the crash page', 'are moved to another cluster'], why: 'Old pods are only removed when new ones pass their readiness probe.' },
    { q: 'Which object gives a stable address to a changing set of pods?', opts: ['Service', 'Deployment', 'ConfigMap', 'Namespace'], why: 'A Service selects pods by label and load-balances across the Ready ones.' },
    { q: 'Current replicas 4, average CPU 90%, target 60%. What does the HPA want?', opts: ['6 replicas', '4 replicas', '5 replicas', '9 replicas'], why: 'ceil(4 × 90 / 60) = 6.' },
  ]);
}
