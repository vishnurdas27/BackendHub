// Static Site Deploy Lab: atomic deploys, previews, rollback, CDN latency.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Deploys ──
  const f = LSN.flow($('d-flow'), {
    h: 230,
    nodes: [['git', 'GitHub', 70, 115, 'store', 104], ['build', 'Netlify build', 235, 115, 'ci', 124], ['fra', 'Edge FRA', 470, 40, 'cdn', 110], ['iad', 'Edge IAD', 470, 115, 'cdn', 110], ['sin', 'Edge SIN', 470, 190, 'cdn', 110]],
  });
  const EDGES = ['fra', 'iad', 'sin'];
  const MSGS = ['Fix typo on About page', 'Add post: Deploying with Pelican', 'New theme colours', 'Add RSS feed', 'Update bio'];
  let deploys = [{ id: 1, msg: 'Initial site', state: 'ready', branch: 'main' }];
  let live = 1;
  let next = 2;
  const res = (cls, html) => { $('d-res').hidden = false; $('d-res').className = `verdict ${cls}`; $('d-res').innerHTML = html; };
  function list() {
    $('d-list').innerHTML = deploys.slice().reverse().map((d) => {
      const tag = d.id === live ? '<span class="tag good">live</span>' : d.state === 'failed' ? '<span class="tag bad">failed</span>' : d.state === 'building' ? '<span class="tag warn">building</span>' : d.branch !== 'main' ? '<span class="tag">preview</span>' : '<span class="tag">ready</span>';
      const url = d.branch !== 'main' ? ` <code>deploy-preview-${d.pr}--mysite.netlify.app</code>` : '';
      const btn = d.state === 'ready' && d.branch === 'main' && d.id !== live ? ` <button class="btn-s" type="button" data-pub="${d.id}">Publish this deploy</button>` : '';
      return `<div class="brow">${tag}<span><b>#${d.id}</b> ${LSN.esc(d.msg)} <small>(${d.branch})</small>${url}${btn}</span></div>`;
    }).join('');
    LSN.$$('[data-pub]', $('d-list')).forEach((b) => b.addEventListener('click', () => publish(+b.dataset.pub)));
    EDGES.forEach((e) => f.status(e, `serves #${live}`));
  }
  const build = LSN.scenario(async (s, kind) => {
    f.clear();
    const id = next++;
    const isPr = kind === 'pr';
    const d = { id, msg: isPr ? 'Draft: new homepage layout' : MSGS[(id - 2) % MSGS.length], state: 'building', branch: isPr ? 'new-homepage' : 'main', pr: id };
    deploys.push(d);
    list();
    await s.send(f, 'git', 'build', isPr ? 'PR #' + id + ' opened' : 'push to main');
    f.status('build', 'pip install, pelican content');
    f.pulse('build');
    await s.wait(900);
    if (kind === 'fail') {
      d.state = 'failed';
      f.status('build', 'CRITICAL: Jinja error in base.html');
      f.state('build', 'down');
      list();
      res('good', `<b>Build #${id} failed, and nobody noticed.</b> The failed build never replaced anything: the site still serves #${live}. Fix the template and push again.`);
      await s.wait(600);
      f.state('build', '');
      return;
    }
    d.state = 'ready';
    f.status('build', `uploaded #${id} (only changed files)`);
    await Promise.all(EDGES.map((e) => s.send(f, 'build', e, isPr ? 'preview files' : `#${id}`, 'g')));
    if (!isPr) live = id;
    list();
    res('good', isPr
      ? `<b>Preview ready.</b> Deploy #${id} has its own URL, so reviewers can click through the real site before merging. Production still serves #${live}.`
      : `<b>#${id} is live everywhere at once.</b> The switch is atomic: no visitor gets the new HTML with the old CSS.`);
  });
  const publish = LSN.scenario(async (s, id) => {
    f.clear();
    await Promise.all(EDGES.map((e) => s.send(f, 'build', e, `point to #${id}`, 'w', { dur: 450 })));
    live = id;
    list();
    res('good', `<b>Rolled back to #${id} in about a second</b>, with no rebuild: its files were already there. That is why "undo" on a static host is cheap.`);
  });
  $('d-push').addEventListener('click', () => build('ok'));
  $('d-fail').addEventListener('click', () => build('fail'));
  $('d-pr').addEventListener('click', () => build('pr'));
  list();

  // ── CDN ──
  const RTT = { origin: { 'New York': 8, London: 75, 'São Paulo': 120, Mumbai: 190, Sydney: 205 }, cdn: { 'New York': 6, London: 8, 'São Paulo': 14, Mumbai: 12, Sydney: 9 } };
  const cm = LSN.seg($('c-mode'), () => cdn());
  function cdn() {
    const m = cm.get();
    LSN.bars($('c-bars'), Object.entries(RTT[m]).map(([city, r]) => {
      const t = r * 3 + (m === 'cdn' ? 2 : 4);
      return { label: city, value: t, color: t > 300 ? 'var(--bad)' : t > 120 ? 'var(--warn)' : 'var(--good)', note: `${r} ms round trip` };
    }), { max: 640, fmt: (v) => `${Math.round(v)} ms` });
  }
  cdn();

  LSN.sorter($('s-sort'), ['Static host is enough', 'Needs a server or function'], [
    ['Blog posts written in Markdown and turned into HTML by Pelican', 0, 'Generated once at build time; every visitor gets the same files.'],
    ['Taking card payments', 1, 'Needs a secret key and server-side code: a serverless function or a backend.'],
    ['Search across 80 pages', 0, 'A prebuilt search index in JavaScript works fine at this size.'],
    ['A contact form', 0, 'Netlify Forms (or a form service) handles it without your own server.'],
    ['Logged-in users who see their own orders', 1, 'Per-user data needs authentication and an API.'],
    ['A photo gallery with resized images', 0, 'Images can be resized at build time or by the CDN.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'A push to main fails to build. What do visitors see?', opts: ['The last successful deploy, unchanged', 'An error page', 'A half-built site', 'Nothing until the build is fixed'], why: 'A deploy only goes live after it builds successfully.' },
    { q: 'Why is rollback on Netlify almost instant?', opts: ['Old deploys are kept, so going back just moves the live pointer', 'It rebuilds very fast', 'It uses a smaller site', 'Browsers cache the old version'], why: 'Each deploy is an immutable snapshot of files.' },
    { q: 'What is a deploy preview for?', opts: ['Reviewing a pull request on a real URL before merging', 'Speeding up production', 'Testing DNS', 'Backing up the database'], why: 'Every PR gets its own URL, separate from production.' },
    { q: 'Why does a CDN help a visitor in Sydney when the origin is in New York?', opts: ['The files are served from a nearby edge, so round trips are short', 'It compresses images better', 'Sydney has faster internet', 'It skips TLS'], why: 'Latency is mostly distance; a nearby edge cuts each round trip from ~200 ms to ~10 ms.' },
  ]);
}
