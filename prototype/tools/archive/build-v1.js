// Builds the Backend Hub static site from the Backend-Engineers-Guide notes (v2).
const fs = require('fs');
const { Marked } = require('/home/claude/build/node_modules/marked');
const hljs = require('/home/claude/build/node_modules/highlight.js');

const SRC = '/home/claude/src/Backend-Engineers-Guide';
const HUB = '/home/claude/hub';
const OUT = HUB + '/out';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const readJSON = p => JSON.parse(fs.readFileSync(p, 'utf8'));

const SECTIONS = [
  { id: '01', dir: '01_api_design', name: 'API Design', color: '#2347C9', bg: '#E6ECFC', blurb: 'How services expose and exchange data: REST, GraphQL, gRPC, state and payloads.' },
  { id: '02', dir: '02_network_communications', name: 'Network Communications', color: '#0D7A8A', bg: '#E0F3F5', blurb: 'What happens on the wire: layers, TCP and UDP, HTTP, WebSockets, and how to measure it.' },
  { id: '03', dir: '03_server_technologies', name: 'Web Servers', color: '#6B4FD8', bg: '#EEEAFC', blurb: 'Nginx, Apache and Tomcat, static vs dynamic content, proxies and load balancers.' },
  { id: '04', dir: '04_databases', name: 'Databases', color: '#B46A00', bg: '#FBF0DC', blurb: 'Database types, transactions, indexes, isolation levels, warehousing and replication.' },
  { id: '05', dir: '05_caching', name: 'Caching', color: '#C2373B', bg: '#FBE6E6', blurb: 'Make reads fast: cache patterns, Redis, Memcached, CDNs, HTTP and in-process caches.' },
  { id: '06', dir: '06_data_processing', name: 'Data Processing', color: '#16865A', bg: '#E2F4EB', blurb: 'Queues and pub/sub, batch and stream processing, ETL pipelines and orchestration.' },
  { id: '07', dir: '07_data_formats', name: 'Data Formats', color: '#8A5A2B', bg: '#F5ECE2', blurb: 'How data is written down: JSON, XML, YAML and Protocol Buffers.' },
  { id: '08', dir: '08_security', name: 'Security', color: '#B0127A', bg: '#FBE4F2', blurb: 'Authentication, TLS, common vulnerabilities, secrets, containers and the supply chain.' },
  { id: '09', dir: '09_deployment', name: 'Deployment', color: '#3D6B1F', bg: '#EAF2E1', blurb: 'From a single VM to Docker, Kubernetes, CI/CD, rollout strategies and IaC.' },
  { id: '10', dir: '10_distributed_systems', name: 'Distributed Systems', color: '#1F4E79', bg: '#E3ECF5', blurb: 'Coordination, gossip, consistency, conflicting writes and the algorithms behind them.' },
];
const SCRIPT_DIR_SEC = { api_design: '01', network_communications: '02', server_technologies: '03', databases: '04', caching: '05', data_processing: '06', data_formats: '07', security: '08', deployment: '09', distributed_systems: '10' };
const LESSONS = { rest: 'rest-lesson.html', graphql: 'graphql-lesson.html', grpc: 'grpc-lesson.html' };
const FOCUS = ['rest', 'graphql', 'grpc'];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const strip = s => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
const slugify = s => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[`*_~]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';

// ---------- content ----------
const readme = fs.readFileSync(SRC + '/README.md', 'utf8');
const meta = {};
for (const m of readme.matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*\[[^\]]*\]\((notes\/[^)]+\.md)\)\s*\|/gm)) meta[m[3]] = { name: m[1], desc: m[2] };
const primers = {};
for (const f of fs.readdirSync(HUB + '/primers').filter(f => f.endsWith('.json'))) Object.assign(primers, readJSON(HUB + '/primers/' + f));
const focus = {}; for (const f of FOCUS) focus[f] = readJSON(`${HUB}/content/focus/${f}.json`);
const glossary = readJSON(HUB + '/content/glossary.json');
const paths = readJSON(HUB + '/content/paths.json');
const tests = { '01': readJSON(HUB + '/content/tests/01.json') };
const DIAG = {}; for (const f of fs.readdirSync(HUB + '/content/diagrams')) DIAG[f.replace('.svg', '')] = fs.readFileSync(HUB + '/content/diagrams/' + f, 'utf8');

// deterministic shuffle so the right answer isn't always in the same slot
function shuffled(seedStr, opts, a0) {
  let seed = [...seedStr].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const order = opts.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
  return { opts: order.map(k => opts[k]), a: order.indexOf(a0) };
}

// ---------- markdown ----------
const LANG_ALIAS = { proto: 'protobuf', js: 'javascript', sh: 'bash', shell: 'bash', yml: 'yaml', console: 'bash', ts: 'typescript', py: 'python', golang: 'go' };
let CTX = { slug: null, diagN: 0, sec: null };
function codeBlock(code, info) {
  const lang = (info || '').trim().split(/\s+/)[0].toLowerCase();
  if (lang === 'mermaid') {
    const s = CTX.sec || SECTIONS[0];
    const init = `%%{init: {"theme":"base","themeVariables":{"primaryColor":"${s.bg}","primaryBorderColor":"${s.color}","primaryTextColor":"#152033","lineColor":"#5A6678","secondaryColor":"#F5F7FB","tertiaryColor":"#FFFFFF","fontFamily":"Atkinson Hyperlegible, Segoe UI, sans-serif","fontSize":"14px"}}}%%\n`;
    return `<pre class="mermaid">${esc(/^\s*%%\{init/.test(code) ? code : init + code)}</pre>\n`;
  }
  if (!lang || lang === 'text' || lang === 'txt' || lang === 'plaintext' || lang === 'ascii') {
    const diag = /[┌┐└┘│─├┤┬┴┼╭╮╯╰▶►▼◀▲═║╔╗╚╝]|\+[-=]{3,}|-{2,}>|<-{2,}|={2,}>|\|\s*\n\s*v\s|\bv\s*\n/.test(code);
    if (diag && CTX.slug) {
      const key = `${CTX.slug}-${CTX.diagN++}`;
      if (DIAG[key]) return `<figure class="svgfig"><div class="diagram">${DIAG[key]}</div><details class="orig"><summary>Show the original ASCII diagram</summary><pre>${esc(code)}</pre></details></figure>\n`;
    }
    return `<div class="blk ${diag ? 'diagram' : 'plain'}"><div class="blk-h"><span>${diag ? 'Diagram' : 'Text'}</span><button class="copy" type="button">Copy</button></div><pre>${esc(code)}</pre></div>\n`;
  }
  const l = LANG_ALIAS[lang] || lang;
  let html;
  if (hljs.getLanguage(l)) { try { html = hljs.highlight(code, { language: l, ignoreIllegals: true }).value; } catch (e) { html = esc(code); } }
  else html = esc(code);
  return `<div class="blk code"><div class="blk-h"><span>${esc(lang)}</span><button class="copy" type="button">Copy</button></div><pre><code class="hljs">${html}</code></pre></div>\n`;
}
function renderMd(md, { dropTitle = true, shiftTo = 2 } = {}) {
  md = md.replace(/<!--[\s\S]*?-->/g, '');
  const lines = md.split('\n');
  let inFence = false; const heads = [];
  lines.forEach((ln, i) => { if (/^```/.test(ln)) inFence = !inFence; else if (!inFence) { const m = ln.match(/^(#{1,6})\s+(.*)$/); if (m) heads.push({ i, lvl: m[1].length, text: m[2].trim() }); } });
  let title = null;
  if (dropTitle && heads.length) { const top = Math.min(...heads.map(h => h.lvl)); const first = heads.find(h => h.lvl === top); if (first === heads[0]) { title = first.text; lines[first.i] = ''; heads.shift(); } }
  const top = heads.length ? Math.min(...heads.map(h => h.lvl)) : 2;
  const shift = shiftTo - top;
  md = lines.join('\n');
  const toc = []; const used = {};
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use({
    renderer: {
      code: (code, info) => codeBlock(code, info),
      heading(text, level, raw) {
        const lv = Math.max(2, Math.min(6, level + shift));
        let id = slugify(raw); if (used[id]) id += '-' + (++used[id]); else used[id] = 1;
        if (lv === 2) toc.push([raw.replace(/[`*_]/g, '').trim(), id]);
        return `<h${lv} id="${id}">${text}<a class="hd-anchor" href="#${id}" aria-label="Link to this section">#</a></h${lv}>\n`;
      },
      table(header, body) { return `<div class="tbl"><table><thead>${header}</thead><tbody>${body}</tbody></table></div>\n`; },
      link(href, t, text) { const ext = /^https?:/.test(href || ''); return `<a href="${esc(href || '')}"${t ? ` title="${esc(t)}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`; },
      image(href, t, text) { return `<span class="img-ext">[image: ${esc(text || 'figure')}]</span>`; },
    },
  });
  return { html: marked.parse(md), toc, title };
}

// ---------- topics ----------
const topics = [];
for (const sec of SECTIONS) {
  for (const f of fs.readdirSync(`${SRC}/notes/${sec.dir}`).filter(f => f.endsWith('.md')).sort()) {
    const rel = `notes/${sec.dir}/${f}`;
    const md = fs.readFileSync(`${SRC}/${rel}`, 'utf8').replace(/\r/g, '');
    const slug = f.replace(/\.md$/, '').replace(/^\d+_/, '').replace(/_/g, '-');
    CTX = { slug, diagN: 0, sec };
    const r = renderMd(md);
    CTX = { slug: null, diagN: 0, sec: null };
    const m = meta[rel] || {};
    topics.push({ sec, slug, name: m.name || r.title || slug, desc: m.desc || '', html: r.html, toc: r.toc, mins: Math.max(3, Math.round(md.split(/\s+/).length / 210)) });
  }
}
const T = Object.fromEntries(topics.map(t => [t.slug, t]));

// ---------- flashcards: quiz-derived for every topic + hand-written for focus topics ----------
const cards = {};
for (const t of topics) {
  const list = [];
  (focus[t.slug] ? focus[t.slug].cards : []).forEach(([f, b], i) => list.push([`${t.slug}:c${i}`, f, b]));
  (primers[t.slug] ? primers[t.slug].quiz : []).forEach(([q, opts, a, why], i) => list.push([`${t.slug}:q${i}`, q, `<b>${opts[a]}</b><br>${why}`]));
  cards[t.slug] = list;
}

// ---------- scripts & labs ----------
const outputs = fs.existsSync(HUB + '/outputs.json') ? readJSON(HUB + '/outputs.json') : {};
const scripts = [];
for (const d of fs.readdirSync(SRC + '/scripts').filter(d => fs.statSync(SRC + '/scripts/' + d).isDirectory()).sort()) {
  for (const f of fs.readdirSync(`${SRC}/scripts/${d}`).sort()) {
    const code = fs.readFileSync(`${SRC}/scripts/${d}/${f}`, 'utf8').replace(/\r/g, '');
    let doc = '';
    if (f.endsWith('.py')) { const m = code.match(/^(?:#![^\n]*\n)?(?:#[^\n]*\n)*\s*(?:"""|''')\s*([\s\S]*?)(?:"""|''')/); if (m) doc = m[1].trim().split('\n').filter(Boolean)[0] || ''; }
    if (!doc) { const m = code.split('\n').find(l => /^#\s*\S/.test(l) && !/^#!/.test(l) && !/-\*-/.test(l)); if (m) doc = m.replace(/^#\s*/, ''); }
    doc = doc.replace(/^[\w.-]+\s+[—–-]\s+/, '');
    scripts.push({ dir: d, file: f, id: 'x-' + slugify(d + '-' + f), sec: SCRIPT_DIR_SEC[d] || null, code, doc, lang: f.endsWith('.py') ? 'python' : 'bash', out: outputs[`${d}/${f}`] });
  }
}
const projReadme = fs.readFileSync(SRC + '/projects/README.md', 'utf8');
const labs = [];
for (const m of projReadme.matchAll(/^\|\s*\[`([^`]+)`\]\([^)]+\)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/gm)) {
  const dir = m[1]; const base = `${SRC}/projects/${dir}`;
  const rd = fs.readFileSync(base + '/README.md', 'utf8').replace(/\r/g, '');
  const title = (rd.match(/^#\s+(.+)$/m) || [, dir])[1];
  let extra = '';
  if (fs.existsSync(base + '/REFERENCE.md')) extra += '\n\n## Reference\n\n' + fs.readFileSync(base + '/REFERENCE.md', 'utf8').replace(/\r/g, '').replace(/^#\s+.*$/m, '');
  const runSh = fs.existsSync(base + '/run.sh') ? fs.readFileSync(base + '/run.sh', 'utf8').replace(/\r/g, '') : null;
  const usedScripts = [...new Set([...rd.matchAll(/scripts\/([a-z_]+)\/([a-z_]+\.(?:py|sh))/g)].map(x => x[1] + '/' + x[2]))];
  labs.push({ dir, id: 'lab-' + slugify(dir), title, focus: m[2], style: m[3], html: renderMd(rd + extra).html, runSh, usedScripts });
}

// ---------- shared chrome ----------
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=JetBrains+Mono:wght@400;600&display=swap">`;
const secVars = s => `--sc:${s.color};--sc-bg:${s.bg}`;
const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
function topbar(withMenu, active = '') {
  const nav = [['dashboard.html', 'Dashboard', 'dashboard'], ['review.html', 'Review', 'review'], ['interview.html', 'Interview', 'interview'], ['glossary.html', 'Glossary', 'glossary']];
  return `<header class="topbar"><div class="topbar-in wrap">
${withMenu ? '<button class="menu-btn" type="button" aria-label="Show all topics">Topics</button>' : ''}
<a class="brand" href="index.html"><span class="mark">BE</span><span class="txt">Backend Hub</span></a>
<nav class="tnav" aria-label="Study tools">${nav.map(([h, l, k]) => `<a href="${h}"${active === k ? ' aria-current="page"' : ''} class="${k === 'review' ? 'keep' : ''}">${l}${k === 'review' ? ' <span class="due" data-due hidden></span>' : ''}</a>`).join('')}</nav>
<div class="search">${SEARCH_ICON}<input id="hub-search" type="search" placeholder="Search ${topics.length} topics…  ( / )" aria-label="Search topics" autocomplete="off"><div class="results" hidden></div></div>
<span class="prog-chip" title="Your progress"><span class="mini"><i data-pct-bar></i></span><b data-pct>0</b>%<span class="sync" data-sync title="Progress is saved on this device">●</span></span>
</div></header>`;
}
const QUICK = [['index.html', 'Home'], ['dashboard.html', 'Dashboard'], ['review.html', 'Flashcard review'], ['interview.html', 'Interview prep'], ['test-01.html', 'Section test · API Design'], ['projects.html', 'Practice projects'], ['glossary.html', 'Glossary'], ['labs.html', 'Hands-on labs'], ['code.html', 'Code examples']];
function sidebar(cur) {
  let h = `<aside class="side" aria-label="All topics"><div class="quick">${QUICK.map(([a, l]) => `<a href="${a}">${l}</a>`).join('')}</div>`;
  for (const s of SECTIONS) {
    const ts = topics.filter(t => t.sec === s);
    h += `<details${cur && cur.sec === s ? ' open' : ''} style="${secVars(s)}"><summary><span class="num">${s.id}</span>${esc(s.name)}<span class="cnt" data-sec-count="${s.id}">0/${ts.length}</span></summary><ol>`;
    for (const t of ts) h += `<li><a href="${t.slug}.html" data-slug-link="${t.slug}"${cur && cur.slug === t.slug ? ' class="cur" aria-current="page"' : ''}><span class="tick"></span>${esc(t.name)}${LESSONS[t.slug] ? '<span class="lsn" title="Interactive lesson">★</span>' : ''}</a></li>`;
    h += `</ol></details>`;
  }
  return h + `</aside>`;
}
function doc(title, body, slug, page = '') {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>${FONTS}<link rel="stylesheet" href="hub.css"></head>
<body data-slug="${slug || ''}" data-page="${page}">
${body}
<script src="hub-data.js"></script><script src="hub.js"></script>
</body></html>`;
}
const crumb = (...parts) => `<nav class="crumb" aria-label="Breadcrumb"><a href="index.html">Home</a>${parts.map(p => `<span>/</span>${p}`).join('')}</nav>`;
const plainPage = (title, active, inner, page) => doc(`${title} · Backend Hub`, topbar(false, active) + `<div class="page wrap">${inner}</div>`, '', page);

function quizHTML(id, qs, title, sub) {
  let b = `<section class="quiz" id="quiz" data-quiz="${id}"><h2>${title}</h2><p class="sub">${sub} <span class="score" data-score>0 / ${qs.length}</span> <span data-best></span></p>`;
  qs.forEach(([q, opts0, a0, why, topic], qi) => {
    const { opts, a } = shuffled(id + qi, opts0, a0);
    b += `<div class="qq" data-a="${a}"${topic ? ` data-topic="${topic}"` : ''}><p class="qt">${qi + 1}. ${q}</p><div class="opts">${opts.map(o => `<button type="button">${o}</button>`).join('')}</div><div class="why" hidden>${why}${topic && T[topic] ? ` <a href="${topic}.html">Review ${esc(T[topic].name)} →</a>` : ''}</div></div>`;
  });
  return b + `</section>`;
}
function iqHTML(slug, list) {
  return list.map((x, i) => `<div class="iq" data-iq="${slug}:i${i}" data-topic="${slug}" data-level="${x.level}"><div class="iq-h"><span class="lvl lvl-${x.level.toLowerCase()}">${x.level}</span>${focus[slug] && T[slug] ? `<span class="iq-t">${esc(T[slug].name)}</span>` : ''}<label class="conf"><input type="checkbox" data-conf> I can answer this</label></div>
<p class="iq-q">${x.q}</p>
<textarea id="ans-${slug}-${i}" placeholder="Answer out loud or type it here first. Your answer is saved." rows="3" aria-label="Your answer"></textarea>
<div class="iq-b"><button type="button" class="btn-s" data-show>Show model answer</button><button type="button" class="btn-s ai" data-fb hidden>Get feedback from Claude</button></div>
<div class="model" hidden><div class="lab">Model answer</div>${x.a}</div><div class="fb" hidden></div></div>`).join('');
}
function projectHTML(p, full) {
  const t = T[p.id];
  let b = `<article class="proj" id="proj-${p.id}" data-proj="${p.id}" data-steps="${p.steps.length}" style="${secVars(t.sec)}"><div class="proj-h"><div><div class="lab">${esc(t.name)} · practice project</div><h3>${esc(p.title)}</h3><p class="stack">${esc(p.stack)}</p></div><div class="proj-p"><b data-proj-count>0</b>/${p.steps.length} steps<div class="st-bar"><i data-proj-bar></i></div></div></div><p>${p.goal}</p>`;
  if (full) {
    b += `<ol class="steps">${p.steps.map((s, i) => `<li><label><input type="checkbox" data-step="${p.id}:${i}"><span><b>${s.t}</b>${s.d}</span></label></li>`).join('')}</ol>`;
    b += `<div class="lab" style="margin-top:14px">Stretch goals</div><ul class="stretch">${p.stretch.map(s => `<li>${s}</li>`).join('')}</ul>`;
    b += `<p class="proj-links"><a href="${p.id}.html">Read the ${esc(t.name)} notes</a> · <a href="${LESSONS[p.id]}">Open the interactive lesson</a></p>`;
  } else b += `<a class="btn-s solid" href="projects.html#proj-${p.id}">Open the project checklist →</a>`;
  return b + `</article>`;
}

// ---------- topic pages ----------
topics.forEach((t, i) => {
  const s = t.sec, inSec = topics.filter(x => x.sec === s), pos = inSec.indexOf(t) + 1;
  const prev = topics[i - 1], next = topics[i + 1];
  const p = primers[t.slug], fx = focus[t.slug], pt = paths[t.slug] || { pre: [], rel: [] };
  const chip = sl => T[sl] ? `<a class="chip" href="${sl}.html" data-slug-link="${sl}"><span class="tick"></span>${esc(T[sl].name)}</a>` : '';
  let b = topbar(true) + `<div class="layout wrap" style="${secVars(s)}">` + sidebar(t) + `<main class="main" id="top">`;
  b += crumb(`<a href="index.html#sec-${s.id}" class="sec-pill">${s.id} · ${esc(s.name)}</a>`, `<span>Topic ${pos} of ${inSec.length}</span>`);
  b += `<h1 class="title">${esc(t.name)}</h1>`;
  if (t.desc) b += `<p class="desc">${esc(t.desc)}</p>`;
  b += `<div class="meta"><span><b>${t.mins}</b> min read</span><span><b>${t.toc.length}</b> sections</span><span><b>${cards[t.slug].length}</b> flashcards</span>${fx ? `<span><b>${fx.interview.length}</b> interview questions</span>` : ''}</div>`;
  if (pt.pre.length) b += `<div class="prereq"><span class="lab">Builds on</span><div class="chips">${pt.pre.map(chip).join('')}</div></div>`;
  if (LESSONS[t.slug]) b += `<div class="lesson-banner"><p><b>Interactive lesson available</b>Diagrams, a live playground and demos for this topic.</p><a href="${LESSONS[t.slug]}">Open the lesson</a></div>`;
  if (p) b += `<section class="primer" aria-label="Beginner primer"><div class="primer-h"><span>Start here · the 2-minute version</span></div><div class="primer-b"><div><p class="sum">${p.sum}</p>${p.analogy ? `<p class="ana"><b>Think of it like</b>${p.analogy}</p>` : ''}</div><div><div class="lab">Key takeaways</div><ul>${p.keys.map(k => `<li><span>${k}</span></li>`).join('')}</ul></div></div></section>`;
  const tocExtra = [];
  if (fx) tocExtra.push(['In the real world', 'real-world'], ['Interview questions', 'interview'], ['Practice project', 'project']);
  tocExtra.push(['Check yourself', 'quiz'], ['Flashcards & my notes', 'my-notes']);
  const fullToc = t.toc.concat(tocExtra);
  b += `<details class="toc-inline"><summary>On this page (${fullToc.length})</summary><ol>${fullToc.map(([n, id]) => `<li><a href="#${id}">${esc(n)}</a></li>`).join('')}</ol></details>`;
  b += `<p class="hl-tip">Tip: select any text in the notes to highlight it. Dotted words open a glossary definition.</p>`;
  b += `<article class="notes">${t.html}</article>`;
  if (fx) {
    b += `<section class="extra" id="real-world"><h2>In the real world</h2><div class="cases">${fx.cases.map(c => `<div class="case"><div class="lab">${esc(c.org)}</div><h3>${c.title}</h3><p>${c.body}</p><p class="takeaway"><b>Takeaway:</b> ${c.lesson}</p></div>`).join('')}</div></section>`;
    b += `<section class="extra" id="interview"><h2>Interview questions</h2><p class="sub">Try answering before revealing the model answer. Tick "I can answer this" once you're confident; your answers are saved. <a href="interview.html">All interview questions →</a></p>${iqHTML(t.slug, fx.interview)}</section>`;
    b += `<section class="extra" id="project"><h2>Practice project</h2>${projectHTML(fx.project, false)}</section>`;
  }
  if (p && p.quiz) b += quizHTML(t.slug, p.quiz.map(q => [...q, null]), 'Check yourself', 'Tap an answer to see the explanation.');
  b += `<section class="mynotes" id="my-notes" data-notes="${t.slug}">
<div class="deckbox"><div><div class="lab">Flashcards</div><p><b>${cards[t.slug].length} cards</b> for this topic. Add them to your deck and they'll come back for review on a spaced schedule (1, 3, 7, 16 days…).</p></div><div class="deck-b"><button type="button" class="btn-s solid" data-deck="${t.slug}">Add to my review deck</button><a class="btn-s" href="review.html?t=${t.slug}">Practise these now</a></div></div>
<div class="lab" style="margin-top:18px">My notes</div><label for="note-${t.slug}" class="visually-hidden">My notes for ${esc(t.name)}</label><textarea id="note-${t.slug}" class="note-ta" rows="5" placeholder="Write it in your own words: what clicked, what confused you, examples from your own projects…"></textarea><div class="note-meta" data-note-status>Saved automatically.</div>
<div class="lab" style="margin-top:14px">My highlights</div><ul class="hl-list" data-hl-list><li class="empty">Select text in the notes above and press <b>Highlight</b>.</li></ul></section>`;
  b += `<div class="finish"><p>Finished reading? Marking it also adds this topic's flashcards to your review deck.</p><button class="btn-done" type="button" data-done-btn aria-pressed="false">Mark as studied</button></div>`;
  b += `<nav class="pager" aria-label="Previous and next topic">${prev ? `<a href="${prev.slug}.html"><div class="dir">← Previous</div><div class="nm">${esc(prev.name)}</div></a>` : '<span></span>'}${next ? `<a class="next" href="${next.slug}.html"><div class="dir">Next →</div><div class="nm">${esc(next.name)}</div></a>` : `<a class="next" href="labs.html"><div class="dir">Next →</div><div class="nm">Hands-on labs</div></a>`}</nav>`;
  if (pt.rel.length) b += `<div class="prereq" style="margin-top:22px"><span class="lab">Related topics</span><div class="chips">${pt.rel.map(chip).join('')}</div></div>`;
  const secScripts = scripts.filter(x => x.sec === s.id);
  if (secScripts.length) b += `<p class="related">Runnable code for this section: <a href="code.html#sec-${s.id}">${secScripts.length} ${s.name} examples</a>.${tests[s.id] ? ` Ready to test yourself? <a href="test-${s.id}.html">Take the ${s.name} section test</a>.` : ''}</p>`;
  b += `<p class="credit">Notes from <a href="https://github.com/djeada/Backend-Engineers-Guide" target="_blank" rel="noopener">Backend Engineer's Guide</a> by Adam Djellouli (MIT). Primer, quiz, flashcards${fx ? ', interview questions, case studies and project' : ''} added for study.</p>`;
  b += `</main><nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${fullToc.map(([n, id]) => `<li><a href="#${id}">${esc(n)}</a></li>`).join('')}</ol></nav></div>`;
  b += `<button type="button" class="hl-btn" hidden>Highlight</button><div class="gl-pop" role="dialog" aria-label="Definition" hidden></div>`;
  fs.writeFileSync(`${OUT}/${t.slug}.html`, doc(`${t.name} · Backend Hub`, b, t.slug, 'topic'));
});

// ---------- review (flashcards) ----------
fs.writeFileSync(`${OUT}/review.html`, plainPage('Flashcard review', 'review', crumb('<span>Flashcard review</span>') + `
<h1>Flashcard review</h1>
<p class="desc">Spaced repetition: cards you know come back less often, cards you miss come back soon. A few minutes a day beats a long session once a week.</p>
<div class="rv-stats" data-rv-stats></div>
<div class="rv" data-review>
  <div class="rv-card" data-card hidden>
    <div class="rv-top"><a class="chip" data-card-topic href="#"></a><span class="rv-count" data-card-count></span></div>
    <div class="rv-front" data-front></div>
    <div class="rv-back" data-back hidden></div>
    <div class="rv-actions"><button type="button" class="btn-s solid" data-flip>Show answer <kbd>Space</kbd></button>
      <div class="grades" data-grades hidden><button type="button" data-g="0" class="g0">Again <kbd>1</kbd><small>10 min</small></button><button type="button" data-g="1" class="g1">Hard <kbd>2</kbd><small data-iv="1"></small></button><button type="button" data-g="2" class="g2">Good <kbd>3</kbd><small data-iv="2"></small></button><button type="button" data-g="3" class="g3">Easy <kbd>4</kbd><small data-iv="3"></small></button></div>
    </div>
  </div>
  <div class="rv-empty" data-empty hidden></div>
</div>
<h2 class="grp-h">Your deck</h2>
<p class="desc" style="font-size:1rem">Topics in your deck feed the daily review. Marking a topic as studied adds it automatically. Practising a topic doesn't change its schedule.</p>
<div class="deck-list" data-deck-list></div>`, 'review'));

// ---------- interview ----------
{
  let inner = crumb('<span>Interview prep</span>') + `<h1>Interview prep</h1><p class="desc">Real interview-style questions with model answers. Answer first (out loud is best), reveal the model answer, then ask Claude for feedback on what you wrote.</p>
<div class="iv-bar"><div class="tabs" role="tablist" data-iv-filter>${['All', ...FOCUS.map(f => T[f].name)].map((n, i) => `<button type="button" role="tab" data-f="${i ? FOCUS[i - 1] : 'all'}" aria-selected="${i === 0}">${esc(n)}</button>`).join('')}</div><div class="tabs" data-iv-level>${['Any level', 'Basic', 'Intermediate', 'Advanced'].map((n, i) => `<button type="button" data-l="${i ? n : 'all'}" aria-selected="${i === 0}">${n}</button>`).join('')}</div></div>
<p class="iv-prog">Confident: <b data-conf-count>0</b> of ${FOCUS.reduce((a, f) => a + focus[f].interview.length, 0)} questions.</p>`;
  for (const f of FOCUS) inner += `<h2 class="grp-h" data-iv-group="${f}" style="${secVars(T[f].sec)}">${esc(T[f].name)}</h2>` + iqHTML(f, focus[f].interview);
  inner += `<p class="note-box">More topics get interview questions as they're upgraded. REST, GraphQL and gRPC are first.</p>`;
  fs.writeFileSync(`${OUT}/interview.html`, plainPage('Interview prep', 'interview', inner, 'interview'));
}

// ---------- glossary ----------
{
  const sorted = glossary.slice().sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
  const letters = [...new Set(sorted.map(g => g[0][0].toUpperCase()))];
  let inner = crumb('<span>Glossary</span>') + `<h1>Glossary</h1><p class="desc">${glossary.length} backend terms in one line each. In the notes, dotted-underlined words open these definitions.</p>
<label for="gl-filter" class="visually-hidden">Filter terms</label><input id="gl-filter" class="gl-filter" type="search" placeholder="Filter terms… e.g. idempotent, cache, quorum" autocomplete="off">
<nav class="az">${letters.map(l => `<a href="#gl-${l}">${l}</a>`).join('')}</nav>`;
  for (const l of letters) {
    inner += `<h2 class="grp-h" id="gl-${l}">${l}</h2><dl class="gl-list">`;
    for (const [term, def, sl] of sorted.filter(g => g[0][0].toUpperCase() === l)) inner += `<div class="gl-item" id="g-${slugify(term)}" data-term="${esc(term.toLowerCase())} ${esc(def.toLowerCase())}"><dt>${esc(term)}</dt><dd>${esc(def)}${T[sl] ? ` <a href="${sl}.html">${esc(T[sl].name)} →</a>` : ''}</dd></div>`;
    inner += `</dl>`;
  }
  fs.writeFileSync(`${OUT}/glossary.html`, plainPage('Glossary', 'glossary', inner, 'glossary'));
}

// ---------- section test ----------
for (const [sid, tst] of Object.entries(tests)) {
  const s = SECTIONS.find(x => x.id === sid);
  let inner = crumb(`<a href="index.html#sec-${sid}">${esc(s.name)}</a>`, '<span>Section test</span>') + `<div style="${secVars(s)}"><h1>${esc(tst.title)}</h1><p class="desc">${tst.intro}</p>`;
  inner += quizHTML('test-' + sid, tst.q, 'Questions', 'Answer all 15, then see your breakdown.');
  inner += `<div class="test-result" data-test-result="${sid}" hidden></div><div class="finish"><p>Want a fresh attempt? Reset the answers and try again.</p><button type="button" class="btn-done" data-retake>Retake test</button></div></div>`;
  fs.writeFileSync(`${OUT}/test-${sid}.html`, plainPage(tst.title, '', inner, 'test'));
}

// ---------- projects ----------
fs.writeFileSync(`${OUT}/projects.html`, plainPage('Practice projects', '', crumb('<span>Practice projects</span>') + `<h1>Practice projects</h1><p class="desc">Build it yourself with Node.js, Express and PostgreSQL. Tick steps as you finish them; progress is saved.</p>` + FOCUS.map(f => projectHTML(focus[f].project, true)).join('') + `<p class="note-box">More projects arrive as other topics are upgraded.</p>`, 'projects'));

// ---------- dashboard ----------
fs.writeFileSync(`${OUT}/dashboard.html`, plainPage('Dashboard', 'dashboard', crumb('<span>Dashboard</span>') + `<h1>Your dashboard</h1><p class="desc">Where you are, what's due, and what deserves another look.</p>
<div class="tiles" data-tiles></div>
<h2 class="grp-h">Activity · last 16 weeks</h2><div class="heat-wrap"><div class="heat" data-heat role="img" aria-label="Daily study activity"></div><div class="heat-legend"><span>Less</span><i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i><span>More</span></div></div>
<div class="dash-grid">
<section><h2 class="grp-h">Progress by section</h2><div class="sec-table" data-sec-table></div></section>
<section><h2 class="grp-h">Needs another look</h2><div data-weak></div><h2 class="grp-h">Interview readiness</h2><div data-ivr></div><h2 class="grp-h">Projects</h2><div data-projs></div></section>
</div>`, 'dashboard'));

// ---------- code examples ----------
{
  let inner = crumb('<span>Code examples</span>') + `<h1>Code examples</h1><p class="desc">${scripts.length} small, runnable Python and Bash programs that show the ideas from the notes in action. Most use only the standard library. Output shown is from a real run.</p>`;
  for (const s of SECTIONS) {
    const ss = scripts.filter(x => x.sec === s.id); if (!ss.length) continue;
    inner += `<h2 class="grp-h" id="sec-${s.id}" style="${secVars(s)}"><span class="num">${s.id}</span>${esc(s.name)}</h2>`;
    for (const x of ss) {
      inner += `<details class="item" id="${x.id}" style="${secVars(s)}"><summary><span class="it-t">${esc(x.file)}</span>${x.doc ? `<span class="it-d">${esc(x.doc)}</span>` : ''}<span class="it-x">Show code</span></summary><div class="item-b">`;
      inner += `<p style="font-size:14px;color:var(--muted);margin:12px 0 0">Run it: <code>${x.lang === 'python' ? 'python3' : 'bash'} scripts/${x.dir}/${x.file}</code></p>` + codeBlock(x.code, x.lang);
      if (x.out) inner += `<div class="lab" style="margin-top:14px">Output from a real run</div><div class="blk plain"><div class="blk-h"><span>Output</span><button class="copy" type="button">Copy</button></div><pre>${esc(x.out)}</pre></div>`;
      inner += `</div></details>`;
    }
  }
  fs.writeFileSync(`${OUT}/code.html`, plainPage('Code examples', '', inner, 'code'));
}

// ---------- labs ----------
{
  let inner = crumb('<span>Hands-on labs</span>') + `<h1>Hands-on labs</h1><p class="desc">${labs.length} guided mini-projects. Each one strings several code examples into a walkthrough you run on your own machine with Python 3 and Bash (the Grafana lab also uses Docker).</p>`;
  inner += `<div class="blk code"><div class="blk-h"><span>bash · run any lab</span><button class="copy" type="button">Copy</button></div><pre><code class="hljs">git clone https://github.com/djeada/Backend-Engineers-Guide.git
cd Backend-Engineers-Guide/projects/&lt;lab_name&gt;
./run.sh</code></pre></div>`;
  for (const l of labs) {
    inner += `<details class="item" id="${l.id}"><summary><span class="it-t prose">${esc(l.title)}</span><span class="it-d">${esc(l.focus)} · ${esc(l.style)}</span><span class="it-x">Open lab</span></summary><div class="item-b">`;
    if (l.usedScripts.length) inner += `<p style="font-size:14.5px;margin:12px 0 0"><b>Uses:</b> ${l.usedScripts.map(u => { const sc = scripts.find(x => `${x.dir}/${x.file}` === u); return sc ? `<a href="code.html#${sc.id}"><code>${esc(sc.file)}</code></a>` : `<code>${esc(u)}</code>`; }).join(' ')}</p>`;
    inner += `<div class="notes">${l.html}</div>`;
    if (l.runSh) inner += `<div class="lab" style="margin-top:14px">run.sh</div>` + codeBlock(l.runSh, 'bash');
    inner += `</div></details>`;
  }
  fs.writeFileSync(`${OUT}/labs.html`, plainPage('Hands-on labs', '', inner, 'labs'));
}

// ---------- interactive lessons ----------
for (const [slug, file] of Object.entries(LESSONS)) {
  let src = fs.readFileSync(`${HUB}/lessons/${file}`, 'utf8');
  const t = T[slug];
  const bar = `<div style="position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid #DCE2EC;font:600 14px 'Atkinson Hyperlegible',system-ui,sans-serif;padding:10px max(16px, env(safe-area-inset-left, 0px));display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin:0 calc(-1 * max(16px, env(safe-area-inset-left, 0px)))"><a href="index.html" style="color:#152033;text-decoration:none;font-weight:800">← Backend Hub</a><span style="color:#5A6678">Interactive lesson</span><a href="${slug}.html" style="margin-left:auto;color:#2347C9">Full ${esc(t.name)} notes, interview questions &amp; project</a></div>`;
  src = src.replace(/<meta name="claude:viewport-fit-sides"[^>]*>/, '');
  fs.writeFileSync(`${OUT}/${file}`, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>body{margin:0}</style></head><body>\n${bar}\n${src}\n</body></html>`);
}

// ---------- data for the runtime ----------
const data = {
  sections: SECTIONS.map(s => ({ id: s.id, name: s.name, color: s.color, bg: s.bg })),
  topics: topics.map(t => ({ s: t.slug, t: t.name, d: t.desc, sec: t.sec.id, secName: t.sec.name, h: t.toc, nq: primers[t.slug] ? primers[t.slug].quiz.length : 0 })),
  cards,
  glossary,
  focus: FOCUS.map(f => ({ s: f, n: focus[f].interview.length, proj: focus[f].project.title, steps: focus[f].project.steps.length })),
  tests: Object.fromEntries(Object.entries(tests).map(([k, v]) => [k, { n: v.q.length, title: v.title }])),
  extra: [
    { href: 'dashboard.html', t: 'Dashboard', sub: 'Progress, streak and weak spots' },
    { href: 'review.html', t: 'Flashcard review', sub: 'Spaced-repetition review of your deck' },
    { href: 'interview.html', t: 'Interview prep', sub: 'REST, GraphQL and gRPC interview questions' },
    { href: 'glossary.html', t: 'Glossary', sub: glossary.length + ' terms' },
    { href: 'projects.html', t: 'Practice projects', sub: 'Node.js + Express + PostgreSQL builds' },
    { href: 'test-01.html', t: 'API Design section test', sub: '15 mixed questions' },
    ...Object.entries(LESSONS).map(([s, f]) => ({ href: f, t: T[s].name + ' interactive lesson', sub: 'Playground · diagrams · quiz' })),
    { href: 'labs.html', t: 'Hands-on labs', sub: labs.length + ' guided mini-projects' },
    { href: 'code.html', t: 'Code examples', sub: scripts.length + ' runnable scripts' },
    ...glossary.map(([term, def]) => ({ href: 'glossary.html#g-' + slugify(term), t: term, sub: 'Glossary · ' + def })),
    ...labs.map(l => ({ href: 'labs.html#' + l.id, t: l.title, sub: 'Lab · ' + l.focus })),
    ...scripts.map(x => ({ href: 'code.html#' + x.id, t: x.file, sub: 'Code example · ' + (x.doc || x.dir) })),
  ],
};
fs.writeFileSync(`${OUT}/hub-data.js`, 'window.HUB=' + JSON.stringify(data) + ';');
fs.copyFileSync(HUB + '/hub.css', OUT + '/hub.css');
fs.copyFileSync(HUB + '/hub.js', OUT + '/hub.js');

// ---------- home (the artifact's main page: no doctype/head/body of its own) ----------
{
  const totalMins = topics.reduce((a, t) => a + t.mins, 0);
  const nCards = Object.values(cards).reduce((a, c) => a + c.length, 0);
  let b = `<title>Backend Hub</title>
<meta name="claude:viewport-fit-sides" content="cover">
${FONTS}<link rel="stylesheet" href="hub.css">
` + topbar(false) + `<div class="home wrap">
<section class="hero">
  <div>
    <div class="eyebrow">Your backend engineering learning hub</div>
    <h1>Learn the backend, <em>one topic at a time.</em></h1>
    <p class="lede">${topics.length} topics in 10 sections, from how APIs talk to how distributed systems agree. Every topic opens with a plain-English primer, keeps the full notes, and ends with a quiz and flashcards.</p>
    <div class="cta"><a class="btn primary" href="api-communication-protocols.html" data-continue>Start with API protocols</a><a class="btn ghost" href="#path">See the learning path</a></div>
  </div>
  <div class="stats">
    <div><b>${topics.length}</b><span>topics</span></div>
    <div><b>${Math.round(totalMins / 60)}h</b><span>of reading</span></div>
    <div><b>${nCards}</b><span>flashcards</span></div>
    <div><b>${labs.length}</b><span>hands-on labs</span></div>
    <div class="overall"><span><b data-done-count style="display:inline;font-size:1rem">0</b> of ${topics.length} studied · <b data-pct style="display:inline;font-size:1rem">0</b>%</span><div class="bar"><i data-pct-bar></i></div></div>
  </div>
</section>

<section class="today" aria-label="Today">
  <a class="today-c" href="review.html"><span class="lab">Due for review</span><b data-due-big>0</b><span>flashcards</span></a>
  <a class="today-c" href="dashboard.html"><span class="lab">Study streak</span><b data-streak>0</b><span>days in a row</span></a>
  <a class="today-c" href="interview.html"><span class="lab">Interview ready</span><b><span data-conf-count>0</span><small>/${FOCUS.reduce((a, f) => a + focus[f].interview.length, 0)}</small></b><span>questions you can answer</span></a>
  <div class="today-c sync-c"><span class="lab">Your progress</span><b data-sync-big>This device</b><span data-sync-note>Saved in this browser.</span></div>
</section>

<h2 class="h-sec">Study tools</h2>
<div class="tools">
  <a class="tool" href="dashboard.html"><b>Dashboard</b><p>Progress by section, quiz scores, activity heatmap and weak spots.</p></a>
  <a class="tool" href="review.html"><b>Flashcard review</b><p>${nCards} cards with spaced repetition. Cards you miss come back sooner.</p></a>
  <a class="tool" href="interview.html"><b>Interview prep</b><p>REST, GraphQL and gRPC questions with model answers and feedback from Claude.</p></a>
  <a class="tool" href="test-01.html"><b>Section test</b><p>15 mixed questions across API Design. Find the gaps between topics.</p></a>
  <a class="tool" href="projects.html"><b>Practice projects</b><p>Build REST, GraphQL and gRPC services in Node, Express and PostgreSQL.</p></a>
  <a class="tool" href="glossary.html"><b>Glossary</b><p>${glossary.length} terms in one line each, linked from the notes.</p></a>
</div>

<h2 class="h-sec">Interactive lessons</h2>
<p class="h-sub">Hands-on versions of key topics, with playgrounds, animated diagrams and demos you can click.</p>
<div class="lessons">
  <a class="lesson" href="rest-lesson.html"><span class="k">API Design · Lesson</span><b>REST APIs</b><p>Send requests to a live blog API, explore status codes, and feel a rate limiter.</p><span class="go">Open lesson →</span><svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="6"><path d="M10 35h60l-14-14M90 65H30l14 14"/></svg></a>
  <a class="lesson" href="graphql-lesson.html"><span class="k">API Design · Lesson</span><b>GraphQL</b><p>Build queries by ticking fields, watch resolvers run, and see the N+1 problem shrink.</p><span class="go">Open lesson →</span><svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="6"><path d="M50 8 88 30v40L50 92 12 70V30z"/><circle cx="50" cy="50" r="10"/></svg></a>
  <a class="lesson" href="grpc-lesson.html"><span class="k">API Design · Lesson</span><b>gRPC</b><p>Encode real protobuf bytes, run the four call types, and break a chain of deadlines.</p><span class="go">Open lesson →</span><svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="6"><rect x="10" y="30" width="30" height="40" rx="4"/><rect x="60" y="30" width="30" height="40" rx="4"/><path d="M40 42h20M60 58H40"/></svg></a>
</div>

<h2 class="h-sec" id="path">The learning path</h2>
<p class="h-sub">Ten sections, in the order that builds understanding fastest. Each dot fills in as you mark topics studied. ★ marks topics with an interactive lesson.</p>
<div class="path">`;
  for (const s of SECTIONS) {
    const ts = topics.filter(t => t.sec === s), mins = ts.reduce((a, t) => a + t.mins, 0);
    b += `<div class="station" id="sec-${s.id}" style="${secVars(s)}"><div class="no" data-sec-no="${s.id}">${s.id}</div><div class="st-card"><div class="st-top"><h3>${esc(s.name)}</h3><span class="st-meta">${ts.length} topics · ~${(mins / 60).toFixed(1)} h · <b data-sec-count="${s.id}">0/${ts.length}</b> done</span></div><p>${esc(s.blurb)}</p><div class="st-bar"><i data-sec-bar="${s.id}"></i></div><div class="chips">`;
    for (const t of ts) b += `<a class="chip${LESSONS[t.slug] ? ' star' : ''}" href="${t.slug}.html" data-slug-link="${t.slug}" title="${esc(t.desc)}"><span class="tick"></span>${esc(t.name)}${LESSONS[t.slug] ? ' ★' : ''}</a>`;
    b += `</div>${tests[s.id] ? `<a class="st-test" href="test-${s.id}.html">Take the section test →</a> <span class="st-best" data-test-best="${s.id}"></span>` : ''}</div></div>`;
  }
  b += `</div>
<h2 class="h-sec">More practice</h2>
<div class="extras">
  <a class="extra" href="labs.html"><b>Hands-on labs</b><p>${labs.length} guided mini-projects: API reliability, caching, messaging, security, coordination and a Grafana alerting setup.</p></a>
  <a class="extra" href="code.html"><b>Code examples</b><p>${scripts.length} runnable scripts with their real output: LRU caches, circuit breakers, JWTs, vector clocks, consistent hashing and more.</p></a>
</div>
<p class="credit">Notes from <a href="https://github.com/djeada/Backend-Engineers-Guide" target="_blank" rel="noopener">Backend Engineer's Guide</a> by Adam Djellouli, MIT License. Primers, quizzes, flashcards, interview questions, projects, interactive lessons and this hub were added for study.</p>
</div>
<script src="hub-data.js"></script><script src="hub.js"></script>`;
  fs.writeFileSync(`${OUT}/index.html`, b);
}

console.log('topics', topics.length, 'cards', Object.values(cards).reduce((a, c) => a + c.length, 0), 'glossary', glossary.length, 'files', fs.readdirSync(OUT).length);
for (const sl of Object.keys(paths)) if (!T[sl]) console.log('paths: unknown', sl);
for (const [sl, p] of Object.entries(paths)) for (const x of [...p.pre, ...p.rel]) if (!T[x]) console.log('paths: bad ref', sl, x);
for (const g of glossary) if (!T[g[2]]) console.log('glossary: bad ref', g[0], g[2]);
