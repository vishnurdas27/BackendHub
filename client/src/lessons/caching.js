// caching lab lesson: simulators and quiz.
// Ported from prototype/site/caching-lesson.html (the same lesson as the claude.ai
// artifact). mount() runs when the lesson opens: `lessonRoot` is the element
// that holds the lesson's markup, and LSN is the lesson kit (./kit.js). The
// code is the original's, kept as close as possible so the lesson behaves the
// same; only document lookups, timers and window listeners go through LSN.
export default function mount(lessonRoot, LSN) {
var L = LSN, $ = L.$;
/* ---------- 02 cache playground ---------- */
var N = 1000, DBCAP = 400;
function cdf(skew){ var w = [], t = 0; for(var i = 0; i < N; i++){ var v = skew ? 1 / Math.pow(i + 1, 1.05) : 1; t += v; w.push(t); } return w.map(function(x){ return x / t; }); }
var CDF = { true: cdf(true), false: cdf(false) };
function pick(c, r){ var lo = 0, hi = N - 1; while(lo < hi){ var m = (lo + hi) >> 1; if(c[m] < r) lo = m + 1; else hi = m; } return lo; }
var mode = L.seg($('#c-mode'), reset), wp = L.seg($('#c-wp'));
var rps = L.range('c-rps', function(v){ return v.toLocaleString('en-IN') + '/s'; });
var ttl = L.range('c-ttl', function(v){ return v + ' s'; });
var cap = L.range('c-cap', function(v){ return v + ' keys'; }, function(){ trim(); });
var wps = L.range('c-wps', function(v){ return v + '/s'; });
var skew = $('#c-skew');
var cache = new Map(), ver = new Int32Array(N), now = 0, util = 0, acc = 0;
var bucket = newB(), hist = [], last = null;
function newB(){ return { req: 0, hit: 0, db: 0, lat: 0, stale: 0 }; }
function trim(){ while(cache.size > cap.get()){ cache.delete(cache.keys().next().value); } }
function reset(){ cache.clear(); hist = []; bucket = newB(); last = null; draw(); }
$('#c-flush').addEventListener('click', function(){ cache.clear(); });
var slots = $('#c-slots'); slots.innerHTML = Array.from({length: 60}, function(_, i){ return '<span class="slot" title="Product #'+(i+1)+'">'+(i+1)+'</span>'; }).join('');
var slotEls = L.$$('.slot', slots);
function dbLat(){ var u = util; return u < .95 ? 5 / (1 - u) : 100 + (u - .95) * 2500; }
function step(dt){
  var sec = dt / 1000, c = CDF[skew.checked], aside = mode.get() === 'aside', T = ttl.get() * 1000;
  now += dt;
  acc += rps.get() * sec; var nReq = Math.floor(acc); acc -= nReq;
  var w = wps.get() * sec; var nW = Math.floor(w) + (Math.random() < w % 1 ? 1 : 0);
  var dbq = 0, policy = wp.get();
  for(var j = 0; j < nW; j++){
    var k = pick(c, Math.random()); ver[k]++; dbq++;
    if(!aside) continue;
    if(policy === 'del') cache.delete(k);
    else if(policy === 'wt'){ cache.delete(k); cache.set(k, { exp: now + T, v: ver[k] }); trim(); }
  }
  var lat = 0, hits = 0, stale = 0, dl = dbLat();
  for(var i = 0; i < nReq; i++){
    var key = pick(c, Math.random());
    if(aside){
      var e = cache.get(key);
      if(e && e.exp > now){ hits++; lat += .5; if(e.v < ver[key]) stale++; cache.delete(key); cache.set(key, e); continue; }
      cache.delete(key); cache.set(key, { exp: now + T, v: ver[key] }); if(cache.size > cap.get()) cache.delete(cache.keys().next().value);
    }
    dbq++; lat += .5 + dl;
  }
  // DB utilisation, smoothed
  var inst = sec > 0 ? (dbq / sec) / DBCAP : 0; util += (inst - util) * Math.min(1, sec * 4);
  bucket.req += nReq; bucket.hit += hits; bucket.db += dbq; bucket.lat += lat; bucket.stale += stale;
  bucket.t = (bucket.t || 0) + dt;
  if(bucket.t >= 1000){ hist.push(bucket); if(hist.length > 30) hist.shift(); last = bucket; bucket = newB(); draw(); }
  if((now / 250 | 0) !== ((now - dt) / 250 | 0)) paintSlots();
}
function paintSlots(){
  slotEls.forEach(function(el, k){ var e = cache.get(k), on = e && e.exp > now; el.style.background = on ? (e.v < ver[k] ? 'var(--warn)' : 'var(--sc)') : 'var(--tint)'; el.style.color = on ? 'var(--on-fill)' : 'var(--muted)'; });
}
function tile(id, txt, cls){ var t = $(id); t.className = 'tile2' + (cls ? ' ' + cls : ''); $('b', t).innerHTML = txt; }
function draw(){
  var b = last;
  if(b){
    var sec = b.t / 1000, hr = b.req ? b.hit / b.req * 100 : 0, dq = b.db / sec, al = b.req ? b.lat / b.req : 0, st = b.hit ? b.stale / b.req * 100 : 0;
    tile('#t-hit', mode.get() === 'none' ? '0<small>%</small>' : hr.toFixed(0) + '<small>%</small>', hr > 80 ? 'good' : hr < 40 ? 'bad' : 'warn');
    tile('#t-db', Math.round(dq).toLocaleString('en-IN') + '<small> / ' + DBCAP + '</small>', dq > DBCAP ? 'bad' : dq > DBCAP * .7 ? 'warn' : 'good');
    tile('#t-lat', al >= 1000 ? (al / 1000).toFixed(1) + '<small> s</small>' : al.toFixed(al < 10 ? 1 : 0) + '<small> ms</small>', al > 100 ? 'bad' : al > 20 ? 'warn' : 'good');
    tile('#t-stale', st.toFixed(st < 1 && st > 0 ? 2 : 1) + '<small>% of reads</small>', st > 1 ? 'bad' : st > 0 ? 'warn' : 'good');
  }
  L.chart($('#c-chart'), [
    { data: hist.map(function(b){ return b.req ? b.hit / b.req * 100 : 0; }), color: L.css('--good') },
    { data: hist.map(function(b){ return Math.min(200, b.db / (b.t / 1000) / DBCAP * 100); }), color: L.css('--bad') }
  ], { n: 30, max: 200, fmt: function(v){ return v + '%'; } });
}
var loop = L.loop($('#c-sim'), step);
var runBtn = $('#c-run');
runBtn.addEventListener('click', function(){ if(loop.running){ loop.stop(); runBtn.textContent = 'Run'; } else { loop.start(); runBtn.textContent = 'Pause'; } });
if(L.reduced){ runBtn.textContent = 'Run'; } else loop.start();
draw(); paintSlots();
LSN.on(window, 'resize', function(){ draw(); drawS(); drawJ(); });

/* ---------- 03 stampede ---------- */
var sMode = L.seg($('#s-mode'), drawS);
var sRps = L.range('s-rps', function(v){ return v + '/s'; }, function(){ drawS(); });
var sCost = L.range('s-cost', function(v){ return v + ' ms'; }, function(){ drawS(); });
function drawS(){
  if(!sMode) return;
  var r = sRps.get(), cost = sCost.get(), BIN = 50, NB = 40, EXP = 10;
  // naive: concurrent rebuilds slow the DB down, which widens the window
  var den = 1 - cost * r / 400000, c = den > .1 ? cost / den : cost * 10, melted = den <= .1;
  var naive = new Array(NB).fill(0), qN = Math.round(r * c / 1000);
  for(var i = 0; i < qN; i++){ var b = EXP + Math.floor((i / Math.max(qN, 1)) * c / BIN); if(b < NB) naive[b]++; }
  var m = sMode.get(), data = m === 'naive' ? naive : new Array(NB).fill(0);
  if(m !== 'naive') data[EXP] = 1;
  var q = m === 'naive' ? qN : 1, wait = m === 'naive' ? c : m === 'lock' ? cost : 1, stale = m === 'swr' ? Math.round(r * cost / 1000) : 0;
  tile('#s-q', q.toLocaleString('en-IN') + (melted && m === 'naive' ? '<small> DB melting</small>' : ''), q > 20 ? 'bad' : 'good');
  tile('#s-wait', wait >= 1000 ? (wait / 1000).toFixed(1) + '<small> s</small>' : Math.round(wait) + '<small> ms</small>', wait > cost * 1.2 ? 'bad' : wait > 50 ? 'warn' : 'good');
  tile('#s-stale', stale.toLocaleString('en-IN') + (stale ? '<small> for ' + cost + ' ms</small>' : ''), stale ? 'warn' : 'good');
  var peak = Math.max.apply(null, naive);
  L.chart($('#s-chart'), [{ data: data, color: L.css('--bad'), bars: true }], { n: NB, max: L.niceMax(Math.max(peak, 2)), marks: [{ x: EXP, label: 'TTL expires' }], xlab: ['-0.5 s', '+1.5 s'] });
}
/* jitter */
var jp = L.range('j-pct', function(v){ return '± ' + v + '%'; }, function(){ drawJ(); });
function drawJ(){
  if(!jp) return;
  var j = jp.get() / 100, bins = new Array(180).fill(0), r = L.rng(42);
  for(var k = 0; k < 10000; k++){ var t = 0; while(true){ t += 60 * (1 + (r() * 2 - 1) * j); if(t >= 180) break; bins[Math.floor(t)]++; } }
  var peak = Math.max.apply(null, bins);
  tile('#j-peak', peak.toLocaleString('en-IN') + '<small> / s</small>', peak > 2000 ? 'bad' : peak > 400 ? 'warn' : 'good');
  L.chart($('#j-chart'), [{ data: bins, color: L.css('--bad'), bars: true }], { n: 180, max: L.niceMax(Math.max(peak, 100)), xlab: ['0 s', '180 s'] });
}
drawS(); drawJ();

/* ---------- 04 eviction ---------- */
var eCap = L.range('e-cap', null, function(){ drawE(); });
var seq = $('#e-seq'); seq.addEventListener('input', drawE);
L.$$('[data-seq]').forEach(function(b){ b.addEventListener('click', function(){ seq.value = b.dataset.seq; drawE(); }); });
function simulate(keys, cap, pol){
  var c = [], meta = {}, out = [], t = 0;
  keys.forEach(function(k){
    t++; var hit = c.indexOf(k) >= 0, ev = null;
    if(hit){ meta[k].used = t; meta[k].n++; }
    else {
      if(c.length >= cap){
        var victim = c.slice().sort(function(a, b){
          if(pol === 'LRU') return meta[a].used - meta[b].used;
          if(pol === 'LFU') return (meta[a].n - meta[b].n) || (meta[a].used - meta[b].used);
          return meta[a].added - meta[b].added;
        })[0];
        c.splice(c.indexOf(victim), 1); ev = victim; delete meta[victim];
      }
      c.push(k); meta[k] = { used: t, n: 1, added: t };
    }
    out.push({ hit: hit, c: c.slice(), ev: ev });
  });
  return out;
}
function drawE(){
  var keys = seq.value.trim().toUpperCase().split(/[\s,]+/).filter(Boolean).slice(0, 40), cap = eCap.get();
  var pols = ['LRU', 'LFU', 'FIFO'], res = pols.map(function(p){ return simulate(keys, cap, p); });
  var h = '<tr><th>#</th><th>Get</th>' + pols.map(function(p){ return '<th>' + p + '</th>'; }).join('') + '</tr>';
  keys.forEach(function(k, i){
    h += '<tr><td>' + (i + 1) + '</td><td><b>' + L.esc(k) + '</b></td>' + res.map(function(r){
      var s = r[i]; return '<td style="background:' + (s.hit ? 'var(--good-bg)' : 'transparent') + '">' + (s.hit ? '<b style="color:var(--good)">hit</b> ' : '<span style="color:var(--bad)">miss</span> ') + '[' + s.c.map(L.esc).join(' ') + ']' + (s.ev ? ' <span style="color:var(--muted)">−' + L.esc(s.ev) + '</span>' : '') + '</td>';
    }).join('') + '</tr>';
  });
  $('#e-tbl').innerHTML = h;
  $('#e-sum').innerHTML = keys.length ? 'Hits: ' + pols.map(function(p, i){ return '<b>' + p + ' ' + res[i].filter(function(s){ return s.hit; }).length + '</b>'; }).join(' · ') + ' out of ' + keys.length + ' requests.' : 'Type some keys.';
}
drawE();

/* ---------- quiz ---------- */
L.quiz($('#c-quiz'), [
  { q: 'Your cache hit rate is 95%. Traffic doubles. What happens to database reads, roughly?', opts: ['They double too, because 5% of a bigger number is bigger', 'They stay the same, because the cache absorbs the growth', 'They drop, because a busier cache warms up faster', 'They go to zero'], why: 'Misses are a fixed share of traffic. Double the traffic and you double the 5% that reaches the database. Caching shrinks the load; it does not cap it.' },
  { q: 'Users see an old price for up to a minute after an admin edits it. Which change fixes this best without hurting hit rate much?', opts: ['Delete the cache key right after the UPDATE commits', 'Set the TTL to 1 second', 'Turn off the cache for products', 'Make the cache bigger'], why: 'Deleting the key on write means the next read rebuilds a fresh copy. A tiny TTL would also work but throws away most of your hits.' },
  { q: 'A hot key expires and 400 requests hit Postgres at once. What is the most direct fix?', opts: ['Single-flight: let one request rebuild while the others wait for its result', 'Add more API servers', 'Use a longer TTL', 'Switch from LRU to LFU'], why: 'The problem is many identical rebuilds at the same moment. Single-flight (or serve-stale-and-refresh) turns them into one query. A longer TTL only delays the stampede.' },
  { q: 'Why add random jitter to TTLs when warming many keys at once?', opts: ['So the keys do not all expire in the same second', 'So the cache uses less memory', 'So keys are evicted in LRU order', 'So reads are always fresh'], why: 'Keys set together with the same TTL expire together and cause a burst of misses. Jitter spreads the expiries over time.' },
  { q: 'A nightly report scans every row once. Afterwards your LRU cache hit rate collapses. Why?', opts: ['The scan touched each item once, pushing the genuinely hot items out', 'LRU caches cannot store report data', 'The TTL expired during the scan', 'The scan locked the cache'], why: 'LRU treats "used most recently" as "most valuable". A one-off scan makes every scanned item recent and evicts the real hot set. LFU, or keeping scans out of the cache, avoids this.' }
]);
}
