// Network Stack Lab: encapsulation, TCP vs UDP under loss, round trips to first byte.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Encapsulation ──
  const pay = LSN.seg($('l-pay'), () => layers());
  $('l-tls').addEventListener('change', () => layers());
  const MSS = 1460;
  function layers() {
    const bytes = +pay.get();
    const tls = $('l-tls').checked;
    const HTTP = 180; // request/status line + typical headers
    const app = bytes + HTTP;
    const records = tls ? Math.ceil(app / 16384) : 0;
    const tlsBytes = app + records * 22; // 5 header + 16 tag + 1 type (TLS 1.3)
    const packets = Math.ceil(tlsBytes / MSS);
    const perPacket = 20 + 20 + 14 + 4; // TCP + IP + Ethernet header + FCS
    const hdr = HTTP + records * 22 + packets * perPacket;
    const rows = [
      ['HTTP', `${HTTP} B of headers`, 'Content-Type, Cookie, Authorization…', 'var(--sc, var(--accent))'],
      ...(tls ? [['TLS', `${records * 22} B`, `${records} record${records > 1 ? 's' : ''}: type, length, auth tag`, '#7A3FC4']] : []),
      ['TCP', `20 B × ${packets}`, 'ports, sequence and ack numbers, window', '#1E8E5A'],
      ['IP', `20 B × ${packets}`, 'source and destination address, TTL', '#C2571A'],
      ['Ethernet', `18 B × ${packets}`, 'MAC addresses + checksum (per hop)', '#5A6678'],
    ];
    rows.reverse(); // outermost first: Ethernet wraps IP wraps TCP…
    $('l-stack').innerHTML = rows.map(([name, size, what, col], i) => `<div style="border:2px solid ${col};border-radius:10px;padding:6px 10px;margin:${i ? '-2px' : '0'} ${i * 10}px 0;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;animation:lg-in .3s ${(rows.length - i) * 0.07}s both"><b style="color:${col};min-width:70px">${name}</b><span class="mono" style="font-size:12px">${size}</span><small style="color:var(--muted)">${what}</small></div>`).join('') + `<div style="border:2px dashed var(--line);border-radius:10px;padding:6px 10px;margin:-2px ${rows.length * 10}px 0;animation:lg-in .3s both"><b>Your data</b> <span class="mono" style="font-size:12px">${LSN.fmt(bytes, 0)} B</span></div>`;
    LSN.stat('l-t-pk', packets);
    LSN.stat('l-t-hdr', `${LSN.fmt(hdr, 0)} <small>B</small>`);
    const ov = hdr / (hdr + bytes);
    LSN.stat('l-t-ov', `${(ov * 100).toFixed(ov < 0.1 ? 1 : 0)}%`, ov > 0.5 ? 'bad' : ov > 0.15 ? 'warn' : 'good');
  }
  layers();

  // ── TCP vs UDP ──
  const proto = LSN.seg($('t-proto'), () => idle());
  const loss = LSN.range('t-loss', (v) => `${v}%`);
  const N = 30;
  const cell = (i, cls) => `<span class="cell ${cls}" data-i="${i}" style="min-width:22px;padding:2px 0;font-size:11px">${i + 1}</span>`;
  function idle() {
    $('t-wire').innerHTML = Array.from({ length: N }, (_, i) => cell(i, '')).join('');
    $('t-app').innerHTML = '';
    $('t-res').hidden = true;
  }
  const run = LSN.scenario(async (s) => {
    idle();
    const tcp = proto.get() === 'tcp';
    const rnd = LSN.rng(Math.round(loss.get() * 7) + 1);
    const p = loss.get() / 100;
    const TICK = 70;
    const RTO = 6; // ticks before a lost packet is resent
    const arrive = []; // tick at which packet i reaches the receiver (null = never)
    for (let i = 0; i < N; i++) {
      let t = i;
      let tries = 0;
      while (rnd() < p && tries < 5) { tries++; if (!tcp) { t = null; break; } t += RTO; }
      arrive[i] = t;
    }
    const wire = (i) => $('t-wire').querySelector(`[data-i="${i}"]`);
    const end = Math.max(...arrive.filter((x) => x != null)) + 1;
    let next = 0; // next in-order packet TCP may hand up
    let lastHand = 0;
    let stall = 0;
    const app = $('t-app');
    for (let t = 0; t <= end; t++) {
      if (!s.alive()) return;
      for (let i = 0; i < N; i++) {
        if (t === i && arrive[i] !== i) wire(i).className = 'cell bad pop';
        if (arrive[i] === t) {
          wire(i).className = `cell ${t === i ? 'good' : 'warn'} pop`;
          if (!tcp) { app.insertAdjacentHTML('beforeend', cell(i, 'good pop')); lastHand = t; }
        }
      }
      if (!tcp && t < N && arrive[t] == null) app.insertAdjacentHTML('beforeend', cell(t, 'bad'));
      if (tcp) {
        let moved = false;
        while (next < N && arrive[next] != null && arrive[next] <= t) { app.insertAdjacentHTML('beforeend', cell(next, 'good pop')); next++; moved = true; }
        if (moved) { stall = Math.max(stall, t - lastHand); lastHand = t; }
      } else stall = 0;
      await s.wait(TICK);
    }
    const got = arrive.filter((x) => x != null).length;
    LSN.stat('t-t-got', `${got} <small>of ${N}</small>`, got < N ? 'bad' : 'good');
    LSN.stat('t-t-time', `${end * 20} <small>ms</small>`, end > N * 1.4 ? 'warn' : 'good');
    LSN.stat('t-t-stall', tcp ? `${stall * 20} <small>ms</small>` : 'none', stall > 3 ? 'warn' : 'good');
    $('t-res').hidden = false;
    $('t-res').className = `verdict ${tcp ? (stall > 3 ? 'warn' : 'good') : got < N ? 'warn' : 'good'}`;
    $('t-res').innerHTML = tcp
      ? `<b>All ${N} delivered, in order.</b> But when packet ${arrive.findIndex((x, i) => x !== i) + 1 || '–'} was lost, everything behind it waited for the resend (head-of-line blocking). Fine for files and APIs; painful for live video.`
      : `<b>${N - got} packet${N - got === 1 ? '' : 's'} never arrived</b>, but nothing waited. A video call just shows a glitch and moves on; a file download would be corrupt, so the app must handle loss itself (or use QUIC, which builds reliability on top of UDP).`;
  });
  $('t-go').addEventListener('click', () => run());
  idle();

  // ── Round trips ──
  const rtt = LSN.range('r-rtt', (v) => `${v} ms`, () => trips());
  ['r-dns', 'r-ka', 'r-13'].forEach((id) => $(id).addEventListener('change', () => trips()));
  function trips() {
    const r = rtt.get();
    const ka = $('r-ka').checked;
    const steps = [
      ['DNS lookup', $('r-dns').checked || ka ? 0 : 1, '#5A6678'],
      ['TCP handshake', ka ? 0 : 1, '#1E8E5A'],
      ['TLS handshake', ka ? 0 : $('r-13').checked ? 1 : 2, '#7A3FC4'],
      ['Request → first byte', 1, 'var(--sc, var(--accent))'],
    ];
    const total = steps.reduce((a, [, n]) => a + n, 0);
    LSN.bars($('r-bars'), steps.map(([label, n, color]) => ({ label, value: n * r, color, note: n ? `${n} RTT` : 'skipped' })), { max: 2 * r, fmt: (v) => `${Math.round(v)} ms` });
    $('r-res').className = `verdict ${total > 3 ? 'warn' : 'good'}`;
    $('r-res').innerHTML = `<b>${total} round trip${total > 1 ? 's' : ''} = ${total * r} ms</b> before the first byte, however fast your server is. ${ka ? 'Reusing the connection skips everything except the request itself: that is why connection pools and HTTP keep-alive matter so much.' : 'Tick "reuse an open connection" to see what a connection pool saves.'}`;
  }
  trips();

  LSN.sorter($('s-sort'), ['TCP', 'UDP'], [
    ['Downloading a software update', 0, 'Every byte must arrive, in order.'],
    ['A voice call', 1, 'A late packet is useless; better to skip it.'],
    ['A REST API call', 0, 'HTTP/1.1 and HTTP/2 run on TCP.'],
    ['A DNS lookup', 1, 'One small question and answer; the client simply retries.'],
    ['A multiplayer game sending player positions 30 times a second', 1, 'Only the newest position matters.'],
    ['A PostgreSQL connection', 0, 'Queries and results must be complete and ordered.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why does TCP cause stalls on a lossy link?', opts: ['It delivers bytes in order, so later data waits for a lost packet to be resent', 'It drops late packets', 'It has no checksums', 'It encrypts every packet'], why: 'In-order delivery is TCP\'s promise, and head-of-line blocking is its price.' },
    { q: 'What does UDP guarantee about delivery?', opts: ['Nothing: packets may be lost, duplicated or reordered', 'Delivery but not order', 'Order but not delivery', 'Exactly-once delivery'], why: 'Reliability, if needed, must be built on top (as QUIC does).' },
    { q: 'A cold HTTPS request with TLS 1.3 at 100 ms RTT, DNS not cached. Minimum time to first byte?', opts: ['About 400 ms (DNS, TCP, TLS, request)', '100 ms', '200 ms', '1 second'], why: 'Four round trips: DNS, TCP handshake, TLS 1.3 handshake, then the request.' },
    { q: 'Which layer carries port numbers?', opts: ['Transport (TCP/UDP)', 'Network (IP)', 'Link (Ethernet)', 'Application (HTTP)'], why: 'IP gets the packet to the machine; ports pick the process.' },
  ]);
}
