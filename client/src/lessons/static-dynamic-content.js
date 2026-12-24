// Rendering Strategy Lab: static, SSR, SSR+CDN, ISR and CSR over one minute.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const RPS = 20;
  const SECS = 60;
  const CHANGE = 23;
  const S = {
    static: { name: 'Static build', ttfb: 25, visible: 60, seo: true },
    ssr: { name: 'SSR every request', ttfb: 190, visible: 230, seo: true },
    cdn: { name: 'SSR + CDN, 5 min TTL', ttfb: 25, visible: 60, seo: true },
    isr: { name: 'ISR, revalidate 10 s', ttfb: 25, visible: 60, seo: true },
    csr: { name: 'Client-side rendering', ttfb: 25, visible: 340, seo: false },
  };
  const mode = LSN.seg($('r-mode'), () => { f.reset(); compare(); });
  $('r-hook').addEventListener('change', () => compare());

  // Per-second state: 'new' | 'old' (before the change) | 'stale' (old after the change); renders per second.
  function timeline(m) {
    const hook = $('r-hook').checked;
    const out = [];
    let regenAt = 0; // ISR: last regeneration time
    let isrFresh = -1; // time from which ISR serves new content
    for (let t = 0; t < SECS; t++) {
      let state;
      let renders = 0;
      if (m === 'ssr' || m === 'csr') { state = t >= CHANGE ? 'new' : 'old'; renders = RPS; }
      else if (m === 'static') { state = t < CHANGE ? 'old' : hook && t >= CHANGE + 15 ? 'new' : 'stale'; renders = hook && t === CHANGE + 15 ? 1 : 0; }
      else if (m === 'cdn') { state = t < CHANGE ? 'old' : 'stale'; renders = t === 0 ? 1 : 0; }
      else {
        if (t - regenAt >= 10) { regenAt = t; renders = 1; if (t >= CHANGE && isrFresh < 0) isrFresh = t + 1; }
        state = t < CHANGE ? 'old' : isrFresh >= 0 && t >= isrFresh ? 'new' : 'stale';
        if (t === 0) renders = 1;
      }
      out.push({ state, renders });
    }
    return out;
  }
  const COL = { new: 'var(--good)', old: 'var(--line)', stale: 'var(--warn)' };
  function compare() {
    const m = mode.get();
    const rows = Object.keys(S).map((k) => [k, timeline(k)]);
    $('r-time').innerHTML = rows.map(([k, tl]) => `<div style="display:grid;grid-template-columns:120px 1fr;gap:8px;align-items:center;margin:3px 0${k === m ? ';font-weight:700' : ';opacity:.75'}"><small>${S[k].name}</small><div style="display:grid;grid-template-columns:repeat(${SECS},1fr);gap:1px">${tl.map((x, t) => `<span title="second ${t}" style="height:16px;border-radius:2px;background:${COL[x.state]};${x.renders ? 'box-shadow:inset 0 -4px 0 var(--sc, var(--accent))' : ''}${t === CHANGE ? ';outline:1.5px solid var(--bad)' : ''}"></span>`).join('')}</div></div>`).join('') + `<div style="display:grid;grid-template-columns:120px 1fr;gap:8px"><span></span><div style="display:flex;justify-content:space-between;font:11px var(--f-mono);color:var(--muted)"><span>0 s</span><span style="color:var(--bad)">price changes at ${CHANGE} s</span><span>60 s</span></div></div>`;
    $('r-tbl').innerHTML = `<tr><th>Strategy</th><th>First byte</th><th>Price visible</th><th>Server renders / API calls</th><th>Saw the old price after the change</th><th>Full HTML for crawlers</th></tr>${rows.map(([k, tl]) => {
      const stale = tl.filter((x) => x.state === 'stale').length * RPS;
      const work = tl.reduce((a, x) => a + x.renders, 0);
      return `<tr${k === m ? ' style="font-weight:700"' : ''}><td>${S[k].name}</td><td>${S[k].ttfb} ms</td><td>${S[k].visible} ms</td><td><span class="tag ${work > 100 ? 'warn' : 'good'}">${LSN.fmt(work, 0)}</span></td><td><span class="tag ${stale > 200 ? 'bad' : stale ? 'warn' : 'good'}">${LSN.fmt(stale, 0)}</span></td><td>${S[k].seo ? 'yes' : '<span class="tag warn">needs JS</span>'}</td></tr>`;
    }).join('')}`;
    const NOTE = {
      static: $('r-hook').checked ? 'Static files from a CDN are the fastest and cheapest thing you can serve. A rebuild webhook bounds staleness to the build time, but a site with 100,000 products cannot rebuild every page on every change.' : '<b>Fast and nearly free, but stale until someone rebuilds.</b> Tick the webhook box: rebuilding on change is how static sites stay current.',
      ssr: '<b>Always fresh, always slowest, and the server renders all 1,200 requests.</b> Each one waits for the database and the template. Fine for personalised pages; wasteful for a page that is the same for everyone.',
      cdn: '<b>Fast and cheap, but a long TTL means everyone sees the old price until the cache expires</b> (or you purge it). For prices, add a purge-on-change hook or use a much shorter TTL.',
      isr: '<b>The best of both for shared pages:</b> served from cache, regenerated in the background at most every 10 s. Staleness is bounded, and the server renders a handful of times instead of 1,200.',
      csr: '<b>The shell arrives fast but the price appears last</b>, after the JavaScript loads and calls the API. Every visit still hits your API, and crawlers that do not run JavaScript see an empty page.',
    };
    $('r-res').className = `verdict ${m === 'isr' || (m === 'static' && $('r-hook').checked) ? 'good' : 'warn'}`;
    $('r-res').innerHTML = NOTE[m];
  }

  const f = LSN.flow($('r-flow'), {
    h: 210,
    nodes: [['b', 'Browser', 70, 105, 'client', 100], ['cdn', 'CDN edge', 210, 105, 'cdn', 100], ['o', 'Origin server', 350, 105, 'server', 110], ['db', 'Database', 490, 105, 'db', 100]],
  });
  const go = LSN.scenario(async (s) => {
    f.reset();
    const m = mode.get();
    if (m === 'csr') {
      await s.send(f, 'b', 'cdn', 'GET /product/42');
      await s.send(f, 'cdn', 'b', 'empty shell + app.js', 'g');
      f.status('b', 'running JS…');
      await s.wait(400);
      await s.send(f, 'b', 'o', 'GET /api/products/42');
      await s.send(f, 'o', 'db', 'SELECT price');
      await s.send(f, 'db', 'o', 'row', 'g');
      await s.send(f, 'o', 'b', 'JSON', 'g');
      f.status('b', 'price shown');
      return;
    }
    await s.send(f, 'b', 'cdn', 'GET /product/42');
    if (m === 'ssr') {
      f.status('cdn', 'no cache: pass through');
      await s.send(f, 'cdn', 'o', 'GET /product/42');
      await s.send(f, 'o', 'db', 'SELECT price');
      await s.send(f, 'db', 'o', 'row', 'g');
      f.status('o', 'render template');
      await s.wait(350);
      await s.send(f, 'o', 'cdn', 'HTML', 'g');
      await s.send(f, 'cdn', 'b', 'HTML', 'g');
      f.status('b', 'price shown');
      return;
    }
    f.status('cdn', m === 'static' ? 'file from last build' : m === 'cdn' ? 'cache hit (age 2 min)' : 'cache hit (age 12 s)');
    await s.send(f, 'cdn', 'b', 'HTML (cached)', 'g');
    f.status('b', 'price shown');
    if (m === 'isr') {
      f.status('cdn', 'older than 10 s: revalidate');
      await s.send(f, 'cdn', 'o', 'regenerate in background', 'a');
      await s.send(f, 'o', 'db', 'SELECT price');
      await s.send(f, 'db', 'o', 'row', 'g');
      await s.send(f, 'o', 'cdn', 'fresh HTML', 'g');
      f.status('cdn', 'next visitors get this');
    }
  });
  $('r-go').addEventListener('click', () => go());
  compare();

  LSN.sorter($('s-sort'), ['Static', 'Dynamic', 'Hybrid'], [
    ['Company logo and CSS bundle', 0, 'Identical for everyone; cache it for a year with a hashed filename.'],
    ['Your shopping cart', 1, 'Personal and changes constantly.'],
    ['A blog post with a live comment count', 2, 'Static article, small dynamic island fetched separately.'],
    ['Documentation pages', 0, 'Rebuilt when docs change.'],
    ['A bank account balance', 1, 'Must be fresh and private on every request.'],
    ['A product page with price and "in stock" status', 2, 'Cache the page shell; revalidate or fetch the volatile parts.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What is the main cost of server-side rendering every request?', opts: ['Server CPU and database work on every visit, and slower first byte', 'Pages are stale', 'Search engines cannot read it', 'It needs a CDN'], why: 'Nothing is reused between visitors.' },
    { q: 'What does incremental static regeneration (or stale-while-revalidate) give you?', opts: ['Cached speed with staleness bounded by the revalidate interval', 'Always-fresh pages with no server', 'Pages that never change', 'Client-side data fetching'], why: 'One visitor triggers a background refresh while still getting the cached copy.' },
    { q: 'A product page is cached at the CDN for 5 minutes and the price changes. What should you add?', opts: ['A purge of that URL when the price changes', 'A longer TTL', 'More origin servers', 'Client-side rendering for the logo'], why: 'Purge-on-write keeps long TTLs safe.' },
    { q: 'A drawback of client-side rendering for public pages?', opts: ['Content appears late and crawlers that do not run JS see little', 'It cannot call APIs', 'It needs a database in the browser', 'It disables caching'], why: 'The HTML is an empty shell until JavaScript runs.' },
  ]);
}
