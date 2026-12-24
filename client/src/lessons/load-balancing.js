// load-balancing lab lesson: simulators and quiz.
// Ported from prototype/site/load-balancing-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
export default function mount(lessonRoot, LSN) {
var L = LSN, $ = L.$;
/* ---------- 02 traffic playground ---------- */
var SRV = [{ n: 'A', cap: 8, w: 1 }, { n: 'B', cap: 8, w: 1 }, { n: 'C', cap: 8, w: 1 }, { n: 'D', cap: 16, w: 2 }];
SRV.forEach(function(s){ s.state = 'ok'; s.active = []; s.queue = []; s.inRot = true; s.fails = 0; s.oks = 0; s.served = 0; s.lat = 0; s.err = 0; s.win = { n: 0, lat: 0 }; });
var alg = L.seg($('#lb-alg'));
var rps = L.range('lb-rps', function(v){ return v + '/s'; });
var slow = L.range('lb-slow', function(v){ return v + '%'; });
var hc = $('#lb-hc');
hc.addEventListener('change', function(){ if(!hc.checked) SRV.forEach(function(s){ s.inRot = true; s.fails = 0; }); });
var host = $('#lb-srv');
host.innerHTML = SRV.map(function(s, i){ return '<div class="srv" data-i="' + i + '"><div class="srv-h"><b>Server ' + s.n + '</b><span class="hb">in rotation</span></div>' +
  '<small>' + s.cap + ' workers' + (s.w > 1 ? ' · big' : '') + '</small><div class="meter"><i></i></div><small class="act">0 busy</small><div class="meter qm"><i></i></div><small class="qn">0 queued</small><small class="st">–</small>' +
  '<div class="btns"><button class="btn-s" type="button" data-a="kill">Kill</button><button class="btn-s" type="button" data-a="slow">Slow</button><button class="btn-s" type="button" data-a="ok">Restore</button></div></div>'; }).join('');
L.$$('.srv', host).forEach(function(el){ var s = SRV[+el.dataset.i]; s.el = el;
  L.$$('[data-a]', el).forEach(function(b){ b.addEventListener('click', function(){
    var a = b.dataset.a;
    if(a === 'kill'){ s.state = 'down'; s.active.forEach(function(){ errs++; s.err++; }); s.active = []; s.queue.forEach(function(){ errs++; s.err++; }); s.queue = []; }
    else s.state = a;
    paint();
  }); }); });
var now = 0, acc = 0, rr = 0, wrrSeq = [0, 1, 2, 3, 3], errs = 0, lats = [], doneN = 0, hist = [], sec = { done: 0, err: 0, lats: [] }, hcT = 0;
var CLIENTS = 40, rngC = L.rng(7);
function choose(pool, client){
  var a = alg.get();
  if(a === 'rr'){ rr++; return pool[rr % pool.length]; }
  if(a === 'wrr'){ var seq = wrrSeq.filter(function(i){ return pool.indexOf(SRV[i]) >= 0; }); rr++; return SRV[seq[rr % seq.length]]; }
  if(a === 'lc'){ var best = null, bl = 1e9; pool.forEach(function(s){ var l = (s.active.length + s.queue.length) / s.cap; if(l < bl){ bl = l; best = s; } }); return best; }
  if(a === 'rand') return pool[Math.floor(Math.random() * pool.length)];
  var h = (client * 2654435761) >>> 0; return pool[h % pool.length];
}
function finish(s, rq){ var lat = now - rq.t; s.served++; s.win.n++; s.win.lat += lat; sec.done++; sec.lats.push(lat); }
function step(dt){
  now += dt;
  // health checks
  if(hc.checked){ hcT += dt; if(hcT >= 1000){ hcT -= 1000; SRV.forEach(function(s){
    if(s.state === 'down'){ s.oks = 0; if(++s.fails >= 2) s.inRot = false; } else { s.fails = 0; if(!s.inRot && ++s.oks >= 2) s.inRot = true; }
  }); } }
  // completions
  SRV.forEach(function(s){
    s.active = s.active.filter(function(rq){ if(rq.end <= now){ finish(s, rq); return false; } return true; });
    while(s.active.length < s.cap && s.queue.length){ var rq = s.queue.shift(); rq.end = now + rq.d * (s.state === 'slow' ? 6 : 1); s.active.push(rq); }
  });
  // arrivals
  acc += rps.get() * dt / 1000; var n = Math.floor(acc); acc -= n;
  var pool = SRV.filter(function(s){ return s.inRot; });
  for(var i = 0; i < n; i++){
    var client = Math.floor(rngC() * CLIENTS);
    var rq = { t: now, d: Math.random() * 100 < slow.get() ? 1500 : 80 + Math.random() * 80 };
    if(!pool.length){ errs++; sec.err++; continue; }
    var s = choose(pool, client);
    if(s.state === 'down'){ errs++; sec.err++; s.err++; continue; }
    if(s.active.length < s.cap){ rq.end = now + rq.d * (s.state === 'slow' ? 6 : 1); s.active.push(rq); }
    else if(s.queue.length < 60) s.queue.push(rq);
    else { errs++; sec.err++; s.err++; }
  }
  if(Math.floor(now / 1000) !== Math.floor((now - dt) / 1000)){ roll(); }
  if(Math.floor(now / 150) !== Math.floor((now - dt) / 150)) paint();
}
var lastSec = null;
function pct(a, p){ if(!a.length) return 0; a = a.slice().sort(function(x, y){ return x - y; }); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; }
function roll(){ var r = { done: sec.done, err: sec.err, p95: pct(sec.lats, .95), p50: pct(sec.lats, .5) }; hist.push(r); if(hist.length > 30) hist.shift(); lastSec = r; sec = { done: 0, err: 0, lats: [] };
  SRV.forEach(function(s){ s.avg = s.win.n ? s.win.lat / s.win.n : 0; s.rate = s.win.n; s.win = { n: 0, lat: 0 }; }); draw(); }
function tile(id, txt, cls){ var t = $(id); t.className = 'tile2' + (cls ? ' ' + cls : ''); $('b', t).innerHTML = txt; }
function paint(){
  SRV.forEach(function(s){ var el = s.el;
    el.className = 'srv' + (s.state === 'down' ? ' down' : s.state === 'slow' ? ' slow' : '');
    var hb = $('.hb', el); hb.textContent = s.inRot ? (s.state === 'down' ? 'in rotation (dead!)' : 'in rotation') : 'out of rotation'; hb.className = 'hb' + (s.inRot && s.state !== 'down' ? '' : ' out');
    $('.meter i', el).style.width = (s.active.length / s.cap * 100) + '%'; $('.act', el).textContent = s.active.length + ' / ' + s.cap + ' busy' + (s.state === 'slow' ? ' · 6× slower' : s.state === 'down' ? ' · not answering' : '');
    $('.meter.qm i', el).style.width = Math.min(100, s.queue.length / .6) + '%'; $('.qn', el).textContent = s.queue.length + ' queued';
    $('.st', el).textContent = (s.rate || 0) + ' req/s · avg ' + Math.round(s.avg || 0) + ' ms · ' + s.err + ' errors';
  });
}
function draw(){
  if(lastSec){ var tot = lastSec.done + lastSec.err;
    tile('#lb-tp', lastSec.done + '<small> req/s</small>');
    tile('#lb-p50', Math.round(lastSec.p50) + '<small> ms</small>', lastSec.p50 > 400 ? 'bad' : lastSec.p50 > 200 ? 'warn' : 'good');
    tile('#lb-p95', lastSec.p95 >= 1000 ? (lastSec.p95 / 1000).toFixed(1) + '<small> s</small>' : Math.round(lastSec.p95) + '<small> ms</small>', lastSec.p95 > 2500 ? 'bad' : lastSec.p95 > 1600 ? 'warn' : 'good');
    tile('#lb-err', (tot ? (lastSec.err / tot * 100).toFixed(1) : '0.0') + '<small>% (' + lastSec.err + '/s)</small>', lastSec.err ? 'bad' : 'good');
  }
  var mx = L.niceMax(Math.max(500, Math.max.apply(null, hist.map(function(h){ return h.p50; }).concat([0]))));
  L.chart($('#lb-chart'), [{ data: hist.map(function(h){ return h.p50; }), color: L.css('--sc') || '#6B4FD8' }, { data: hist.map(function(h){ return h.err / Math.max(1, rps.get()) * mx; }), color: L.css('--bad') }], { n: 30, max: mx, fmt: function(v){ return v >= 1000 ? (v / 1000) + 's' : v + 'ms'; } });
}
var loop = L.loop($('#lb-sim'), step), run = $('#lb-run');
run.addEventListener('click', function(){ if(loop.running){ loop.stop(); run.textContent = 'Run'; } else { loop.start(); run.textContent = 'Pause'; } });
if(L.reduced) run.textContent = 'Run'; else loop.start();
paint(); draw();
LSN.on(window, 'resize', draw);

/* ---------- 03 hashing ---------- */
var COLORS = ['#2347C9', '#C2373B', '#16865A', '#B46A00', '#6B4FD8', '#0D7A8A', '#B0127A', '#3D6B1F'];
function hash(str){ var h = 2166136261; for(var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
var KEYS = Array.from({ length: 60 }, function(_, i){ return 'user:' + (i + 1); });
var servers, nextId, prevMod, prevRing, vn = $('#h-vn');
function reset(){ servers = [1, 2, 3, 4].map(function(i){ return { name: 'S' + i, c: COLORS[i - 1] }; }); nextId = 5; prevMod = prevRing = null; drawH(null); }
function points(){ var pts = [], V = vn.checked ? 8 : 1; servers.forEach(function(s){ for(var v = 0; v < V; v++) pts.push({ s: s, h: hash(s.name + '#' + v) }); }); return pts.sort(function(a, b){ return a.h - b.h; }); }
function ownerRing(pts, k){ var h = hash(k); for(var i = 0; i < pts.length; i++) if(pts[i].h >= h) return pts[i].s.name; return pts[0].s.name; }
function drawH(what){
  var pts = points(), mod = {}, ring = {};
  KEYS.forEach(function(k){ mod[k] = servers[hash(k) % servers.length].name; ring[k] = ownerRing(pts, k); });
  function moved(prev, cur){ if(!prev) return null; return KEYS.filter(function(k){ return prev[k] !== cur[k]; }).length; }
  var mm = moved(prevMod, mod), rm = moved(prevRing, ring);
  function T(id, v){ var t = $(id); t.className = 'tile2' + (v == null ? '' : v / 60 > .4 ? ' bad' : v / 60 > .25 ? ' warn' : ' good'); $('b', t).innerHTML = v == null ? '–' : v + '<small> of 60 (' + Math.round(v / 60 * 100) + '%)</small>'; }
  T('#h-mod', mm); T('#h-ring-m', rm);
  $('#h-what').textContent = what || '60 keys (user:1 … user:60) spread over ' + servers.length + ' servers. Add or remove one to compare.';
  // ring svg
  var C = 160, R = 120, sv = '<circle cx="160" cy="160" r="120" fill="none" stroke="var(--diag-line)" stroke-width="2"/>', col = {};
  servers.forEach(function(s){ col[s.name] = s.c; });
  function xy(h, r){ var a = h / 4294967296 * Math.PI * 2 - Math.PI / 2; return [C + Math.cos(a) * r, C + Math.sin(a) * r]; }
  // arcs: colour each arc by owner
  pts.forEach(function(p, i){ var prev = pts[(i - 1 + pts.length) % pts.length], a0 = prev.h / 4294967296 * 360, a1 = p.h / 4294967296 * 360; if(a1 <= a0) a1 += 360;
    if(pts.length === 1){ a0 = 0; a1 = 359.9; }
    var s = xy(prev.h, R), e = xy(p.h, R), large = (a1 - a0) > 180 ? 1 : 0;
    sv += '<path d="M' + s[0].toFixed(1) + ' ' + s[1].toFixed(1) + ' A' + R + ' ' + R + ' 0 ' + large + ' 1 ' + e[0].toFixed(1) + ' ' + e[1].toFixed(1) + '" fill="none" stroke="' + p.s.c + '" stroke-width="7" opacity=".35"/>'; });
  KEYS.forEach(function(k){ var q = xy(hash(k), 100); sv += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.6" fill="' + col[ring[k]] + '"' + (prevRing && prevRing[k] !== ring[k] ? ' stroke="var(--ink)" stroke-width="1.6"' : '') + '><title>' + k + ' → ' + ring[k] + '</title></circle>'; });
  pts.forEach(function(p){ var q = xy(p.h, R); sv += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + (vn.checked ? 5 : 8) + '" fill="' + p.s.c + '" stroke="var(--paper)" stroke-width="2"/>'; if(!vn.checked){ var t = xy(p.h, R + 20); sv += '<text x="' + t[0].toFixed(1) + '" y="' + (t[1] + 4).toFixed(1) + '" text-anchor="middle" style="font:700 12px var(--f-mono);fill:' + p.s.c + '">' + p.s.name + '</text>'; } });
  sv += '<text x="160" y="156" text-anchor="middle" style="font:700 13px var(--f-display);fill:var(--ink)">hash ring</text><text x="160" y="174" text-anchor="middle" style="font:11px var(--f-mono);fill:var(--muted)">outlined dots just moved</text>';
  $('#h-ring').innerHTML = sv;
  var cnt = {}; KEYS.forEach(function(k){ cnt[ring[k]] = (cnt[ring[k]] || 0) + 1; });
  $('#h-dist').innerHTML = '<p class="note">Keys per server on the ring:</p>' + servers.map(function(s){ var c = cnt[s.name] || 0; return '<div class="lane"><span>' + s.name + ' ' + c + '</span><span class="tr"><i style="left:0;width:' + (c / 60 * 100 * 2.2).toFixed(1) + '%;max-width:100%;background:' + s.c + '"></i></span></div>'; }).join('');
  prevMod = mod; prevRing = ring;
}
$('#h-add').addEventListener('click', function(){ if(servers.length >= 8) return; var s = { name: 'S' + nextId, c: COLORS[(nextId - 1) % 8] }; nextId++; servers.push(s); drawH('Added ' + s.name + '. Now ' + servers.length + ' servers.'); });
$('#h-rm').addEventListener('click', function(){ if(servers.length <= 2) return; var s = servers.splice(1, 1)[0]; drawH('Removed ' + s.name + '. Now ' + servers.length + ' servers.'); });
$('#h-reset').addEventListener('click', reset);
vn.addEventListener('change', function(){ prevRing = null; prevMod = null; drawH(vn.checked ? 'Virtual nodes on: arcs are smaller and more even.' : 'Virtual nodes off: one point per server, so arcs (and load) are uneven.'); });
reset();

L.quiz($('#lb-quiz'), [
  { q: 'One of your servers is healthy but running a slow disk job, so it answers 6× slower. Which algorithm adapts automatically?', opts: ['Least connections', 'Round robin', 'Weighted round robin with equal weights', 'IP hash'], why: 'A slow server holds on to its requests longer, so its connection count stays high and least connections sends it less. The others ignore how busy a server is.' },
  { q: 'A server process crashed. Health checks run every 5 s and need 3 failures. Roughly how long do users keep getting errors from it?', opts: ['About 10 to 15 seconds', 'Zero, the load balancer notices instantly', 'Until someone restarts it manually', 'Exactly 5 seconds'], why: 'It takes several failed checks in a row before the server is removed. With a 5 s interval and 3 failures that is 10 to 15 s. L7 balancers can also retry failed requests on another server to hide this window.' },
  { q: 'You shard a cache across 10 nodes with hash(key) % 10 and add an 11th node. About how many keys now map to a different node?', opts: ['About 90%', 'About 10%', 'None', 'Exactly half'], why: 'Changing N changes the result of the modulo for almost every key, so nearly all keys move and the cache is effectively cold. Consistent hashing moves only about 1/11.' },
  { q: 'What do virtual nodes fix in consistent hashing?', opts: ['Uneven arcs, so some servers own much more of the ring than others', 'Slow hash functions', 'Servers that are down', 'Keys that are too long'], why: 'With one point per server, the gaps between points are random and uneven. Placing each server at many points averages the gaps out.' },
  { q: 'Your health check returns 200 whenever the process is running, but the database behind it is down and every real request fails. What is the problem?', opts: ['The check is too shallow: it should test the dependencies a real request needs', 'Health checks should use POST', 'The interval is too long', 'The load balancer is L4'], why: 'A deep(er) readiness check that touches the database would fail and take the server out. Be careful though: if every server shares the same broken database, removing them all does not help.' }
]);
}
