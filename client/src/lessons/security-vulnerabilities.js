// Vulnerability Lab: simulated SQL injection, inert XSS analysis, IDOR.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── SQL injection (a tiny SQL WHERE evaluator over an in-memory table) ──
  const USERS = [
    { id: 1, username: 'admin', password: 'Xk9!2pq#', role: 'admin' },
    { id: 2, username: 'ana', password: 'tulip42', role: 'user' },
    { id: 3, username: 'bo', password: 'pa55word', role: 'user' },
  ];
  const mode = LSN.seg($('q-mode'), () => login());
  const splitStatements = (sql) => {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < sql.length; i++) {
      const c = sql[i];
      if (!q && c === '-' && sql[i + 1] === '-') { out.push(cur); return { stmts: out.filter((x) => x.trim()), comment: sql.slice(i) }; }
      if (c === "'") q = !q;
      if (c === ';' && !q) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    if (q) throw new Error('unterminated quoted string');
    return { stmts: out.filter((x) => x.trim()), comment: '' };
  };
  const tokenize = (s) => {
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "'") {
        let v = '';
        i++;
        for (;;) {
          if (i >= s.length) throw new Error('unterminated quoted string');
          if (s[i] === "'" && s[i + 1] === "'") { v += "'"; i += 2; continue; }
          if (s[i] === "'") { i++; break; }
          v += s[i++];
        }
        toks.push({ t: 'str', v });
        continue;
      }
      if (/\d/.test(c)) { const m = /^\d+/.exec(s.slice(i))[0]; toks.push({ t: 'num', v: Number(m) }); i += m.length; continue; }
      if (/[a-zA-Z_]/.test(c)) { const m = /^\w+/.exec(s.slice(i))[0]; toks.push({ t: /^(and|or|not)$/i.test(m) ? m.toUpperCase() : 'id', v: m }); i += m.length; continue; }
      if (c === '(' || c === ')' || c === '=') { toks.push({ t: c }); i++; continue; }
      throw new Error(`syntax error near "${s.slice(i, i + 8)}"`);
    }
    return toks;
  };
  const evalWhere = (toks, row) => {
    let p = 0;
    const peek = () => toks[p];
    const operand = () => {
      const tk = toks[p++];
      if (!tk) throw new Error('unexpected end of query');
      if (tk.t === 'str' || tk.t === 'num') return tk.v;
      if (tk.t === 'id') { if (!(tk.v in row)) throw new Error(`column "${tk.v}" does not exist`); return row[tk.v]; }
      throw new Error('syntax error');
    };
    const primary = () => {
      if (peek()?.t === '(') { p++; const v = or(); if (toks[p++]?.t !== ')') throw new Error('missing )'); return v; }
      const a = operand();
      if (peek()?.t === '=') { p++; return String(a) === String(operand()); }
      return Boolean(a);
    };
    const not = () => { if (peek()?.t === 'NOT') { p++; return !not(); } return primary(); };
    const and = () => { let v = not(); while (peek()?.t === 'AND') { p++; const r = not(); v = v && r; } return v; };
    const or = () => { let v = and(); while (peek()?.t === 'OR') { p++; const r = and(); v = v || r; } return v; };
    const v = or();
    if (p < toks.length) throw new Error(`syntax error near "${toks[p].v ?? toks[p].t}"`);
    return v;
  };
  function login() {
    const u = $('q-user').value;
    const pw = $('q-pass').value;
    const res = $('q-res');
    if (mode.get() === 'param') {
      $('q-sql').innerHTML = `<span class="k">SELECT</span> * <span class="k">FROM</span> users <span class="k">WHERE</span> username = <span class="w">$1</span> <span class="k">AND</span> password = <span class="w">$2</span>\n<span class="g">-- values sent separately: $1 = ${LSN.esc(JSON.stringify(u))}, $2 = ${LSN.esc(JSON.stringify(pw))}</span>`;
      const row = USERS.find((r) => r.username === u && r.password === pw);
      res.className = `verdict ${row ? 'good' : 'good'}`;
      res.innerHTML = row ? `<b>Logged in as ${row.username}.</b> Correct username and password.` : '<b>Invalid username or password.</b> The input was compared as plain text; quotes and dashes mean nothing special.';
      return;
    }
    const sql = `SELECT * FROM users WHERE username = '${u}' AND password = '${pw}'`;
    $('q-sql').textContent = sql;
    try {
      const { stmts, comment } = splitStatements(sql);
      const where = stmts[0].replace(/^SELECT \* FROM users WHERE /, '');
      const toks = tokenize(where);
      const rows = USERS.filter((r) => evalWhere(toks, r));
      const extra = stmts.slice(1).map((x) => x.trim());
      let html = comment ? `<div class="mono" style="font-size:13px">ignored as a comment: ${LSN.esc(comment)}</div>` : '';
      if (extra.length) html += `<div class="mono" style="font-size:13px">second statement: <b>${LSN.esc(extra.join('; '))}</b>: with a driver that allows multiple statements, the users table is gone.</div>`;
      const legit = rows.length === 1 && rows[0].username === u && rows[0].password === pw;
      res.className = `verdict ${rows.length && !legit ? 'bad' : extra.length ? 'bad' : 'good'}`;
      res.innerHTML = (rows.length
        ? `<b>Logged in as ${rows[0].username} (${rows[0].role}).</b> The query matched ${rows.length} row${rows.length > 1 ? 's' : ''}${legit ? ': a normal login.' : '. The password was never checked.'}`
        : '<b>Invalid username or password.</b>') + html;
    } catch (e) {
      res.className = 'verdict bad';
      res.innerHTML = `<b>500: database error: ${LSN.esc(e.message)}.</b> The input broke the query. Leaking errors like this also tells an attacker the input reaches SQL unescaped.`;
    }
  }
  ['q-user', 'q-pass'].forEach((id) => $(id).addEventListener('input', login));
  LSN.$$('#q-pay button').forEach((b) => b.addEventListener('click', () => { $('q-user').value = b.dataset.u; $('q-pass').value = b.dataset.p; login(); }));
  login();

  // ── XSS (analysed with an inert DOMParser document; nothing is executed) ──
  const xmode = LSN.seg($('x-mode'), () => xss());
  const ALLOWED = { B: [], I: [], A: ['href'] };
  const DANGER = /^on/i;
  function findThreats(doc) {
    const out = [];
    doc.body.querySelectorAll('*').forEach((el) => {
      if (el.tagName === 'SCRIPT') out.push(`&lt;script&gt; runs: ${LSN.esc(el.textContent.slice(0, 60))}`);
      [...el.attributes].forEach((a) => {
        if (DANGER.test(a.name)) out.push(`${a.name} on &lt;${el.tagName.toLowerCase()}&gt; runs: ${LSN.esc(a.value.slice(0, 70))}`);
        if (/^\s*javascript:/i.test(a.value)) out.push(`clicking the link runs: ${LSN.esc(a.value.slice(0, 60))}`);
      });
    });
    return out;
  }
  function sanitise(node, into) {
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) { into.appendChild(document.createTextNode(n.textContent)); return; }
      if (n.nodeType !== 1) return;
      const keep = ALLOWED[n.tagName];
      if (!keep) { if (n.tagName !== 'SCRIPT' && n.tagName !== 'STYLE') sanitise(n, into); return; }
      const el = document.createElement(n.tagName);
      keep.forEach((attr) => {
        const v = n.getAttribute(attr);
        if (v && /^https?:/i.test(v.trim())) { el.setAttribute(attr, v); el.setAttribute('rel', 'nofollow noopener'); el.setAttribute('target', '_blank'); }
      });
      sanitise(n, el);
      into.appendChild(el);
    });
  }
  function xss() {
    const src = $('x-src').value;
    const view = $('x-view');
    const res = $('x-res');
    const doc = new DOMParser().parseFromString(`<body>${src}</body>`, 'text/html');
    const threats = findThreats(doc);
    view.textContent = '';
    if (xmode.get() === 'text') {
      view.textContent = src;
      res.className = 'verdict good';
      res.innerHTML = '<b>Safe.</b> The comment is shown as text: the tags are visible characters, not markup. This is what React does with <code>{comment}</code>.';
      return;
    }
    if (xmode.get() === 'sanitise') {
      sanitise(doc.body, view);
      res.className = 'verdict good';
      res.innerHTML = `<b>Safe${threats.length ? `: ${threats.length} dangerous part${threats.length > 1 ? 's' : ''} removed` : ''}.</b> Only &lt;b&gt;, &lt;i&gt; and http(s) links survive. Use a maintained sanitiser (such as DOMPurify), never your own regex.`;
      return;
    }
    sanitise(doc.body, view);
    threats.forEach((t) => {
      const warn = document.createElement('div');
      warn.className = 'tag bad';
      warn.style.cssText = 'display:block;margin-top:6px;white-space:normal';
      warn.innerHTML = `⚠ ${t}`;
      view.appendChild(warn);
    });
    res.className = `verdict ${threats.length ? 'bad' : 'good'}`;
    res.innerHTML = threats.length
      ? `<b>Script would run in every visitor's browser</b>, with their cookies and session. With innerHTML, a comment is code. Defences: escape output, sanitise when HTML is really needed, set a Content-Security-Policy, and mark session cookies HttpOnly.`
      : '<b>Harmless this time</b>, but innerHTML trusts whatever the next commenter writes.';
  }
  $('x-src').addEventListener('input', xss);
  LSN.$$('#x-pay button').forEach((b) => b.addEventListener('click', () => { $('x-src').value = b.textContent; xss(); }));
  $('x-src').value = LSN.$$('#x-pay button')[1].textContent;
  xss();

  // ── IDOR ──
  const INVOICES = { 1001: { owner: 7, name: 'Alice Moreau', total: '£42.00', address: '12 Rue Verte, Lyon' }, 1002: { owner: 8, name: 'Bob Okafor', total: '£1,240.00', address: '3 Hill Rd, Leeds' }, 1003: { owner: 9, name: 'Carla Diaz', total: '£87.50', address: '9 Calle Sol, Seville' } };
  let id = 1001;
  function invoice() {
    $('i-url').textContent = `GET /api/invoices/${id}`;
    const inv = INVOICES[id];
    const check = $('i-check').checked;
    const v = $('i-verdict');
    if (!inv) { $('i-res').textContent = '404 Not Found'; v.className = 'verdict good'; v.innerHTML = 'No such invoice.'; return; }
    if (check && inv.owner !== 7) {
      $('i-res').textContent = '404 Not Found\n{ "error": "Invoice not found" }';
      v.className = 'verdict good';
      v.innerHTML = '<b>Blocked.</b> The query is <code>WHERE id = $1 AND owner_id = $currentUser</code>. Answering 404 rather than 403 also hides that the invoice exists.';
      return;
    }
    $('i-res').textContent = `200 OK\n${JSON.stringify({ id, ...inv, owner: undefined, owner_id: inv.owner }, null, 2)}`;
    v.className = `verdict ${inv.owner === 7 ? 'good' : 'bad'}`;
    v.innerHTML = inv.owner === 7 ? 'Your own invoice.' : `<b>Data leak.</b> You are reading ${inv.name}'s invoice and home address. Being logged in (authentication) is not the same as being allowed (authorization): check ownership on every request.`;
  }
  $('i-prev').addEventListener('click', () => { id = Math.max(1000, id - 1); invoice(); });
  $('i-next').addEventListener('click', () => { id = Math.min(1004, id + 1); invoice(); });
  $('i-check').addEventListener('change', invoice);
  invoice();

  LSN.sorter($('s-sort'), ['Injection', 'Broken access control', 'Crypto failure', 'Misconfiguration'], [
    ['Changing /orders/1002 to /orders/1003 shows someone else\'s order', 1, 'The server never checks that the order belongs to the caller (IDOR).'],
    ['Passwords stored as unsalted MD5 hashes', 2, 'Fast, unsalted hashes are cracked in bulk. Use bcrypt, scrypt or Argon2.'],
    ['The search box builds an SQL string from the query text', 0, 'User input changes the structure of the query.'],
    ['Production returns full stack traces to users', 3, 'Debug output leaks internals. Log details server-side and return a generic error.'],
    ['The UI hides the Delete button, but DELETE /users/5 works for any logged-in user', 1, 'Hiding a button is not authorization; the API must check the role.'],
    ['A thumbnail service runs <code>convert</code> with the uploaded filename in a shell command', 0, 'Command injection: pass arguments as a list, never through a shell string.'],
    ['An admin panel still accepts the default admin/admin login', 3, 'Default credentials are a configuration failure.'],
    ['Login pages are served over plain HTTP', 2, 'Credentials cross the network unencrypted.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What actually fixes SQL injection?', opts: ['Parameterised queries (prepared statements)', 'Removing quotes from input', 'Hiding database errors', 'Using POST instead of GET'], why: 'Values are sent separately from the SQL, so they can never change its structure.' },
    { q: 'Rendering a comment with React\'s <code>{comment}</code> is safe from XSS because…', opts: ['React inserts it as text, escaping any markup', 'React deletes all comments', 'Browsers block scripts in comments', 'Comments are stored encrypted'], why: 'Only <code>dangerouslySetInnerHTML</code> inserts raw HTML.' },
    { q: 'Alice can read invoice 1002 by changing the URL. What is missing?', opts: ['An ownership (authorization) check on the server', 'Login (authentication)', 'HTTPS', 'Rate limiting'], why: 'She is authenticated; the server just never asks whether this invoice is hers.' },
    { q: 'Which cookie flag limits the damage if XSS does happen?', opts: ['HttpOnly', 'Path', 'Max-Age', 'Domain'], why: 'HttpOnly cookies are not readable from JavaScript, so a script cannot steal the session cookie.' },
  ]);
}
