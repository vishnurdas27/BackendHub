// Docker Build Cache Lab: layer cache, volumes, compose networking.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Build cache ──
  // Each instruction: [text, inputs it reads, seconds to rebuild]
  const FILES = {
    naive: [['FROM node:22-slim', ['base'], 8], ['WORKDIR /app', [], 0.1], ['COPY . .', ['src', 'pkg', 'readme'], 1], ['RUN npm ci', [], 45], ['RUN npm run build', [], 20], ['CMD ["node", "dist/server.js"]', [], 0.1]],
    smart: [['FROM node:22-slim', ['base'], 8], ['WORKDIR /app', [], 0.1], ['COPY package*.json ./', ['pkg'], 0.3], ['RUN npm ci', [], 45], ['COPY . .', ['src', 'pkg', 'readme'], 1], ['RUN npm run build', [], 20], ['CMD ["node", "dist/server.js"]', [], 0.1]],
  };
  const ver = { base: 1, src: 1, pkg: 1, readme: 1 };
  const cache = new Set();
  const order = LSN.seg($('c-order'), () => build(null));
  const LABEL = { src: 'src/server.js changed', pkg: 'package.json changed', readme: 'README.md changed', base: 'new base image' };
  const keysFor = () => {
    const ignore = $('c-ignore').checked;
    let prev = '';
    return FILES[order.get()].map(([text, inputs, secs]) => {
      const used = inputs.filter((k) => !(ignore && k === 'readme'));
      prev = `${prev}>${text}[${used.map((k) => `${k}${ver[k]}`).join(',')}]`;
      return { text, secs, key: prev, used };
    });
  };
  // Warm the cache with the first build of both Dockerfiles, as if built before.
  ['naive', 'smart'].forEach((o) => { order.set(o, true); keysFor().forEach((l) => cache.add(l.key)); });
  order.set('naive', true);
  const run = LSN.scenario(async (s, change) => {
    const layers = keysFor();
    $('c-layers').innerHTML = layers.map((l, i) => `<div class="brow" data-l="${i}"><span class="tag">…</span><span><code>${LSN.esc(l.text)}</code></span></div>`).join('');
    let total = 0;
    let hits = 0;
    let missed = false;
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      const row = $('c-layers').querySelector(`[data-l="${i}"]`);
      const hit = cache.has(l.key);
      const why = hit ? '' : missed ? 'a layer above changed' : l.used.length ? `input changed: ${change ? LABEL[change] : ''}` : '';
      if (!hit) missed = true;
      await s.wait(hit ? 120 : Math.min(900, 150 + l.secs * 15));
      cache.add(l.key);
      if (hit) hits++; else total += l.secs;
      row.querySelector('.tag').className = `tag ${hit ? 'good' : 'warn'}`;
      row.querySelector('.tag').textContent = hit ? 'CACHED' : `${l.secs < 1 ? '<1' : l.secs} s`;
      if (why) row.querySelector('span:last-child').insertAdjacentHTML('beforeend', ` <small>(${why})</small>`);
    }
    LSN.stat('c-t-time', `${Math.round(total)} <small>s</small>`, total > 40 ? 'bad' : total > 10 ? 'warn' : 'good');
    LSN.stat('c-t-hit', `${hits} / ${layers.length}`, hits === layers.length ? 'good' : '');
  });
  function build(change) {
    if (change) ver[change]++;
    run(change);
  }
  $('c-ignore').addEventListener('change', () => build(null));
  LSN.$$('#c-change button').forEach((b) => b.addEventListener('click', () => build(b.dataset.k)));
  build(null);

  // ── Volumes ──
  const vlog = LSN.log($('v-log'), 20);
  let st = { running: false, rows: 0, volRows: null, container: 0 };
  function cells() {
    const vol = $('v-vol').checked;
    $('v-cells').innerHTML = `<span class="cell ${st.running ? 'on' : ''}">container ${st.running ? `db-${st.container}` : '(none)'}</span><span class="cell ${st.running ? '' : ''}">writable layer: ${st.running && !vol ? st.rows : '–'} rows</span><span class="cell ${vol ? 'good' : ''}">volume pgdata: ${vol ? (st.volRows ?? 0) : 'not used'}${vol ? ' rows' : ''}</span>`;
  }
  $('v-vol').addEventListener('change', () => { st = { running: false, rows: 0, volRows: null, container: 0 }; vlog.clear(); cells(); });
  const start = () => {
    st.container++;
    st.running = true;
    const vol = $('v-vol').checked;
    st.rows = 0;
    vlog.add(`$ docker run -d --name db${vol ? ' -v pgdata:/var/lib/postgresql/data' : ''} postgres:17 → db-${st.container}`, 'k');
    if (vol && st.volRows === null) st.volRows = 0;
  };
  $('v-run').addEventListener('click', () => { if (st.running) { vlog.add('db is already running', 'warn'); return; } start(); cells(); });
  $('v-ins').addEventListener('click', () => {
    if (!st.running) { vlog.add('Error: no running database container', 'bad'); return; }
    if ($('v-vol').checked) st.volRows += 3; else st.rows += 3;
    vlog.add('INSERT 0 3', 'good');
    cells();
  });
  $('v-rm').addEventListener('click', () => {
    if (!st.running) { vlog.add('Error: No such container: db', 'bad'); return; }
    vlog.add(`$ docker rm -f db → db-${st.container} removed${$('v-vol').checked ? ' (volume pgdata kept)' : ' along with its writable layer'}`, 'warn');
    st.running = false;
    st.rows = 0;
    cells();
  });
  $('v-count').addEventListener('click', () => {
    if (!st.running) start();
    const vol = $('v-vol').checked;
    const n = vol ? st.volRows : st.rows;
    vlog.add(`SELECT count(*) FROM orders → <b>${n}</b>`, n ? 'good' : 'bad');
    if (!n) vlog.add(vol ? 'Nothing inserted yet.' : 'The rows lived in the old container\'s writable layer, which was deleted with it.', vol ? 'k' : 'bad');
    else if (vol) vlog.add('The new container mounted the same volume, so the data survived.', 'good');
    cells();
  });
  cells();

  // ── Compose networking ──
  const nf = LSN.flow($('n-flow'), {
    h: 210,
    nodes: [['api', 'api container', 120, 70, 'api', 130], ['db', 'db container', 440, 70, 'db', 130], ['host', 'Your laptop (host)', 280, 170, 'client', 150]],
  });
  nf.status('api', '172.18.0.2');
  nf.status('db', '172.18.0.3, port 5432');
  nf.status('host', 'no Postgres here');
  const ANS = {
    localhost: ['api', 'bad', '<b>Connection refused.</b> Inside a container, localhost is the container itself, and nothing in the api container listens on 5432.'],
    db: ['db', 'good', '<b>Connected.</b> Compose puts both services on one network with built-in DNS, so the service name <code>db</code> resolves to the right container, even after it is recreated with a new IP.'],
    ip: ['db', 'warn', '<b>Works today, breaks tomorrow.</b> Container IPs change when containers are recreated. Use the service name.'],
    hostgw: ['host', 'bad', '<b>Wrong machine.</b> host.docker.internal is your laptop, where Postgres is not running. It is for reaching services on the host, not other containers.'],
  };
  const conn = LSN.scenario(async (s, h) => {
    nf.clear();
    $('n-res').hidden = true;
    const [to, tone, text] = ANS[h];
    if (to === 'api') await s.send(nf, 'api', 'api', 'connect :5432', 'b', { lost: true, lostText: 'refused' });
    else if (tone === 'bad') await s.send(nf, 'api', to, 'connect :5432', 'b', { lost: true, lostText: 'refused' });
    else {
      if (h === 'db') { nf.send('api', 'api', 'DNS: db → 172.18.0.3', 'k'); await s.wait(700); }
      await s.send(nf, 'api', to, 'connect :5432', tone === 'good' ? 'g' : 'w');
      await s.send(nf, to, 'api', 'ready', 'g');
    }
    $('n-res').hidden = false;
    $('n-res').className = `verdict ${tone}`;
    $('n-res').innerHTML = text;
  });
  LSN.$$('#n-host button').forEach((b) => b.addEventListener('click', () => conn(b.dataset.h)));

  LSN.quiz($('quiz'), [
    { q: 'Why copy package.json and run npm ci before COPY . .?', opts: ['Code changes then reuse the cached dependency layer instead of reinstalling', 'npm requires it', 'It makes the image more secure', 'COPY . . does not copy package.json'], why: 'Order instructions from least to most frequently changed.' },
    { q: 'A layer in the middle of the Dockerfile is rebuilt. What happens to the layers after it?', opts: ['They are all rebuilt too', 'They stay cached', 'Only RUN layers are rebuilt', 'The build fails'], why: 'Each layer builds on the one before it, so a change invalidates everything below.' },
    { q: 'You run Postgres without a volume and remove the container. Your data…', opts: ['is gone with the container\'s writable layer', 'is saved in the image', 'moves to the host automatically', 'is kept until reboot'], why: 'Use a named volume or a bind mount for anything that must survive.' },
    { q: 'In Docker Compose, how should the api reach the db service?', opts: ['By the service name, db', 'localhost', 'The host\'s IP address', 'The container ID'], why: 'Compose\'s network has DNS for service names.' },
  ]);
}
