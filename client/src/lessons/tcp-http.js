// tcp-http lab lesson: simulators and quiz.
// Ported from prototype/site/tcp-http-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
export default function mount(lessonRoot, LSN) {
var L = LSN, $ = L.$;
function fms(ms){ return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms'; }
/* ---------- 01 handshake ---------- */
var FLOWS = {
  t12: { name: 'TCP + TLS 1.2', m: [['c', 'SYN', 'tcp'], ['s', 'SYN-ACK', 'tcp'], ['c', 'ACK + ClientHello', 'tls'], ['s', 'ServerHello, certificate', 'tls'], ['c', 'Key exchange, Finished', 'tls'], ['s', 'Finished', 'tls'], ['c', 'GET /api/orders', 'http'], ['s', '200 OK + JSON', 'http']] },
  t13: { name: 'TCP + TLS 1.3', m: [['c', 'SYN', 'tcp'], ['s', 'SYN-ACK', 'tcp'], ['c', 'ACK + ClientHello (key share)', 'tls'], ['s', 'ServerHello, certificate, Finished', 'tls'], ['c', 'Finished + GET /api/orders', 'http'], ['s', '200 OK + JSON', 'http']] },
  q: { name: 'QUIC (HTTP/3)', m: [['c', 'Initial: QUIC + TLS ClientHello', 'tls'], ['s', 'ServerHello, certificate, Finished', 'tls'], ['c', 'Finished + GET /api/orders', 'http'], ['s', '200 OK + JSON', 'http']] },
  q0: { name: 'QUIC 0-RTT resume', m: [['c', 'ClientHello + GET /api/orders (0-RTT)', 'http'], ['s', '200 OK + JSON', 'http']] }
};
var KC = { tcp: '#0D7A8A', tls: '#B46A00', http: '#2347C9' };
var hsMode = L.seg($('#hs-mode'), drawHS), hsRtt = L.range('hs-rtt', function(v){ return v + ' ms'; }, function(){ drawHS(); });
var hsTimers = [];
function drawHS(anim){
  hsTimers.forEach(clearTimeout); hsTimers = [];
  var F = FLOWS[hsMode.get()], rtt = hsRtt.get(), CX = 110, SX = 450, Y0 = 56, DY = 40, sv = '';
  sv += '<defs>' + Object.keys(KC).map(function(k){ return '<marker id="ah-' + k + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="' + KC[k] + '"/></marker>'; }).join('') + '</defs>';
  sv += '<text x="' + CX + '" y="22" text-anchor="middle" style="font:700 14px var(--f-display);fill:var(--ink)">Browser / client</text><text x="' + SX + '" y="22" text-anchor="middle" style="font:700 14px var(--f-display);fill:var(--ink)">API server</text>';
  sv += '<line x1="' + CX + '" y1="34" x2="' + CX + '" y2="' + (Y0 + F.m.length * DY + 12) + '" stroke="var(--diag-line)" stroke-width="2"/><line x1="' + SX + '" y1="34" x2="' + SX + '" y2="' + (Y0 + F.m.length * DY + 12) + '" stroke="var(--diag-line)" stroke-width="2"/>';
  for(var r = 1; r <= F.m.length / 2; r++){ var y = Y0 + r * 2 * DY; sv += '<line x1="40" y1="' + y + '" x2="' + CX + '" y2="' + y + '" stroke="var(--line)" stroke-dasharray="3 3"/><text x="38" y="' + (y + 4) + '" text-anchor="end" style="font:11px var(--f-mono);fill:var(--muted)">' + (r * rtt) + 'ms</text>'; }
  F.m.forEach(function(m, i){
    var y1 = Y0 + i * DY, y2 = y1 + DY, x1 = m[0] === 'c' ? CX : SX, x2 = m[0] === 'c' ? SX : CX, c = KC[m[2]], lx = (CX + SX) / 2, ly = (y1 + y2) / 2 - 9;
    sv += '<g class="hs-m" data-i="' + i + '"><line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + c + '" stroke-width="2.2" marker-end="url(#ah-' + m[2] + ')"/>' +
      '<text x="' + lx + '" y="' + ly + '" text-anchor="middle" style="font:600 12.5px var(--f-mono);fill:' + c + ';paint-order:stroke;stroke:var(--diag-bg);stroke-width:5px">' + L.esc(m[1]) + '</text></g>';
  });
  sv += '<g style="font:11px var(--f-mono)">' + [['tcp', 'TCP'], ['tls', 'TLS / QUIC crypto'], ['http', 'HTTP']].map(function(k, i){ return '<rect x="' + (120 + i * 140) + '" y="' + (Y0 + F.m.length * DY + 24) + '" width="10" height="10" rx="2" fill="' + KC[k[0]] + '"/><text x="' + (134 + i * 140) + '" y="' + (Y0 + F.m.length * DY + 33) + '" style="fill:var(--muted)">' + k[1] + '</text>'; }).join('') + '</g>';
  var svg = $('#hs-svg'); svg.setAttribute('viewBox', '0 0 560 ' + (Y0 + F.m.length * DY + 44)); svg.innerHTML = sv;
  if(anim && !L.reduced){ L.$$('.hs-m', svg).forEach(function(g, i){ g.style.opacity = 0; g.style.transition = 'opacity .35s'; hsTimers.push(LSN.setTimeout(function(){ g.style.opacity = 1; }, 150 + i * 650)); }); }
  var max = 4 * rtt / .78;
  $('#hs-sum').textContent = F.name + ': ' + (F.m.length / 2) + ' RTT = ' + fms(F.m.length / 2 * rtt);
  $('#hs-bars').innerHTML = Object.keys(FLOWS).map(function(k){ var n = FLOWS[k].m.length / 2, w = n * rtt / max * 100; return '<div class="lane" style="grid-template-columns:150px minmax(0,1fr)"><span>' + FLOWS[k].name + '</span><span class="tr"><i style="left:0;width:' + w + '%;background:' + (k === hsMode.get() ? 'var(--sc)' : 'var(--diag-line)') + '"></i><b style="position:absolute;left:calc(' + w + '% + 6px);top:0;font-size:12px;line-height:18px">' + n + ' RTT · ' + fms(n * rtt) + '</b></span></div>'; }).join('');
}
$('#hs-play').addEventListener('click', function(){ drawHS(true); });
drawHS(false);

/* ---------- 02 packet loss ---------- */
var plP = L.range('pl-p', function(v){ return v + '%'; }, function(){ drawPL(); }), plSeed = 11;
$('#pl-go').addEventListener('click', function(){ plSeed++; drawPL(); });
function drawPL(){
  var r = L.rng(plSeed * 97 + 3), p = plP.get() / 100, N = 12, OW = 40, RTO = 200, lost = [];
  for(var i = 0; i < N; i++) lost.push(r() < p);
  if(p > 0 && lost.every(function(x){ return !x; })) lost[3] = true;
  var tcp = [], udp = [], prev = 0;
  for(i = 0; i < N; i++){
    var s = i * 10, arr = lost[i] ? s + RTO + OW : s + OW, del = Math.max(arr, prev); prev = del;
    tcp.push({ s: s, lost: lost[i], arr: arr, del: del }); udp.push({ s: s, lost: lost[i], arr: s + OW });
  }
  var T = Math.max(prev, 160) * 1.05;
  function pc(t){ return (t / T * 100).toFixed(2) + '%'; }
  function seg(a, b, c){ return '<i style="left:' + pc(a) + ';width:' + pc(Math.max(b - a, 1)) + ';background:' + c + '"></i>'; }
  $('#pl-tl').innerHTML = tcp.map(function(x, i){ var h = '';
    if(x.lost){ h += seg(x.s, x.s + RTO, 'var(--bad)'); h += seg(x.s + RTO, x.arr, 'var(--sc)'); } else h += seg(x.s, x.arr, 'var(--sc)');
    if(x.del > x.arr) h += seg(x.arr, x.del, 'var(--warn)');
    return '<div class="lane" style="grid-template-columns:86px minmax(0,1fr)"><span>#' + (i + 1) + ' ' + Math.round(x.del) + 'ms</span><span class="tr">' + h + '</span></div>'; }).join('');
  $('#pl-ul').innerHTML = udp.map(function(x, i){ var h = x.lost ? seg(x.s, x.s + 20, 'var(--bad)') : seg(x.s, x.arr, 'var(--sc)');
    return '<div class="lane" style="grid-template-columns:86px minmax(0,1fr)"><span>#' + (i + 1) + ' ' + (x.lost ? 'lost' : Math.round(x.arr) + 'ms') + '</span><span class="tr">' + h + '</span></div>'; }).join('');
  var held = tcp.filter(function(x){ return !x.lost && x.del > x.arr; }).length, got = udp.filter(function(x){ return !x.lost; });
  $('#pl-tcp').textContent = '12 of 12 delivered · last at ' + Math.round(prev) + ' ms · ' + held + ' held back';
  $('#pl-udp').textContent = got.length + ' of 12 delivered · last at ' + (got.length ? Math.round(Math.max.apply(null, got.map(function(x){ return x.arr; }))) : 0) + ' ms';
}
drawPL();

/* ---------- 03 page load ---------- */
var RES = [['index.html', 30], ['app.css', 40], ['app.js', 180], ['vendor.js', 250], ['font.woff2', 60], ['hero.jpg', 120], ['p1.jpg', 80], ['p2.jpg', 70], ['p3.jpg', 75], ['p4.jpg', 60], ['p5.jpg', 85], ['p6.jpg', 65], ['p7.jpg', 90]];
var wRtt = L.range('w-rtt', function(v){ return v + ' ms'; }, function(){ drawW(); });
var wBw = L.range('w-bw', function(v){ return v + ' Mbps'; }, function(){ drawW(); });
var wLoss = L.range('w-loss', function(v){ return v + '%'; }, function(){ drawW(); });
var wVer = L.seg($('#w-ver'), function(){ drawW(); }), wSeed = 5;
$('#w-seed').addEventListener('click', function(){ wSeed++; drawW(); });
function sim(ver, rtt, bw, loss, seed){
  var r = L.rng(seed * 131 + 7), stallLen = 2 * rtt + 20, rate = bw / 8; // KB per ms
  var R = RES.map(function(x){ var hit = r() < 1 - Math.pow(1 - loss / 100, x[1] / 10); return { n: x[0], kb: x[1], left: x[1], hit: hit, at: .2 + .6 * r(), stalled: false, req: null, fb: null, done: null, until: 0, st: [] }; });
  var setup = ver === 'h3' ? rtt : 2 * rtt, conns = [{ ready: setup, busy: 0 }], tH = null, queue = [], h2stall = 0;
  R[0].req = setup; R[0].fb = setup + rtt; R[0].conn = conns[0];
  for(var t = 0; t < 60000; t++){
    // assign queued requests (HTTP/1.1)
    if(ver === 'h1') conns.forEach(function(c){ if(c.busy == null && c.ready <= t && queue.length){ var i = queue.shift(); c.busy = i; R[i].req = t; R[i].fb = t + rtt; R[i].conn = c; } });
    var active = R.filter(function(x){ return x.req != null && x.done == null && t >= x.fb && !(x.until > t) && !(ver === 'h2' && h2stall > t); });
    var share = active.length ? rate / active.length : 0;
    R.forEach(function(x, i){
      if(x.done != null){ return; }
      if(i > 0 && tH == null){ return; }
      var s;
      if(x.req == null || t < x.req) s = (ver === 'h1' && t < tH + 2 * rtt && queue.indexOf(i) < 5) || (i === 0) ? 'c' : 'q';
      else if(t < x.fb) s = 'w';
      else if(x.until > t || (ver === 'h2' && h2stall > t)) s = 's';
      else {
        s = 'd'; x.left -= share;
        if(x.hit && !x.stalled && (x.kb - x.left) / x.kb >= x.at){ x.stalled = true; if(ver === 'h2') h2stall = t + stallLen; else x.until = t + stallLen; }
        if(x.left <= 0){ x.done = t; if(x.conn) x.conn.busy = null; if(i === 0) discover(t); }
      }
      x.st.push(s);
    });
    if(R.every(function(x){ return x.done != null; })) break;
  }
  function discover(t){
    tH = t;
    if(ver === 'h1'){ conns[0].busy = null; R[0].conn = null; for(var k = 1; k < 6; k++) conns.push({ ready: t + 2 * rtt, busy: null }); for(var j = 1; j < R.length; j++) queue.push(j); }
    else R.forEach(function(x, j){ if(j){ x.req = t; x.fb = t + rtt; } });
  }
  return { res: R, total: Math.max.apply(null, R.map(function(x){ return x.done || 0; })) + 1, tH: tH };
}
var COL = { q: 'var(--tint)', c: 'var(--warn)', w: 'var(--diag-line)', d: 'var(--sc)', s: 'var(--bad)' };
function drawW(){
  if(!wVer) return;
  var rtt = wRtt.get(), bw = wBw.get(), loss = wLoss.get(), out = {}, names = { h1: 'HTTP/1.1', h2: 'HTTP/2', h3: 'HTTP/3' };
  ['h1', 'h2', 'h3'].forEach(function(v){ out[v] = sim(v, rtt, bw, loss, wSeed); });
  var T = Math.max(out.h1.total, out.h2.total, out.h3.total), best = Math.min(out.h1.total, out.h2.total, out.h3.total);
  $('#w-tot').innerHTML = ['h1', 'h2', 'h3'].map(function(v){ var w = out[v].total / T * 100; return '<div class="lane" style="grid-template-columns:80px minmax(0,1fr)"><span><b>' + names[v] + '</b></span><span class="tr" style="height:22px"><i style="left:0;width:' + w + '%;background:' + (out[v].total === best ? 'var(--good)' : 'var(--sc)') + '"></i><b style="position:absolute;left:calc(' + Math.min(w, 80) + '% + 6px);font-size:12.5px;line-height:22px">' + fms(out[v].total) + (out[v].total === best ? ' · fastest' : '') + '</b></span></div>'; }).join('');
  var S = out[wVer.get()];
  $('#w-wf').innerHTML = S.res.map(function(x){
    var h = '', i = 0, off = x.n === 'index.html' ? 0 : S.tH;
    while(i < x.st.length){ var c = x.st[i], j = i; while(j < x.st.length && x.st[j] === c) j++; h += '<i style="left:' + ((off + i) / T * 100).toFixed(2) + '%;width:' + Math.max((j - i) / T * 100, .3).toFixed(2) + '%;background:' + COL[c] + '"></i>'; i = j; }
    return '<div class="wf-r"><span>' + x.n + '</span><span class="tr" title="' + x.n + ' (' + x.kb + ' KB) done at ' + fms(x.done) + '">' + h + '</span></div>';
  }).join('') + '<div class="wf-r"><span></span><span style="display:flex;justify-content:space-between;color:var(--muted)"><span>0</span><span>' + fms(T) + '</span></span></div>';
}
drawW();

L.quiz($('#n-quiz'), [
  { q: 'With a 100 ms RTT, roughly how long until the first response byte on a brand-new HTTPS connection using TLS 1.3?', opts: ['About 300 ms: TCP handshake, TLS handshake, then the request', 'About 100 ms', 'About 50 ms', 'About 1 second'], why: 'One RTT for SYN / SYN-ACK, one for the TLS 1.3 handshake, one for the request and response. Reusing the connection skips the first two.' },
  { q: 'Why does TCP make the app wait when one packet is lost, even if later packets already arrived?', opts: ['TCP delivers bytes strictly in order, so later data waits until the gap is resent', 'The receiver deletes later packets', 'The sender stops sending completely', 'Routers hold the later packets'], why: 'This is head-of-line blocking. The later bytes sit in the receive buffer until the missing one arrives.' },
  { q: 'Which is a good fit for UDP?', opts: ['A live video call', 'Uploading a file to S3', 'A REST API request', 'A PostgreSQL connection'], why: 'In a call, a late frame is useless; it is better to skip it than wait. The others need every byte in order.' },
  { q: 'HTTP/2 fixed head-of-line blocking at the HTTP level. Why can a lossy network still hurt it?', opts: ['All streams share one TCP connection, so one lost packet stalls every stream', 'HTTP/2 does not compress headers', 'HTTP/2 opens too many connections', 'HTTP/2 cannot use TLS'], why: 'HTTP/2 multiplexes streams over one TCP connection. TCP itself still delivers in order, so a loss blocks them all. HTTP/3 over QUIC keeps streams independent.' },
  { q: 'Why does your Node API keep a pool of database connections instead of connecting per request?', opts: ['Each new connection costs handshake round trips (and auth); reusing one skips that', 'PostgreSQL only allows one connection', 'Pools make queries return fewer rows', 'TCP connections cannot be closed'], why: 'Connection setup is pure latency: TCP, often TLS, and PostgreSQL authentication. A pool pays it once and reuses connections, just like HTTP keep-alive.' }
]);
}
