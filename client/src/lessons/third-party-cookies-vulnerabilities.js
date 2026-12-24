// Cookie Security Lab: attributes vs scenarios, cross-site tracking.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Attributes ──
  const same = LSN.seg($('k-same'), () => table());
  ['k-secure', 'k-http'].forEach((id) => $(id).addEventListener('change', () => table()));
  function table() {
    const secure = $('k-secure').checked;
    const httpOnly = $('k-http').checked;
    const ss = same.get();
    const rejected = ss === 'None' && !secure;
    $('k-hdr').innerHTML = `Set-Cookie: sid=8f2c…; Path=/${secure ? '; <span class="g">Secure</span>' : ''}${httpOnly ? '; <span class="g">HttpOnly</span>' : ''}; <span class="k">SameSite=${ss}</span>${rejected ? '\n<span class="b">// Rejected by browsers: SameSite=None requires Secure</span>' : ''}`;
    const rows = [
      ['A script on the page reads <code>document.cookie</code> (for example via XSS)', !httpOnly, 'Readable: an XSS payload can steal the session', 'Hidden from JavaScript', true],
      ['The page is loaded over plain <code>http://</code>', !secure, 'Sent in clear text: anyone on the Wi-Fi can copy it', 'Not sent without HTTPS', true],
      ['You click a link to the bank in an email or on another site', ss !== 'Strict', 'Sent: you arrive logged in', 'Not sent: you arrive logged out (safe, but annoying for links)', false],
      ['evil.example auto-submits a hidden form POST to bank.example/transfer (CSRF)', ss === 'None', 'Sent: the forged transfer runs as you', 'Not sent: the forged request is anonymous', true],
      ['The bank page is embedded in an iframe on another site', ss === 'None', 'Sent (third-party context)', 'Not sent', false],
    ];
    $('k-tbl').innerHTML = `<tr><th>Situation</th><th>Cookie</th></tr>${rows.map(([label, sent, yes, no, risky], i) => {
      const s = sent && !rejected;
      const cls = rejected ? '' : s && risky ? 'bad' : s ? '' : risky ? 'good' : 'warn';
      const words = i === 0 ? ['readable', 'hidden'] : ['sent', 'not sent'];
      return `<tr><td>${label}</td><td><span class="tag ${cls}">${rejected ? 'no cookie at all' : s ? words[0] : words[1]}</span> ${rejected ? '' : s ? yes : no}</td></tr>`;
    }).join('')}`;
  }
  table();

  // ── Tracking ──
  const f = LSN.flow($('t-flow'), {
    h: 240,
    nodes: [['br', 'Your browser', 78, 120, 'client', 120], ['news', 'news.example', 280, 40, 'server', 120], ['shop', 'shoes.example', 280, 120, 'server', 120], ['health', 'clinic.example', 280, 200, 'server', 124], ['trk', 'ads.tracker', 482, 120, 'server', 120]],
  });
  const tmode = LSN.seg($('t-mode'), () => resetT());
  let profile = {};
  let jar = {};
  const SITE = { news: 'reads world news', shop: 'looks at running shoes', health: 'visits a clinic\'s page on anxiety' };
  function showProfile() {
    const ids = Object.keys(profile);
    const sites = (id) => [...new Set(profile[id])];
    const linked = ids.some((id) => sites(id).length > 1);
    const note = linked
      ? 'One id ties your visits together into a single profile, across sites that have nothing to do with each other.'
      : tmode.get() === 'part' ? 'Each site gets its own id, so the tracker cannot tell that the same person visited them all.' : tmode.get() === 'block' ? 'No cookie ever comes back, so every visit looks like a new person.' : '';
    $('t-prof').className = `verdict ${linked ? 'bad' : 'good'}`;
    $('t-prof').innerHTML = ids.length
      ? `<b>What ads.tracker knows:</b>${ids.map((id) => `<div class="mono" style="font-size:13px;margin-top:3px">${id}: ${sites(id).map((x) => SITE[x]).join(', ')}</div>`).join('')}${note ? `<div style="margin-top:4px">${note}</div>` : ''}`
      : 'The tracker knows nothing yet. Visit some sites.';
  }
  function resetT() { profile = {}; jar = {}; f.reset(); showProfile(); }
  const visit = LSN.scenario(async (s, site) => {
    const m = tmode.get();
    await s.send(f, 'br', site, 'GET /');
    await s.send(f, site, 'br', 'page + ad tag', 'g');
    const key = m === 'part' ? site : 'all';
    const id = m === 'block' ? null : jar[key];
    await s.send(f, 'br', 'trk', id ? `pixel, cookie ${id}` : 'pixel, no cookie', id ? 'b' : 'k');
    let who = id;
    if (!id) {
      if (m === 'block') {
        who = `anonymous visit ${Object.keys(profile).length + 1}`;
        await s.send(f, 'trk', 'br', 'Set-Cookie ignored', 'k');
      } else {
        who = `${m === 'part' ? 'p' : 'u'}-${Math.random().toString(16).slice(2, 6)}`;
        jar[key] = who;
        await s.send(f, 'trk', 'br', `Set-Cookie ${who}`, 'w');
      }
    }
    profile[who] = [...(profile[who] || []), site];
    f.status('trk', `${Object.keys(profile).length} id${Object.keys(profile).length > 1 ? 's' : ''} seen`);
    showProfile();
  });
  LSN.$$('#t-visit button').forEach((b) => b.addEventListener('click', () => visit(b.dataset.s)));
  showProfile();

  LSN.sorter($('s-sort'), ['First-party', 'Third-party'], [
    ['Your shop\'s login cookie, set by shop.example while you are on shop.example', 0, 'Same site as the address bar.'],
    ['A Facebook "Like" button cookie on a news site', 1, 'Set by facebook.com from inside news.example.'],
    ['The cart cookie of shop.example', 0, 'The site you are on, storing its own state.'],
    ['An ad network\'s id cookie loaded by an image pixel on a blog', 1, 'A different domain, embedded in the page.'],
    ['An analytics cookie the site sets on its own domain via its own server', 0, 'Served first-party, even though analytics is involved.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Which attribute stops JavaScript from reading a cookie?', opts: ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'], why: 'HttpOnly cookies are still sent with requests but are invisible to <code>document.cookie</code>.' },
    { q: 'Why does SameSite=Lax prevent most CSRF?', opts: ['The cookie is not sent on cross-site POSTs, so a forged form arrives anonymous', 'It encrypts the cookie', 'It blocks all links to the site', 'It makes the cookie expire faster'], why: 'Lax still sends the cookie on top-level GET navigation, which is why state-changing actions must never use GET.' },
    { q: 'What must accompany SameSite=None?', opts: ['Secure', 'HttpOnly', 'Domain', 'Max-Age'], why: 'Browsers reject SameSite=None cookies that are not also Secure.' },
    { q: 'How does cookie partitioning (CHIPS) stop cross-site tracking?', opts: ['The embedded site gets a separate cookie jar per top-level site, so ids cannot be linked', 'It deletes all cookies hourly', 'It encrypts cookie values', 'It blocks all embedded content'], why: 'The tracker still works inside each site but sees a different id on every one.' },
  ]);
}
