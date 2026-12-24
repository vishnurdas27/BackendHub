// Reverse Proxy Lab: failover with health checks and retries, and X-Forwarded-For trust.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Failover ──
  const fail = LSN.seg($('f-fail'), () => failover());
  const hc = LSN.seg($('f-hc'), () => failover());
  ['f-retry', 'f-post'].forEach((id) => $(id).addEventListener('change', () => {
    if (id === 'f-post' && $('f-post').checked) $('f-retry').checked = true;
    if (id === 'f-retry' && !$('f-retry').checked) $('f-post').checked = false;
    failover();
  }));
  const T0 = 5;
  function failover() {
    const mode = fail.get();
    const h = hc.get();
    const retry = $('f-retry').checked;
    const retryPost = $('f-post').checked;
    const rnd = LSN.rng(8);
    let rr = 0;
    let downUntil = -1; // passive
    let fails = [];
    let outAt = null; // active
    let errors = 0;
    let slow = 0;
    let dups = 0;
    const cells = [];
    // probes run every 2 s; the second failed one (at 6 s and 8 s) removes it, 1 s later for a hang (probe timeout)
    const probeOut = mode === 'hang' ? 9 : 8;
    for (let i = 0; i < 600; i++) {
      const t = i / 30;
      const post = rnd() < 0.2;
      if (h === 'passive' && t >= downUntil) {
        const seen = fails.filter((x) => x <= t && x > t - 10); // failures the proxy has noticed so far
        if (seen.length >= 3) { downUntil = t + 10; fails = []; if (outAt == null) outAt = t; }
      }
      const pool = [0, 1, 2].filter((b) => !(b === 1 && ((h === 'passive' && t < downUntil) || (h === 'active' && t >= probeOut))));
      const b = pool[rr++ % pool.length];
      if (h === 'active' && t >= probeOut && outAt == null) outAt = probeOut;
      if (b !== 1 || t < T0) { cells.push('good'); continue; }
      // backend 2 has failed
      if (h === 'passive') fails.push(t + (mode === 'hang' ? 3 : 0)); // a hang is only noticed when it times out
      const charged = post && mode === 'hang';
      if (mode === 'hang') slow++;
      // a refused connection means the request never reached the backend, so even a POST is safe to retry
      if (retry && (!post || retryPost || mode === 'crash')) {
        if (charged) { dups++; cells.push('dup'); } else cells.push('retry');
      } else { errors++; cells.push('bad'); }
    }
    const COL = { good: 'var(--good)', retry: 'var(--warn)', bad: 'var(--bad)', dup: 'var(--purple)' };
    // one cell per request is too many to read: show 0.5 s buckets, coloured by the worst outcome in each
    const rank = { good: 0, retry: 1, bad: 2, dup: 3 };
    const buckets = [];
    for (let i = 0; i < cells.length; i += 15) buckets.push(cells.slice(i, i + 15).reduce((w, c) => (rank[c] > rank[w] ? c : w), 'good'));
    $('f-cells').innerHTML = buckets.map((c, i) => `<span title="${(i / 2).toFixed(1)} s" style="width:12px;height:18px;border-radius:3px;background:${COL[c]}${i === T0 * 2 ? ';outline:2px solid var(--ink)' : ''}"></span>`).join('');
    LSN.stat('f-t-err', errors, errors ? 'bad' : 'good');
    LSN.stat('f-t-slow', slow, slow > 20 ? 'warn' : 'good');
    LSN.stat('f-t-dup', dups, dups ? 'bad' : 'good');
    LSN.stat('f-t-out', outAt == null ? 'never' : `${outAt.toFixed(1)} <small>s</small>`, outAt == null ? 'bad' : 'good');
    let msg;
    if (dups) msg = `<b>${dups} customers were charged twice.</b> The hung backend had already processed each payment when the proxy gave up and retried the POST elsewhere. Only retry non-idempotent requests if they carry an idempotency key the backend checks.`;
    else if (errors && h === 'none') msg = `<b>${errors} errors, and they never stop:</b> without health checks the proxy keeps sending a third of the traffic to a dead backend.`;
    else if (h === 'passive' && errors) msg = `<b>Passive checks notice only after real users fail</b>, and every 10 s the proxy tries backend 2 again with more real requests. ${retry ? '' : 'Retries would hide many of these errors.'}`;
    else if (h === 'active' && errors) msg = `<b>Active checks remove backend 2 at ${probeOut} s</b> without waiting for users to fail, but requests sent before that ${retry ? 'and not safe to retry (POSTs to a hung server) still error. That is the right call: an error is better than a double charge.' : 'still error. Add retries for the gap.'}`;
    else if (mode === 'hang' && slow) msg = `No errors and no duplicates. But ${slow} requests waited for the 3 s timeout first. Hangs hurt more than crashes; short timeouts and active checks limit the damage.`;
    else if (h === 'none') msg = 'Retries hide the crash from users (a refused connection never reached the backend, so even POSTs are safe to retry). But with no health checks every third request still tries the dead backend first.';
    else msg = 'Retries covered the gap until the health check removed backend 2. Because the backend refused connections outright, even POSTs could be retried safely.';
    $('f-res').className = `verdict ${dups || (errors && h === 'none') ? 'bad' : errors ? 'warn' : 'good'}`;
    $('f-res').innerHTML = msg;
  }
  failover();

  // ── X-Forwarded-For ──
  const trust = LSN.seg($('x-trust'), () => { x.reset(); explain(); });
  $('x-spoof').addEventListener('change', () => { x.reset(); explain(); });
  const IP = { client: '198.51.100.23', cdn: '104.16.0.10', lb: '10.0.0.5' };
  const x = LSN.flow($('x-flow'), {
    h: 200,
    nodes: [['c', `Client ${IP.client}`, 70, 100, 'user', 130], ['cdn', `CDN ${IP.cdn}`, 225, 100, 'cdn', 120], ['lb', `LB ${IP.lb}`, 370, 100, 'lb', 110], ['app', 'Your app', 500, 100, 'server', 100]],
  });
  function compute() {
    const xff = [...($('x-spoof').checked ? ['1.2.3.4'] : []), IP.client, IP.cdn];
    const chain = [...xff, IP.lb]; // every hop, client side first; the last entry is the TCP peer
    const t = trust.get();
    const ip = t === 'all' ? chain[0] : chain[Math.max(0, chain.length - 1 - +t)];
    return { xff, ip };
  }
  function explain() {
    const { xff, ip } = compute();
    const t = trust.get();
    let tone = 'bad';
    let msg;
    if (ip === IP.client) { tone = 'good'; msg = `<b>Correct: req.ip = ${ip}.</b> You trust exactly the two proxies you run (LB and CDN), so the app takes the address the CDN saw, and anything further left, including a forged entry, is ignored.`; }
    else if (ip === '1.2.3.4') msg = '<b>Spoofed: req.ip = 1.2.3.4.</b> Trusting every hop means believing the left-most entry, which the client wrote itself. Attackers use this to dodge rate limits and IP bans, or to look like an internal address.';
    else if (ip === IP.lb) msg = `<b>req.ip = ${ip} for every user.</b> The app sees only the load balancer, so one abusive client gets everyone rate-limited, and logs are useless.`;
    else if (ip === IP.cdn) msg = `<b>req.ip = ${ip}, a CDN edge server.</b> One hop is not enough when there are two proxies in front of you.`;
    else msg = `req.ip = ${ip}.`;
    if (t === 'all' && !$('x-spoof').checked) { tone = 'warn'; msg = `It works, but only because this client did not forge the header. Tick the spoof box: "trust all" believes whatever the client sends.`; }
    $('x-res').className = `verdict ${tone}`;
    $('x-res').innerHTML = `${msg}<br><small class="mono">X-Forwarded-For: ${xff.join(', ')} · TCP peer: ${IP.lb}</small>`;
  }
  const send = LSN.scenario(async (s) => {
    x.reset();
    const spoof = $('x-spoof').checked;
    const h1 = spoof ? 'XFF: 1.2.3.4' : 'no XFF';
    await s.send(x, 'c', 'cdn', `GET / ${h1}`, spoof ? 'b' : 'a');
    await s.send(x, 'cdn', 'lb', `XFF: ${spoof ? '1.2.3.4, ' : ''}${IP.client}`);
    await s.send(x, 'lb', 'app', `XFF: …, ${IP.cdn}`);
    x.status('app', `req.ip = ${compute().ip}`);
    explain();
  });
  $('x-go').addEventListener('click', () => send());
  explain();

  LSN.quiz($('quiz'), [
    { q: 'What is the difference between passive and active health checks?', opts: ['Passive watches real traffic for failures; active sends its own probes', 'Passive is slower to configure', 'Active only works for TCP', 'There is no difference'], why: 'Active checks can remove a backend before users hit it.' },
    { q: 'Why is retrying a POST on another backend dangerous?', opts: ['The first backend may already have done the work, so it happens twice', 'POST bodies cannot be resent', 'It doubles latency', 'Load balancers do not support it'], why: 'Retry only idempotent requests, or use idempotency keys.' },
    { q: 'Your app is behind a CDN and a load balancer. What should "trust proxy" be?', opts: ['Exactly 2 hops (or the specific proxy IP ranges)', 'true', 'false', '1 hop'], why: 'Trust only the proxies you run; everything left of them is client-controlled.' },
    { q: 'Why do reverse proxies often terminate TLS?', opts: ['Certificates and crypto live in one place, and the proxy can inspect and route HTTP', 'Backends cannot use TLS', 'It makes traffic unencrypted on the internet', 'It is required by HTTP/2'], why: 'Traffic behind the proxy can be re-encrypted if needed.' },
  ]);
}
