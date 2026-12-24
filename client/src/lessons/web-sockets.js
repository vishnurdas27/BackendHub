// WebSocket Lab: real handshake hash, frame bytes, pub/sub fan-out, reconnect storm.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const enc = new TextEncoder();
  const hex = (b) => b.toString(16).padStart(2, '0');

  // ── Handshake ──
  const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
  async function handshake() {
    const key = $('h-key').value.trim();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', enc.encode(key + GUID)));
    const accept = btoa(String.fromCharCode(...digest));
    $('h-req').textContent = `GET /chat HTTP/1.1\nHost: example.com\nUpgrade: websocket\nConnection: Upgrade\nSec-WebSocket-Key: ${key}\nSec-WebSocket-Version: 13`;
    $('h-res').textContent = `HTTP/1.1 101 Switching Protocols\nUpgrade: websocket\nConnection: Upgrade\nSec-WebSocket-Accept: ${accept}`;
    $('h-math').innerHTML = `Accept = base64( SHA-1( key + "${GUID}" ) ). SHA-1 here = <span class="mono">${[...digest].map(hex).join('')}</span>. ${key === 'dGhlIHNhbXBsZSBub25jZQ==' ? 'This is the example from RFC 6455, which gives exactly s3pPLMBiTxaQ9kYGzzhZRbK+xOo=.' : ''}`;
  }
  $('h-key').addEventListener('input', () => handshake());
  $('h-new').addEventListener('click', () => {
    $('h-key').value = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    handshake();
  });
  handshake();

  // ── Frame bytes ──
  const dir = LSN.seg($('f-dir'), () => frame());
  $('f-msg').addEventListener('input', () => frame());
  const MASK = [0x37, 0xfa, 0x21, 0x3d]; // the RFC 6455 example key
  function frame() {
    const data = [...enc.encode($('f-msg').value)];
    const masked = dir.get() === 'c';
    const len = data.length;
    const rows = [];
    rows.push(['Byte 0', hex(0x81), '1000 0001', 'FIN = 1 (last fragment), opcode 1 = text']);
    if (len < 126) rows.push(['Byte 1', hex((masked ? 128 : 0) | len), `${masked ? 1 : 0}${len.toString(2).padStart(7, '0').replace(/(...)(....)/, '$1 $2')}`, `MASK = ${masked ? 1 : 0}, length = ${len}`]);
    else {
      rows.push(['Byte 1', hex((masked ? 128 : 0) | 126), `${masked ? 1 : 0}111 1110`, `MASK = ${masked ? 1 : 0}, 126 = "length is in the next 2 bytes"`]);
      rows.push(['Bytes 2–3', `${hex(len >> 8)} ${hex(len & 255)}`, '', `length = ${len}`]);
    }
    if (masked) rows.push(['Masking key', MASK.map(hex).join(' '), '', 'random per frame']);
    const payload = masked ? data.map((b, i) => b ^ MASK[i % 4]) : data;
    const shown = payload.slice(0, 24).map(hex).join(' ') + (payload.length > 24 ? ' …' : '');
    rows.push(['Payload', shown || '(empty)', '', masked ? 'each byte XOR key[i mod 4]: unreadable on the wire, trivially reversible' : 'plain UTF-8']);
    $('f-tbl').innerHTML = `<tr><th>Part</th><th>Hex</th><th>Bits</th><th>Meaning</th></tr>${rows.map((r) => `<tr><td>${r[0]}</td><td class="mono">${r[1]}</td><td class="mono">${r[2]}</td><td>${LSN.esc(r[3])}</td></tr>`).join('')}`;
    const header = 2 + (len >= 126 ? 2 : 0) + (masked ? 4 : 0);
    $('f-res').className = 'verdict good';
    $('f-res').innerHTML = `<b>${header + len} bytes in total, ${header} of them header.</b> The same message as an HTTP POST would carry several hundred bytes of request line, headers and cookies. ${$('f-msg').value === 'Hello' && masked ? 'Masked "Hello" is 7f 9f 4d 51 58, matching the RFC.' : ''}`;
  }
  frame();

  // ── Fan-out ──
  const f = LSN.flow($('o-flow'), {
    h: 250,
    nodes: [['ana', 'Ana', 60, 50, 'user', 90], ['ben', 'Ben', 60, 180, 'user', 90], ['ws1', 'ws-1', 200, 115, 'server', 100], ['ws2', 'ws-2', 360, 115, 'server', 100], ['chen', 'Chen', 500, 50, 'user', 90], ['dara', 'Dara', 500, 180, 'user', 90], ['redis', 'Redis', 280, 220, 'broker', 100]],
  });
  const HOME = { ana: 'ws1', ben: 'ws1', chen: 'ws2', dara: 'ws2' };
  const syncRedis = () => f.state('redis', $('o-redis').checked ? '' : 'dim');
  $('o-redis').addEventListener('change', syncRedis);
  syncRedis();
  const send = LSN.scenario(async (s, from, text) => {
    f.clear();
    ['ana', 'ben', 'chen', 'dara'].forEach((u) => { f.status(u, ''); f.state(u, ''); });
    $('o-res').hidden = true;
    const redis = $('o-redis').checked;
    const srv = HOME[from];
    const other = srv === 'ws1' ? 'ws2' : 'ws1';
    const local = Object.keys(HOME).filter((u) => HOME[u] === srv && u !== from);
    const remote = Object.keys(HOME).filter((u) => HOME[u] === other);
    await s.send(f, from, srv, text);
    const jobs = local.map((u) => s.send(f, srv, u, text, 'g').then(() => f.status(u, `got "${text}"`)));
    if (redis) {
      jobs.push(s.send(f, srv, 'redis', 'PUBLISH room:1', 'a')
        .then(() => s.send(f, 'redis', other, 'message room:1', 'a'))
        .then(() => Promise.all(remote.map((u) => s.send(f, other, u, text, 'g').then(() => f.status(u, `got "${text}"`))))));
    }
    await Promise.all(jobs);
    if (!redis) remote.forEach((u) => { f.status(u, 'nothing'); f.state(u, 'down'); });
    $('o-res').hidden = false;
    $('o-res').className = `verdict ${redis ? 'good' : 'bad'}`;
    $('o-res').innerHTML = redis
      ? `<b>Everyone in the room got it.</b> Each server subscribes to the room's channel and forwards published messages to its own sockets. Servers stay independent; Redis (or NATS, Kafka) is the backbone.`
      : `<b>${remote.map((u) => u[0].toUpperCase() + u.slice(1)).join(' and ')} never saw it.</b> ${srv} only knows its own sockets. It works on one server and breaks the moment you add a second one behind the load balancer.`;
  });
  $('o-ana').addEventListener('click', () => send('ana', 'hi all'));
  $('o-dara').addEventListener('click', () => send('dara', 'hey'));

  // ── Reconnect storm ──
  const pol = LSN.seg($('r-pol'), () => storm());
  const CLIENTS = 10000;
  const CAP = 150; // accepted per 0.1 s tick = 1,500/s
  const TICKS = 450; // 45 s
  function storm() {
    const p = pol.get();
    const rnd = LSN.rng(21);
    const buckets = Array.from({ length: TICKS + 1 }, () => []);
    const delay = (k) => {
      const base = Math.min(8, 2 ** k); // 1, 2, 4, 8, 8… seconds
      if (p === 'fixed') return 1;
      if (p === 'exp') return base;
      return rnd() * base;
    };
    for (let c = 0; c < CLIENTS; c++) buckets[p === 'jit' ? Math.floor(rnd() * 10) : Math.floor(rnd() * 2)].push([c, 0]);
    const attempts = Array(45).fill(0);
    let connected = 0;
    let failed = 0;
    let doneAt = null;
    for (let t = 0; t <= TICKS; t++) {
      const list = buckets[t];
      let ok = 0;
      for (const [c, k] of list) {
        if (t < TICKS) attempts[Math.floor(t / 10)]++;
        if (ok < CAP) { ok++; connected++; continue; }
        failed++;
        const nt = t + Math.max(1, Math.round(delay(k) * 10));
        if (nt <= TICKS) buckets[nt].push([c, k + 1]);
      }
      if (doneAt == null && connected === CLIENTS) doneAt = t / 10;
    }
    LSN.chart($('r-chart'), [
      { data: attempts, color: LSN.css('--sc') || LSN.css('--accent'), bars: true },
      { data: Array(45).fill(1500), color: LSN.css('--bad'), width: 1.5 },
    ], { xlab: ['restart', '45 s'] });
    const peak = Math.max(...attempts);
    LSN.stat('r-t-back', doneAt != null ? `${doneAt.toFixed(1)} <small>s</small>` : `<small>${LSN.fmt(CLIENTS - connected, 0)} still waiting after 45 s</small>`, doneAt == null ? 'bad' : doneAt > 20 ? 'warn' : 'good');
    LSN.stat('r-t-peak', LSN.fmt(peak, 0));
    LSN.stat('r-t-fail', LSN.fmt(failed, 0), failed > 20000 ? 'bad' : 'warn');
    const NOTE = {
      fixed: 'Every rejected client retries exactly one second later, all together. Each second only one tenth of a second\'s worth of capacity gets used, and the same huge wave hits again.',
      exp: 'Backing off reduces the load, but every client backs off by the <i>same</i> amount, so they stay synchronised: waves at 1, 3, 7 and 15 s, then every 8 s, each one mostly rejected. It is even slower than retrying every second.',
      jit: 'Each client waits a random time between 0 and its backoff. The waves dissolve into a steady stream close to what the server can take, so far fewer attempts are wasted.',
    };
    $('r-res').className = `verdict ${p === 'jit' ? 'good' : 'bad'}`;
    $('r-res').innerHTML = NOTE[p];
  }
  storm();

  LSN.quiz($('quiz'), [
    { q: 'How does a WebSocket connection start?', opts: ['An HTTP request with Upgrade: websocket, answered by 101 Switching Protocols', 'A raw TCP connection on port 81', 'A UDP handshake', 'A special DNS record'], why: 'It reuses HTTP ports and infrastructure to begin.' },
    { q: 'Why must browser-to-server frames be masked?', opts: ['To stop attackers smuggling bytes that confused proxies might cache or interpret', 'To encrypt the message', 'To compress it', 'To prove the user is logged in'], why: 'Masking is not encryption; TLS (wss://) is what provides confidentiality.' },
    { q: 'Users on different WebSocket servers miss each other\'s messages. The usual fix?', opts: ['A pub/sub backbone such as Redis that all servers subscribe to', 'Sticky sessions', 'A bigger server', 'Shorter heartbeats'], why: 'Each server forwards published messages to its own sockets.' },
    { q: 'Why add jitter to reconnect backoff?', opts: ['So clients that disconnected together do not retry together', 'To make retries faster', 'To save battery', 'Because TCP requires it'], why: 'Randomness spreads the load the server sees.' },
  ]);
}
