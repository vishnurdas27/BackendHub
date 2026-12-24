// Tomcat Lab: thread-pool exhaustion, and request mapping through the container tree.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Thread pool ──
  const maxT = LSN.range('t-max', (v) => v, () => pool());
  ['t-timeout', 't-bulk'].forEach((id) => $(id).addEventListener('change', () => pool()));
  const ACCEPT = 100;
  const TICK = 0.05; // seconds
  function pool() {
    const M = maxT.get();
    const timeout = $('t-timeout').checked;
    const bulk = $('t-bulk').checked;
    const rnd = LSN.rng(17);
    const busy = []; // [finishTime, isPayment]
    const queue = []; // [arrivalTime, isPayment]
    let payBusy = 0;
    let refused = 0;
    let failFast = 0;
    let otherOk = 0;
    let otherAll = 0;
    const busyS = [];
    const queueS = [];
    const otherLat = Array.from({ length: 60 }, () => []);
    const service = (pay, t) => {
      if (!pay) return 0.03 + rnd() * 0.04;
      const real = t >= 10 ? 5 : 0.1 + rnd() * 0.1;
      if (timeout && real > 1) { failFast++; return 1; }
      return real;
    };
    const start = (t, arr, pay) => {
      if (pay && bulk && payBusy >= 30) { failFast++; return; }
      const d = service(pay, t);
      if (pay) payBusy++;
      busy.push([t + d, pay]);
      if (!pay) { otherLat[Math.min(59, Math.floor(t))].push(t + d - arr); }
    };
    for (let i = 0; i < 60 / TICK; i++) {
      const t = i * TICK;
      for (let k = busy.length - 1; k >= 0; k--) {
        if (busy[k][0] <= t) { if (busy[k][1]) payBusy--; busy.splice(k, 1); }
      }
      while (busy.length < M && queue.length) { const [arr, pay] = queue.shift(); start(t, arr, pay); }
      const n = 10; // 200 req/s
      for (let j = 0; j < n; j++) {
        const pay = rnd() < 0.3;
        if (!pay) otherAll++;
        if (busy.length < M) start(t, t, pay);
        else if (queue.length < ACCEPT) queue.push([t, pay]);
        else refused++;
      }
      if (i % 20 === 0) { busyS.push(busy.length); queueS.push(queue.length); }
    }
    otherLat.forEach((xs) => xs.forEach((l) => { if (l < 2) otherOk++; }));
    const worst = Math.max(...otherLat.map((xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)));
    const max = Math.max(M, ...busyS, ...queueS) * 1.1;
    LSN.chart($('t-chart'), [
      { data: queueS, color: LSN.css('--warn'), fill: true },
      { data: busyS, color: LSN.css('--sc') || LSN.css('--accent') },
      { data: busyS.map(() => M), color: LSN.css('--bad'), width: 1.5 },
    ], { max, xlab: ['0 s', '60 s'], marks: [{ x: 10, label: 'payment API slows', color: LSN.css('--muted') }] });
    const okShare = otherOk / otherAll;
    LSN.stat('t-t-ok', `${Math.round(okShare * 100)}%`, okShare < 0.9 ? 'bad' : 'good');
    LSN.stat('t-t-lat', worst > 1 ? `${worst.toFixed(1)} <small>s</small>` : `${Math.round(worst * 1000)} <small>ms</small>`, worst > 1 ? 'bad' : worst > 0.2 ? 'warn' : 'good');
    LSN.stat('t-t-ref', LSN.fmt(refused, 0), refused ? 'bad' : 'good');
    LSN.stat('t-t-pay', LSN.fmt(failFast, 0), failFast ? 'warn' : 'good');
    const need = Math.round(200 * 0.3 * (timeout ? 1 : 5) + 200 * 0.7 * 0.05);
    let msg;
    if (okShare < 0.9) msg = `<b>Pages that never touch payments are failing too.</b> By Little's law the slow calls alone need 200 × 30% × ${timeout ? 1 : 5} s = ${need - 7} threads, and the pool has ${M}. Once every thread is stuck waiting, the queue fills and connections are refused. ${M < need ? 'Raising maxThreads only delays this (and each thread costs memory); bounding the wait fixes it.' : ''}`;
    else if (bulk || timeout) msg = `<b>Contained.</b> ${bulk ? 'The bulkhead caps how many threads payments can hold, so other pages always have threads; excess payment requests fail fast and can show "try again".' : 'With a 1 s timeout, a stuck call gives its thread back after a second (and the user gets a quick error instead of a hang), so the pool never fills.'} A circuit breaker would go one step further and stop calling the broken API at all.`;
    else msg = `<b>${M} threads is enough to absorb a 5 s dependency</b> (it needs about ${need}), but that is ${M} threads of stack memory, and a 10 s slowdown would need twice as many. A timeout or bulkhead is the robust fix.`;
    $('t-res').className = `verdict ${okShare < 0.9 ? 'bad' : bulk || timeout ? 'good' : 'warn'}`;
    $('t-res').innerHTML = msg;
  }
  pool();

  // ── Mapping ──
  const HOSTS = {
    'shop.example.com': {
      '': [['/health', 'exact', 'HealthServlet'], ['/products/*', 'prefix', 'ProductServlet'], ['*.jsp', 'ext', 'JspServlet'], ['/', 'default', 'DefaultServlet (static files)']],
      '/api': [['/v1/*', 'prefix', 'ApiV1Servlet'], ['/v1/orders/*', 'prefix', 'OrdersServlet'], ['/', 'default', 'DefaultServlet']],
      '/admin': [['/*', 'prefix', 'AdminServlet']],
    },
    localhost: { '': [['/', 'default', 'DefaultServlet (Tomcat welcome page)']], '/manager': [['/html/*', 'prefix', 'HTMLManagerServlet']] },
  };
  const host = LSN.seg($('m-host'), () => mapping());
  $('m-path').addEventListener('input', () => mapping());
  $('m-ex').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('m-path').value = b.textContent; mapping(); } });
  const under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
  function mapping() {
    const name = host.get();
    let path = $('m-path').value.trim() || '/';
    if (!path.startsWith('/')) path = `/${path}`;
    path = path.split('?')[0];
    const steps = [];
    steps.push(['Connector', 'port 8443, NIO, TLS', `Accepts the TCP connection, decrypts TLS, parses "GET ${LSN.esc(path)}" and takes a thread from the pool.`]);
    const known = HOSTS[name];
    const hName = known ? name : 'localhost';
    steps.push(['Engine → Host', hName, known ? `Host header matches &lt;Host name="${name}"&gt;.` : `No &lt;Host&gt; is named ${LSN.esc(name)}, so the Engine's <b>defaultHost</b> (localhost) gets it. A classic surprise: unknown hostnames land on whatever app is deployed there.`]);
    const contexts = HOSTS[hName];
    const ctx = Object.keys(contexts).filter((c) => c === '' || under(path, c)).sort((a, b) => b.length - a.length)[0];
    const rest = path.slice(ctx.length) || '/';
    steps.push(['Context', ctx || '/ (ROOT.war)', `Longest context path that matches whole segments${path.startsWith('/api') && !under(path, '/api') ? ` (so "/apiary" is <i>not</i> under "/api")` : ''}. Inside the app, the path is now <code>${LSN.esc(rest)}</code>.`]);
    const rules = contexts[ctx];
    let hit;
    let why;
    const exact = rules.find(([p, k]) => k === 'exact' && p === rest);
    if (exact) { hit = exact; why = 'Rule 1: an exact match wins first.'; }
    if (!hit) {
      const pre = rules.filter(([p, k]) => k === 'prefix' && (p === '/*' || under(rest, p.slice(0, -2)))).sort((a, b) => b[0].length - a[0].length);
      if (pre.length) { hit = pre[0]; why = `Rule 2: the longest path prefix wins${pre.length > 1 ? ` (${pre.map((x) => x[0]).join(' beats ')})` : ''}.`; }
    }
    if (!hit) {
      const ext = rest.includes('.') ? rest.slice(rest.lastIndexOf('.')) : null;
      const e = ext && rules.find(([p, k]) => k === 'ext' && p === `*${ext}`);
      if (e) { hit = e; why = `Rule 3: no exact or prefix match, so the extension ${ext} decides.`; }
    }
    if (!hit) { hit = rules.find(([, k]) => k === 'default'); why = 'Rule 4: nothing else matched, so the default servlet "/" serves it (usually static files, or a 404).'; }
    steps.push(['Servlet', hit ? hit[2] : '404', hit ? `${why} Mapping: <code>${hit[0]}</code>` : 'No mapping at all: 404.']);
    $('m-steps').innerHTML = steps.map(([k, v, d], i) => `<div class="brow" style="animation:lg-in .3s ${i * 0.08}s both"><span class="tag ${i === 3 ? 'good' : ''}">${i + 1}</span><span><b>${k}:</b> <span class="mono">${v}</span><br><small>${d}</small></span></div>`).join('');
    $('m-conf').textContent = `<Engine name="Catalina" defaultHost="localhost">\n  <Host name="shop.example.com">\n    ROOT.war     /health  /products/*  *.jsp  /\n    api.war      /v1/*  /v1/orders/*  /\n    admin.war    /*\n  </Host>\n  <Host name="localhost">\n    ROOT.war     /\n    manager.war  /html/*\n  </Host>\n</Engine>`;
  }
  mapping();

  LSN.quiz($('quiz'), [
    { q: 'A downstream API slows down and your whole Tomcat app stops responding. Why?', opts: ['Requests waiting on it hold threads until the pool is exhausted', 'Tomcat crashes on slow responses', 'The JVM runs out of heap immediately', 'The accept queue is too large'], why: 'Thread-per-request servers fail when threads are held by slow calls.' },
    { q: 'What is the most robust fix?', opts: ['Timeouts on outbound calls, plus a bulkhead or circuit breaker', 'Set maxThreads to 10,000', 'Restart Tomcat when it happens', 'Increase acceptCount'], why: 'Bound how long, and how many threads, a dependency can hold.' },
    { q: 'Mappings /v1/* and /v1/orders/* both exist. Which serves /v1/orders/77?', opts: ['/v1/orders/*: the longest prefix wins', '/v1/*: it is listed first', 'Both', 'Neither'], why: 'The servlet spec picks the longest matching path prefix.' },
    { q: 'A request arrives for a hostname that no &lt;Host&gt; is configured for. What happens?', opts: ['It goes to the Engine\'s defaultHost', 'It is rejected with 400', 'Tomcat picks a random host', 'It goes to the ROOT of every host'], why: 'Worth knowing when deciding what to deploy on the default host.' },
  ]);
}
