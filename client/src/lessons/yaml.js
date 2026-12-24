// YAML Lab: a small YAML parser (block maps and lists, flow lists and maps,
// quoting, block scalars, anchors, aliases, merge keys, 1.1 vs 1.2 typing).
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  function parseYaml(src, v11) {
    const anchors = {};
    const fail = (msg, ln) => { throw new Error(`line ${ln + 1}: ${msg}`); };
    const strip = (s) => {
      let q = null;
      for (let k = 0; k < s.length; k++) {
        const c = s[k];
        if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c;
        else if (c === '#' && (k === 0 || /\s/.test(s[k - 1]))) return s.slice(0, k);
      }
      return s;
    };
    const lines = src.replace(/\r/g, '').split('\n').map((s, ln) => {
      const t = strip(s).replace(/\s+$/, '');
      return { ln, raw: s, ind: t.match(/^ */)[0].length, text: t.trim(), tab: /^ *\t/.test(s) && t.trim() !== '' };
    });
    let i = 0;
    const next = () => {
      while (i < lines.length && !lines[i].text) i++;
      const L = lines[i];
      if (L && L.tab) fail('tabs are not allowed for indentation; use spaces', L.ln);
      return L;
    };
    const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
    const resolve = (s) => {
      if (/^(~|null|Null|NULL)?$/.test(s)) return null;
      if (/^(true|True|TRUE)$/.test(s)) return true;
      if (/^(false|False|FALSE)$/.test(s)) return false;
      if (v11 && /^(y|Y|yes|Yes|YES|on|On|ON)$/.test(s)) return true;
      if (v11 && /^(n|N|no|No|NO|off|Off|OFF)$/.test(s)) return false;
      if (v11 && /^[-+]?0[0-7]+$/.test(s)) return parseInt(s, 8);
      if (v11 && /^[-+]?[1-9][0-9_]*(:[0-5]?[0-9])+$/.test(s)) {
        const sign = s.startsWith('-') ? -1 : 1;
        return sign * s.replace(/^[-+]/, '').split(':').reduce((a, p) => a * 60 + Number(p), 0);
      }
      if (!v11 && /^0o[0-7]+$/.test(s)) return parseInt(s.slice(2), 8);
      if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
      if (/^[-+]?\d+$/.test(s)) return Number(s);
      if (/^[-+]?(\.\d+|\d+\.\d*|\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
      if (/^[-+]?\.(inf|Inf|INF)$/.test(s)) return s.startsWith('-') ? '-Infinity' : 'Infinity';
      return s;
    };
    const splitTop = (s) => {
      const out = [];
      let depth = 0;
      let q = null;
      let cur = '';
      for (const c of s) {
        if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c;
        else if (c === '[' || c === '{') depth++;
        else if (c === ']' || c === '}') depth--;
        else if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; continue; }
        cur += c;
      }
      if (cur.trim()) out.push(cur.trim());
      return out;
    };
    const KEY = /^("[^"]*"|'[^']*'|[^\s"'[{&*!|>-][^#]*?|-[^\s][^#]*?):(\s+|$)/;
    const unquote = (k) => (/^"/.test(k) ? JSON.parse(k) : /^'/.test(k) ? k.slice(1, -1).replace(/''/g, "'") : k);
    const inline = (s, ln) => {
      let m = /^&(\S+)\s*(.*)$/.exec(s);
      if (m) { const v = inline(m[2], ln); anchors[m[1]] = v; return v; }
      m = /^\*(\S+)$/.exec(s);
      if (m) { if (!(m[1] in anchors)) fail(`unknown alias *${m[1]}`, ln); return clone(anchors[m[1]]); }
      if (s.startsWith('[')) { if (!s.endsWith(']')) fail('unclosed [', ln); return splitTop(s.slice(1, -1)).map((x) => inline(x, ln)); }
      if (s.startsWith('{')) {
        if (!s.endsWith('}')) fail('unclosed {', ln);
        const o = {};
        splitTop(s.slice(1, -1)).forEach((pair) => {
          const k = KEY.exec(pair);
          if (!k) fail(`expected "key: value" in {…}, got "${pair}"`, ln);
          o[unquote(k[1].trim())] = inline(pair.slice(k[0].length).trim(), ln);
        });
        return o;
      }
      if (s.startsWith('"')) { try { return JSON.parse(s); } catch { fail('bad double-quoted string', ln); } }
      if (s.startsWith("'")) { if (!/'$/.test(s) || s.length < 2) fail('unclosed quote', ln); return s.slice(1, -1).replace(/''/g, "'"); }
      return resolve(s);
    };
    const blockScalar = (style, ind) => {
      const out = [];
      while (i < lines.length && (lines[i].raw.trim() === '' || lines[i].raw.match(/^ */)[0].length > ind)) out.push(lines[i++].raw);
      while (out.length && !out[out.length - 1].trim()) out.pop();
      const cut = Math.min(...out.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
      const body = out.map((l) => l.slice(cut));
      return style.startsWith('|') ? `${body.join('\n')}\n` : `${body.join(' ').replace(/ {2,}/g, ' ').trim()}\n`;
    };
    const valueAfter = (rest, ind, L) => {
      let anchor = null;
      const a = /^&(\S+)\s*(.*)$/.exec(rest);
      if (a) { anchor = a[1]; rest = a[2]; }
      let v;
      if (rest === '') {
        const N = next();
        if (N && N.ind > ind) v = block(N.ind);
        else if (N && N.ind === ind && (N.text === '-' || N.text.startsWith('- '))) v = seq(ind);
        else v = null;
      } else if (/^[|>][-+]?$/.test(rest)) v = blockScalar(rest, ind);
      else v = inline(rest, L.ln);
      if (anchor) anchors[anchor] = v;
      return v;
    };
    const map = (ind) => {
      const obj = {};
      const merges = [];
      for (;;) {
        const L = next();
        if (!L || L.ind < ind) break;
        if (L.ind > ind) fail('unexpected indentation', L.ln);
        if (L.text === '-' || L.text.startsWith('- ')) {
          if (Object.keys(obj).length || merges.length) break;
          fail('a list item where "key: value" was expected', L.ln);
        }
        const m = KEY.exec(L.text);
        if (!m) fail(`expected "key: value", got "${L.text}"${/^[^\s:]+:[^\s]/.test(L.text) ? ' (a colon needs a space after it)' : ''}`, L.ln);
        const key = unquote(m[1].trim());
        i++;
        const v = valueAfter(L.text.slice(m[0].length).trim(), ind, L);
        if (key === '<<') (Array.isArray(v) ? v : [v]).forEach((x) => merges.push(x));
        else obj[key] = v;
      }
      merges.forEach((src) => {
        if (src && typeof src === 'object') Object.entries(src).forEach(([k, v]) => { if (!(k in obj)) obj[k] = v; });
      });
      if (merges.length) {
        const ordered = {};
        merges.forEach((src) => Object.keys(src || {}).forEach((k) => { ordered[k] = obj[k]; }));
        return Object.assign(ordered, obj);
      }
      return obj;
    };
    const seq = (ind) => {
      const arr = [];
      for (;;) {
        const L = next();
        if (!L || L.ind < ind) break;
        if (L.ind > ind) fail('unexpected indentation', L.ln);
        if (!(L.text === '-' || L.text.startsWith('- '))) break;
        const rest = L.text === '-' ? '' : L.text.slice(2).trim();
        i++;
        if (rest === '') {
          const N = next();
          arr.push(N && N.ind > ind ? block(N.ind) : null);
        } else if (KEY.test(rest) && !/^[[{"']/.test(rest)) {
          const after = L.raw.slice(L.ind + 1);
          const col = L.ind + 1 + after.match(/^ */)[0].length;
          i -= 1;
          lines[i] = { ...L, ind: col, text: rest };
          arr.push(map(col));
        } else arr.push(inline(rest, L.ln));
      }
      return arr;
    };
    const block = (ind) => {
      const L = next();
      return L.text === '-' || L.text.startsWith('- ') ? seq(ind) : map(ind);
    };
    const first = next();
    if (!first) return null;
    const doc = first.text.startsWith('- ') || first.text === '-' || KEY.test(first.text) ? block(first.ind) : inline(first.text, first.ln);
    const extra = next();
    if (extra) fail(`unexpected content "${extra.text}"`, extra.ln);
    return doc;
  }

  const show = (srcId, verdictId, outId, okText) => {
    try {
      const v = parseYaml($(srcId).value, false);
      $(verdictId).className = 'verdict good';
      $(verdictId).innerHTML = okText;
      $(outId).textContent = JSON.stringify(v, null, 2);
    } catch (e) {
      $(verdictId).className = 'verdict bad';
      $(verdictId).innerHTML = `<b>Parse error.</b> ${LSN.esc(e.message)}`;
      $(outId).textContent = '';
    }
  };

  // ── Indentation ──
  const OK = `services:
  web:
    image: nginx:1.25
    depends_on:
      - api
    ports:
      - "8080:80"
  api:
    image: shop/api:2.4
    environment:
      LOG_LEVEL: info`;
  const BAD = {
    ok: OK,
    shallow: OK.replace('    ports:\n      - "8080:80"\n', '  ports:\n    - "8080:80"\n'),
    tab: OK.replace('    image: nginx:1.25', '\timage: nginx:1.25'),
    space: OK.replace('image: nginx:1.25', 'image:nginx:1.25'),
    uneven: OK.replace('      LOG_LEVEL: info', '      LOG_LEVEL: info\n     DEBUG: "true"'),
  };
  const indent = () => show('y-src', 'y-verdict', 'y-out', '<b>Parsed.</b> As JSON:');
  $('y-src').value = OK;
  $('y-src').addEventListener('input', indent);
  LSN.$$('#y-bad button').forEach((b) => b.addEventListener('click', () => { $('y-src').value = BAD[b.dataset.k]; indent(); }));
  indent();

  // ── Types ──
  const ver = LSN.seg($('t-ver'), () => types());
  const typeName = (v) => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : typeof v === 'object' ? 'map' : 'string');
  function types() {
    const v11 = ver.get() === '11';
    let doc;
    try { doc = parseYaml($('t-src').value, v11); } catch (e) {
      $('t-out').innerHTML = `<tr><td style="white-space:normal;color:var(--bad)">${LSN.esc(e.message)}</td></tr>`;
      return;
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { $('t-out').innerHTML = '<tr><td>Write "key: value" lines.</td></tr>'; return; }
    const srcLines = Object.fromEntries($('t-src').value.split('\n').map((l) => { const k = l.indexOf(':'); return [l.slice(0, k).trim(), l.slice(k + 1).trim()]; }));
    let other;
    try { other = parseYaml($('t-src').value, !v11); } catch { other = {}; }
    $('t-out').innerHTML = `<tr><th>key</th><th>written</th><th>parsed as</th></tr>${Object.entries(doc).map(([k, v]) => {
      const surprise = typeName(v) !== typeName(other[k]) || JSON.stringify(v) !== JSON.stringify(other[k]);
      const wrote = srcLines[k] ?? '';
      const strayed = typeName(v) !== 'string' && !/^["']/.test(wrote) && (typeof v !== 'number' || String(v) !== wrote) && v !== null;
      return `<tr><td>${LSN.esc(k)}</td><td>${LSN.esc(wrote)}</td><td style="${surprise || strayed ? 'color:var(--bad);font-weight:700' : ''}">${LSN.esc(JSON.stringify(v))} <span class="tag">${typeName(v)}</span></td></tr>`;
    }).join('')}`;
  }
  $('t-src').addEventListener('input', types);
  types();

  // ── Anchors ──
  const anchors = () => show('a-src', 'a-verdict', 'a-out', '<b>Expanded.</b> Every alias is replaced and every merge applied:');
  $('a-src').addEventListener('input', anchors);
  anchors();

  LSN.quiz($('quiz'), [
    { q: 'In a YAML 1.1 parser such as PyYAML, what is <code>country: NO</code>?', opts: ['The boolean false', 'The string "NO"', 'null', 'A parse error'], why: 'YAML 1.1 treats yes/no/on/off as booleans. Quote it: <code>country: "NO"</code>.' },
    { q: 'Why does <code>python: 3.10</code> cause trouble?', opts: ['It becomes the number 3.1', 'It becomes a date', 'Dots are not allowed', 'It becomes a list'], why: 'An unquoted 3.10 is a float, and floats drop the trailing zero.' },
    { q: 'What does <code>&lt;&lt;: *defaults</code> do?', opts: ['Copies the keys of the mapping labelled &amp;defaults into this one; local keys win', 'Imports another file', 'Deletes the defaults', 'Creates a list'], why: 'It is the merge key: a way to share common settings between mappings.' },
    { q: 'What may you use to indent YAML?', opts: ['Spaces only', 'Tabs only', 'Tabs or spaces, mixed freely', 'Braces'], why: 'Tabs are forbidden for indentation in YAML.' },
  ]);
}
