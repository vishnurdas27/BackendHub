// TLS Handshake Lab: 1.2 vs 1.3 vs 0-RTT, certificate checks, what leaks.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Handshake ──
  const f = LSN.flow($('h-flow'), { h: 200, keep: 9, nodes: [['c', 'Browser', 85, 100, 'client'], ['s', 'shop.example.com', 470, 100, 'server', 150]] });
  const ver = LSN.seg($('h-ver'), () => stats());
  const rtt = LSN.range('h-rtt', (v) => `${v} ms`, () => stats());
  const FLIGHTS = {
    12: [['c', 's', 'ClientHello'], ['s', 'c', 'ServerHello, Certificate, Done'], ['c', 's', 'KeyExchange, Finished'], ['s', 'c', 'Finished']],
    13: [['c', 's', 'ClientHello + key share'], ['s', 'c', 'ServerHello + key, {Cert, Finished}']],
    '0rtt': [['c', 's', 'ClientHello + ticket + early GET /']],
  };
  const tlsRtts = () => ({ 12: 2, 13: 1, '0rtt': 0 })[ver.get()];
  function stats() {
    const n = tlsRtts();
    const total = (1 + n + (ver.get() === '0rtt' ? 0 : 1)) * rtt.get() + (ver.get() === '0rtt' ? rtt.get() : 0);
    LSN.stat('h-t-rt', n, n === 2 ? 'warn' : 'good');
    LSN.stat('h-t-ttfb', `${total} <small>ms</small>`, total > 500 ? 'bad' : total > 250 ? 'warn' : 'good');
  }
  const go = LSN.scenario(async (s) => {
    f.reset();
    const v = ver.get();
    const pace = { dur: Math.max(350, rtt.get() * 3) };
    await s.send(f, 'c', 's', 'SYN', 'k', pace);
    await s.send(f, 's', 'c', 'SYN-ACK', 'k', pace);
    f.status('c', 'TCP open');
    for (const [a, b, label] of FLIGHTS[v]) await s.send(f, a, b, label, 'a', pace);
    f.status('c', v === '0rtt' ? 'request already sent' : 'keys agreed');
    f.status('s', 'identity proven');
    if (v === '13') await s.send(f, 'c', 's', '{Finished} + GET /', 'g', pace);
    else if (v === '12') await s.send(f, 'c', 's', 'GET /', 'g', pace);
    await s.send(f, 's', 'c', v === '0rtt' ? 'ServerHello…, 200 OK' : '200 OK', 'g', pace);
    f.status('c', 'page arriving');
  });
  $('h-go').addEventListener('click', () => go());
  stats();

  // ── Certificate checks ──
  const CASES = {
    ok: {},
    expired: { leafTo: '2026-01-31', fail: 'dates' },
    host: { san: 'www.example.org, example.org', fail: 'name' },
    self: { leafIssuer: 'shop.example.com', self: true, fail: 'chain' },
    chain: { noInter: true, fail: 'chain' },
  };
  const cs = LSN.seg($('c-case'), () => certs());
  function certs() {
    const c = CASES[cs.get()];
    const card = (title, rows, cls) => `<div class="col"${cls ? ` style="border-color:var(--${cls})"` : ''}><h4>${title}</h4><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>`;
    const leaf = card('Leaf (sent by server)', [
      ['Subject', 'shop.example.com'],
      ['SAN', c.san || 'shop.example.com, *.shop.example.com'],
      ['Issuer', c.leafIssuer || 'Example TLS CA R3'],
      ['Valid', `2026-03-01 → ${c.leafTo || '2027-05-30'}`],
    ], c.fail && c.fail !== 'chain' ? 'bad' : '');
    const inter = c.self ? '' : c.noInter
      ? card('Intermediate', [['', '<span style="color:var(--bad)">not sent by the server</span>']], 'bad')
      : card('Intermediate (sent by server)', [['Subject', 'Example TLS CA R3'], ['Issuer', 'Example Root X1'], ['Valid', '2024 → 2029']]);
    const root = c.self
      ? card('Trust store', [['', '<span style="color:var(--bad)">no root has signed this: the certificate signed itself</span>']], 'bad')
      : card('Root (in the browser\'s trust store)', [['Subject', 'Example Root X1'], ['Self-signed', 'yes, and trusted by the OS / browser']], c.noInter ? 'bad' : 'good');
    $('c-chain').innerHTML = leaf + inter + root;
    const checks = [
      ['chain', 'Build a chain from the leaf up to a root in the trust store', c.self ? 'Self-signed: no trusted root vouches for it' : c.noInter ? 'The intermediate is missing, so the chain cannot be built (some clients fetch it, many do not)' : 'leaf → R3 → Root X1'],
      ['sig', 'Every signature in the chain is valid', 'each certificate signed by the next one\'s key'],
      ['dates', 'Today (2026-12-24) is inside every validity period', c.leafTo ? `the leaf expired on ${c.leafTo}` : 'all current'],
      ['name', 'shop.example.com is listed in the leaf\'s SAN', c.san ? 'the SAN only covers www.example.org and example.org' : 'exact match'],
    ];
    let failed = false;
    $('c-checks').innerHTML = checks.map(([k, label, note]) => {
      const bad = c.fail === k;
      const skipped = failed && !bad;
      if (bad) failed = true;
      return `<div class="brow"><span class="tag ${bad ? 'bad' : skipped ? '' : 'good'}">${bad ? 'fail' : skipped ? 'skip' : 'pass'}</span><span><b>${label}</b><br><small>${note}</small></span></div>`;
    }).join('') + (c.fail
      ? `<div class="verdict bad"><b>The browser shows a full-page warning</b> (${({ dates: 'NET::ERR_CERT_DATE_INVALID', name: 'NET::ERR_CERT_COMMON_NAME_INVALID', chain: c.self ? 'NET::ERR_CERT_AUTHORITY_INVALID' : 'NET::ERR_CERT_AUTHORITY_INVALID' })[c.fail]}). Encryption alone is not enough: without these checks you could be talking, encrypted, to an attacker.</div>`
      : '<div class="verdict good"><b>Padlock.</b> The server proved it holds the private key for a certificate that a trusted CA issued for this exact name.</div>');
  }
  certs();

  LSN.sorter($('s-sort'), ['Hidden by TLS', 'Still visible'], [
    ['The URL path and query, like /transfer?to=123', 0, 'The whole HTTP request, including the path, travels inside the encrypted channel.'],
    ['The bank\'s domain name', 1, 'It leaks through DNS and the SNI field of the ClientHello (unless Encrypted Client Hello is used).'],
    ['Your cookies and request headers', 0, 'Headers are part of the encrypted HTTP request.'],
    ['The server\'s IP address', 1, 'Packets still need routing, so the addresses are in the clear.'],
    ['Your account balance in the response', 0, 'The response body is encrypted.'],
    ['How much data you send and when', 1, 'Sizes and timing remain observable and can hint at what you are doing.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'How many round trips does a fresh TLS 1.3 handshake take before the request can be sent?', opts: ['1', '2', '0', '3'], why: 'The client sends its key share in the first message, so keys are ready after one round trip. TLS 1.2 needed two.' },
    { q: 'What is the risk of 0-RTT early data?', opts: ['It can be replayed by an attacker', 'It is sent unencrypted', 'It disables certificate checks', 'It only works over HTTP/1.0'], why: 'Early data has no protection against replay, so only safe, idempotent requests should use it.' },
    { q: 'A certificate is valid and signed by a trusted CA, but for www.example.org. You visit shop.example.com. What happens?', opts: ['The browser warns: the name does not match', 'It works: the CA is trusted', 'It works over TLS 1.3 only', 'The browser silently downgrades to HTTP'], why: 'The hostname must appear in the certificate\'s Subject Alternative Names.' },
    { q: 'What does the server prove with its certificate and CertificateVerify message?', opts: ['That it holds the private key for a certificate issued for this name', 'That its software is up to date', 'That the client is who it claims to be', 'That the connection is fast'], why: 'Without proving identity, encryption could be set up with an attacker in the middle.' },
  ]);
}
