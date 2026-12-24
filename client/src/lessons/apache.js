// Apache Lab: MPM capacity under keep-alive, and name-based virtual host selection.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── MPMs ──
  const mpm = LSN.seg($('a-mpm'), () => mpms());
  const n = LSN.range('a-n', (v) => LSN.fmt(v, 0), () => mpms());
  $('a-ka').addEventListener('change', () => mpms());
  const RAM = 4096;
  const M = {
    prefork: { max: 120, mem: (w) => w * 30, unit: 'processes', note: 'one process per connection, ~30 MB each with mod_php' },
    worker: { max: 400, mem: (w) => Math.ceil(w / 25) * 25 + w * 2, unit: 'threads', note: '16 processes × 25 threads, ~2 MB per thread' },
    event: { max: 400, mem: (w) => Math.ceil(w / 25) * 25 + w * 2, unit: 'threads', note: 'like worker, but idle keep-alive connections go to a listener thread' },
  };
  function mpms() {
    const m = mpm.get();
    const cfg = M[m];
    const ka = $('a-ka').checked;
    const rps = n.get() / 10;
    const active = rps * 0.1;
    const idle = ka ? rps * 5 : 0;
    const holding = m === 'event' ? 0 : idle;
    const need = active + holding;
    const used = Math.min(need, cfg.max);
    const waiting = Math.max(0, need - cfg.max);
    const mem = cfg.mem(Math.ceil(used));
    LSN.bars($('a-bars'), [
      { label: 'Workers serving requests', value: active, color: 'var(--good)', note: cfg.unit },
      { label: 'Workers stuck on idle keep-alive', value: holding, color: 'var(--warn)', note: m === 'event' && ka ? `listener holds ${Math.round(idle)} sockets` : cfg.unit },
      { label: 'Worker limit (MaxRequestWorkers)', value: cfg.max, color: 'var(--muted)', note: cfg.unit },
      { label: 'Connections waiting for a worker', value: waiting, color: 'var(--bad)', note: waiting ? 'queued' : '' },
    ], { max: Math.max(cfg.max, need) * 1.05, fmt: (v) => LSN.fmt(v, 0) });
    LSN.bars($('a-mem'), [{ label: 'Memory used', value: mem, color: mem > RAM * 0.85 ? 'var(--bad)' : 'var(--sc, var(--accent))', note: `of ${LSN.fmt(RAM, 0)} MB` }], { max: RAM, fmt: (v) => `${LSN.fmt(v, 0)} MB` });
    let msg;
    if (waiting) {
      msg = `<b>${Math.round(waiting)} connections are queueing for a worker.</b> ${m !== 'event' && ka ? `Most workers are not working: ${Math.round(holding)} of them sit on idle keep-alive connections. ` : ''}${m === 'prefork' ? 'Prefork can\'t raise its limit much either: 120 processes × 30 MB already fills the RAM. ' : ''}${m !== 'event' ? 'Try the event MPM.' : 'Even event has a limit: add servers.'}`;
    } else if (!ka) msg = '<b>Keep-alive off frees workers, but every request now pays for a new TCP and TLS handshake</b> (2 extra round trips), and the CPU cost of those handshakes. The event MPM gets keep-alive without the cost.';
    else if (m === 'event') msg = `<b>Event MPM: ${Math.round(idle)} idle keep-alive connections cost almost nothing</b>, because a single listener thread watches them and only hands a socket to a worker when a request arrives. This is the same idea that makes Nginx scale.`;
    else msg = `Fine at this load: ${Math.round(need)} of ${cfg.max} ${cfg.unit} in use. Push the clients slider up.`;
    $('a-res').className = `verdict ${waiting ? 'bad' : !ka ? 'warn' : 'good'}`;
    $('a-res').innerHTML = `${msg} <small>(${cfg.note})</small>`;
  }
  mpms();

  // ── Virtual hosts ──
  const port = LSN.seg($('v-port'), () => vhosts());
  $('v-host').addEventListener('input', () => vhosts());
  $('v-def').addEventListener('change', () => vhosts());
  $('v-ex').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('v-host').value = b.textContent; vhosts(); } });
  const BASE = [
    { ports: ['80'], name: 'example.com', alias: ['www.example.com'], body: 'Redirect permanent / https://example.com/' },
    { ports: ['443'], name: 'example.com', alias: ['www.example.com'], body: 'DocumentRoot /var/www/site' },
    { ports: ['443'], name: 'blog.example.com', alias: [], body: 'DocumentRoot /var/www/blog' },
    { ports: ['443'], name: 'shop.example.com', alias: ['*.shop.example.com'], body: 'ProxyPass / http://127.0.0.1:3000/' },
  ];
  const DEF = { ports: ['80', '443'], name: 'default.invalid', alias: [], body: 'Require all denied   # 403 for unknown hosts', def: true };
  const match = (host, pat) => (pat.startsWith('*.') ? host.endsWith(pat.slice(1)) && host.length > pat.length - 1 : host === pat);
  function vhosts() {
    const p = port.get();
    const host = $('v-host').value.trim().toLowerCase().replace(/:\d+$/, '');
    const list = $('v-def').checked ? [DEF, ...BASE] : BASE;
    const onPort = list.filter((v) => v.ports.includes(p));
    const hit = onPort.find((v) => match(host, v.name) || v.alias.some((a) => match(host, a)));
    const chosen = hit || onPort[0];
    $('v-conf').innerHTML = list.map((v) => {
      const sel = v === chosen;
      const dim = !v.ports.includes(p);
      return `<span style="display:block;padding:2px 4px;border-radius:6px;${sel ? 'background:color-mix(in srgb, var(--good) 18%, transparent);outline:1.5px solid var(--good)' : ''}${dim ? ';opacity:.4' : ''}">${LSN.esc(`<VirtualHost ${v.ports.map((x) => `*:${x}`).join(' ')}>`)}\n  ServerName ${v.name}${v.alias.length ? `\n  ServerAlias ${v.alias.join(' ')}` : ''}\n  ${LSN.esc(v.body)}\n&lt;/VirtualHost&gt;</span>`;
    }).join('\n');
    const steps = [
      `Port ${p}: ${onPort.length} vhosts listen here${list.length > onPort.length ? ' (the others are dimmed)' : ''}.`,
      hit ? `Host "${LSN.esc(host)}" matches ${match(host, hit.name) ? `ServerName ${hit.name}` : `ServerAlias ${hit.alias.find((a) => match(host, a))}`}.` : `No ServerName or ServerAlias matches "${LSN.esc(host)}".`,
      hit ? `Serves: ${LSN.esc(hit.body)}` : `So the <b>first</b> vhost on port ${p} answers: ${chosen.name}.`,
    ];
    $('v-steps').innerHTML = steps.map((s, i) => `<div class="brow" style="animation:lg-in .3s ${i * 0.08}s both"><span class="tag">${i + 1}</span><span>${s}</span></div>`).join('');
    let tone = 'good';
    let msg;
    if (!hit && !chosen.def) {
      tone = 'bad';
      msg = `<b>An unknown hostname got your ${chosen.name} site.</b> Anyone can point a domain (${LSN.esc(host)}) at your IP and serve your content under their name, or hit your app by raw IP and skip host-based checks.${p === '443' ? ' The certificate will not match, but the content is still served.' : ''} Tick the catch-all box.`;
    } else if (!hit && chosen.def) msg = '<b>The catch-all default vhost refuses it.</b> Unknown hosts and raw-IP requests get a 403 instead of a real site.';
    else if (p === '80' && hit) msg = 'Port 80 only redirects to HTTPS: the usual pattern.';
    else msg = `Matched by name. ${p === '443' ? 'For HTTPS, the TLS layer uses the same name (sent via SNI) to pick the certificate before Apache even sees the Host header.' : ''}`;
    $('v-res').className = `verdict ${tone}`;
    $('v-res').innerHTML = msg;
  }
  vhosts();

  LSN.quiz($('quiz'), [
    { q: 'Why does the prefork MPM struggle with many keep-alive clients?', opts: ['Every open connection holds a whole process, even while idle', 'It cannot run PHP', 'It has no keep-alive support', 'It only uses one CPU'], why: 'Idle connections tie up heavyweight processes and memory.' },
    { q: 'What does the event MPM change?', opts: ['Idle keep-alive connections are watched by a listener thread instead of holding a worker', 'It removes keep-alive', 'It runs one process per request', 'It caches responses'], why: 'Workers only handle connections with an active request.' },
    { q: 'A request\'s Host header matches no ServerName or ServerAlias. Which vhost answers?', opts: ['The first one defined for that IP and port', 'None: Apache returns 404', 'The last one', 'A random one'], why: 'This is why a catch-all default vhost should come first.' },
    { q: 'Why is PHP-FPM preferred over mod_php today?', opts: ['PHP runs in its own pool, so Apache can use the threaded event MPM', 'mod_php is not secure by design', 'PHP-FPM is a different language', 'It removes the need for a web server'], why: 'mod_php is not thread-safe, which forces prefork.' },
  ]);
}
