// HTTP Caching Lab: a Cache-Control playground through browser, CDN and origin; cache busting.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const maxA = LSN.seg($('h-max'), () => update());
  const sMax = LSN.seg($('h-s'), () => update());
  const ageS = LSN.seg($('h-age'), () => update());
  ['h-nc', 'h-ns', 'h-pv', 'h-swr', 'h-etag', 'h-chg'].forEach((id) => $(id).addEventListener('change', () => update()));
  const f = LSN.flow($('h-flow'), { h: 170, nodes: [['b', 'Browser cache', 90, 85, 'client', 130], ['c', 'CDN edge', 280, 85, 'cdn', 110], ['o', 'Origin', 460, 85, 'server', 110]] });
  const SWR = 600;
  function header() {
    const parts = [];
    if ($('h-ns').checked) parts.push('no-store');
    if ($('h-pv').checked) parts.push('private');
    if ($('h-nc').checked) parts.push('no-cache');
    parts.push(`max-age=${maxA.get()}`);
    if (+sMax.get() >= 0) parts.push(`s-maxage=${sMax.get()}`);
    if ($('h-swr').checked) parts.push(`stale-while-revalidate=${SWR}`);
    return `HTTP/1.1 200 OK\nCache-Control: ${parts.join(', ')}${$('h-etag').checked ? '\nETag: "v41-9a3f"' : ''}\nContent-Length: 122880`;
  }
  // Decide what one cache layer does: 'fresh' | 'swr' | 'reval' | 'none'
  function layer(shared) {
    if ($('h-ns').checked) return { act: 'none', why: 'no-store: not allowed to keep a copy' };
    if (shared && $('h-pv').checked) return { act: 'none', why: 'private: shared caches may not store it' };
    const life = $('h-nc').checked ? 0 : shared && +sMax.get() >= 0 ? +sMax.get() : +maxA.get();
    const age = +ageS.get();
    if (age < life) return { act: 'fresh', why: `age ${fmtS(age)} < ${shared && +sMax.get() >= 0 ? 's-maxage' : 'max-age'} ${fmtS(life)}: fresh` };
    if ($('h-swr').checked && !$('h-nc').checked && age < life + SWR) return { act: 'swr', why: `stale by ${fmtS(age - life)}, within stale-while-revalidate: serve it, refresh in background` };
    return { act: 'reval', why: $('h-nc').checked ? 'no-cache: must check with the server before every use' : `age ${fmtS(age)} ≥ lifetime ${fmtS(life)}: stale` };
  }
  const fmtS = (s) => (s >= 86400 * 300 ? '1 year' : s >= 86400 ? `${Math.round(s / 86400)} d` : s >= 7200 ? `${(s / 3600).toFixed(s % 3600 ? 1 : 0)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);
  function plan() {
    const b = layer(false);
    const c = layer(true);
    const etag = $('h-etag').checked;
    const changed = $('h-chg').checked;
    const steps = [['Browser cache', b.why]];
    let outcome;
    let bytes = 0;
    let served = 'browser';
    let stale = false;
    if (b.act === 'fresh' || b.act === 'swr') { outcome = b.act === 'fresh' ? 'fresh' : 'swr'; stale = changed; }
    else {
      steps.push(['CDN edge', c.why]);
      served = 'cdn';
      if (c.act === 'fresh' || c.act === 'swr') { outcome = c.act === 'fresh' ? 'cdn' : 'cdnswr'; bytes = b.act === 'reval' && etag && !changed ? 0.3 : 120; stale = changed; }
      else {
        served = 'origin';
        const cond = etag && (b.act === 'reval' || c.act === 'reval');
        steps.push(['Origin', cond ? `If-None-Match: "v41-9a3f" → ${changed ? '200 with the new body (ETag changed)' : '304 Not Modified (no body)'}` : !etag ? 'no validator to compare, so it sends the full body: 200' : 'no cached copy to revalidate, so it sends the full body: 200']);
        outcome = cond && !changed ? '304' : '200';
        bytes = outcome === '304' ? 0.3 : 120;
      }
    }
    return { steps, outcome, bytes, served, stale, b, c };
  }
  function update() {
    $('h-hdr').textContent = header();
    f.reset();
    const p = plan();
    $('h-steps').innerHTML = p.steps.map(([k, v], i) => `<div class="brow" style="animation:lg-in .3s ${i * 0.08}s both"><span class="tag">${i + 1}</span><span><b>${k}:</b> ${v}</span></div>`).join('');
    const TXT = {
      fresh: '<b>Served from the browser cache: no request at all.</b> The fastest possible response.',
      swr: '<b>Served instantly from the browser cache</b> while it quietly asks for a fresh copy for next time.',
      cdn: '<b>Served by the CDN</b> without touching the origin.',
      cdnswr: '<b>The CDN answers with its stale copy at once</b> and refreshes from the origin in the background.',
      304: `<b>304 Not Modified:</b> one round trip, but only ~300 bytes instead of 120 KB. The ETag let the server say "what you have is still right".`,
      200: `<b>Full 120 KB download from the origin.</b> ${!$('h-etag').checked && !$('h-ns').checked && !$('h-chg').checked ? 'Nothing had changed, but without an ETag (or Last-Modified) the server cannot answer 304.' : $('h-ns').checked ? 'no-store forbids every cache from keeping it: right for bank statements, wasteful for anything else.' : 'The content changed, so this is the right outcome.'}`,
    };
    let html = TXT[p.outcome];
    if (p.stale) html += ` <b>But the content changed on the server, so the user sees the old version</b> until the cached copy expires. Long lifetimes need versioned URLs (see below).`;
    $('h-res').className = `verdict ${p.stale ? 'warn' : p.outcome === '200' && !$('h-chg').checked ? 'bad' : 'good'}`;
    $('h-res').innerHTML = html;
  }
  const go = LSN.scenario(async (s) => {
    f.reset();
    const p = plan();
    if (p.served === 'browser') { f.status('b', p.outcome === 'fresh' ? 'fresh copy: done' : 'stale copy now, refresh later'); f.pulse('b', 'g'); if (p.outcome === 'swr') { await s.send(f, 'b', 'c', 'background refresh', 'k'); } return; }
    const cond = $('h-etag').checked && p.b.act === 'reval';
    await s.send(f, 'b', 'c', cond ? 'GET + If-None-Match' : 'GET');
    if (p.served === 'cdn') { await s.send(f, 'c', 'b', p.bytes < 1 ? '304 from the edge' : '200 from the edge', 'g'); if (p.outcome === 'cdnswr') await s.send(f, 'c', 'o', 'background refresh', 'k'); return; }
    await s.send(f, 'c', 'o', cond || ($('h-etag').checked && p.c.act === 'reval') ? 'GET + If-None-Match' : 'GET');
    await s.send(f, 'o', 'c', p.outcome === '304' ? '304, no body' : '200, 120 KB', p.outcome === '304' ? 'g' : 'w');
    await s.send(f, 'c', 'b', p.outcome === '304' ? '304' : '200, 120 KB', p.outcome === '304' ? 'g' : 'w');
  });
  $('h-go').addEventListener('click', () => go());
  update();

  const BUST = [
    ['app.js with max-age=31536000', 'old, buggy app.js for up to a year', 'bad', '0', 'Fast, but the fix never arrives until the cache expires or the user clears it.'],
    ['app.js with no-cache + ETag', 'new app.js', 'good', '1 revalidation per page view', 'Always correct, but every visit pays a round trip per file even when nothing changed.'],
    ['app.3f9a1c.js, max-age=31536000, immutable; index.html with no-cache', 'new app.8b27d0.js', 'good', '1 small revalidation (the HTML)', 'The HTML is checked each time and points at a new file name, which is a new cache key. Old files are simply never requested again.'],
  ];
  $('b-tbl').innerHTML = `<tr><th>Strategy</th><th>Visitor runs</th><th>Extra requests on a repeat visit</th><th>Why</th></tr>${BUST.map(([s, run, tone, req, why]) => `<tr><td class="mono" style="font-size:12px">${s}</td><td><span class="tag ${tone}">${run}</span></td><td>${req}</td><td><small>${why}</small></td></tr>`).join('')}`;

  LSN.quiz($('quiz'), [
    { q: 'What does Cache-Control: no-cache mean?', opts: ['Caches may store it but must revalidate before each use', 'Never store it anywhere', 'Cache it forever', 'Only the CDN may cache it'], why: 'no-store is the directive that forbids storing.' },
    { q: 'What does a 304 Not Modified save?', opts: ['The response body: the cached copy is confirmed still valid', 'The round trip', 'The TLS handshake', 'Nothing'], why: 'The client still asks, but the server sends no body.' },
    { q: 'Which directive lets a CDN cache longer than browsers?', opts: ['s-maxage', 'private', 'no-store', 'must-revalidate'], why: 's-maxage applies to shared caches only.' },
    { q: 'Why add "immutable" to fingerprinted assets?', opts: ['Browsers won\'t even revalidate them on reload, since the content at that URL never changes', 'It encrypts them', 'It makes them smaller', 'It tells the CDN to purge'], why: 'A new version always gets a new URL.' },
  ]);
}
