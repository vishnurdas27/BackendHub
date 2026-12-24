// Ports the original site's API Lab (prototype/site/lab*.html, lab-core.js,
// lab-runtime.js, lab.css) into the React app. Run by extract-content.js.
//
//   content/lab/home.json        the lab's home page (tracks, exercise cards,
//                                question bank), links rewritten
//   content/lab/<id>.json        one exercise: its workspace markup and its
//                                challenge (brief, starter, tests, solution)
//   content/lab/sandbox.json     the sandbox workspace markup
//   client/src/lab/labCore.js    lab-core.js as an ES module: mountLab(root, hub)
//                                returns a cleanup function, PostgreSQL comes
//                                from the @electric-sql/pglite package
//   client/src/lab/lab-runtime.js  the worker runtime, imported as text
//   client/src/lab/lab.css       lab.css, every rule scoped under .labx
//
// The edits to lab-core.js are exact text replacements: if the prototype
// changes so one no longer applies, this stops with an error instead of
// producing a broken lab.
const fs = require('fs');
const path = require('path');
const { parse } = require('node-html-parser');

const SCOPE = '.labx';
const KEYFRAMES = ['blink', 'pulse', 'busy', 'spin'];

// Rules the lab's markup takes from the old site's hub.css that the React
// app's global styles don't have.
const FROM_HUB_CSS = `
.cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
.h-sec{font-family:var(--f-display);font-weight:700;font-size:1.6rem;margin:46px 0 4px;letter-spacing:-.01em}
.h-sub{color:var(--muted);margin:0 0 18px;max-width:70ch}
.lvl{font-family:var(--f-mono);font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:5px;text-transform:uppercase;letter-spacing:.04em}
.lvl-basic{background:var(--good-bg);color:var(--good)}
.lvl-intermediate{background:var(--warn-bg);color:var(--warn)}
.lvl-advanced{background:var(--bad-bg);color:var(--bad)}
.note-box{background:var(--tint);border-radius:12px;padding:12px 16px;color:var(--ink-2);font-size:15px;margin-top:26px}
`;

function replaceOnce(text, from, to, what) {
  const hits = typeof from === 'string' ? text.split(from).length - 1 : (text.match(new RegExp(from.source, `${from.flags.replace('g', '')}g`)) || []).length;
  if (hits !== 1) throw new Error(`build-lab: expected one match for ${what}, found ${hits}`);
  return text.replace(from, to);
}

// ── CSS: prefix every selector with .labx ────────────────────────────────────

function splitSelectors(prelude) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of prelude) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function matchBrace(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') { depth -= 1; if (depth === 0) return i; }
  }
  throw new Error('build-lab: unbalanced braces in lab.css');
}

function renameKeyframes(body) {
  return body.replace(/(animation(?:-name)?\s*:\s*)([^;}]*)/g, (m, prop, value) =>
    prop + value.replace(new RegExp(`\\b(${KEYFRAMES.join('|')})\\b`, 'g'), 'lab-$1'));
}

function scopeCss(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim();
    const close = matchBrace(css, open);
    const body = css.slice(open + 1, close);
    if (/^@(media|supports)/.test(prelude)) out += `${prelude}{${scopeCss(body)}}\n`;
    else if (/^@keyframes/.test(prelude)) out += `${prelude.replace(/@keyframes\s+(\S+)/, (m, n) => `@keyframes ${KEYFRAMES.includes(n) ? `lab-${n}` : n}`)}{${body}}\n`;
    else if (prelude.startsWith('@')) out += `${prelude}{${body}}\n`;
    else {
      const selectors = splitSelectors(prelude).map((s) => (s.startsWith(':root') ? SCOPE + s.slice(5) : `${SCOPE} ${s}`));
      out += `${selectors.join(',')}{${renameKeyframes(body)}}\n`;
    }
    i = close + 1;
  }
  return out;
}

// ── lab-core.js as a module ──────────────────────────────────────────────────

function portCore(src) {
  let js = src;
  js = replaceOnce(js,
    /    var base = document\.baseURI;\n[\s\S]*?parsers: \{ 20: str, 1700: str \} \}\);\n    \}\)/,
    `    var str = function (v) { return v; };
    tick(PG_BYTES * 0.2);
    pgState.p = import('@electric-sql/pglite').then(function (m) {
      tick(PG_BYTES * 0.5);
      return m.PGlite.create({ parsers: { 20: str, 1700: str } });
    })`,
    'the PGlite download in bootPg');
  js = replaceOnce(js, /    if \(!runtimeTextP\) runtimeTextP = fetch\(new URL\('lab-runtime\.js'.*\n/,
    '    if (!runtimeTextP) runtimeTextP = Promise.resolve(RUNTIME);\n', 'the runtime fetch');
  js = replaceOnce(js,
    "(function () {\n  'use strict';\n  var root = document.querySelector('[data-lab]');\n  if (!root) return;\n",
    "export function mountLab(root, Hub) {\n  'use strict';\n  if (!root) return function () {};\n  var __cleanup = [];\n",
    'the start of the lab UI');
  js = replaceOnce(js, "      location.href = 'lab-sandbox.html';\n", "      Hub.navigate('/lab/sandbox');\n", 'the open-in-sandbox link');
  js = replaceOnce(js, /  var Hub = window\.Hub \|\| \(function \(\) \{\n[\s\S]*?\n  \}\)\(\);\n/, '', 'the stand-in Hub');
  js = replaceOnce(js,
    "  document.addEventListener('keydown', function (e) {\n    var mod = e.ctrlKey || e.metaKey;",
    "  var __onKey = function (e) {\n    var mod = e.ctrlKey || e.metaKey;",
    'the keyboard shortcuts');
  js = replaceOnce(js,
    "keys.send(); }\n  });\n",
    "keys.send(); }\n  };\n  document.addEventListener('keydown', __onKey);\n  __cleanup.push(function () { document.removeEventListener('keydown', __onKey); });\n",
    'the end of the keyboard shortcuts');
  js = replaceOnce(js, /\n\}\)\(\);\s*$/,
    `
  __cleanup.push(function () { try { saveCode(true); } catch (e) { /* nothing open */ } });
  __cleanup.push(function () { try { server.kill('unmount'); } catch (e) { /* already stopped */ } });
  return function () { __cleanup.forEach(function (f) { try { f(); } catch (e) { /* keep going */ } }); };
}
`, 'the end of the lab UI');
  return `/* eslint-disable */
// Generated by server/scripts/build-lab.js from prototype/site/lab-core.js.
// Don't edit: change the prototype or the script, then run
// \`npm run content:extract\` in server/.
import RUNTIME from './lab-runtime.js?raw';

${js}`;
}

// ── content ──────────────────────────────────────────────────────────────────

function buildLab({ site, out, client, route }) {
  const labDir = path.join(out, 'lab');
  fs.mkdirSync(labDir, { recursive: true });
  fs.mkdirSync(path.join(client, 'src', 'lab'), { recursive: true });

  const read = (f) => parse(fs.readFileSync(path.join(site, f), 'utf8'));
  const outer = (el) => {
    for (const a of el.querySelectorAll('[href]')) a.setAttribute('href', route(a.getAttribute('href')));
    return el.outerHTML;
  };

  const home = read('lab.html');
  const index = JSON.parse(home.querySelector('#lab-index').textContent);
  fs.writeFileSync(path.join(labDir, 'home.json'), JSON.stringify({ index, html: outer(home.querySelector('[data-lab-home]')) }));

  for (const { id } of index) {
    const page = read(`lab-${id}.html`);
    const challenge = JSON.parse(page.querySelector('#lab-ch').textContent);
    if (challenge.id !== id) throw new Error(`build-lab: lab-${id}.html holds exercise ${challenge.id}`);
    // The challenge rides along as the <script type="application/json"> the
    // lab reads by id, as it did on the old page.
    fs.writeFileSync(path.join(labDir, `${id}.json`), JSON.stringify({
      id, title: challenge.title, html: outer(page.querySelector('[data-lab]')) + page.querySelector('#lab-ch').outerHTML,
    }));
  }
  const sandbox = read('lab-sandbox.html');
  fs.writeFileSync(path.join(labDir, 'sandbox.json'), JSON.stringify({ html: outer(sandbox.querySelector('[data-lab]')) + sandbox.querySelector('#lab-tpl').outerHTML }));

  const src = (f) => fs.readFileSync(path.join(site, f), 'utf8');
  fs.writeFileSync(path.join(client, 'src', 'lab', 'labCore.js'), portCore(src('lab-core.js')));
  fs.writeFileSync(path.join(client, 'src', 'lab', 'lab-runtime.js'), `/* eslint-disable */\n${src('lab-runtime.js')}`);
  fs.writeFileSync(path.join(client, 'src', 'lab', 'lab.css'),
    `/* Generated by server/scripts/build-lab.js from prototype/site/lab.css, every rule scoped under ${SCOPE}. */\n${scopeCss(src('lab.css').replace(/\/\*[\s\S]*?\*\//g, '') + FROM_HUB_CSS)}`);
  return { exercises: index.length };
}

module.exports = { buildLab, scopeCss };
