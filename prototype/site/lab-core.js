/* Database host: wraps one PGlite instance so it behaves like a node-postgres Pool.
   - db.query() results look like pg: { rows, rowCount, command, fields }
   - db.connect() hands out an exclusive session (a "client") so transactions work
   - every query is reported to onLog for the SQL panel */
var LabDbHost = (function () {
  'use strict';
  function createDbHost(pg, opts) {
    opts = opts || {};
    var onLog = opts.onLog || function () {};
    var lockOwner = null, waiters = [], nextCid = 1, txState = {}, chain = Promise.resolve();
    function now() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()); }

    function waitFree(cid, what) {
      if (!lockOwner || lockOwner === cid) return Promise.resolve();
      return new Promise(function (resolve, reject) {
        var w = { cid: cid, resolve: resolve, reject: reject };
        w.timer = setTimeout(function () {
          waiters = waiters.filter(function (x) { return x !== w; });
          var e = new Error(what === 'connect'
            ? 'Timed out waiting for a database client: another request still holds one. Make sure every db.connect() is followed by client.release() in a finally block.'
            : 'This query waited 2.5 s for an open transaction to finish. While you hold a client from db.connect(), run your queries on that client (client.query), not on db.query.');
          e.code = 'LAB_LOCK_TIMEOUT'; reject(e);
        }, opts.lockTimeoutMs || 2500);
        waiters.push(w);
      });
    }
    function wake() {
      while (waiters.length && !lockOwner) {
        var w = waiters.shift(); clearTimeout(w.timer); w.resolve();
        if (w.isConnect) return;
      }
    }
    function splitStatements(sql) {
      var s = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;\s*$/, '');
      return /;\s*\S/.test(s.replace(/'(?:[^']|'')*'/g, "''").replace(/\$\$[\s\S]*?\$\$/g, '$$$$'));
    }
    function shape(r, sql) {
      var cmd = (String(sql).trim().split(/\s+/)[0] || '').toUpperCase();
      var rows = r.rows || [];
      return { command: cmd, rowCount: r.affectedRows || (cmd === 'SELECT' || cmd === 'WITH' || cmd === 'VALUES' ? rows.length : (r.affectedRows || rows.length)), rows: rows, fields: (r.fields || []).map(function (f) { return { name: f.name, dataTypeID: f.dataTypeID }; }) };
    }
    function exec(sql, params, cid, tag) {
      var t0 = now();
      var p = chain.then(function () {
        if (!params.length && splitStatements(sql)) return pg.exec(sql).then(function (all) { return all[all.length - 1] || { rows: [] }; });
        return pg.query(sql, params);
      });
      chain = p.then(function () {}, function () {});
      return p.then(function (r) {
        var out = shape(r, sql);
        trackTx(cid, sql);
        onLog({ kind: 'sql', text: sql, params: params, ms: Math.round((now() - t0) * 10) / 10, rowCount: out.rowCount, cid: cid, tag: tag });
        return out;
      }, function (e) {
        trackTx(cid, sql, true);
        var err = { message: e.message, code: e.code, detail: e.detail, hint: e.hint, constraint: e.constraint, table: e.table, column: e.column, position: e.position, severity: e.severity || 'ERROR' };
        onLog({ kind: 'sql', text: sql, params: params, ms: Math.round((now() - t0) * 10) / 10, error: err, cid: cid, tag: tag });
        throw err;
      });
    }
    function trackTx(cid, sql, failed) {
      var k = cid || 'pool', w = String(sql).trim().split(/\s+/)[0].toUpperCase();
      if (w === 'BEGIN' || w === 'START') txState[k] = 'open';
      else if (w === 'COMMIT' || w === 'ROLLBACK' || w === 'END') delete txState[k];
      else if (failed && txState[k]) txState[k] = 'failed';
    }
    return {
      query: function (sql, params, cid, tag) {
        cid = cid || null;
        return waitFree(cid, 'query').then(function () { return exec(sql, params || [], cid, tag); });
      },
      connect: function () {
        var cid = 'c' + (nextCid++);
        function take() { lockOwner = cid; return cid; }
        if (!lockOwner) return Promise.resolve(take());
        return new Promise(function (resolve, reject) {
          var w = { cid: cid, isConnect: true, resolve: function () { resolve(take()); }, reject: reject };
          w.timer = setTimeout(function () { waiters = waiters.filter(function (x) { return x !== w; }); var e = new Error('Timed out waiting for a database client: another request still holds one. Make sure every db.connect() is followed by client.release() in a finally block.'); e.code = 'LAB_LOCK_TIMEOUT'; reject(e); }, opts.lockTimeoutMs || 2500);
          waiters.push(w);
        });
      },
      release: function (cid) {
        if (lockOwner !== cid) return Promise.resolve();
        var p = Promise.resolve();
        if (txState[cid]) {
          onLog({ kind: 'warn', text: 'A client was released while its transaction was still open. Real node-postgres would hand that open transaction to the next request. The lab rolled it back; add COMMIT or ROLLBACK before client.release().' });
          p = exec('ROLLBACK', [], cid, 'auto');
        }
        return p.then(function () { delete txState[cid]; lockOwner = null; wake(); }, function () { lockOwner = null; wake(); });
      },
      forceUnlock: function () { lockOwner = null; txState = {}; waiters.forEach(function (w) { clearTimeout(w.timer); w.reject(new Error('Lab reset')); }); waiters = []; return pg.exec('ROLLBACK').catch(function () {}); },
      raw: function (sql, params) { return exec(sql, params || [], 'lab', 'lab'); },
      reset: function (schemaSql) {
        lockOwner = null; txState = {}; waiters.forEach(function (w) { clearTimeout(w.timer); }); waiters = [];
        return pg.exec('ROLLBACK').catch(function () {}).then(function () {
          return pg.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; SET search_path TO public; SET TIME ZONE \'UTC\';');
        }).then(function () { return schemaSql ? pg.exec(schemaSql) : null; });
      },
    };
  }
  return { createDbHost: createDbHost };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LabDbHost;

;
/* Declarative test runner shared by the browser lab and the offline verifier.
   A suite is a list of steps; each step sends a request (or several) and checks the response,
   optionally saves values for later steps, and can check the database afterwards. */
var LabTests = (function () {
  'use strict';
  function getPath(obj, path) {
    if (path === '$' || path === '' || path == null) return obj;
    var parts = String(path).replace(/^\$\.?/, '').match(/[^.[\]]+|\[\d+\]/g) || [];
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      var k = parts[i]; if (k[0] === '[') k = +k.slice(1, -1);
      cur = cur[k];
    }
    return cur;
  }
  function typeOf(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }
  function deepEq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function show(v) { if (v === undefined) return 'nothing (missing)'; var s = JSON.stringify(v); return s && s.length > 140 ? s.slice(0, 137) + '…' : s; }
  function tpl(v, vars) {
    if (typeof v === 'string') {
      var whole = /^\{\{(\w+)\}\}$/.exec(v);
      if (whole && Object.prototype.hasOwnProperty.call(vars, whole[1])) return vars[whole[1]];
      return v.replace(/\{\{(\w+)\}\}/g, function (_, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : '{{' + k + '}}'; });
    }
    if (Array.isArray(v)) return v.map(function (x) { return tpl(x, vars); });
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = tpl(v[k], vars); }); return o; }
    return v;
  }
  function check(actualRoot, assertion, label) {
    var path = assertion[0], op = assertion[1], want = assertion[2];
    var a = getPath(actualRoot, path), p = label + (path === '$' ? '' : path.replace(/^\$/, ''));
    switch (op) {
      case 'eq': return deepEq(a, want) ? null : p + ' should be ' + show(want) + ', got ' + show(a);
      case 'ne': return !deepEq(a, want) ? null : p + ' should not be ' + show(want);
      case 'numEq': return a !== undefined && a !== null && Number(a) === Number(want) ? null : p + ' should equal ' + want + ', got ' + show(a);
      case 'type': return typeOf(a) === want ? null : p + ' should be a ' + want + ', got ' + typeOf(a) + (a !== undefined ? ' (' + show(a) + ')' : '');
      case 'len': return a && a.length === want ? null : p + ' should have length ' + want + ', got ' + (a && a.length !== undefined ? a.length : show(a));
      case 'minLen': return a && a.length >= want ? null : p + ' should have at least ' + want + ' items, got ' + (a && a.length !== undefined ? a.length : show(a));
      case 'gte': return Number(a) >= want ? null : p + ' should be ≥ ' + want + ', got ' + show(a);
      case 'lte': return Number(a) <= want ? null : p + ' should be ≤ ' + want + ', got ' + show(a);
      case 'gt': return Number(a) > want ? null : p + ' should be > ' + want + ', got ' + show(a);
      case 'lt': return Number(a) < want ? null : p + ' should be < ' + want + ', got ' + show(a);
      case 'exists': return a !== undefined && a !== null ? null : p + ' is missing';
      case 'absent': return a === undefined ? null : p + ' should not be in the response (it leaks data), got ' + show(a);
      case 'includes': return (typeof a === 'string' || Array.isArray(a)) && a.indexOf(want) >= 0 ? null : p + ' should include ' + show(want) + ', got ' + show(a);
      case 'match': return typeof a === 'string' && new RegExp(want).test(a) ? null : p + ' should match /' + want + '/, got ' + show(a);
      case 'oneOf': return want.some(function (w) { return deepEq(a, w); }) ? null : p + ' should be one of ' + show(want) + ', got ' + show(a);
      case 'allEq': if (!Array.isArray(a)) return p + ' should be an array, got ' + typeOf(a); for (var i = 0; i < a.length; i++) if (!deepEq(getPath(a[i], want[0]), want[1])) return p + '[' + i + '].' + want[0].replace(/^\$\.?/, '') + ' should be ' + show(want[1]) + ', got ' + show(getPath(a[i], want[0])); return null;
      case 'allMatch': if (!Array.isArray(a)) return p + ' should be an array'; for (i = 0; i < a.length; i++) { var v = getPath(a[i], want[0]); if (!new RegExp(want[1], 'i').test(String(v))) return p + '[' + i + '].' + want[0] + ' should match /' + want[1] + '/, got ' + show(v); } return null;
      case 'allGte': if (!Array.isArray(a)) return p + ' should be an array'; for (i = 0; i < a.length; i++) if (!(Number(getPath(a[i], want[0])) >= want[1])) return p + '[' + i + '].' + want[0] + ' should be ≥ ' + want[1] + ', got ' + show(getPath(a[i], want[0])); return null;
      case 'allLte': if (!Array.isArray(a)) return p + ' should be an array'; for (i = 0; i < a.length; i++) if (!(Number(getPath(a[i], want[0])) <= want[1])) return p + '[' + i + '].' + want[0] + ' should be ≤ ' + want[1] + ', got ' + show(getPath(a[i], want[0])); return null;
      case 'noKey': if (!Array.isArray(a)) a = [a]; for (i = 0; i < a.length; i++) if (a[i] && getPath(a[i], want) !== undefined) return p + (a.length > 1 ? '[' + i + ']' : '') + '.' + want + ' should not be in the response (it leaks data)'; return null;
      case 'sorted': if (!Array.isArray(a)) return p + ' should be an array';
        var key = want.split(':')[0], dir = want.split(':')[1] || 'asc';
        for (i = 1; i < a.length; i++) { var x = getPath(a[i - 1], key), y = getPath(a[i], key); var nx = Number(x), ny = Number(y), num = !isNaN(nx) && !isNaN(ny) && x !== '' && y !== ''; var cmp = num ? nx - ny : String(x).localeCompare(String(y)); if (dir === 'asc' ? cmp > 0 : cmp < 0) return p + ' should be sorted by ' + key + ' ' + dir + ' (' + show(x) + ' came before ' + show(y) + ')'; } return null;
      case 'unique': if (!Array.isArray(a)) return p + ' should be an array'; var seen = {}; for (i = 0; i < a.length; i++) { var u = JSON.stringify(want ? getPath(a[i], want) : a[i]); if (seen[u]) return p + ' should not contain duplicates (' + u + ' appears twice)'; seen[u] = 1; } return null;
      case 'disjoint': var other = getPath(actualRoot, want); if (!Array.isArray(a) || !Array.isArray(other)) return null; return a.some(function (x) { return other.some(function (y) { return deepEq(x, y); }); }) ? p + ' overlaps with ' + want : null;
      default: return 'Unknown check "' + op + '"';
    }
  }
  function checkResponse(res, exp, vars) {
    var errs = [];
    if (!exp) return errs;
    if (res.error) { errs.push(res.error); return errs; }
    if (exp.status !== undefined && res.status !== exp.status) errs.push('Status should be ' + exp.status + ' ' + (STATUS[exp.status] || '') + ', got ' + res.status + ' ' + (res.statusText || '') + bodyHint(res));
    if (exp.statusIn && exp.statusIn.indexOf(res.status) < 0) errs.push('Status should be one of ' + exp.statusIn.join(', ') + ', got ' + res.status + bodyHint(res));
    if (exp.headers) Object.keys(exp.headers).forEach(function (h) {
      var want = tpl(exp.headers[h], vars), got = res.headers[h.toLowerCase()];
      if (want === false) { if (got !== undefined) errs.push('Header ' + h + ' should not be sent, got ' + show(got)); return; }
      if (want === true) { if (got === undefined) errs.push('Header ' + h + ' is missing'); return; }
      if (want && typeof want === 'object' && want.match) { if (got === undefined || !new RegExp(want.match, 'i').test(String(got))) errs.push('Header ' + h + ' should match /' + want.match + '/, got ' + show(got)); return; }
      if (String(got) !== String(want)) errs.push('Header ' + h + ' should be ' + show(String(want)) + ', got ' + show(got));
    });
    if (exp.json) {
      if (res.json === undefined && exp.json.length) errs.push('Response should be JSON (use res.json()), got ' + (res.headers['content-type'] || 'no content type') + (res.body ? ': ' + show(res.body.slice(0, 80)) : ' with an empty body'));
      else exp.json.forEach(function (a) { var e = check(res.json, tpl(a, vars), 'body'); if (e) errs.push(e); });
    }
    if (exp.bodyIncludes && String(res.body).indexOf(exp.bodyIncludes) < 0) errs.push('Body should include ' + show(exp.bodyIncludes));
    if (exp.emptyBody && res.body) errs.push('Body should be empty, got ' + show(res.body.slice(0, 80)));
    return errs;
  }
  function bodyHint(res) { if (res.json && res.json.error) return ' (' + show(res.json.error).slice(0, 90) + ')'; if (res.status >= 500 && res.body) { var m = /<pre>([^<\n]*)/.exec(res.body); return m ? ' (' + m[1].slice(0, 100) + ')' : ''; } return ''; }
  var STATUS = { 200:'OK',201:'Created',202:'Accepted',204:'No Content',301:'Moved Permanently',302:'Found',304:'Not Modified',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',409:'Conflict',412:'Precondition Failed',415:'Unsupported Media Type',422:'Unprocessable Entity',428:'Precondition Required',429:'Too Many Requests',500:'Internal Server Error' };

  /* io: { send(spec) -> Promise<res>, sql(text, params) -> Promise<rows>, advance(ms) } */
  function runSuite(steps, io, onProgress) {
    var vars = {}, results = [], i = 0;
    function one(step) {
      var started = Date.now(), r = { name: step.name, note: step.note, errors: [], exchanges: [] };
      var p = Promise.resolve();
      if (step.advance) p = p.then(function () { return io.advance(step.advance); });
      if (step.setup) p = p.then(function () { return io.sql(step.setup, []); });
      if (step.before) p = p.then(function () {
        return io.sql(tpl(step.before.q, vars), []).then(function (rows) {
          Object.keys(step.before.save || {}).forEach(function (name) { vars[name] = rows[0] ? rows[0][step.before.save[name]] : undefined; });
        });
      });
      if (step.sign) {
        var origReq = step.req;
        step = Object.assign({}, step, { req: Object.assign({}, origReq) });
        p = p.then(function () {
          var body = typeof origReq.body === 'string' ? origReq.body : JSON.stringify(tpl(origReq.body, vars));
          var ts = Math.floor(Date.now() / 1000) + (step.sign.tsOffset || 0);
          var sig = step.sign.badSig ? '0'.repeat(64) : io.hmac(step.sign.secret, ts + '.' + body);
          step.req.body = body;
          step.req.headers = Object.assign({ 'content-type': 'application/json' }, origReq.headers || {});
          step.req.headers[step.sign.header || 'x-signature'] = 't=' + ts + ',v1=' + sig;
        });
      }
      if (step.parallel) {
        p = p.then(function () {
          var reqs = []; for (var k = 0; k < step.parallel; k++) reqs.push(tpl(step.req, Object.assign({}, vars, { i: k + 1 })));
          return Promise.all(reqs.map(function (q) { return io.send(q); })).then(function (all) {
            all.forEach(function (res, k) { r.exchanges.push({ req: reqs[k], res: res }); });
            var counts = {}; all.forEach(function (res) { counts[res.status] = (counts[res.status] || 0) + 1; });
            var exp = step.expect || {};
            if (exp.statuses) Object.keys(exp.statuses).forEach(function (code) { var got = counts[code] || 0; if (got !== exp.statuses[code]) r.errors.push(step.parallel + ' requests at once: expected exactly ' + exp.statuses[code] + ' × ' + code + ', got ' + got + ' (all statuses: ' + JSON.stringify(counts) + ')'); });
            var bad = all.filter(function (x) { return x.error; }); if (bad.length) r.errors.push(bad[0].error);
          });
        });
      } else {
        var times = step.repeat || 1;
        for (var k = 0; k < times; k++) (function (k) {
          p = p.then(function () {
            if (r.errors.length) return;
            var q = tpl(step.req, Object.assign({}, vars, { i: k + 1 }));
            return io.send(q).then(function (res) {
              r.exchanges.push({ req: q, res: res });
              var exp = (k === times - 1 && step.expectLast) ? step.expectLast : step.expect;
              var errs = checkResponse(res, exp, vars);
              if (errs.length) r.errors = r.errors.concat(times > 1 ? errs.map(function (e) { return 'Request ' + (k + 1) + ' of ' + times + ': ' + e; }) : errs);
              if (!errs.length && step.save) Object.keys(step.save).forEach(function (name) {
                var src = step.save[name];
                vars[name] = /^header:/.test(src) ? res.headers[src.slice(7).toLowerCase()] : getPath(res.json, src);
              });
            });
          });
        })(k);
      }
      if (step.sql) p = p.then(function () {
        if (r.errors.length) return;
        return io.sql(tpl(step.sql.q, vars), []).then(function (rows) {
          r.dbRows = rows;
          (step.sql.expect || []).forEach(function (a) { var e = check(rows, tpl(a, vars), 'database'); if (e) r.errors.push(e); });
        }, function (e) { r.errors.push('Database check failed: ' + e.message + ' (does your table have the expected columns?)'); });
      });
      return p.then(function () { r.ok = r.errors.length === 0; r.ms = Date.now() - started; return r; }, function (e) { r.ok = false; r.errors.push(String(e && e.message || e)); return r; });
    }
    function loop() {
      if (i >= steps.length) return Promise.resolve(results);
      var s = steps[i++];
      return one(s).then(function (r) { results.push(r); if (onProgress) onProgress(r, results.length, steps.length); return loop(); });
    }
    return loop();
  }
  return { runSuite: runSuite, getPath: getPath, check: check };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LabTests;

;
/* API Lab engine (main thread)
   - boots real PostgreSQL (PGlite, WebAssembly) from the hub's own files in pg/
   - runs the learner's app.js inside a Web Worker built from lab-runtime.js + their code
   - relays SQL from the worker to the database host and requests from the UI to the worker */
var LabEngine = (function () {
  'use strict';
  var PG_BYTES = 18877159;
  var pgState = { p: null, progress: 0, listeners: [] };

  function fetchBytes(url, onBytes) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('Could not download ' + url + ' (HTTP ' + r.status + ')');
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (b) { onBytes(b.byteLength); return b; });
      var reader = r.body.getReader(), chunks = [], n = 0;
      return (function pump() {
        return reader.read().then(function (x) {
          if (x.done) { var out = new Uint8Array(n), o = 0; chunks.forEach(function (c) { out.set(c, o); o += c.length; }); return out.buffer; }
          chunks.push(x.value); n += x.value.length; onBytes(x.value.length); return pump();
        });
      })();
    });
  }
  function onPgProgress(fn) { pgState.listeners.push(fn); fn(pgState.progress); }
  function bootPg() {
    if (pgState.p) return pgState.p;
    var loaded = 0;
    function tick(n) { loaded += n; pgState.progress = Math.min(0.99, loaded / PG_BYTES); pgState.listeners.forEach(function (f) { try { f(pgState.progress); } catch (e) {} }); }
    if (typeof WebAssembly === 'undefined') return Promise.reject(new Error('This browser has WebAssembly turned off, so PostgreSQL cannot run here.'));
    var base = document.baseURI;
    var str = function (v) { return v; };
    pgState.p = Promise.all([
      import(new URL('pg/index.js', base).href),
      fetchBytes(new URL('pg/pglite.wasm', base).href, tick).then(function (b) { return WebAssembly.compile(b); }),
      fetchBytes(new URL('pg/initdb.wasm', base).href, tick).then(function (b) { return WebAssembly.compile(b); }),
      fetchBytes(new URL('pg/pglite-data.b64.txt', base).href, tick).then(function (b) { var t = atob(new TextDecoder().decode(b).replace(/\s+/g, '')), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return new Blob([u]); }),
    ]).then(function (r) {
      return r[0].PGlite.create({ pgliteWasmModule: r[1], initdbWasmModule: r[2], fsBundle: r[3], parsers: { 20: str, 1700: str } });
    }).then(function (pg) { pgState.progress = 1; pgState.listeners.forEach(function (f) { try { f(1); } catch (e) {} }); return pg; });
    pgState.p.catch(function () { pgState.p = null; });
    return pgState.p;
  }

  /* A database host that explains why SQL is unavailable (Express-only exercises keep working). */
  function deadHost(reason) {
    function fail() { var e = new Error('PostgreSQL is not available in this browser: ' + reason); e.code = 'LAB_NO_DB'; return Promise.reject(e); }
    return { query: fail, connect: fail, release: function () {}, forceUnlock: function () { return Promise.resolve(); }, raw: fail, reset: function () { return Promise.resolve(); }, dead: true };
  }

  var ERR_KEYS = ['message', 'code', 'detail', 'hint', 'constraint', 'table', 'column', 'schema', 'position', 'severity', 'where', 'routine', 'dataType'];
  function errObj(e) { var o = {}; ERR_KEYS.forEach(function (k) { if (e && e[k] != null) o[k] = String(e[k]); }); if (!o.message) o.message = String(e); return o; }

  var BOOT = [
    'var __lab = (function () {',
    '  var pending = {}, seq = 0;',
    '  function call(msg) { return new Promise(function (res, rej) { var id = ++seq; pending[id] = { res: res, rej: rej }; msg.id = id; postMessage(msg); }); }',
    '  function clean(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return { kind: "warn", text: String(v && v.text || v) }; } }',
    '  var host = {',
    '    env: __LAB_ENV, timeoutMs: __LAB_TIMEOUT,',
    '    sql: function (text, params, cid, req) { return call({ t: "sql", text: text, params: params, cid: cid, req: req }); },',
    '    connect: function (req) { return call({ t: "connect", req: req }); },',
    '    release: function (cid) { postMessage({ t: "release", cid: cid }); },',
    '    log: function (e) { postMessage({ t: "log", e: clean(e) }); }',
    '  };',
    '  var env = LabRuntime.createEnv(host);',
    '  self.onmessage = function (ev) {',
    '    var m = ev.data;',
    '    if (m.t === "reply") { var p = pending[m.id]; if (!p) return; delete pending[m.id]; if (m.ok) p.res(m.v); else { var e = new Error(m.e.message); Object.keys(m.e).forEach(function (k) { if (k !== "message") e[k] = m.e[k]; }); p.rej(e); } }',
    '    else if (m.t === "req") env.handle(m.spec).then(function (r) { postMessage({ t: "res", id: m.id, r: r }); });',
    '    else if (m.t === "advance") { env.advanceClock(m.ms); postMessage({ t: "ack", id: m.id }); }',
    '    else if (m.t === "routes") postMessage({ t: "ack", id: m.id, v: env.routes() });',
    '  };',
    '  self.addEventListener("unhandledrejection", function (ev) { host.log({ kind: "error", text: "Unhandled promise rejection: " + LabRuntime.inspect(ev.reason) + "\\n(In Node this prints a warning or crashes the process. Add try/catch or .catch().)" }); if (ev.preventDefault) ev.preventDefault(); });',
    '  return env;',
    '})();',
  ].join('\n');
  var TAIL = [
    ';(function () {',
    '  var env = __lab;',
    '  try {',
    '    __labUser.call(env.module.exports, env.require, env.module, env.exports, env.process, env.console, env.Buffer, env.Date);',
    '    setTimeout(function () { postMessage({ t: "ready", routes: env.routes() }); }, 0);',
    '  } catch (e) {',
    '    env.setStartupError(String(e && e.message || e));',
    '    postMessage({ t: "ready", error: { message: String(e && e.message || e), name: String(e && e.name || "Error"), stack: String(e && e.stack || "") } });',
    '  }',
    '})();',
  ].join('\n');

  var runtimeTextP = null;
  function runtimeText() {
    if (!runtimeTextP) runtimeTextP = fetch(new URL('lab-runtime.js', document.baseURI).href).then(function (r) { if (!r.ok) throw new Error('lab-runtime.js HTTP ' + r.status); return r.text(); });
    runtimeTextP.catch(function () { runtimeTextP = null; });
    return runtimeTextP;
  }

  /* ---------------- Server: one worker running app.js ---------------- */
  function Server(o) {
    this.o = o; // { getHost(), onLog(entry), onState(state, info) }
    this.w = null; this.pending = {}; this.seq = 0; this.state = 'stopped'; this.code = null; this.env = {};
  }
  Server.prototype.setState = function (st, info) { this.state = st; this.info = info || null; if (this.o.onState) this.o.onState(st, info || null); };
  Server.prototype.mapText = function (s) {
    var self = this; if (typeof s !== 'string' || s.indexOf('blob:') < 0) return s;
    s = s.replace(/blob:[^\s)'"]+?:(\d+):(\d+)/g, function (m, l, c) { var u = +l - self.offset; return (u >= 1 && u <= self.codeLines) ? 'app.js:' + u + ':' + c : 'lab-runtime'; });
    s = s.replace(/<\/pre>/g, '\n</pre>');
    s = s.split('\n').filter(function (line) { return !/^\s*(at\s.*\(?lab-runtime\)?|.*@lab-runtime|at new Promise \((<|&lt;)anonymous>\)|at (async )?Promise\.all.*)\s*$/.test(line); }).join('\n');
    return s.replace(/\n<\/pre>/g, '</pre>');
  };
  Server.prototype.lineOf = function (s) { var m = /app\.js:(\d+)/.exec(String(s || '')); return m ? +m[1] : null; };
  Server.prototype.start = function (code, env) {
    var self = this;
    self.kill('restart');
    self.code = code; self.env = env || {};
    var gen = (self.gen = (self.gen || 0) + 1);
    return runtimeText().then(function (rt) {
      if (gen !== self.gen) return { ok: false, superseded: true };
      var pre = rt + '\nvar __LAB_ENV = ' + JSON.stringify(self.env) + ', __LAB_TIMEOUT = 5000;\n' + BOOT + '\nvar __labUser = function (require, module, exports, process, console, Buffer, Date) {\n';
      self.offset = pre.split('\n').length - 1;
      self.codeLines = code.split('\n').length;
      var url = URL.createObjectURL(new Blob([pre + code + '\n};\n' + TAIL], { type: 'text/javascript' }));
      var w;
      try { w = new Worker(url); } catch (e) { URL.revokeObjectURL(url); var r0 = { ok: false, error: 'This browser blocked the lab worker: ' + e.message }; self.setState('error', r0); return r0; }
      self.w = w; self.url = url; self.ready = false;
      return new Promise(function (resolve) {
        var done = false;
        function fin(r) { if (done) return; done = true; clearTimeout(t); self.ready = !!r.ok; self.setState(r.ok ? 'running' : 'error', r); resolve(r); }
        var t = setTimeout(function () { fin({ ok: false, error: 'app.js did not finish starting within 6 seconds. Look for a loop at the top level that never ends.' }); self.kill('hang'); }, 6000);
        w.onmessage = function (ev) { if (self.w === w) self.onMsg(w, ev.data, fin); };
        w.onerror = function (ev) {
          if (ev.preventDefault) ev.preventDefault();
          var u = (ev.lineno || 0) - self.offset, line = u >= 1 && u <= self.codeLines ? u : null;
          var msg = String(ev.message || 'Error').replace(/^Uncaught /, '');
          if (!done) { fin({ ok: false, error: msg + (line ? ' (app.js line ' + line + ')' : ''), message: msg, line: line, syntax: /SyntaxError/.test(msg) }); self.kill('startup'); }
          else self.o.onLog({ kind: 'error', text: 'Uncaught exception' + (line ? ' at app.js line ' + line : '') + ': ' + msg + '\nIn Node an uncaught exception outside a request crashes the whole server. Wrap timer and event callbacks in try/catch.' });
        };
      });
    });
  };
  Server.prototype.onMsg = function (w, m, fin) {
    var self = this, host = self.o.getHost();
    function reply(id, ok, v) { if (self.w === w) w.postMessage(ok ? { t: 'reply', id: id, ok: true, v: v } : { t: 'reply', id: id, ok: false, e: errObj(v) }); }
    switch (m.t) {
      case 'sql': host.query(m.text, m.params || [], m.cid, m.req).then(function (v) { reply(m.id, true, v); }, function (e) { reply(m.id, false, e); }); break;
      case 'connect': host.connect(m.req).then(function (cid) { reply(m.id, true, cid); }, function (e) { reply(m.id, false, e); }); break;
      case 'release': host.release(m.cid); break;
      case 'log': var e = m.e || {}; if (e.text) e.text = self.mapText(e.text); self.o.onLog(e); break;
      case 'ready':
        if (m.error) { var st = self.mapText(m.error.stack || m.error.message); fin({ ok: false, error: st.indexOf(m.error.message) >= 0 ? st : m.error.name + ': ' + m.error.message + '\n' + st, message: m.error.message, line: self.lineOf(st) }); }
        else fin({ ok: true, routes: m.routes || [] });
        break;
      case 'res': case 'ack':
        var p = self.pending[m.id]; if (!p) return; delete self.pending[m.id]; clearTimeout(p.t);
        if (m.t === 'res') { var r = m.r; if (r.body) r.body = self.mapText(r.body); if (r.error) r.error = self.mapText(r.error); p.res(r); } else p.res(m.v);
        break;
    }
  };
  Server.prototype.call = function (msg, ms, onTimeout) {
    var self = this, id = ++self.seq;
    return new Promise(function (res) {
      var p = { res: res };
      p.t = setTimeout(function () { delete self.pending[id]; res(onTimeout(id)); self.crash(); }, ms);
      self.pending[id] = p; msg.id = id; self.w.postMessage(msg);
    });
  };
  Server.prototype.request = function (spec) {
    var self = this;
    if (!self.w || !self.ready) return Promise.resolve({ status: 0, error: self.info && self.info.error ? 'The server is not running because app.js failed to start:\n' + self.info.error : 'The server is not running. Press "Restart server".' });
    var s = Object.assign({}, spec); s.url = s.url || s.path; s.id = self.seq + 1;
    return self.call({ t: 'req', spec: s }, 9000, function (id) {
      return { id: id, status: 0, timeout: true, error: 'Your server stopped responding: this request was still running after 9 seconds, so the lab restarted the server. Look for a loop that never ends (while / for) in this route.' };
    });
  };
  Server.prototype.advance = function (ms) { if (!this.w || !this.ready) return Promise.resolve(); return this.call({ t: 'advance', ms: ms }, 4000, function () {}); };
  Server.prototype.routes = function () { if (!this.w || !this.ready) return Promise.resolve([]); return this.call({ t: 'routes' }, 4000, function () { return []; }); };
  Server.prototype.kill = function (why) {
    var self = this;
    if (self.w) { try { self.w.terminate(); } catch (e) {} URL.revokeObjectURL(self.url); }
    self.w = null; self.ready = false;
    Object.keys(self.pending).forEach(function (id) { var p = self.pending[id]; clearTimeout(p.t); p.res({ status: 0, error: why === 'restart' ? 'The server restarted before this request finished.' : 'The server stopped.' }); });
    self.pending = {};
    try { var h = self.o.getHost(); if (h && h.forceUnlock) h.forceUnlock(); } catch (e) {}
    if (why !== 'restart') self.setState('stopped');
  };
  Server.prototype.crash = function () {
    var self = this, code = self.code, env = self.env;
    if (self.crashing) return; self.crashing = true;
    self.kill('crash');
    self.o.onLog({ kind: 'sys', text: 'Server crashed (it stopped responding). Restarting it, like nodemon would…' });
    self.start(code, env).then(function () { self.crashing = false; });
  };

  return { bootPg: bootPg, onPgProgress: onPgProgress, deadHost: deadHost, Server: Server };
})();

;
/* API Lab UI: exercise pages (data-lab="exercise") and the sandbox (data-lab="sandbox"). */
(function () {
  'use strict';
  var root = document.querySelector('[data-lab]');
  if (!root) return;
  var MODE = root.getAttribute('data-lab');
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  var IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  var MOD = IS_MAC ? '⌘' : 'Ctrl';
  $$('[data-mod]').forEach(function (e) { e.textContent = MOD; });

  /* ---------------- hub state (synced through hub.js) ---------------- */
  var Hub = window.Hub || (function () {
    var S = { p: { lab: {} }, l: { code: {}, proj: {}, cur: null } };
    return { get S() { return S; }, persist: function () {}, onState: function () {}, act: function () {}, getSample: function () { return Promise.resolve(null); } };
  })();
  function L() { var S = Hub.S; S.l = S.l || {}; S.l.code = S.l.code || {}; S.l.proj = S.l.proj || {}; return S.l; }
  function P() { var S = Hub.S; S.p.lab = S.p.lab || {}; return S.p.lab; }

  /* ---------------- editor (CodeMirror 5, textarea fallback) ---------------- */
  function makeEditor(host, value, opt) {
    opt = opt || {};
    if (window.CodeMirror) {
      var cm = window.CodeMirror(host, {
        value: value, mode: opt.mode || 'javascript', lineNumbers: true, tabSize: 2, indentUnit: 2, indentWithTabs: false,
        matchBrackets: true, autoCloseBrackets: !opt.readOnly, readOnly: !!opt.readOnly, lineWrapping: false, viewportMargin: 30,
        extraKeys: {
          Tab: function (c) { if (c.somethingSelected()) c.indentSelection('add'); else c.replaceSelection('  ', 'end'); },
          'Shift-Tab': function (c) { c.indentSelection('subtract'); },
          'Ctrl-/': 'toggleComment', 'Cmd-/': 'toggleComment',
          'Ctrl-S': function () { keys.save(); }, 'Cmd-S': function () { keys.save(); },
          'Ctrl-Enter': function () { keys.send(); }, 'Cmd-Enter': function () { keys.send(); },
          'Shift-Ctrl-Enter': function () { keys.tests(); }, 'Shift-Cmd-Enter': function () { keys.tests(); },
        },
      });
      var marked = null;
      return {
        kind: 'cm', cm: cm,
        get: function () { return cm.getValue(); },
        set: function (v) { if (cm.getValue() !== v) cm.setValue(v); },
        onChange: function (fn) { cm.on('change', fn); },
        mark: function (line) { this.unmark(); if (line && line <= cm.lineCount()) { marked = line - 1; cm.addLineClass(marked, 'background', 'cm-err-line'); cm.scrollIntoView({ line: marked, ch: 0 }, 80); } },
        unmark: function () { if (marked != null) { cm.removeLineClass(marked, 'background', 'cm-err-line'); marked = null; } },
        refresh: function () { cm.refresh(); }, focus: function () { cm.focus(); },
        setReadOnly: function (ro) { cm.setOption('readOnly', ro); },
        setMode: function (m) { cm.setOption('mode', m); },
      };
    }
    var ta = document.createElement('textarea');
    ta.className = 'ed-fallback'; ta.value = value; ta.spellcheck = false; ta.readOnly = !!opt.readOnly;
    host.appendChild(ta);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && !ta.readOnly) { e.preventDefault(); var s = ta.selectionStart; ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = s + 2; ta.dispatchEvent(new Event('input')); }
    });
    return {
      kind: 'ta', get: function () { return ta.value; }, set: function (v) { ta.value = v; }, onChange: function (fn) { ta.addEventListener('input', fn); },
      mark: function () {}, unmark: function () {}, refresh: function () {}, focus: function () { ta.focus(); }, setReadOnly: function (ro) { ta.readOnly = ro; }, setMode: function () {},
    };
  }

  /* ---------------- tiny renderers ---------------- */
  function hlJson(text) {
    return esc(text).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, function (m, str, colon, kw, num) {
      if (str) return colon ? '<span class="j-k">' + str + '</span>' + colon : '<span class="j-s">' + str + '</span>';
      if (kw) return '<span class="j-b">' + kw + '</span>';
      return '<span class="j-n">' + num + '</span>';
    });
  }
  var SQLKW = /\b(SELECT|FROM|WHERE|AND|OR|NOT|INSERT|INTO|VALUES|UPDATE|SET|DELETE|RETURNING|JOIN|LEFT|RIGHT|INNER|OUTER|ON|GROUP BY|ORDER BY|LIMIT|OFFSET|HAVING|AS|IN|IS|NULL|BEGIN|COMMIT|ROLLBACK|FOR UPDATE|SKIP LOCKED|WITH|DISTINCT|COUNT|SUM|AVG|MIN|MAX|COALESCE|CASE|WHEN|THEN|ELSE|END|CREATE|TABLE|INDEX|PRIMARY KEY|REFERENCES|DEFAULT|CONFLICT|DO|NOTHING|ILIKE|LIKE|EXISTS|DESC|ASC|BETWEEN|OVER|PARTITION BY)\b/gi;
  function hlSql(text) { return esc(text).replace(SQLKW, function (m) { return '<b class="s-k">' + m + '</b>'; }); }
  function bytes(n) { return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'; }
  function statusClass(s) { return s === 0 ? 'st-0' : s < 300 ? 'st-2' : s < 400 ? 'st-3' : s < 500 ? 'st-4' : 'st-5'; }
  function pretty(body, json) { if (json !== undefined) return JSON.stringify(json, null, 2); return body || ''; }
  function copyText(text, btn) {
    function ok() { var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1300); }
    function fallback() { var pre = btn.closest('[data-copy-wrap]'); pre = pre && $('pre', pre); if (pre) { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = 'Selected: press ' + MOD + '+C'; } }
    try { navigator.clipboard.writeText(text).then(ok, fallback); } catch (e) { fallback(); }
  }
  function confirmInline(btn, question, yesLabel, fn) {
    if (btn._confirm) return;
    var box = document.createElement('span'); box.className = 'confirm';
    box.innerHTML = '<span>' + esc(question) + '</span><button type="button" class="btn-s danger">' + esc(yesLabel) + '</button><button type="button" class="btn-s">Cancel</button>';
    btn.hidden = true; btn._confirm = box; btn.parentNode.insertBefore(box, btn.nextSibling);
    function close() { box.remove(); btn.hidden = false; btn._confirm = null; }
    box.children[1].onclick = function () { close(); fn(); };
    box.children[2].onclick = close;
    box.children[1].focus();
  }

  /* ---------------- workspace state ---------------- */
  var CH = MODE === 'exercise' ? JSON.parse($('#lab-ch').textContent) : null;
  var W = { host: null, logs: [], logSeq: 0, errCount: 0, token: null, history: [], testing: false };
  var schemaNow = function () { return CH ? CH.schema : (curProj() || {}).s || ''; };
  var envNow = function () { return CH ? (CH.env || {}) : {}; };

  /* ---------------- console ---------------- */
  var con = $('[data-con]'), conList = $('[data-con-list]'), conCount = $('[data-ccount]'), conFilter = 'all';
  function addLog(e) {
    if (!e) return;
    if (e.kind === 'sql' && e.tag === 'lab') return;
    e.n = ++W.logSeq; e.time = new Date();
    W.logs.push(e); if (W.logs.length > 700) W.logs.splice(0, W.logs.length - 600);
    var isErr = e.kind === 'error' || (e.kind === 'console' && e.level === 'error') || (e.kind === 'sql' && e.error);
    if (isErr) { W.errCount++; paintConCount(); }
    if (conList && passes(e)) { var empty = $('.con-empty', conList); if (empty) empty.remove(); conList.insertAdjacentHTML('beforeend', logHtml(e)); trimDom(); if (con && !con.hidden) con.scrollTop = con.scrollHeight; }
    if (W.liveReq && (e.req === W.liveReq || e.tag === W.liveReq)) W.liveLogs.push(e);
  }
  function passes(e) {
    if (conFilter === 'all') return true;
    if (conFilter === 'sql') return e.kind === 'sql';
    if (conFilter === 'app') return e.kind !== 'sql';
    if (conFilter === 'err') return e.kind === 'error' || e.kind === 'warn' || (e.kind === 'console' && (e.level === 'error' || e.level === 'warn')) || (e.kind === 'sql' && !!e.error);
    return true;
  }
  function trimDom() { while (conList.children.length > 400) conList.removeChild(conList.firstChild); }
  function paintConCount() { if (conCount) { conCount.textContent = W.errCount ? W.errCount : ''; conCount.hidden = !W.errCount; } }
  function logHtml(e) {
    var t = e.time ? e.time.toTimeString().slice(0, 8) : '', rq = e.req || (e.kind === 'sql' && typeof e.tag === 'number' ? e.tag : null);
    var tail = '<span class="lg-t">' + t + (rq ? ' · req #' + rq : '') + '</span>';
    if (e.kind === 'sql') {
      var meta = [];
      if (e.params && e.params.length) meta.push('params ' + esc(JSON.stringify(e.params)));
      if (e.error) meta.push('<span class="bad">' + esc((e.error.code ? e.error.code + ' · ' : '') + e.error.message) + (e.error.detail ? ' · ' + esc(e.error.detail) : '') + '</span>');
      else meta.push(e.rowCount + ' row' + (e.rowCount === 1 ? '' : 's'));
      meta.push(e.ms + ' ms');
      if (e.cid && e.cid !== 'lab') meta.push('client ' + esc(String(e.cid).replace(/^c/, '')));
      return '<div class="lg lg-sql' + (e.error ? ' lg-bad' : '') + '"><span class="lg-k">SQL</span><div class="lg-b"><pre>' + hlSql(e.text.trim()) + '</pre><div class="lg-m">' + meta.join(' · ') + '</div></div>' + tail + '</div>';
    }
    var lvl = e.kind === 'console' ? e.level : e.kind;
    var label = { log: 'log', info: 'info', debug: 'debug', warn: 'warn', error: 'error', sys: 'lab' }[lvl] || lvl;
    return '<div class="lg lg-' + esc(lvl) + '"><span class="lg-k">' + esc(label) + '</span><div class="lg-b"><pre>' + esc(e.text) + '</pre></div>' + tail + '</div>';
  }
  function renderCon() {
    if (!conList) return;
    var list = W.logs.filter(passes).slice(-400);
    conList.innerHTML = list.length ? list.map(logHtml).join('') : '<div class="con-empty">Nothing here yet. <code>console.log()</code> output, warnings, errors and every SQL query your app runs show up here.</div>';
    if (con) con.scrollTop = con.scrollHeight;
  }
  $$('[data-cf]').forEach(function (b) { b.addEventListener('click', function () { conFilter = b.getAttribute('data-cf'); $$('[data-cf]').forEach(function (x) { x.classList.toggle('on', x === b); }); renderCon(); }); });
  var clr = $('[data-con-clear]'); if (clr) clr.addEventListener('click', function () { W.logs = []; W.errCount = 0; paintConCount(); renderCon(); });

  /* ---------------- server status ---------------- */
  var srvEl = $('[data-srv]'), edMsg = $('[data-edmsg]');
  function paintSrv(st, info) {
    if (!srvEl) return;
    var map = { running: ['ok', 'Server running'], error: ['bad', 'Server error'], stopped: ['idle', 'Server stopped'], starting: ['idle', 'Starting…'], db: ['idle', 'Loading PostgreSQL…'] };
    var m = map[st] || map.stopped;
    srvEl.className = 'srv srv-' + m[0];
    srvEl.innerHTML = '<i></i>' + esc(m[1]) + (st === 'running' && info && info.routes ? ' · ' + info.routes.length + ' route' + (info.routes.length === 1 ? '' : 's') : '');
    if (st === 'running') { W.routes = info && info.routes || []; paintRoutes(); }
    if (edMsg) {
      if (st === 'error' && info && info.error) {
        edMsg.hidden = false;
        edMsg.innerHTML = '<b>' + (info.syntax ? 'Syntax error' : 'app.js failed to start') + (info.line ? ' · line ' + info.line : '') + '</b><pre>' + esc(info.error) + '</pre>';
        if (ed && info.line) ed.mark(info.line);
      } else if (st === 'running') { edMsg.hidden = true; if (ed) ed.unmark(); }
    }
  }
  function paintRoutes() {
    var box = $('[data-routes]'); if (!box) return;
    var r = W.routes || [];
    box.innerHTML = r.length ? r.map(function (x) { return '<button type="button" class="rt" data-rt-m="' + esc(x[0]) + '" data-rt-p="' + esc(x[1]) + '"><b class="m m-' + esc(x[0]) + '">' + esc(x[0]) + '</b>' + esc(x[1]) + '</button>'; }).join('') : '<span class="muted">No routes yet.</span>';
    $$('.rt', box).forEach(function (b) { b.onclick = function () { var m = b.getAttribute('data-rt-m'); fillReq({ method: m === 'ALL' ? 'GET' : m, path: b.getAttribute('data-rt-p').replace(/\*\w*$/, '').replace(/:(\w+)/g, function (_, k) { return /id$/i.test(k) ? '1' : k; }) }); }; });
  }

  /* ---------------- boot database + server ---------------- */
  var dbBar = $('[data-dbload]');
  LabEngine.onPgProgress(function (p) { if (dbBar) { dbBar.hidden = p >= 1; $('i', dbBar).style.width = Math.round(p * 100) + '%'; $('span', dbBar).textContent = 'Loading PostgreSQL (runs in your browser) · ' + Math.round(p * 100) + '%'; } });
  var server = new LabEngine.Server({ getHost: function () { return W.host || LabEngine.deadHost('it is still loading'); }, onLog: addLog, onState: paintSrv });
  paintSrv('db');
  var dbP = LabEngine.bootPg().then(function (pg) {
    W.host = LabDbHost.createDbHost(pg, { onLog: addLog });
    return W.host;
  }, function (err) {
    W.host = LabEngine.deadHost(err && err.message || String(err)); W.dbError = err;
    if (dbBar) dbBar.hidden = true;
    var box = $('[data-dberr]');
    if (box) { box.hidden = false; box.innerHTML = '<b>PostgreSQL could not start in this browser.</b> ' + esc(err && err.message || err) + '<br>Exercises that only use Express still run. Try reloading, or a recent Chrome, Edge or Firefox.'; }
    addLog({ kind: 'error', text: 'PostgreSQL failed to start: ' + (err && err.stack || err) });
    return W.host;
  });
  function resetDb() { return dbP.then(function (h) { return h.reset(schemaNow()); }).then(function () { return true; }, function (e) { addLog({ kind: 'error', text: 'schema.sql failed: ' + (e.message || e) + (e.position ? ' (character ' + e.position + ')' : '') }); showSchemaError(e); return false; }); }
  function showSchemaError(e) { if (edMsg) { edMsg.hidden = false; edMsg.innerHTML = '<b>schema.sql failed</b><pre>' + esc((e.code ? e.code + ': ' : '') + (e.message || e)) + '</pre>'; } }
  function startServer(note) {
    paintSrv('starting');
    var code = currentCode();
    return dbP.then(function () { return server.start(code, envNow()); }).then(function (r) {
      if (r.superseded) return r;
      if (note) addLog({ kind: 'sys', text: r.ok ? note : 'app.js failed to start. See the message under the editor.' });
      return r;
    });
  }
  function ensureFresh() {
    if (server.state === 'running' && server.code === currentCode()) return Promise.resolve(true);
    if (server.starting) return server.starting;
    server.starting = startServer(server.code == null ? 'Server started.' : 'Code changed: server restarted (like nodemon). The database kept its data.').then(function (r) { server.starting = null; return r.ok; });
    return server.starting;
  }

  /* ---------------- code editor ---------------- */
  var ed = null, schemaEd = null, file = 'app';
  var edHost = $('[data-editor]');
  function codeKey() { return CH ? CH.id : null; }
  function initialCode() { if (CH) { var c = L().code[CH.id]; return typeof c === 'string' ? c : CH.starter; } var p = curProj(); return p ? p.c : ''; }
  function currentCode() { if (!ed) return initialCode(); if (MODE === 'sandbox' && file === 'schema') return W.appCode; return file === 'app' ? ed.get() : W.appCode; }
  var saveT = null;
  function saveCode(now) {
    clearTimeout(saveT);
    function doit() {
      if (CH) {
        var v = currentCode(), l = L();
        if (v === CH.starter) delete l.code[CH.id]; else l.code[CH.id] = v;
        W.loaded = v; Hub.persist('l');
      } else saveProject();
      paintSaved();
    }
    if (now) doit(); else saveT = setTimeout(doit, 700);
  }
  function paintSaved() { var s = $('[data-saved]'); if (s) { s.textContent = 'Saved'; s.classList.add('on'); clearTimeout(s._t); s._t = setTimeout(function () { s.classList.remove('on'); }, 1400); } }

  /* ---------------- request runner ---------------- */
  var rq = {
    method: $('[data-rq-method]'), path: $('[data-rq-path]'), body: $('[data-rq-body]'), headers: $('[data-rq-headers]'), form: $('[data-rq-form]'), out: $('[data-rs]'),
  };
  function headersText(h) { return Object.keys(h || {}).map(function (k) { return k + ': ' + h[k]; }).join('\n'); }
  function parseHeaders(t) {
    var o = {}; String(t || '').split('\n').forEach(function (line) { line = line.trim(); if (!line || line[0] === '#') return; var i = line.indexOf(':'); if (i > 0) o[line.slice(0, i).trim()] = line.slice(i + 1).trim(); });
    return o;
  }
  function withToken(h) {
    if (!W.token) return h; var o = {};
    Object.keys(h || {}).forEach(function (k) { o[k] = String(h[k]).replace('PASTE_TOKEN_HERE', W.token); });
    return o;
  }
  function fillReq(s) {
    if (!rq.method) return;
    rq.method.value = (s.method || 'GET').toUpperCase(); rq.path.value = s.path || '/';
    rq.body.value = s.body == null ? '' : typeof s.body === 'string' ? s.body : JSON.stringify(s.body, null, 2);
    rq.headers.value = headersText(withToken(s.headers));
    paintHeaderCount(); paintMethod();
    if (s.headers && Object.keys(s.headers).length) showReqTab('headers'); else showReqTab('body');
    showTool('req'); goMobile('tools');
  }
  function paintHeaderCount() { var c = $('[data-hcount]'); if (c) { var n = Object.keys(parseHeaders(rq.headers.value)).length; c.textContent = n || ''; c.hidden = !n; } }
  function paintMethod() { if (rq.method) rq.method.setAttribute('data-m', rq.method.value); var hasBody = !/^(GET|HEAD|DELETE|OPTIONS)$/.test(rq.method.value); if (rq.body) rq.body.placeholder = hasBody ? '{\n  "name": "Asha"\n}' : 'GET requests usually have no body.'; }
  function showReqTab(t) { $$('[data-rqt]').forEach(function (b) { var on = b.getAttribute('data-rqt') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); if (rq.body) { rq.body.hidden = t !== 'body'; rq.headers.hidden = t !== 'headers'; } }
  $$('[data-rqt]').forEach(function (b) { b.addEventListener('click', function () { showReqTab(b.getAttribute('data-rqt')); }); });
  if (rq.headers) rq.headers.addEventListener('input', paintHeaderCount);
  if (rq.method) rq.method.addEventListener('change', paintMethod);
  $$('[data-sample]').forEach(function (b) { b.addEventListener('click', function () { fillReq(CH.samples[+b.getAttribute('data-sample')]); }); });

  function currentSpec() {
    var path = rq.path.value.trim() || '/'; if (path[0] !== '/') path = '/' + path.replace(/^https?:\/\/[^/]+/, '');
    var spec = { method: rq.method.value, path: path, headers: parseHeaders(rq.headers.value) };
    var b = rq.body.value; if (b.trim() && !/^(GET|HEAD)$/.test(spec.method)) spec.body = b;
    return spec;
  }
  function send() {
    if (!rq.form) return;
    var spec = currentSpec(), btn = $('button[type=submit]', rq.form);
    var bodyWarn = '';
    if (spec.body) { try { JSON.parse(spec.body); } catch (e) { bodyWarn = 'The body is not valid JSON (' + e.message + '). It was sent exactly as typed.'; } }
    btn.disabled = true; rq.out.classList.add('busy');
    saveCode(true);
    ensureFresh().then(function () {
      W.liveReq = server.seq + 1; W.liveLogs = [];
      return server.request(spec);
    }).then(function (res) {
      var logs = W.liveLogs || []; W.liveReq = null;
      W.history.unshift({ spec: spec, status: res.status }); W.history = W.history.slice(0, 12); paintHistory();
      renderResponse(spec, res, logs, bodyWarn);
    }).then(function () { btn.disabled = false; rq.out.classList.remove('busy'); }, function (e) { btn.disabled = false; rq.out.classList.remove('busy'); addLog({ kind: 'error', text: 'Lab error: ' + (e && e.stack || e) }); });
  }
  if (rq.form) rq.form.addEventListener('submit', function (e) { e.preventDefault(); send(); });

  function findToken(j) {
    if (!j || typeof j !== 'object') return null;
    var keys = ['token', 'accessToken', 'access_token', 'jwt'];
    for (var i = 0; i < keys.length; i++) if (typeof j[keys[i]] === 'string' && j[keys[i]].length > 20) return j[keys[i]];
    if (j.data && typeof j.data === 'object') return findToken(j.data);
    return null;
  }
  function renderResponse(spec, res, logs, warn) {
    var out = rq.out;
    if (res.status === 0) {
      out.innerHTML = '<div class="rs-line"><span class="st st-0">No response</span></div><div class="rs-err"><pre>' + esc(res.error || 'Unknown error') + '</pre></div>' + logsBlock(logs);
      return;
    }
    var hdrs = res.headers || {}, size = new TextEncoder().encode(res.body || '').length;
    var tok = findToken(res.json);
    var h = '<div class="rs-line"><span class="st ' + statusClass(res.status) + '">' + res.status + ' ' + esc(res.statusText || '') + '</span><span class="rs-meta">' + res.ms + ' ms · ' + bytes(size) + '</span>' +
      (tok ? '<button type="button" class="btn-s ai" data-usetok>Use this token in later requests</button>' : '') + '</div>';
    if (warn) h += '<div class="rs-warn">' + esc(warn) + '</div>';
    if (res.status >= 500 && /text\/html/.test(String(hdrs['content-type'] || '')) && /<pre>/.test(res.body || '')) {
      var at = /app\.js:(\d+)/.exec(res.body);
      h += '<div class="rs-warn">This HTML page is Express\'s default error handler: your code threw an error and nothing caught it' + (at ? ' (see <b>app.js line ' + at[1] + '</b> in the trace below)' : '') + '. APIs usually add an error-handling middleware, <code>app.use((err, req, res, next) =&gt; …)</code>, that returns JSON instead.</div>';
    }
    h += '<div class="rs-tabs" role="tablist"><button type="button" class="on" data-rst="body">Body</button><button type="button" data-rst="headers">Headers <i>' + Object.keys(hdrs).length + '</i></button><button type="button" data-rst="logs">SQL &amp; logs <i>' + logs.length + '</i></button><button type="button" data-rst="react">Call it from React</button></div>';
    var bodyTxt = pretty(res.body, res.json);
    h += '<div data-rsp="body">' + (res.body ? '<pre class="rs-body">' + (res.json !== undefined ? hlJson(bodyTxt) : esc(bodyTxt)) + '</pre>' : '<div class="rs-none">Empty body' + (res.status === 204 ? ' (204 No Content never has one)' : res.status === 304 ? ' (304 Not Modified: the client reuses its cached copy)' : '') + '</div>') + '</div>';
    h += '<div data-rsp="headers" hidden><table class="rs-h">' + Object.keys(hdrs).sort().map(function (k) { return '<tr><th>' + esc(k) + '</th><td>' + esc([].concat(hdrs[k]).join(', ')) + '</td></tr>'; }).join('') + '</table></div>';
    h += '<div data-rsp="logs" hidden>' + logsBlock(logs) + '</div>';
    h += '<div data-rsp="react" hidden>' + reactBlock(spec) + '</div>';
    out.innerHTML = h;
    $$('[data-rst]', out).forEach(function (b) { b.onclick = function () { $$('[data-rst]', out).forEach(function (x) { x.classList.toggle('on', x === b); }); $$('[data-rsp]', out).forEach(function (p) { p.hidden = p.getAttribute('data-rsp') !== b.getAttribute('data-rst'); }); }; });
    var ut = $('[data-usetok]', out);
    if (ut) ut.onclick = function () {
      W.token = tok; var hd = parseHeaders(rq.headers.value), found = false;
      Object.keys(hd).forEach(function (k) { if (k.toLowerCase() === 'authorization') { hd[k] = 'Bearer ' + tok; found = true; } });
      if (!found) hd.Authorization = 'Bearer ' + tok;
      rq.headers.value = headersText(hd); paintHeaderCount();
      ut.textContent = 'Token saved: sent as Authorization: Bearer …'; ut.disabled = true;
    };
    wireCopy(out);
  }
  function logsBlock(logs) {
    if (!logs.length) return '<div class="rs-none">This request ran no SQL and logged nothing.</div>';
    return '<div class="rs-logs">' + logs.map(logHtml).join('') + '</div>';
  }
  function reactBlock(spec) {
    var url = 'http://localhost:3000' + spec.path, hd = Object.assign({}, spec.headers), hasBody = spec.body != null;
    var bodyJs = null; if (hasBody) { try { bodyJs = JSON.stringify(JSON.parse(spec.body), null, 2).replace(/\n/g, '\n  '); } catch (e) { bodyJs = JSON.stringify(spec.body); } }
    if (hasBody && !Object.keys(hd).some(function (k) { return k.toLowerCase() === 'content-type'; })) hd['Content-Type'] = 'application/json';
    function obj(o, ind) { var ks = Object.keys(o); if (!ks.length) return '{}'; return '{\n' + ks.map(function (k) { return ind + '  ' + (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)) + ': ' + JSON.stringify(o[k]) + ','; }).join('\n') + '\n' + ind + '}'; }
    var fetchCode = 'const res = await fetch(' + JSON.stringify(url) + ', {\n  method: ' + JSON.stringify(spec.method) + ',\n' +
      (Object.keys(hd).length ? '  headers: ' + obj(hd, '  ') + ',\n' : '') + (hasBody ? '  body: JSON.stringify(' + bodyJs + '),\n' : '') + '});\n' +
      'const data = res.status === 204 ? null : await res.json();\nif (!res.ok) throw new Error(data?.error ?? res.statusText);';
    var axHd = Object.assign({}, hd); Object.keys(axHd).forEach(function (k) { if (k.toLowerCase() === 'content-type') delete axHd[k]; });
    var m = spec.method.toLowerCase(), cfg = Object.keys(axHd).length ? '{ headers: ' + obj(axHd, '') + ' }' : '';
    var axCode = 'import axios from \'axios\';\n\n// axios throws for 4xx/5xx, so wrap the call in try/catch in your component\nconst { data, status } = await axios.' + (/^(get|delete|head|options)$/.test(m) ? m + '(' + JSON.stringify(url) + (cfg ? ', ' + cfg : '') + ')' : m + '(' + JSON.stringify(url) + ', ' + (bodyJs || 'undefined') + (cfg ? ', ' + cfg : '') + ')') + ';';
    var curl = 'curl -i -X ' + spec.method + ' "' + url + '"' + Object.keys(hd).map(function (k) { return ' \\\n  -H "' + k + ': ' + String(hd[k]).replace(/"/g, '\\"') + '"'; }).join('') + (hasBody ? ' \\\n  -d \'' + String(spec.body).replace(/'/g, "'\\''") + '\'' : '');
    return '<p class="rs-note">The same request from your React app (Vite dev server on port 5173 calling Express on 3000: remember <code>app.use(cors())</code> on the server).</p>' +
      [['fetch', fetchCode], ['axios', axCode], ['curl', curl]].map(function (x) { return '<div class="snip" data-copy-wrap><div class="snip-h"><b>' + x[0] + '</b><button type="button" class="btn-s" data-copy>Copy</button></div><pre>' + esc(x[1]) + '</pre></div>'; }).join('');
  }
  function wireCopy(box) { $$('[data-copy]', box).forEach(function (b) { b.onclick = function () { copyText($('pre', b.closest('[data-copy-wrap]')).textContent, b); }; }); }
  function paintHistory() {
    var box = $('[data-hist]'); if (!box) return;
    box.innerHTML = W.history.map(function (h, i) { return '<button type="button" data-h="' + i + '"><b class="m m-' + h.spec.method + '">' + h.spec.method + '</b><span>' + esc(h.spec.path) + '</span><i class="' + statusClass(h.status) + '">' + (h.status || '—') + '</i></button>'; }).join('');
    $$('[data-h]', box).forEach(function (b) { b.onclick = function () { var s = W.history[+b.getAttribute('data-h')].spec; fillReq({ method: s.method, path: s.path, headers: s.headers, body: s.body }); }; });
    var wrap = box.closest('details'); if (wrap) wrap.hidden = !W.history.length;
  }

  /* ---------------- tool tabs + mobile panes ---------------- */
  function showTool(t) {
    $$('[data-ttab]').forEach(function (b) { var on = b.getAttribute('data-ttab') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $$('[data-tpanel]').forEach(function (p) { p.hidden = p.getAttribute('data-tpanel') !== t; });
    if (t === 'console') renderCon();
    if (t === 'db') dbTables();
  }
  $$('[data-ttab]').forEach(function (b) { b.addEventListener('click', function () { showTool(b.getAttribute('data-ttab')); }); });
  function goMobile(p) {
    if (window.innerWidth > 920) return;
    root.setAttribute('data-m', p);
    $$('[data-mtab]').forEach(function (b) { var on = b.getAttribute('data-mtab') === p; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    if (p === 'code' && ed) setTimeout(function () { ed.refresh(); }, 0);
  }
  $$('[data-mtab]').forEach(function (b) { b.addEventListener('click', function () { goMobile(b.getAttribute('data-mtab')); window.scrollTo({ top: root.offsetTop - 70 }); }); });
  if (!root.getAttribute('data-m')) root.setAttribute('data-m', 'brief');

  /* ---------------- database browser ---------------- */
  var dbBox = $('[data-tpanel="db"]');
  function grid(rows, fields) {
    if (!rows || !rows.length) return '<div class="rs-none">No rows.</div>';
    var cols = fields && fields.length ? fields.map(function (f) { return f.name; }) : Object.keys(rows[0]);
    function cell(v) { if (v === null || v === undefined) return '<i class="null">NULL</i>'; if (v instanceof Date) return esc(v.toISOString()); if (typeof v === 'object') return esc(JSON.stringify(v)); return esc(String(v)); }
    return '<div class="grid-wrap"><table class="grid"><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.slice(0, 200).map(function (r) { return '<tr>' + cols.map(function (c) { return '<td>' + cell(r[c]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' + (rows.length > 200 ? '<div class="muted small">Showing 200 of ' + rows.length + ' rows.</div>' : '');
  }
  var curTable = null;
  function dbTables() {
    if (!dbBox) return;
    var list = $('[data-db-tables]', dbBox);
    dbP.then(function (h) {
      if (h.dead) { list.innerHTML = '<span class="bad">PostgreSQL is not available.</span>'; return; }
      return h.raw("SELECT c.relname AS t, c.reltuples::bigint AS est FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname").then(function (r) {
        var names = r.rows.map(function (x) { return x.t; });
        if (!names.length) { list.innerHTML = '<span class="muted">No tables. ' + (MODE === 'sandbox' ? 'Add CREATE TABLE statements to schema.sql and apply it.' : '') + '</span>'; $('[data-db-view]', dbBox).innerHTML = ''; return; }
        return Promise.all(names.map(function (n) { return h.raw('SELECT count(*)::int AS n FROM "' + n.replace(/"/g, '""') + '"').then(function (c) { return c.rows[0].n; }, function () { return '?'; }); })).then(function (counts) {
          list.innerHTML = names.map(function (n, i) { return '<button type="button" class="tb' + (n === curTable ? ' on' : '') + '" data-tb="' + esc(n) + '">' + esc(n) + ' <i>' + counts[i] + '</i></button>'; }).join('');
          $$('[data-tb]', list).forEach(function (b) { b.onclick = function () { curTable = b.getAttribute('data-tb'); dbTables(); }; });
          if (!curTable || names.indexOf(curTable) < 0) curTable = names[0];
          $$('[data-tb]', list).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tb') === curTable); });
          return h.raw('SELECT * FROM "' + curTable.replace(/"/g, '""') + '" ORDER BY 1 LIMIT 200').then(function (r2) { $('[data-db-view]', dbBox).innerHTML = '<div class="db-cap"><code>SELECT * FROM ' + esc(curTable) + ' ORDER BY 1 LIMIT 200</code></div>' + grid(r2.rows, r2.fields); });
        });
      });
    }).catch(function (e) { list.innerHTML = '<span class="bad">' + esc(e.message || e) + '</span>'; });
  }
  if (dbBox) {
    $('[data-db-refresh]', dbBox).addEventListener('click', dbTables);
    var dbReset = $('[data-db-reset]', dbBox);
    dbReset.addEventListener('click', function () {
      confirmInline(dbReset, 'Wipe the data and re-run schema.sql?', 'Yes, reset', function () {
        server.kill('restart'); resetDb().then(function (ok) { if (ok) addLog({ kind: 'sys', text: 'Database reset from schema.sql.' }); return startServer(); }).then(dbTables);
      });
    });
    var sqlForm = $('[data-db-sql]', dbBox), sqlTa = $('textarea', sqlForm), sqlOut = $('[data-db-out]', dbBox);
    sqlForm.addEventListener('submit', function (e) {
      e.preventDefault(); var q = sqlTa.value.trim(); if (!q) return;
      dbP.then(function (h) { return h.raw(q, []); }).then(function (r) {
        sqlOut.innerHTML = '<div class="db-cap">' + esc(r.command) + ' · ' + r.rowCount + ' row' + (r.rowCount === 1 ? '' : 's') + '</div>' + (r.rows.length ? grid(r.rows, r.fields) : '');
        dbTables();
      }, function (e2) { sqlOut.innerHTML = '<div class="rs-err"><pre>' + esc((e2.code ? e2.code + ': ' : '') + (e2.message || e2) + (e2.detail ? '\n' + e2.detail : '') + (e2.hint ? '\nHint: ' + e2.hint : '')) + '</pre></div>'; });
    });
    sqlTa.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sqlForm.requestSubmit ? sqlForm.requestSubmit() : sqlForm.dispatchEvent(new Event('submit')); } });
  }

  /* ---------------- keyboard ---------------- */
  var keys = {
    save: function () { saveCode(true); if (server.code != null && currentCode() !== server.code) ensureFresh(); },
    send: function () { send(); },
    tests: function () { if (MODE === 'exercise') { showTool('tests'); goMobile('tools'); runTests(); } },
  };
  document.addEventListener('keydown', function (e) {
    var mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); keys.save(); }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); keys.tests(); }
    else if (e.key === 'Enter' && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-db-sql],[data-noenter]'))) { e.preventDefault(); keys.send(); }
  });

  /* ================= exercise mode ================= */
  function runTests() {}
  if (MODE === 'exercise') initExercise(); else initSandbox();

  function initExercise() {
    var tsList = $('[data-ts-list]'), tsSum = $('[data-ts-sum]'), tsCount = $('[data-tcount]'), runBtn = $('[data-run-tests]'), passBox = $('[data-pass]');
    ed = makeEditor(edHost, initialCode(), { mode: 'javascript' });
    W.loaded = ed.get();
    ed.onChange(function () { saveCode(); });
    var schemaHost = $('[data-schema-view]');
    $$('[data-file]').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-file');
        $$('[data-file]').forEach(function (x) { x.classList.toggle('on', x === b); });
        edHost.hidden = f !== 'app'; schemaHost.hidden = f !== 'schema';
        if (f === 'schema' && !schemaEd) schemaEd = makeEditor(schemaHost, CH.schema || '-- This exercise has no database tables.', { mode: 'text/x-pgsql', readOnly: true });
        if (f === 'schema' && schemaEd) schemaEd.refresh(); else ed.refresh();
      });
    });

    resetDb().then(function () { return startServer('Server started. Send a request or run the tests.'); });

    var rs = $('[data-act="restart"]'); if (rs) rs.addEventListener('click', function () { saveCode(true); startServer('Server restarted.'); });
    var rc = $('[data-act="reset-code"]');
    if (rc) rc.addEventListener('click', function () {
      confirmInline(rc, 'Replace your code with the starter?', 'Yes, reset', function () {
        L().code[CH.id + '~bak'] = ed.get(); ed.set(CH.starter); saveCode(true); startServer('Code reset to the starter. (Your previous code is kept: "Restore my code" in the Solution tab.)');
      });
    });
    var sb = $('[data-act="sandbox"]');
    if (sb) sb.addEventListener('click', function () {
      var l = L(), id = 'p' + Date.now().toString(36);
      l.proj[id] = { n: CH.title, s: CH.schema, c: ed.get(), r: (CH.samples || []).map(function (s) { return { label: s.label, method: s.method, path: s.path, headers: s.headers, body: s.body }; }), u: Date.now() };
      l.cur = id; Hub.persist('l');
      location.href = 'lab-sandbox.html';
    });

    /* brief tabs */
    $$('[data-btab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-btab');
        $$('[data-btab]').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
        $$('[data-bpanel]').forEach(function (p) { p.hidden = p.getAttribute('data-bpanel') !== t; });
        var bodyEl = $('.lb-body'); if (bodyEl) bodyEl.scrollTop = 0;
      });
    });
    $$('[data-goto-tab]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); var b = $('[data-btab="' + a.getAttribute('data-goto-tab') + '"]'); if (b) b.click(); }); });
    /* hints, one at a time */
    var hintBtn = $('[data-next-hint]');
    if (hintBtn) hintBtn.addEventListener('click', function () {
      var next = $$('[data-hint][hidden]')[0]; if (next) next.hidden = false;
      var left = $$('[data-hint][hidden]').length;
      hintBtn.textContent = left ? 'Show hint ' + (CH.hints.length - left + 1) : 'No more hints';
      hintBtn.disabled = !left;
    });
    /* solution gate */
    var solBtn = $('[data-show-sol]'), solBox = $('[data-sol]');
    if (solBtn) solBtn.addEventListener('click', function () {
      solBox.hidden = false; solBtn.closest('.gate').hidden = true;
      if (!W.solEd) W.solEd = makeEditor($('[data-sol-code]'), CH.solution, { readOnly: true });
      paintRestore();
    });
    var solLoad = $('[data-sol-load]');
    if (solLoad) solLoad.addEventListener('click', function () {
      confirmInline(solLoad, 'Your code will be kept as a backup.', 'Load solution', function () {
        L().code[CH.id + '~bak'] = ed.get(); ed.set(CH.solution); saveCode(true); paintRestore(); startServer('Solution loaded into the editor. Read it line by line, then run the tests.');
        goMobile('code');
      });
    });
    var solCopy = $('[data-sol-copy]'); if (solCopy) solCopy.addEventListener('click', function () { copyText(CH.solution, solCopy); });
    function paintRestore() {
      var r = $('[data-restore]'); if (!r) return; var bak = L().code[CH.id + '~bak'];
      r.hidden = typeof bak !== 'string';
      r.onclick = function () { var cur = ed.get(); ed.set(L().code[CH.id + '~bak']); L().code[CH.id + '~bak'] = cur; saveCode(true); startServer('Your previous code is back (and what was in the editor is now the backup).'); };
    }
    paintRestore();

    /* tests */
    function testHtml(t, r, i) {
      var cls = !r ? 'ts' : r.ok ? 'ts ok' : 'ts bad';
      var h = '<li class="' + cls + '"><div class="ts-h"><i aria-hidden="true">' + (!r ? '' : r.ok ? '✓' : '✗') + '</i><span>' + esc(t.name) + '</span>' + (r ? '<small>' + r.ms + ' ms</small>' : '') + '</div>';
      if (r && !r.ok) {
        h += '<ul class="ts-err">' + r.errors.slice(0, 4).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
        var ex = r.exchanges.slice(-2);
        if (ex.length) h += '<div class="ts-x">' + ex.map(function (x, j) {
          var res = x.res || {}, body = res.status === 0 ? (res.error || '') : pretty(res.body, res.json);
          return '<div class="tx"><div class="tx-h"><b class="m m-' + esc(x.req.method) + '">' + esc(x.req.method) + '</b><code>' + esc(x.req.path) + '</code><span>→</span><span class="st ' + statusClass(res.status) + '">' + (res.status || 'no response') + '</span><button type="button" class="btn-s" data-replay="' + i + ':' + (r.exchanges.length - ex.length + j) + '">Open in Request tab</button></div>' +
            (body ? '<pre>' + esc(body.length > 900 ? body.slice(0, 900) + '\n…' : body) + '</pre>' : '') + '</div>';
        }).join('') + '</div>';
      }
      return h + '</li>';
    }
    function paintTests(results) {
      W.results = results;
      tsList.innerHTML = CH.tests.map(function (t, i) { return testHtml(t, results && results[i], i); }).join('');
      $$('[data-replay]', tsList).forEach(function (b) {
        b.onclick = function () { var p = b.getAttribute('data-replay').split(':'), x = W.results[+p[0]].exchanges[+p[1]]; fillReq({ method: x.req.method, path: x.req.path, headers: x.req.headers, body: x.req.body }); };
      });
      var pass = results ? results.filter(function (r) { return r.ok; }).length : 0;
      tsSum.textContent = results ? pass + ' of ' + CH.tests.length + ' passing' : CH.tests.length + ' tests · not run yet';
      tsSum.className = 'ts-sum' + (results ? (pass === CH.tests.length ? ' good' : ' badc') : '');
      if (tsCount) { tsCount.textContent = results ? pass + '/' + CH.tests.length : ''; tsCount.hidden = !results; tsCount.className = results && pass === CH.tests.length ? 'good' : ''; }
    }
    paintTests(null);
    paintStatus();
    function paintStatus() {
      var st = P()[CH.id], el = $('[data-lab-status]');
      if (el) { el.hidden = !st; if (st) { el.className = 'lstat ' + (st.ok ? 'ok' : 'part'); el.textContent = st.ok ? 'Passed ✓' : 'Best: ' + st.b + '/' + st.t + ' tests'; } }
    }
    var io = {
      send: function (spec) { return server.request(spec); },
      sql: function (t, p) { return W.host.raw(t, p).then(function (r) { return r.rows; }); },
      advance: function (ms) { return server.advance(ms); },
      hmac: function (k, m) { return LabRuntime.hmacHex(k, m); },
    };
    runTests = function () {
      if (W.testing) return; W.testing = true;
      runBtn.disabled = true; runBtn.textContent = 'Running…'; passBox.hidden = true;
      saveCode(true);
      var code = currentCode(), partial = [];
      tsList.classList.add('running');
      addLog({ kind: 'sys', text: 'Running ' + CH.tests.length + ' tests on a fresh database and a fresh server…' });
      server.kill('restart');
      dbP.then(function () { return resetDb(); }).then(function () { return server.start(code, envNow()); }).then(function (st) {
        if (!st.ok) return CH.tests.map(function (t) { return { name: t.name, ok: false, ms: 0, errors: ['app.js failed to start: ' + String(st.error || '').split('\n')[0]], exchanges: [] }; });
        return LabTests.runSuite(CH.tests, io, function (r, k) { partial.push(r); paintTests(partial.concat([])); });
      }).then(function (results) {
        paintTests(results);
        var pass = results.filter(function (r) { return r.ok; }).length, all = pass === CH.tests.length;
        var rec = P()[CH.id] || { b: 0, t: CH.tests.length };
        var first = all && !rec.ok;
        rec.b = Math.max(rec.b || 0, pass); rec.t = CH.tests.length; rec.d = today(); if (all) rec.ok = 1;
        P()[CH.id] = rec; Hub.act(); Hub.persist('p'); paintStatus();
        if (all) { passBox.hidden = false; $('[data-pass-msg]', passBox).textContent = first ? 'All ' + CH.tests.length + ' tests pass. Exercise complete!' : 'All ' + CH.tests.length + ' tests pass.'; }
        addLog({ kind: 'sys', text: 'Tests finished: ' + pass + '/' + CH.tests.length + ' passing. The playground was reset to a fresh database.' });
        server.kill('restart');
        return resetDb().then(function () { return startServer(); });
      }).catch(function (e) { addLog({ kind: 'error', text: 'Test run failed: ' + (e && e.stack || e) }); }).then(function () {
        W.testing = false; runBtn.disabled = false; runBtn.textContent = 'Run tests'; tsList.classList.remove('running');
      });
    };
    runBtn.addEventListener('click', runTests);

    /* Claude review */
    var rvBtn = $('[data-codereview]'), rvOut = $('[data-codereview-out]');
    if (rvBtn) {
      Hub.getSample().then(function (s) { rvBtn.closest('.review').hidden = !s; });
      var ctl = null;
      rvBtn.addEventListener('click', function () {
        Hub.getSample().then(function (sample) {
          if (!sample) return;
          if (ctl) ctl.abort(); ctl = new AbortController();
          rvOut.hidden = false; rvOut.textContent = 'Reading your code…'; rvBtn.disabled = true;
          var res = W.results;
          var testsTxt = res ? res.map(function (r) { return (r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ': ' + r.errors.slice(0, 2).join(' | ')); }).join('\n') : 'Tests have not been run yet.';
          var tmp = document.createElement('div'); tmp.innerHTML = CH.brief;
          var prompt = 'You are a senior Node.js/PostgreSQL engineer reviewing a junior developer\'s Express API exercise. They use the PERN stack.\n\nExercise: ' + CH.title + '\nTask:\n' + tmp.textContent.trim() + '\n\nTheir app.js:\n```js\n' + ed.get() + '\n```\n\nAutomated test results:\n' + testsTxt +
            '\n\nWrite a code review in under 230 words, plain text (no markdown symbols), using exactly these headings, each on its own line:\nVerdict:\nBugs and failing tests:\nWhat would break in production:\nWhat an interviewer would ask next:\nPoint at line-level specifics in their code. If tests fail, explain the cause without pasting a full solution. Be encouraging and concrete.';
          sample(prompt, { signal: ctl.signal, cache: false, onText: function (x) { rvOut.innerHTML = fmtReview(x.text); } }).then(function (r) { rvOut.innerHTML = fmtReview(r.text); Hub.act(); Hub.persist('p'); }, function (e) {
            var c = e && e.code; rvOut.textContent = c === 'not_granted' ? 'Claude review wasn\'t allowed for this page.' : c === 'rate_limited' ? 'Too many requests right now. Try again in a minute.' : 'Couldn\'t get a review this time. Try again in a moment.';
          }).then(function () { rvBtn.disabled = false; });
        });
      });
    }
    function fmtReview(t) { return esc(t).split('\n').map(function (line) { return /^(Verdict|Bugs and failing tests|What would break in production|What an interviewer would ask next):/.test(line) ? '<b>' + line + '</b>' : line; }).join('<br>'); }

    /* keep editor in step with synced code when the learner hasn't typed since load */
    Hub.onState(function () {
      var c = L().code[CH.id], want = typeof c === 'string' ? c : CH.starter;
      if (ed.get() === W.loaded && want !== W.loaded) { ed.set(want); W.loaded = want; }
      paintStatus();
    });
  }

  /* ================= sandbox mode ================= */
  function curProj() { var l = L(); return l.cur && l.proj[l.cur] ? l.proj[l.cur] : null; }
  function saveProject() {
    var p = curProj(); if (!p || !ed) return;
    if (file === 'app') p.c = ed.get(); else p.s = ed.get();
    if (file === 'schema') p.c = W.appCode;
    p.u = Date.now(); Hub.persist('l');
  }
  function initSandbox() {
    var TPL = JSON.parse($('#lab-tpl').textContent);
    var l = L();
    if (!curProj()) {
      var ids = Object.keys(l.proj).sort(function (a, b) { return (l.proj[b].u || 0) - (l.proj[a].u || 0); });
      if (ids.length) l.cur = ids[0]; else { newProject(TPL[0], true); }
    }
    var p = curProj();
    W.appCode = p.c;
    ed = makeEditor(edHost, p.c, { mode: 'javascript' });
    ed.onChange(function () { if (file === 'app') W.appCode = ed.get(); saveCode(); });
    function switchFile(f) {
      var pr = curProj(); saveProject();
      file = f;
      $$('[data-file]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-file') === f); });
      ed.setMode(f === 'app' ? 'javascript' : 'text/x-pgsql');
      ed.set(f === 'app' ? pr.c : pr.s);
      $('[data-apply-schema]').hidden = f !== 'schema';
      ed.refresh();
    }
    $$('[data-file]').forEach(function (b) { b.addEventListener('click', function () { switchFile(b.getAttribute('data-file')); }); });
    var restartBtn = $('[data-act="restart"]');
    restartBtn.addEventListener('click', function () { saveCode(true); startServer('Server restarted. The database kept its data.'); });
    var applyBtn = $('[data-apply-schema]');
    applyBtn.addEventListener('click', function () { saveCode(true); server.kill('restart'); resetDb().then(function (ok) { if (ok) addLog({ kind: 'sys', text: 'schema.sql applied: the database was rebuilt from it.' }); return startServer(); }).then(function () { if (!$('[data-tpanel="db"]').hidden) dbTables(); }); });

    function boot() { server.kill('restart'); return resetDb().then(function () { return startServer('Project "' + curProj().n + '" started on a fresh database.'); }); }
    boot();

    function paintProjects() {
      var l2 = L(), box = $('[data-projects]');
      var ids = Object.keys(l2.proj).sort(function (a, b) { return (l2.proj[b].u || 0) - (l2.proj[a].u || 0); });
      box.innerHTML = ids.map(function (id) {
        var pr = l2.proj[id];
        return '<li class="pj' + (id === l2.cur ? ' on' : '') + '"><button type="button" class="pj-o" data-open="' + id + '"><b>' + esc(pr.n) + '</b><small>' + (pr.u ? new Date(pr.u).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '') + '</small></button>' +
          '<span class="pj-a"><button type="button" class="btn-s" data-ren="' + id + '">Rename</button><button type="button" class="btn-s" data-del="' + id + '">Delete</button></span></li>';
      }).join('');
      $$('[data-open]', box).forEach(function (b) { b.onclick = function () { saveCode(true); L().cur = b.getAttribute('data-open'); Hub.persist('l'); openCurrent(); }; });
      $$('[data-del]', box).forEach(function (b) {
        b.onclick = function () {
          confirmInline(b, 'Delete this project?', 'Delete', function () {
            var id = b.getAttribute('data-del'), l3 = L(); delete l3.proj[id];
            if (l3.cur === id) { var rest = Object.keys(l3.proj); l3.cur = rest[0] || null; if (!l3.cur) newProject(TPL[0], true); openCurrent(); }
            Hub.persist('l'); paintProjects();
          });
        };
      });
      $$('[data-ren]', box).forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-ren'), li = b.closest('li'), pr = L().proj[id];
          li.innerHTML = '<form class="pj-ren"><input value="' + esc(pr.n) + '" maxlength="60" aria-label="Project name"><button class="btn-s solid">Save</button></form>';
          var f = $('form', li), inp = $('input', li); inp.focus(); inp.select();
          f.onsubmit = function (e) { e.preventDefault(); var v = inp.value.trim(); if (v) { pr.n = v; pr.u = Date.now(); Hub.persist('l'); } paintProjects(); paintTitle(); };
        };
      });
    }
    function paintTitle() { var t = $('[data-proj-title]'); if (t) t.textContent = curProj().n; }
    function openCurrent() {
      var pr = curProj(); file = 'app'; W.appCode = pr.c;
      $$('[data-file]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-file') === 'app'); });
      ed.setMode('javascript'); ed.set(pr.c); $('[data-apply-schema]').hidden = true;
      paintProjects(); paintTitle(); paintSaved2(); W.logs = []; W.errCount = 0; paintConCount(); renderCon(); boot();
      goMobile('code');
    }
    function newProject(t, silent) {
      var l3 = L(), id = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 99);
      l3.proj[id] = { n: t.name, s: t.schema, c: t.code, r: t.requests || [], u: Date.now() };
      l3.cur = id; Hub.persist('l');
      if (!silent) openCurrent();
    }
    $$('[data-tpl]').forEach(function (b) { b.addEventListener('click', function () { saveCode(true); newProject(TPL[+b.getAttribute('data-tpl')]); }); });
    $$('[data-idea]').forEach(function (b) {
      b.addEventListener('click', function () {
        var idea = JSON.parse(b.getAttribute('data-idea')), base = TPL[0];
        saveCode(true);
        newProject({ name: idea.t, schema: '-- ' + idea.t + '\n-- Design your tables here, then press "Apply schema".\n', code: '/*\n  Scenario: ' + idea.t + '\n  ' + idea.d.replace(/\n/g, '\n  ') + '\n\n  Before coding, write down: the resources, the endpoints (method + path),\n  the status codes, and the tables. Then build it one endpoint at a time.\n*/\n' + base.code });
      });
    });
    /* saved requests */
    function paintSaved2() {
      var box = $('[data-saved-reqs]'), pr = curProj(); if (!box) return;
      var r = pr.r || [];
      box.innerHTML = r.length ? r.map(function (x, i) { return '<span class="sv"><button type="button" class="chipb" data-sv="' + i + '"><b class="m m-' + esc(x.method) + '">' + esc(x.method) + '</b>' + esc(x.label || x.path) + '</button><button type="button" class="sv-x" data-svx="' + i + '" aria-label="Remove saved request">×</button></span>'; }).join('') : '<span class="muted small">Saved requests for this project appear here.</span>';
      $$('[data-sv]', box).forEach(function (b) { b.onclick = function () { fillReq(curProj().r[+b.getAttribute('data-sv')]); }; });
      $$('[data-svx]', box).forEach(function (b) { b.onclick = function () { curProj().r.splice(+b.getAttribute('data-svx'), 1); curProj().u = Date.now(); Hub.persist('l'); paintSaved2(); }; });
    }
    var saveReq = $('[data-save-req]');
    if (saveReq) saveReq.addEventListener('click', function () {
      var spec = currentSpec(), pr = curProj(); pr.r = pr.r || [];
      var item = { label: spec.method + ' ' + spec.path, method: spec.method, path: spec.path, headers: spec.headers };
      if (spec.body) { try { item.body = JSON.parse(spec.body); } catch (e) { item.body = spec.body; } }
      pr.r.push(item); pr.r = pr.r.slice(-16); pr.u = Date.now(); Hub.persist('l'); paintSaved2();
    });
    var exportBtn = $('[data-export]');
    if (exportBtn) exportBtn.addEventListener('click', function () {
      saveCode(true);
      var pr = curProj(), box = $('[data-export-out]');
      box.hidden = !box.hidden; if (box.hidden) return;
      var pkg = JSON.stringify({ name: pr.n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lab-api', version: '1.0.0', type: 'commonjs', scripts: { dev: 'node --watch server.js' }, dependencies: { express: '^5.1.0', pg: '^8.13.0', cors: '^2.8.5', bcryptjs: '^3.0.2', jsonwebtoken: '^9.0.2', dotenv: '^16.4.5' } }, null, 2);
      var files = [
        ['db.js', "const { Pool } = require('pg');\nrequire('dotenv').config();\n\n// DATABASE_URL=postgres://postgres:postgres@localhost:5432/mydb\nmodule.exports = new Pool({ connectionString: process.env.DATABASE_URL });"],
        ['app.js', pr.c],
        ['server.js', "const app = require('./app');\nconst PORT = process.env.PORT || 3000;\napp.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));"],
        ['schema.sql', pr.s + '\n-- psql "$DATABASE_URL" -f schema.sql'],
        ['package.json', pkg],
      ];
      box.innerHTML = '<p class="small">Run this project on your machine: create a folder with these five files, then <code>npm install</code>, <code>psql "$DATABASE_URL" -f schema.sql</code> and <code>npm run dev</code>.</p>' + files.map(function (f) { return '<div class="snip" data-copy-wrap><div class="snip-h"><b>' + f[0] + '</b><button type="button" class="btn-s" data-copy>Copy</button></div><pre>' + esc(f[1]) + '</pre></div>'; }).join('');
      wireCopy(box);
    });
    paintProjects(); paintTitle(); paintSaved2();
    Hub.onState(function () { paintProjects(); });
  }
})();
