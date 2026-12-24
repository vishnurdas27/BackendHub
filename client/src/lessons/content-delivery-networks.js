// CDN Lab: latency by region with and without a CDN, and cache-key design.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Distance ──
  // [region, RTT to the Virginia origin, RTT to the nearest edge, share of visitors]
  const REG = [['US East', 12, 8, 0.2], ['US West', 70, 10, 0.12], ['Brazil', 130, 15, 0.08], ['Europe', 90, 12, 0.2], ['South Africa', 230, 20, 0.04], ['India', 220, 18, 0.2], ['Singapore', 230, 10, 0.1], ['Australia', 200, 15, 0.06]];
  const PROC = 40; // origin processing, ms
  const hit = LSN.range('d-hit', (v) => `${v}%`, () => dist());
  $('d-cdn').addEventListener('change', () => dist());
  function dist() {
    const cdn = $('d-cdn').checked;
    const h = hit.get() / 100;
    $('d-hit').closest('.ctl').style.opacity = cdn ? 1 : 0.4;
    const t = REG.map(([, o, e]) => (cdn ? 3 * e + (1 - h) * (o + PROC) : 3 * o + PROC));
    LSN.bars($('d-bars'), REG.map(([name], i) => ({ label: name, value: t[i], color: t[i] > 400 ? 'var(--bad)' : t[i] > 150 ? 'var(--warn)' : 'var(--good)', note: '' })), { max: 750, fmt: (v) => `${Math.round(v)} ms` });
    const avg = REG.reduce((a, r, i) => a + r[3] * t[i], 0);
    LSN.stat('d-t-avg', `${Math.round(avg)} <small>ms</small>`, avg > 300 ? 'bad' : avg > 120 ? 'warn' : 'good');
    LSN.stat('d-t-org', `${cdn ? Math.round((1 - h) * 100) : 100}%`, cdn && h > 0.8 ? 'good' : 'warn');
    LSN.stat('d-t-in', `${Math.round(t[5])} <small>ms</small>`, t[5] > 300 ? 'bad' : 'good');
    $('d-res').className = `verdict ${cdn ? 'good' : 'warn'}`;
    $('d-res').innerHTML = cdn
      ? `<b>Handshakes now finish at a nearby edge</b>, so even a miss is much faster (and the edge keeps warm connections to the origin). ${h < 0.6 ? 'But with a low hit ratio most requests still cross the ocean: look at the cache key below.' : `At a ${Math.round(h * 100)}% hit ratio the origin serves only ${Math.round((1 - h) * 100)}% of the traffic, so it can be far smaller.`}`
      : '<b>Every visitor talks to Virginia.</b> Light in fibre needs about 110 ms for a round trip from India, and a new connection needs three of them. No amount of server tuning fixes distance. Tick "Use a CDN".';
  }
  dist();

  // ── Cache keys ──
  const qs = LSN.seg($('k-qs'), () => keys());
  $('k-cookie').addEventListener('change', () => keys());
  const REQS = [
    ['/p/lamp?color=red', 's=a1'], ['/p/lamp?color=red&utm_source=insta', 's=b7'], ['/p/lamp?color=blue', 's=c3'], ['/p/lamp?color=red&ref=mail', 's=d9'],
    ['/p/lamp?color=blue&utm_source=fb', 's=e2'], ['/p/lamp?color=red', 's=f4'], ['/p/lamp?color=blue&utm_campaign=sale', 's=a1'], ['/p/lamp?color=red&utm_source=fb', 's=g8'],
    ['/p/lamp?color=blue', 's=h5'], ['/p/lamp?color=red&utm_source=insta', 's=c3'], ['/p/lamp?color=blue&ref=mail', 's=j1'], ['/p/lamp?color=red', 's=k6'],
  ];
  const variant = (url) => new URL(url, 'https://x').searchParams.get('color');
  function keyOf(url, cookie) {
    const u = new URL(url, 'https://x');
    let q = '';
    if (qs.get() === 'full') q = u.search;
    else if (qs.get() === 'clean') {
      [...u.searchParams.keys()].filter((k) => k.startsWith('utm_') || k === 'ref').forEach((k) => u.searchParams.delete(k));
      q = u.search;
    }
    return `${u.pathname}${q}${$('k-cookie').checked ? ` | ${cookie}` : ''}`;
  }
  function keys() {
    const seen = new Map();
    let hits = 0;
    let wrong = 0;
    const rows = REQS.map(([url, cookie]) => {
      const k = keyOf(url, cookie);
      const cached = seen.get(k);
      let res;
      if (cached === undefined) { seen.set(k, variant(url)); res = 'MISS'; } else if (cached !== variant(url)) { wrong++; hits++; res = 'WRONG'; } else { hits++; res = 'HIT'; }
      return `<tr><td class="mono" style="font-size:12px">${LSN.esc(url)}</td><td class="mono" style="font-size:12px">${LSN.esc(k)}</td><td><span class="tag ${res === 'HIT' ? 'good' : res === 'MISS' ? 'warn' : 'bad'}">${res === 'WRONG' ? `HIT, but ${cached}` : res}</span></td></tr>`;
    });
    $('k-tbl').innerHTML = `<tr><th>Request</th><th>Cache key</th><th>Result</th></tr>${rows.join('')}`;
    LSN.stat('k-t-hit', `${Math.round(hits / REQS.length * 100)}%`, hits / REQS.length > 0.6 ? 'good' : 'bad');
    LSN.stat('k-t-wrong', wrong, wrong ? 'bad' : 'good');
    let msg;
    if (wrong) msg = `<b>${wrong} visitors saw the wrong colour.</b> <code>color</code> changes the page, so it must stay in the key. Only drop parameters that do not change the response.`;
    else if ($('k-cookie').checked) msg = '<b>Cookies make almost every key unique</b>, because each visitor has their own session cookie. Personalised pages should not be cached at the edge at all; cache the shared shell and fetch the personal parts separately.';
    else if (qs.get() === 'full') msg = '<b>Tracking parameters split the cache</b>: the same red lamp is stored four times, so most requests miss. Strip utm_* and ref from the key.';
    else msg = '<b>Two keys, one per real variant</b>, and every repeat is a hit. This is the goal: the key contains exactly what changes the response.';
    $('k-res').className = `verdict ${wrong ? 'bad' : qs.get() === 'clean' && !$('k-cookie').checked ? 'good' : 'warn'}`;
    $('k-res').innerHTML = msg;
  }
  keys();

  LSN.quiz($('quiz'), [
    { q: 'Why does a CDN speed up even cache misses?', opts: ['TCP and TLS handshakes finish at a nearby edge, which reuses warm connections to the origin', 'Misses are served from the browser', 'The origin moves closer', 'It compresses the origin'], why: 'Round trips to a nearby edge are short; only one long trip remains.' },
    { q: 'utm_source values split your cache into many copies of the same page. Fix?', opts: ['Remove marketing parameters from the cache key', 'Lower the TTL', 'Add cookies to the key', 'Disable the CDN'], why: 'Keep in the key only what changes the response.' },
    { q: 'You deploy new CSS. What avoids users getting stale CSS without purging?', opts: ['Versioned file names like app.3f9a1c.css', 'A shorter TTL on HTML only', 'Telling users to refresh', 'Vary: Cookie'], why: 'A new URL is a new cache key; old copies simply stop being requested.' },
    { q: 'What should normally not be cached at a shared CDN edge?', opts: ['A logged-in user\'s account page', 'Product images', 'JavaScript bundles', 'Fonts'], why: 'Personal responses must be private, or one user could see another\'s page.' },
  ]);
}
