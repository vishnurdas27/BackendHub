// Builds the API Lab into ../site: lab.html, lab-<id>.html, lab-sandbox.html, lab-core.js, lab-runtime.js, lab.css, pg/*
const fs = require('fs'), path = require('path');
const { CHALLENGES, SOURCES } = require('./challenges/index.js');
const SITE = path.join(__dirname, '..', 'site');
const W = (f, s) => fs.writeFileSync(path.join(SITE, f), s);
const R = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const jsonScript = (id, v) => `<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, '\\u003c')}</script>`;

/* ---------- 1. nav links on every existing page (idempotent) ---------- */
const NAV_LINK = '<a href="lab.html" class="keep lab-nav">API Lab</a>';
for (const f of fs.readdirSync(SITE).filter((f) => f.endsWith('.html') && !f.startsWith('lab'))) {
  let s = R(f), o = s;
  if (!s.includes('lab-nav')) s = s.replace('<a href="interview.html"', NAV_LINK + '<a href="interview.html"');
  if (s.includes('<div class="quick">') && !s.includes('<a href="lab.html">API Lab')) s = s.replace('<a href="projects.html">Practice projects</a>', '<a href="projects.html">Practice projects</a><a href="lab.html">API Lab: write APIs</a>');
  if (s !== o) W(f, s);
}

/* ---------- 2. page chrome from an existing page ---------- */
const base = R('projects.html');
const headEnd = base.indexOf('</div></header>') + '</div></header>'.length;
let chromeTpl = base.slice(0, headEnd);
function chrome(title, page, extraHead) {
  let s = chromeTpl.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<body[^>]*>/, `<body data-slug="" data-page="${page}">`)
    .replace(/ aria-current="page"/g, '')
    .replace('<link rel="stylesheet" href="hub.css">', '<link rel="stylesheet" href="hub.css"><link rel="stylesheet" href="lab.css">' + (extraHead || ''));
  s = s.replace('class="keep lab-nav"', 'aria-current="page" class="keep lab-nav"');
  if (!s.includes('lab.css')) throw new Error('chrome: hub.css link not found');
  return s;
}
const CM = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/';
const SCRIPTS_LAB = ['codemirror.min.js', 'mode/javascript/javascript.min.js', 'mode/sql/sql.min.js', 'addon/edit/closebrackets.min.js', 'addon/edit/matchbrackets.min.js', 'addon/comment/comment.min.js']
  .map((f) => `<script src="${CM}${f}"></script>`).join('') + '<script src="lab-runtime.js"></script><script src="lab-core.js"></script>';
const FOOT_HUB = '<script src="hub-data.js"></script><script src="hub.js"></script>';

/* ---------- 3. scripts + styles ---------- */
const pgDir = path.join(__dirname, 'node_modules/@electric-sql/pglite/dist');
const PG_FILES = fs.readdirSync(pgDir).filter((f) => /^(index\.js|chunk-[A-Z0-9]+\.js|pglite\.wasm|initdb\.wasm|pglite\.data)$/.test(f));
fs.mkdirSync(path.join(SITE, 'pg'), { recursive: true });
for (const f of PG_FILES) {
  let buf = fs.readFileSync(path.join(pgDir, f));
  if (f.endsWith('.js')) buf = Buffer.from(buf.toString('utf8').replace(/\n\/\/# sourceMappingURL=.*$/m, ''));
  fs.writeFileSync(path.join(SITE, 'pg', f), buf);
}
const pgBytes = ['pglite.wasm', 'initdb.wasm', 'pglite.data'].reduce((a, f) => a + fs.statSync(path.join(pgDir, f)).size, 0);
fs.copyFileSync(path.join(__dirname, 'src/runtime.js'), path.join(SITE, 'lab-runtime.js'));
const core = ['src/dbhost.js', 'src/testrunner.js', 'web/engine.js', 'web/ui.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n;\n').replace('__PG_BYTES__', String(pgBytes));
W('lab-core.js', core);
W('lab.css', '/* CodeMirror 5.65.16 base styles (MIT) */\n' + fs.readFileSync(path.join(__dirname, 'node_modules/codemirror/lib/codemirror.css'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, 'web/lab.css'), 'utf8'));

/* ---------- 4. shared content ---------- */
const TRACKS = [
  ['foundations', 'Foundations', 'Express from zero: routes, params, query strings, status codes, middleware and error handling.'],
  ['crud', 'CRUD with PostgreSQL', 'Read, create, update and delete over real tables with parameterised SQL, validation and the right status codes.'],
  ['querying', 'Querying & SQL', 'Pagination, joins into nested JSON, reporting queries and cursor feeds: the SQL interviewers probe.'],
  ['security', 'Auth & security', 'Passwords, JWTs, ownership checks, roles and OTP login, built the way production apps do it.'],
  ['reliability', 'Production patterns', 'Versioning, rate limits, caching, money transfers, idempotency keys, optimistic locking and signed webhooks.'],
  ['interview', 'Machine-coding rounds', 'Real interview problems rebuilt as REST APIs with tests: search, shorteners, bookings, a load balancer, an order book, a job queue.'],
];
const TRACK = Object.fromEntries(TRACKS.map((t) => [t[0], t]));
const READ = {
  'first-routes': ['rest', 'http-protocol'], 'params-status': ['rest', 'http-protocol'], 'middleware-errors': ['rest', 'security-best-practices-and-measures'],
  'read-products': ['rest', 'security-vulnerabilities'], 'create-product': ['rest'], 'update-delete': ['rest'], 'todo-api': ['rest'],
  'offset-pagination': ['rest', 'indexes'], 'joins-nested': ['indexes', 'graphql'], 'sql-reports': ['indexes', 'data-warehousing'], 'cursor-feed': ['indexes', 'rest'],
  'auth-jwt': ['auth', 'credentials-management'], 'ownership-roles': ['auth', 'security-vulnerabilities'], 'otp-login': ['auth', 'security-best-practices-and-measures'],
  'api-versioning': ['rest', 'deployment-strategies'], 'rate-limiter': ['redis', 'security-best-practices-and-measures'], 'response-cache': ['http-caching', 'application-level-caching', 'caching-strategies'],
  'wallet-transfer': ['transactions', 'isolation-levels'], 'idempotency-keys': ['transactions', 'rest'], 'optimistic-locking': ['optimistic-vs-pessimistic-locking', 'concurrent-writes'], 'webhooks': ['pub-sub-vs-queue', 'security-best-practices-and-measures'],
  'product-search': ['indexes'], 'url-shortener': ['indexes', 'caching-strategies'], 'tagging-api': ['indexes', 'types-of-databases'],
  'room-booking': ['transactions', 'concurrent-writes'], 'ride-booking': ['transactions', 'state-management'], 'driver-assignment': ['transactions', 'isolation-levels'],
  'load-balancer': ['load-balancing', 'reverse-proxies'], 'stock-exchange': ['transactions', 'concurrent-writes'], 'job-queue': ['pub-sub-vs-queue', 'messaging-system-integration'],
};
const hubData = R('hub-data.js');
const topicTitle = {};
for (const m of hubData.matchAll(/"s":"([a-z0-9-]+)","t":"([^"]+)"/g)) topicTitle[m[1]] = m[2];
const lvlClass = (l) => 'lvl lvl-' + ({ Beginner: 'basic', Intermediate: 'intermediate', Advanced: 'advanced' }[l] || 'basic');
const uniqCos = (ch) => [...new Set(ch.interview.map((i) => i.co))];
const coTags = (ch, link) => uniqCos(ch).map((c) => link ? `<a class="co" href="#" data-goto-tab="interview">Asked at ${esc(c)}</a>` : `<span class="co">${esc(c)}</span>`).join('');

/* ---------- 5. tool panels (shared by exercises and sandbox) ---------- */
function toolsHtml(withTests, samplesHtml) {
  return `<div class="ttabs" role="tablist" aria-label="Tools">
  <button type="button" class="on" role="tab" aria-selected="true" data-ttab="req">Request</button>
  ${withTests ? '<button type="button" role="tab" aria-selected="false" data-ttab="tests">Tests <span data-tcount hidden></span></button>' : ''}
  <button type="button" role="tab" aria-selected="false" data-ttab="console">Console <span data-ccount hidden></span></button>
  <button type="button" role="tab" aria-selected="false" data-ttab="db">Database</button>
</div>
<div class="tpanel" data-tpanel="req"><div class="rq-wrap">
  <div class="rq">
    <div class="rq-try">${samplesHtml}</div>
    <form class="rq-line" data-rq-form autocomplete="off">
      <select data-rq-method aria-label="HTTP method" data-m="GET">${['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => `<option>${m}</option>`).join('')}</select>
      <input data-rq-path value="/" aria-label="Path" spellcheck="false">
      <button type="submit" class="btn-s solid">Send</button>
    </form>
    <div class="rq-sub" role="tablist"><button type="button" class="on" data-rqt="body">Body (JSON)</button><button type="button" data-rqt="headers">Headers <i data-hcount hidden></i></button><span class="kbd"><kbd data-mod>Ctrl</kbd>+<kbd>Enter</kbd> sends</span></div>
    <textarea data-rq-body spellcheck="false" aria-label="Request body"></textarea>
    <textarea data-rq-headers spellcheck="false" hidden aria-label="Request headers" placeholder="One per line, e.g.&#10;Authorization: Bearer eyJ…&#10;Idempotency-Key: abc-123"></textarea>
    <details open><summary>Routes in your app</summary><div class="routes" data-routes><span class="muted">Starting…</span></div></details>
    <details hidden><summary>Recent requests</summary><div class="hist" data-hist></div></details>
  </div>
  <div class="rs" data-rs><div class="rs-empty"><b>Response</b>Pick an example above or type a path, then Send. You'll see the status, headers, body, and the SQL your route ran.</div></div>
</div></div>
${withTests ? `<div class="tpanel" data-tpanel="tests" hidden>
  <div class="ts-bar"><button type="button" class="btn-s solid" data-run-tests>Run tests</button><span class="ts-sum" data-ts-sum></span><span class="kbd"><kbd data-mod>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd></span></div>
  <div class="pass" data-pass hidden><b data-pass-msg></b><span data-pass-next></span></div>
  <ol class="ts-list" data-ts-list></ol>
  <div class="review" hidden><p>Passing tests is the floor. Ask Claude for a code review: bugs, production risks and the follow-up questions an interviewer would ask.</p><button type="button" class="btn-s ai" data-review>Ask Claude to review my code</button><div class="review-out" data-review-out hidden></div></div>
</div>` : ''}
<div class="tpanel" data-tpanel="console" data-con hidden>
  <div class="con-bar"><button type="button" class="on" data-cf="all">All</button><button type="button" data-cf="app">Logs</button><button type="button" data-cf="sql">SQL</button><button type="button" data-cf="err">Problems</button><span class="sp"></span><button type="button" data-con-clear>Clear</button></div>
  <div class="con-list" data-con-list></div>
</div>
<div class="tpanel" data-tpanel="db" hidden>
  <div class="db-bar"><div class="db-tables" data-db-tables></div><button type="button" class="btn-s" data-db-refresh>Refresh</button><button type="button" class="btn-s" data-db-reset>Reset data</button></div>
  <div class="db-view" data-db-view></div>
  <div class="db-sqlbox"><form data-db-sql><textarea spellcheck="false" aria-label="SQL query" placeholder="SELECT * FROM … (runs directly against the lab database)"></textarea><div class="row"><button class="btn-s solid">Run SQL</button><span><kbd data-mod>Ctrl</kbd>+<kbd>Enter</kbd></span></div></form><div data-db-out></div></div>
</div>`;
}
function editorBar(files, actions) {
  return `<div class="ed-bar"><div class="ftabs" role="tablist">${files}</div><div class="ed-actions"><span class="saved" data-saved>Saved</span><span class="srv" data-srv><i></i>Loading…</span>${actions}</div></div>
<div class="dbload" data-dbload><i></i><span>Loading PostgreSQL (runs in your browser)…</span></div><div class="dberr" data-dberr hidden></div>`;
}

/* ---------- 6. exercise pages ---------- */
const byTrack = (t) => CHALLENGES.filter((c) => c.track === t);
for (const ch of CHALLENGES) {
  const prev = CHALLENGES[ch.n - 2], next = CHALLENGES[ch.n];
  const tr = TRACK[ch.track];
  const samples = ch.samples.map((s, i) => `<button type="button" class="chipb" data-sample="${i}"><b class="m m-${esc(s.method)}">${esc(s.method)}</b>${esc(s.label)}</button>`).join('');
  const asked = ch.interview.length ? `<div class="asked"><b>Asked in interviews</b>${ch.interview.map((i) => `<p><b>${esc(i.co)}</b> · ${esc(i.role)}: ${esc(i.what)} <a href="${esc(i.url)}" target="_blank" rel="noopener">Source: ${esc(i.via)}</a></p>`).join('')}</div>` : '';
  const env = ch.env ? `<p class="small muted">Environment for this exercise: ${Object.keys(ch.env).map((k) => `<code>process.env.${esc(k)} = "${esc(ch.env[k])}"</code>`).join(', ')}.</p>` : '';
  const reading = (READ[ch.id] || []).filter((s) => topicTitle[s]).map((s) => `<a href="${s}.html">${esc(topicTitle[s])}</a>`).join(' · ');
  const task = `${asked}${ch.brief}
<h3>Endpoints</h3>
<table class="ep"><tbody>${ch.endpoints.map((e) => `<tr><td><b class="m m-${esc(e[0])}">${esc(e[0])}</b></td><td><code>${esc(e[1])}</code></td><td>${esc(e[2])}</td></tr>`).join('')}</tbody></table>${env}
<div class="howto"><b>How to work</b><ol><li>Write your API in <code>app.js</code>. It saves as you type.</li><li>Try routes in the <b>Request</b> tab (<kbd data-mod>Ctrl</kbd>+<kbd>Enter</kbd>). The server restarts itself when your code changes, like nodemon.</li><li>Watch <b>Console</b> for your logs and every SQL query; peek at tables in <b>Database</b>.</li><li>Run the <b>${ch.tests.length} tests</b> (<kbd data-mod>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd>) until they all pass. Stuck? Hints first, then the solution.</li></ol></div>`;
  const learn = ch.learn + (reading ? `<h3>Read more in the hub</h3><p>${reading}</p>` : '');
  const hints = `<p class="small muted">Open hints one at a time. Each one gives away a little more.</p>${ch.hints.map((h, i) => `<div class="hint" data-hint hidden><b>Hint ${i + 1}</b>${h}</div>`).join('')}<button type="button" class="btn-s" data-next-hint>Show hint 1</button>`;
  const iv = `${ch.interview.length ? `<h3>Where this was asked</h3>${ch.interview.map((i) => `<div class="iv"><div class="iv-h"><span class="co">${esc(i.co)}</span><b>${esc(i.role)}</b></div><p>${esc(i.what)}</p><a href="${esc(i.url)}" target="_blank" rel="noopener">Read the candidate's report (${esc(i.via)}) ↗</a></div>`).join('')}` : `<p class="small muted">No public interview report names this exact exercise, but the pattern underneath it comes up constantly in backend interviews.</p>`}
<h3>Follow-up questions to rehearse</h3><ol class="fu">${ch.followups.map((f) => `<li>${esc(f)}</li>`).join('')}</ol>
<p class="small muted">Answer them out loud in under a minute each. After the tests pass, the Tests tab can ask Claude to review your code like an interviewer would.</p>`;
  const sol = `<div class="gate"><p>Give the tests a real try first: reading a solution teaches far less than fixing your own failing test.</p><button type="button" class="btn-s solid" data-show-sol>Show the reference solution</button></div>
<div data-sol hidden><div class="sol-bar"><button type="button" class="btn-s" data-sol-copy>Copy</button><button type="button" class="btn-s" data-sol-load>Load into editor</button><button type="button" class="btn-s" data-restore hidden>Restore my code</button></div><div class="sol-code" data-sol-code></div></div>`;
  const data = { id: ch.id, title: ch.title, schema: ch.schema, starter: ch.starter, solution: ch.solution, env: ch.env || null, tests: ch.tests, samples: ch.samples, hints: ch.hints, brief: ch.brief };
  const html = chrome(`${ch.title} · API Lab`, 'lab-ex') + `
<div class="lab-page wrap" data-lab="exercise">
  <div class="lab-top">
    <nav class="crumb" aria-label="Breadcrumb"><a href="index.html">Home</a><span>/</span><a href="lab.html">API Lab</a><span>/</span><a href="lab.html#${tr[0]}">${esc(tr[1])}</a></nav>
    <div class="lab-title"><span class="lab-n">${String(ch.n).padStart(2, '0')}</span><h1>${esc(ch.title)}</h1></div>
    <div class="lab-meta"><span class="${lvlClass(ch.level)}">${esc(ch.level)}</span><span>~${ch.minutes} min</span><span>${ch.tests.length} tests</span>${coTags(ch, true)}<span data-lab-status hidden></span></div>
  </div>
  <div class="lab-mtabs" role="tablist" aria-label="Workspace"><button type="button" class="on" data-mtab="brief">Task</button><button type="button" data-mtab="code">Code</button><button type="button" data-mtab="tools">Run &amp; test</button></div>
  <div class="lab-grid">
    <section class="lab-brief" aria-label="Exercise">
      <div class="ltabs" role="tablist"><button type="button" class="on" role="tab" aria-selected="true" data-btab="task">Task</button><button type="button" role="tab" aria-selected="false" data-btab="learn">Learn</button><button type="button" role="tab" aria-selected="false" data-btab="hints">Hints <i>${ch.hints.length}</i></button><button type="button" role="tab" aria-selected="false" data-btab="interview">Interview</button><button type="button" role="tab" aria-selected="false" data-btab="solution">Solution</button></div>
      <div class="lb-body">
        <div data-bpanel="task">${task}</div>
        <div data-bpanel="learn" hidden>${learn}</div>
        <div data-bpanel="hints" hidden>${hints}</div>
        <div data-bpanel="interview" hidden>${iv}</div>
        <div data-bpanel="solution" hidden>${sol}</div>
      </div>
      <div class="lb-foot">${prev ? `<a href="lab-${prev.id}.html">← ${esc(prev.title)}</a>` : '<a href="lab.html">← All exercises</a>'}${next ? `<a href="lab-${next.id}.html">${esc(next.title)} →</a>` : '<a href="lab-sandbox.html">Sandbox →</a>'}</div>
    </section>
    <section class="lab-work">
      <div class="lab-ed" aria-label="Code editor">
        ${editorBar('<button type="button" class="on" data-file="app">app.js</button><button type="button" data-file="schema">schema.sql <small>read-only</small></button>', '<button type="button" class="btn-s" data-act="restart">Restart server</button><button type="button" class="btn-s" data-act="reset-code">Reset code</button><button type="button" class="btn-s" data-act="sandbox">Open in sandbox</button>')}
        <div class="ed-host" data-editor></div><div class="schema-view" data-schema-view hidden></div>
        <div class="ed-msg" data-edmsg hidden></div>
      </div>
      <div class="lab-tools" aria-label="Run and test">${toolsHtml(true, '<span class="lab">Try</span>' + samples)}</div>
    </section>
  </div>
</div>
${jsonScript('lab-ch', data)}
${FOOT_HUB}${SCRIPTS_LAB}
<script>(function(){var n=document.querySelector('[data-pass-next]');if(n)n.innerHTML=${JSON.stringify(next ? `Next: <a href="lab-${next.id}.html">${esc(next.title)} →</a>` : 'That was the last exercise. Build your own API in the <a href="lab-sandbox.html">sandbox →</a>')};})();</script>
</body></html>`;
  W(`lab-${ch.id}.html`, html);
}

/* ---------- 7. sandbox ---------- */
const TPL = require('./web/templates.cjs');
const IDEAS = TPL.ideas;
const sandbox = chrome('Sandbox · API Lab', 'lab-sandbox') + `
<div class="lab-page wrap" data-lab="sandbox">
  <div class="lab-top">
    <nav class="crumb" aria-label="Breadcrumb"><a href="index.html">Home</a><span>/</span><a href="lab.html">API Lab</a><span>/</span><span>Sandbox</span></nav>
    <div class="lab-title"><span class="lab-n">∞</span><h1 data-proj-title>Sandbox</h1></div>
    <div class="lab-meta"><span>Your own Express + PostgreSQL projects, saved to your hub</span></div>
  </div>
  <div class="lab-mtabs" role="tablist" aria-label="Workspace"><button type="button" class="on" data-mtab="brief">Projects</button><button type="button" data-mtab="code">Code</button><button type="button" data-mtab="tools">Run</button></div>
  <div class="lab-grid">
    <section class="lab-brief" aria-label="Projects">
      <div class="lb-body">
        <h2 class="lb-sec">Your projects</h2>
        <ul class="pj-list" data-projects></ul>
        <h2 class="lb-sec">Start a new project</h2>
        <div class="tpl">${TPL.templates.map((t, i) => `<button type="button" data-tpl="${i}"><b>${esc(t.name)}</b><small>${esc(t.blurb)}</small></button>`).join('')}</div>
        <h2 class="lb-sec">Scenario ideas</h2>
        <p class="small muted">Classic API-design prompts with no tests. Design the endpoints and tables yourself, then build and poke it.</p>
        <ul class="ideas">${IDEAS.map((x) => `<li><b>${esc(x.t)}</b>${esc(x.d)}<br><button type="button" class="btn-s" data-idea="${esc(JSON.stringify(x))}">Start this scenario</button></li>`).join('')}</ul>
        <h2 class="lb-sec">Take it home</h2>
        <p class="small muted">Get the files to run this project with real Node and PostgreSQL on your machine.</p>
        <button type="button" class="btn-s" data-export>Show project files</button>
        <div class="export-out" data-export-out hidden></div>
      </div>
    </section>
    <section class="lab-work">
      <div class="lab-ed" aria-label="Code editor">
        ${editorBar('<button type="button" class="on" data-file="app">app.js</button><button type="button" data-file="schema">schema.sql</button>', '<button type="button" class="btn-s solid" data-apply-schema hidden>Apply schema (resets data)</button><button type="button" class="btn-s" data-act="restart">Restart server</button>')}
        <div class="ed-host" data-editor></div>
        <div class="ed-msg" data-edmsg hidden></div>
      </div>
      <div class="lab-tools" aria-label="Run">${toolsHtml(false, '<span class="lab">Saved</span><span data-saved-reqs></span><button type="button" class="btn-s" data-save-req style="padding:2px 9px;font-size:12px">Save current request</button>')}</div>
    </section>
  </div>
</div>
${jsonScript('lab-tpl', TPL.templates)}
${FOOT_HUB}${SCRIPTS_LAB}
</body></html>`;
W('lab-sandbox.html', sandbox);

/* ---------- 8. lab home ---------- */
const card = (ch) => `<a class="exc" href="lab-${ch.id}.html" data-ex="${ch.id}" data-track="${ch.track}" data-asked="${ch.interview.length ? 1 : 0}" data-cos="${esc(uniqCos(ch).join(','))}">
  <div class="exc-top"><span class="num">${String(ch.n).padStart(2, '0')}</span><span class="${lvlClass(ch.level)}">${esc(ch.level)}</span><span class="num">~${ch.minutes} min · ${ch.tests.length} tests</span><span class="exc-st" data-st></span></div>
  <b>${esc(ch.title)}</b><p>${esc(ch.summary)}</p>${ch.interview.length ? `<div class="cos">${uniqCos(ch).map((c) => `<span class="co">Asked at ${esc(c)}</span>`).join('')}</div>` : ''}</a>`;
const companies = [...new Set(CHALLENGES.flatMap(uniqCos))].sort();
const bankRows = Object.keys(SOURCES).map((k) => {
  const s = SOURCES[k], used = CHALLENGES.filter((c) => c.interview.some((i) => i.url === s.url));
  return `<div class="bank-row" data-bank-co="${esc(s.co)}"><div class="bank-co"><b>${esc(s.co)}</b><small>${esc(s.role)}</small></div><div class="bank-q"><ul style="margin:0;padding-left:18px">${s.rounds.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><a href="${esc(s.url)}" target="_blank" rel="noopener">Source: ${esc(s.via)} ↗</a></div><div class="bank-go">${used.map((c) => `<a href="lab-${c.id}.html">Practise: ${esc(c.title)} →</a>`).join('') || '<span class="muted small">Covered in the hub notes</span>'}</div></div>`;
}).join('');
const followAll = CHALLENGES.flatMap((c) => c.followups.map((f) => `<li>${esc(f)} <a href="lab-${c.id}.html">${esc(c.title)}</a></li>`)).join('');
const totalTests = CHALLENGES.reduce((a, c) => a + c.tests.length, 0);
const home = chrome('API Lab', 'lab') + `
<div class="lhome wrap" data-lab-home>
<section class="lhero">
  <div>
    <div class="eyebrow">Hands-on · PERN stack · runs in your browser</div>
    <h1>Write real APIs. <em>See them run.</em></h1>
    <p class="lede">${CHALLENGES.length} exercises from your first Express route to interview-grade machine-coding problems. You write <code>app.js</code>; the lab runs it against a real PostgreSQL database, lets you send requests like Postman, and checks your work with ${totalTests} automated tests.</p>
    <div class="cta"><a class="btn primary" href="lab-first-routes.html" data-lab-continue>Start with exercise 1</a><a class="btn ghost" href="lab-sandbox.html">Open the sandbox</a><a class="btn ghost" href="#bank">Interview question bank</a></div>
    <div class="lprog"><span><b data-lab-done>0</b> of ${CHALLENGES.length} exercises passed</span><div class="bar"><i data-lab-bar></i></div></div>
  </div>
  <div class="flow" aria-label="How a request flows in the lab">
    <div class="flow-row">
      <div class="flow-box react"><b>React</b><small>Your UI calls <code>fetch</code>. The lab's Request tab plays this part.</small></div>
      <div class="flow-box you"><b>Express</b><small><code>app.js</code>: routes, middleware, validation. You write this.</small></div>
      <div class="flow-box ex"><b>node-postgres</b><small><code>db.query(sql, params)</code> from <code>require('./db')</code></small></div>
      <div class="flow-box pg"><b>PostgreSQL</b><small>Real Postgres compiled to WebAssembly, seeded per exercise.</small></div>
    </div>
    <div class="flow-arrows"><span>HTTP request →</span><span>SQL + params →</span><span>rows →</span><span>← JSON response</span></div>
    <p class="flow-note">Everything runs locally in this tab. No install, no server, no account. The first visit downloads PostgreSQL once (about 16 MB).</p>
  </div>
</section>

<h2 class="h-sec">How it works</h2>
<div class="howgrid">
  <div><b>1 · Read the task</b><p>Every exercise has a brief, a Learn tab that teaches the idea, hints, and the interview it came from.</p></div>
  <div><b>2 · Write app.js</b><p>Express 5, <code>pg</code>, <code>bcryptjs</code>, <code>jsonwebtoken</code>, <code>crypto</code> and <code>cors</code> work as in Node. Code saves and syncs to your hub.</p></div>
  <div><b>3 · Send requests</b><p>Status, headers, pretty JSON, and the exact SQL each request ran. Copy any request as React <code>fetch</code>, axios or curl.</p></div>
  <div><b>4 · Pass the tests</b><p>Tests run on a fresh database: status codes, JSON shape, database state, concurrency races and timing.</p></div>
</div>

<h2 class="h-sec" id="exercises">Exercises</h2>
<p class="h-sub">Go in order the first time: each track builds on the one before. Exercises tagged with a company come from a public interview report; open the exercise's Interview tab for the source.</p>
<div class="filters" data-filters><span class="lab">Show</span><button type="button" class="on" data-f="all">All</button><button type="button" data-f="asked">Asked in interviews</button><button type="button" data-f="todo">Not passed yet</button>${companies.map((c) => `<button type="button" data-f="co:${esc(c)}">${esc(c)}</button>`).join('')}</div>
${TRACKS.map((t) => `<section class="track" id="${t[0]}" data-track-sec="${t[0]}"><div class="track-h"><h2>${esc(t[1])}</h2><span class="cnt" data-track-cnt="${t[0]}"></span><p>${esc(t[2])}</p></div><div class="ex-grid">${byTrack(t[0]).map(card).join('')}</div></section>`).join('')}

<h2 class="h-sec" id="bank">Interview question bank</h2>
<p class="h-sub">API and backend questions from public, candidate-written interview reports, each linked to its source and to the exercise that practises it. Company processes change, so treat these as patterns to prepare for rather than a guaranteed list.</p>
<div class="bank">${bankRows}</div>

<h2 class="h-sec">Follow-up questions to rehearse</h2>
<p class="h-sub">After you build something, interviewers push on it. ${CHALLENGES.reduce((a, c) => a + c.followups.length, 0)} follow-ups, one set per exercise.</p>
<details class="fq-wrap"><summary class="btn-s" style="display:inline-block">Show all follow-up questions</summary><ol class="fq" style="margin-top:14px">${followAll}</ol></details>

<p class="note-box">The lab imitates Node 22, Express 5 and node-postgres closely, but it is not Node: there is no file system, no <code>npm install</code> and no real network. Anything you build here runs unchanged with real Express and PostgreSQL. The sandbox's "Take it home" button gives you the files.</p>
</div>
${jsonScript('lab-index', CHALLENGES.map((c) => ({ id: c.id, t: c.title, tr: c.track, n: c.tests.length })))}
${FOOT_HUB}
<script>
(function(){
  var idx=JSON.parse(document.getElementById('lab-index').textContent);
  function st(){var S=window.Hub&&window.Hub.S;return (S&&S.p&&S.p.lab)||{}}
  var f='all';
  function paint(){
    var lab=st(),done=0;
    document.querySelectorAll('[data-ex]').forEach(function(a){var r=lab[a.getAttribute('data-ex')],el=a.querySelector('[data-st]');
      if(r&&r.ok){done++;el.textContent='Passed ✓';el.className='exc-st ok';a.classList.add('done')}else if(r){el.textContent=r.b+'/'+r.t;el.className='exc-st part';a.classList.remove('done')}else{el.textContent='';a.classList.remove('done')}
      var show=f==='all'||(f==='asked'&&a.getAttribute('data-asked')==='1')||(f==='todo'&&!(r&&r.ok))||(f.indexOf('co:')===0&&(','+a.getAttribute('data-cos')+',').indexOf(','+f.slice(3)+',')>=0);
      a.hidden=!show});
    document.querySelectorAll('[data-track-sec]').forEach(function(s){var t=s.getAttribute('data-track-sec'),all=idx.filter(function(x){return x.tr===t}),k=all.filter(function(x){return lab[x.id]&&lab[x.id].ok}).length;
      s.querySelector('[data-track-cnt]').textContent=k+'/'+all.length+' passed';s.hidden=!s.querySelector('[data-ex]:not([hidden])')});
    var d=document.querySelector('[data-lab-done]');if(d)d.textContent=done;
    var b=document.querySelector('[data-lab-bar]');if(b)b.style.width=Math.round(done/idx.length*100)+'%';
    var nx=idx.filter(function(x){return !(lab[x.id]&&lab[x.id].ok)})[0],c=document.querySelector('[data-lab-continue]');
    if(c){if(!nx){c.href='lab-sandbox.html';c.textContent='All passed: open the sandbox'}else if(done||lab[nx.id]){c.href='lab-'+nx.id+'.html';c.textContent='Continue: '+nx.t}}
  }
  document.querySelectorAll('[data-f]').forEach(function(b){b.addEventListener('click',function(){f=b.getAttribute('data-f');document.querySelectorAll('[data-f]').forEach(function(x){x.classList.toggle('on',x===b)});paint()})});
  paint(); if(window.Hub)window.Hub.onState(paint);
})();
</script>
</body></html>`;
W('lab.html', home);

/* ---------- 9. index for hub-data search + dashboard ---------- */
const LABIDX = { tracks: TRACKS.map((t) => [t[0], t[1]]), ex: CHALLENGES.map((c) => ({ id: c.id, t: c.title, tr: c.track, lv: c.level, n: c.tests.length, co: uniqCos(c) })) };
const extra = [{ href: 'lab.html', t: 'API Lab', sub: 'Write and run Express + PostgreSQL APIs in the browser' }, { href: 'lab-sandbox.html', t: 'API Lab sandbox', sub: 'Your own Express + PostgreSQL projects' }, { href: 'lab.html#bank', t: 'API interview question bank', sub: 'API Lab · questions from real interview reports' }]
  .concat(CHALLENGES.map((c) => ({ href: `lab-${c.id}.html`, t: c.title, sub: `API Lab exercise ${c.n} · ${TRACK[c.track][1]}${c.interview.length ? ' · asked at ' + uniqCos(c).join(', ') : ''}` })));
let hd = hubData.replace(/\n?;\(function\(\)\{\/\*LAB\*\/[\s\S]*$/, '');
hd += '\n;(function(){/*LAB*/var H=window.HUB;window.HUB_LAB=' + JSON.stringify(LABIDX) + ';if(H)H.extra=(H.extra||[]).concat(' + JSON.stringify(extra) + ');})();\n';
W('hub-data.js', hd);
console.log('lab pages:', CHALLENGES.length + 2, '· pg files:', PG_FILES.length, '· pg bytes', pgBytes, '· core', core.length);
