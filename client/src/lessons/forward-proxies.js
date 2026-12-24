// Forward Proxy Lab: visibility by mode and proxy type, and an egress allowlist.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const ME = '198.51.100.23';
  const PROXY = '203.0.113.80';

  // ── Visibility ──
  const mode = LSN.seg($('p-mode'), () => { f.reset(); tables(); });
  const type = LSN.seg($('p-type'), () => tables());
  const f = LSN.flow($('p-flow'), {
    h: 200,
    nodes: [['c', `You (${ME})`, 80, 100, 'client', 140], ['p', 'Forward proxy', 280, 100, 'proxy', 120], ['s', 'shop.example', 470, 100, 'server', 120]],
  });
  const yes = (v, bad) => `<span class="tag ${v ? (bad ? 'bad' : 'warn') : 'good'}">${v ? 'yes' : 'no'}</span>`;
  function tables() {
    const m = mode.get();
    const t = type.get();
    const full = m !== 'tunnel';
    $('p-proxy').innerHTML = [
      ['Destination host (shop.example)', true],
      ['Path and query (/orders?id=91)', full],
      ['Cookies and Authorization header', full],
      ['Passwords and card numbers you submit', full],
      ['How much and when you send', true],
    ].map(([k, v]) => `<tr><td>${k}</td><td>${yes(v, k.startsWith('Pass') || k.startsWith('Cook'))}</td></tr>`).join('');
    $('p-site').innerHTML = [
      ['Connection comes from', PROXY],
      ['X-Forwarded-For', t === 'transparent' ? ME : '(not sent)'],
      ['Via: 1.1 proxy', t === 'elite' ? '(not sent)' : 'sent'],
      ['Knows you use a proxy', t === 'elite' ? 'probably not' : 'yes'],
    ].map(([k, v]) => `<tr><td>${k}</td><td class="mono">${v}</td></tr>`).join('');
    const NOTE = {
      http: 'Plain HTTP is a postcard: the proxy (and anyone on the path) can read and change everything.',
      tunnel: 'With HTTPS, the browser asks the proxy to open a raw tunnel with CONNECT. The proxy learns only the host name and the traffic volume; everything else is end-to-end encrypted.',
      inspect: '<b>TLS inspection</b> works only because the company installed its own root certificate on your laptop: the proxy decrypts, inspects and re-encrypts. Your browser shows a padlock, but it is the proxy\'s certificate. That is why it only works on managed devices, and why certificate-pinned apps break behind it.',
    };
    const TYPE = {
      transparent: `A transparent proxy hides nothing about you: it passes your real address (${ME}) on in X-Forwarded-For. Typical for corporate and ISP caches.`,
      anon: 'An anonymous proxy hides your address but admits being a proxy (Via header), so sites can treat you differently.',
      elite: 'An elite (high-anonymity) proxy hides both your address and the fact that a proxy is involved.',
    };
    $('p-res').className = `verdict ${m === 'tunnel' ? 'good' : 'warn'}`;
    $('p-res').innerHTML = `${NOTE[m]} ${TYPE[t]}`;
  }
  const go = LSN.scenario(async (s) => {
    f.reset();
    const m = mode.get();
    const xff = type.get() === 'transparent' ? ` X-Forwarded-For: ${ME}` : '';
    if (m === 'http') {
      await s.send(f, 'c', 'p', 'GET http://shop.example/orders?id=91');
      f.status('p', 'reads everything');
      await s.send(f, 'p', 's', `GET /orders?id=91${xff}`);
      await s.send(f, 's', 'p', '200 + page', 'g');
      await s.send(f, 'p', 'c', '200 + page', 'g');
      return;
    }
    await s.send(f, 'c', 'p', 'CONNECT shop.example:443');
    await s.send(f, 'p', 's', 'opens TCP to :443', 'k');
    await s.send(f, 'p', 'c', '200 Connection established', 'g');
    if (m === 'tunnel') {
      f.status('p', 'sees only encrypted bytes');
      await s.send(f, 'c', 'p', '🔒 TLS record', 'a');
      await s.send(f, 'p', 's', '🔒 same bytes', 'a');
      await s.send(f, 's', 'p', '🔒 TLS record', 'g');
      await s.send(f, 'p', 'c', '🔒 same bytes', 'g');
      f.status('s', 'decrypts');
      return;
    }
    await s.send(f, 'p', 'c', 'cert for shop.example signed by Corp Root CA', 'w');
    f.status('c', 'trusts it (Corp CA installed)');
    await s.send(f, 'c', 'p', '🔒 TLS to the proxy', 'a');
    f.status('p', 'decrypts, inspects, re-encrypts');
    await s.send(f, 'p', 's', '🔒 new TLS to the site', 'a');
    await s.send(f, 's', 'p', '🔒 response', 'g');
    await s.send(f, 'p', 'c', '🔒 response, re-encrypted', 'g');
  });
  $('p-go').addEventListener('click', () => go());
  tables();

  // ── Egress allowlist ──
  const RULES = [['api.stripe.com', true], ['api.sendgrid.com', true], ['*.amazonaws.com', true], ['backups-prod.s3.us-east-1.amazonaws.com', false]];
  $('e-list').insertAdjacentHTML('beforeend', RULES.map(([r, on], i) => `<label class="chk"><input type="checkbox" data-r="${i}"${on ? ' checked' : ''}> <span class="mono">${r}</span></label>`).join(''));
  const REQS = [
    ['Charge a card', 'api.stripe.com', true],
    ['Send a receipt email', 'api.sendgrid.com', true],
    ['Upload the nightly backup', 'backups-prod.s3.us-east-1.amazonaws.com', true],
    ['Compromised npm package phones home', 'collector.evil.example', false],
    ['SSRF: "fetch this image URL" pointed at cloud metadata', '169.254.169.254', false],
    ['Attacker copies data to their own bucket', 'loot-4821.s3.us-east-1.amazonaws.com', false],
  ];
  const ok = (host, rule) => (rule.startsWith('*.') ? host.endsWith(rule.slice(1)) : host === rule);
  function egress() {
    const direct = $('e-off').checked;
    const rules = RULES.filter((_, i) => $('e-list').querySelector(`[data-r="${i}"]`).checked).map(([r]) => r);
    let wrong = 0;
    let broke = 0;
    $('e-tbl').innerHTML = `<tr><th>Request</th><th>Host</th><th>Result</th></tr>${REQS.map(([what, host, should]) => {
      const rule = rules.find((r) => ok(host, r));
      const allowed = direct || !!rule;
      const good = allowed === should;
      if (!good && allowed) wrong++;
      if (!good && !allowed) broke++;
      return `<tr><td>${what}</td><td class="mono" style="font-size:12px">${host}</td><td><span class="tag ${good ? 'good' : 'bad'}">${allowed ? 'allowed' : '403 blocked'}</span>${rule && !direct ? ` <small>by ${rule}</small>` : ''}</td></tr>`;
    }).join('')}`;
    $('e-res').hidden = false;
    $('e-res').className = `verdict ${wrong || broke ? 'bad' : 'good'}`;
    $('e-res').innerHTML = direct
      ? '<b>Everything gets out,</b> including the malware beacon, the metadata request (which can leak cloud credentials) and the data theft. Without an egress control, one bad dependency is enough.'
      : wrong ? `<b>${wrong} malicious request${wrong > 1 ? 's' : ''} got through.</b> ${rules.includes('*.amazonaws.com') ? 'The wildcard *.amazonaws.com allows <i>anyone\'s</i> bucket, including the attacker\'s. Allow your exact bucket hostname instead.' : ''}`
        : broke ? `<b>Safe, but ${broke} legitimate request${broke > 1 ? 's are' : ' is'} now blocked.</b> Allowlists must list every service the app really uses, which is also useful documentation.`
          : '<b>Every legitimate call works and every malicious one is blocked.</b> Note the metadata IP is blocked simply because no rule allows it: default-deny is the point.';
  }
  $('e-go').addEventListener('click', () => egress());
  $('e-list').addEventListener('change', () => { if (!$('e-res').hidden) egress(); });
  $('e-off').addEventListener('change', () => { if (!$('e-res').hidden) egress(); });

  LSN.sorter($('s-sort'), ['Forward proxy', 'Reverse proxy'], [
    ['A school filters which websites students can open', 0, 'It acts for the clients.'],
    ['Nginx terminates TLS and spreads requests over app servers', 1, 'It acts for the servers.'],
    ['A company scans employees\' downloads for malware', 0, 'Outbound traffic from clients.'],
    ['A CDN caches your images close to users', 1, 'It fronts your origin.'],
    ['Servers reach payment APIs only through Squid with an allowlist', 0, 'Outbound (egress) control.'],
    ['A WAF blocks SQL injection before it reaches your app', 1, 'Inbound protection for your servers.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'With an HTTPS CONNECT tunnel, what can the proxy see?', opts: ['The destination host and traffic volume, not the content', 'Everything, including passwords', 'Nothing at all', 'Only the cookies'], why: 'TLS runs end to end inside the tunnel.' },
    { q: 'How can a corporate proxy read HTTPS traffic?', opts: ['Its own root CA is installed on managed devices, so it can issue certificates for any site', 'It breaks TLS encryption', 'HTTPS is not encrypted through proxies', 'It asks each website for its private key'], why: 'This is TLS interception, and it only works where the device trusts the proxy\'s CA.' },
    { q: 'Which header can reveal your real IP through a proxy?', opts: ['X-Forwarded-For', 'Accept-Language', 'Content-Type', 'Cache-Control'], why: 'Transparent proxies add your address there.' },
    { q: 'Why is *.amazonaws.com a weak egress rule?', opts: ['It allows any AWS customer\'s endpoints, including an attacker\'s bucket', 'Wildcards are not supported', 'AWS blocks proxies', 'It is too slow to check'], why: 'Allow the exact hostnames your app uses.' },
  ]);
}
