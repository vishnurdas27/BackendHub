// Nginx Lab: location matching order, and upstream balancing methods.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Location matching ──
  const LOCS = () => [
    { mod: '=', path: '/', body: 'try_files /index.html =404;', what: 'the homepage' },
    { mod: '', path: '/', body: 'proxy_pass http://app;', what: 'the app' },
    { mod: $('l-caret').checked ? '^~' : '', path: '/static/', body: 'root /var/www;', what: 'files from /var/www/static/' },
    { mod: '', path: '/api/', body: 'proxy_pass http://api;', what: 'the API' },
    { mod: '~', path: '^/api/v\\d+/admin', body: 'deny all;', what: '403 Forbidden' },
    { mod: '~*', path: '\\.(png|jpe?g|css|js)$', body: 'root /var/www/assets; expires 30d;', what: 'files from /var/www/assets/' },
    { mod: '=', path: '/health', body: 'return 200 "ok";', what: '200 "ok"' },
  ];
  $('l-uri').addEventListener('input', () => locate());
  $('l-caret').addEventListener('change', () => locate());
  $('l-ex').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('l-uri').value = b.textContent; locate(); } });
  function locate() {
    const uri = ($('l-uri').value.trim() || '/').split('?')[0];
    const locs = LOCS();
    const steps = [];
    let win = null;
    let why = '';
    const exact = locs.find((l) => l.mod === '=' && l.path === uri);
    steps.push(exact ? `Exact match <code>= ${exact.path}</code>: stop here.` : 'No exact (=) match.');
    if (exact) { win = exact; why = 'exact'; }
    let prefix = null;
    if (!win) {
      prefix = locs.filter((l) => (l.mod === '' || l.mod === '^~') && uri.startsWith(l.path)).sort((a, b) => b.path.length - a.path.length)[0];
      steps.push(`Longest prefix: <code>${prefix.mod ? `${prefix.mod} ` : ''}${prefix.path}</code>. Remember it.`);
      if (prefix.mod === '^~') { win = prefix; why = 'caret'; steps.push('It is marked <code>^~</code>, so regexes are skipped: done.'); }
    }
    if (!win) {
      const regs = locs.filter((l) => l.mod === '~' || l.mod === '~*');
      for (const r of regs) {
        const ok = new RegExp(r.path, r.mod === '~*' ? 'i' : '').test(uri);
        steps.push(`Regex <code>${r.mod} ${LSN.esc(r.path)}</code>${r.mod === '~*' ? ' (case-insensitive)' : ''}: ${ok ? '<b>matches, first one wins</b>' : 'no'}`);
        if (ok) { win = r; why = 'regex'; break; }
      }
      if (!win) { win = prefix; why = 'prefix'; steps.push(`No regex matched, so the remembered prefix <code>${prefix.path}</code> is used.`); }
    }
    $('l-conf').innerHTML = `server {\n${locs.map((l) => `<span style="display:block;padding:1px 4px;border-radius:6px;${l === win ? 'background:color-mix(in srgb, var(--good) 18%, transparent);outline:1.5px solid var(--good)' : ''}">  location ${l.mod ? `${l.mod} ` : ''}${LSN.esc(l.path)} {\n    ${LSN.esc(l.body)}\n  }</span>`).join('')}}`;
    $('l-steps').innerHTML = steps.map((s, i) => `<div class="brow" style="animation:lg-in .3s ${i * 0.06}s both"><span class="tag">${i + 1}</span><span>${s}</span></div>`).join('');
    let tone = 'good';
    let msg = `Served by ${win.what}.`;
    if (uri.startsWith('/static/') && why === 'regex' && win.path.includes('png')) {
      tone = 'bad';
      msg = `<b>404!</b> Without <code>^~</code>, the image regex beats the /static/ prefix, so Nginx looks in /var/www/assets${LSN.esc(uri)}, where the file is not. CSS and JS under /static/ break the same way. Add <code>^~</code> to keep regexes out.`;
    } else if (win.body === 'deny all;') { tone = 'warn'; msg = 'Blocked: the admin regex overrides the plain /api/ prefix. Regexes are checked after prefixes but take priority over them.'; }
    else if (uri === '/apiary') msg = 'Served by the app: <code>/api/</code> has a trailing slash, so it does not match /apiary. Prefix matching is plain string matching, not by path segment.';
    else if (/[A-Z]/.test(uri) && why === 'regex') msg = `${msg} The <code>~*</code> regex is case-insensitive, so .JPG matches too.`;
    $('l-res').className = `verdict ${tone}`;
    $('l-res').innerHTML = msg;
  }
  locate();

  // ── Upstream balancing ──
  const um = LSN.seg($('u-m'), () => balance());
  const hash = (s) => [...s].reduce((h, c) => (h * 131 + c.charCodeAt(0)) >>> 0, 7);
  // pick an office IP that hashes to the slow backend (index 2), as luck would have it
  let NAT = '198.51.100.1';
  for (let i = 1; i < 255 && hash(NAT) % 3 !== 2; i++) NAT = `198.51.100.${i}`;
  function balance() {
    const m = um.get();
    const rnd = LSN.rng(3);
    const B = [{ name: 'A', svc: 0.05 }, { name: 'B', svc: 0.05 }, { name: 'C', svc: 0.4 }].map((b) => ({ ...b, busy: [], queue: [], served: 0, lat: [] }));
    const DT = 0.01;
    let acc = 0;
    let rr = 0;
    let maxQ = 0;
    const all = [];
    for (let i = 0; i < 3000; i++) {
      const t = i * DT;
      B.forEach((b) => {
        b.busy = b.busy.filter((end) => end > t);
        while (b.busy.length < 4 && b.queue.length) {
          const arr = b.queue.shift();
          const d = b.svc * (0.8 + rnd() * 0.4);
          b.busy.push(t + d);
          b.lat.push(t + d - arr);
          all.push(t + d - arr);
        }
      });
      acc += 60 * DT;
      while (acc >= 1) {
        acc--;
        const ip = rnd() < 0.4 ? NAT : `203.0.113.${1 + Math.floor(rnd() * 200)}`;
        let k;
        if (m === 'rr') k = rr++ % 3;
        else if (m === 'lc') { const load = B.map((b) => b.busy.length + b.queue.length); k = load.indexOf(Math.min(...load)); }
        else k = hash(ip) % 3;
        B[k].queue.push(t);
        B[k].served++;
      }
      maxQ = Math.max(maxQ, B[2].queue.length);
    }
    const total = B.reduce((a, b) => a + b.served, 0);
    const avgOf = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    LSN.bars($('u-bars'), B.map((b) => ({ label: `Backend ${b.name} (${b.svc * 1000} ms)`, value: b.served / total * 100, color: b.name === 'C' ? 'var(--bad)' : 'var(--good)', note: `of requests, avg ${LSN.fmt(avgOf(b.lat) * 1000, 0)} ms` })), { max: 100, fmt: (v) => `${Math.round(v)}%` });
    all.sort((a, b) => a - b);
    const avg = avgOf(all);
    const p95 = all[Math.floor(all.length * 0.95)] || 0;
    const ms = (v) => (v >= 1 ? `${v.toFixed(1)} <small>s</small>` : `${Math.round(v * 1000)} <small>ms</small>`);
    LSN.stat('u-t-avg', ms(avg), avg > 0.3 ? 'bad' : avg > 0.1 ? 'warn' : 'good');
    LSN.stat('u-t-p95', ms(p95), p95 > 1 ? 'bad' : p95 > 0.4 ? 'warn' : 'good');
    LSN.stat('u-t-q', maxQ, maxQ > 20 ? 'bad' : 'good');
    const NOTE = {
      rr: `<b>Round robin gives C a third of the traffic, but C can only finish 10 requests a second.</b> Its queue grows without limit, and a third of your users wait longer and longer. Round robin assumes all backends are equal.`,
      lc: '<b>least_conn adapts on its own:</b> C\'s connections stay open longer, so it always looks busier and gets fewer new requests. The fast backends absorb the rest.',
      ip: `<b>ip_hash pins each client IP to one backend, and the office NAT (${NAT}, 40% of all traffic) happens to land on C.</b> Sticky routing makes load depend on who your clients are, not on how busy each server is.`,
    };
    $('u-res').className = `verdict ${m === 'lc' ? 'good' : 'bad'}`;
    $('u-res').innerHTML = NOTE[m];
  }
  balance();

  LSN.quiz($('quiz'), [
    { q: 'Locations "location /static/" and "location ~* \\.png$" both match /static/a.png. Which wins?', opts: ['The regex, unless the prefix is marked ^~', 'The prefix, because it is longer', 'Whichever is first in the file', 'Both run'], why: 'Regexes override the longest plain prefix.' },
    { q: 'What does "location = /health" do differently?', opts: ['It matches only exactly /health and stops the search immediately', 'It matches anything starting with /health', 'It is a regex', 'It is checked last'], why: 'Exact matches are checked first and are the fastest.' },
    { q: 'One backend is much slower than the others. Which method copes best?', opts: ['least_conn', 'round robin', 'ip_hash', 'random with no weights'], why: 'Slow backends accumulate connections, so least_conn sends them less.' },
    { q: 'Why does Nginx handle 10,000 idle connections cheaply?', opts: ['An event loop per worker watches all sockets; no thread or process per connection', 'It closes idle connections immediately', 'It uses one thread per connection with small stacks', 'It caches every response'], why: 'This is how Nginx solved the C10k problem.' },
  ]);
}
