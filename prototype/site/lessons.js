/* Backend Hub · interactive lesson helpers (charts, quizzes, controls) */
(function(){
  var L = window.LSN = {};
  L.$ = function(s, r){ return (r||document).querySelector(s); };
  L.$$ = function(s, r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); };
  L.reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  L.css = function(name){ return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };
  L.esc = function(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); };
  L.fmt = function(n, d){ if(!isFinite(n)) return '–'; return n >= 1000 && !d ? Math.round(n).toLocaleString('en-IN') : n.toFixed(d||0); };
  // seeded random so comparisons are fair
  L.rng = function(seed){ var s = seed >>> 0 || 1; return function(){ s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

  // segmented control: <div class="seg" data-seg="name"><button data-v="x">..</button></div>
  L.seg = function(el, onChange){
    var btns = L.$$('button', el);
    function set(v, quiet){ btns.forEach(function(b){ b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'); }); el.dataset.value = v; if(!quiet && onChange) onChange(v); }
    btns.forEach(function(b){ b.type = 'button'; b.addEventListener('click', function(){ set(b.dataset.v); }); });
    var init = (btns.filter(function(b){ return b.getAttribute('aria-pressed') === 'true'; })[0] || btns[0]);
    set(init.dataset.v, true);
    return { get: function(){ return el.dataset.value; }, set: set };
  };
  // range with live <output>: L.range('id', fmt, onInput)
  L.range = function(id, fmt, cb){
    var r = document.getElementById(id), o = document.querySelector('output[for="'+id+'"]');
    function up(init){ if(o) o.textContent = fmt ? fmt(+r.value) : r.value; if(cb && init !== true) cb(+r.value); }
    r.addEventListener('input', up); up(true);
    return { get: function(){ return +r.value; }, el: r };
  };

  // simple line chart on a canvas. series: [{data:[], color:'#..', label}], opts: {max, min, fmt, marks:[{x,label}]}
  L.chart = function(cv, series, opts){
    opts = opts || {};
    var dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if(!w || !h) return;
    if(cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)){ cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr); }
    var c = cv.getContext('2d'); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,w,h);
    var padL = 44, padR = 10, padT = 10, padB = opts.xlab ? 22 : 10;
    var n = opts.n || Math.max.apply(null, series.map(function(s){ return s.data.length; }).concat([2]));
    var max = opts.max; if(max == null){ max = 0; series.forEach(function(s){ s.data.forEach(function(v){ if(v > max) max = v; }); }); max = max ? niceMax(max) : 1; }
    var min = opts.min || 0;
    var muted = L.css('--muted') || '#5A6678', line = L.css('--line') || '#DCE2EC';
    c.font = '11px "JetBrains Mono", monospace'; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
    for(var g = 0; g <= 4; g++){
      var y = padT + (h - padT - padB) * g / 4, val = max - (max - min) * g / 4;
      c.beginPath(); c.moveTo(padL, Math.round(y)+.5); c.lineTo(w - padR, Math.round(y)+.5); c.stroke();
      c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText(opts.fmt ? opts.fmt(val) : shortNum(val), padL - 6, y);
    }
    if(opts.xlab){ c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(opts.xlab[0], padL, h - 6); c.textAlign = 'right'; c.fillText(opts.xlab[1], w - padR, h - 6); }
    function X(i){ return padL + (w - padL - padR) * i / Math.max(n - 1, 1); }
    function Y(v){ return padT + (h - padT - padB) * (1 - (Math.min(v, max) - min) / (max - min || 1)); }
    (opts.marks || []).forEach(function(m){ c.strokeStyle = m.color || muted; c.setLineDash([4,4]); c.beginPath(); c.moveTo(X(m.x)+.5, padT); c.lineTo(X(m.x)+.5, h - padB); c.stroke(); c.setLineDash([]); if(m.label){ c.fillStyle = m.color || muted; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(m.label, X(m.x) + 4, padT + 2); } });
    series.forEach(function(s){
      if(!s.data.length) return;
      c.strokeStyle = s.color; c.lineWidth = s.width || 2; c.lineJoin = 'round';
      if(s.bars){
        c.fillStyle = s.color; var bw = Math.max(1, (w - padL - padR) / n - 1);
        s.data.forEach(function(v, i){ var y = Y(v); c.fillRect(padL + (w - padL - padR) * i / n, y, bw, h - padB - y); });
        return;
      }
      c.beginPath(); s.data.forEach(function(v, i){ if(i) c.lineTo(X(i), Y(v)); else c.moveTo(X(i), Y(v)); }); c.stroke();
      if(s.fill){ c.lineTo(X(s.data.length - 1), Y(min)); c.lineTo(X(0), Y(min)); c.closePath(); c.globalAlpha = .12; c.fillStyle = s.color; c.fill(); c.globalAlpha = 1; }
    });
  };
  function niceMax(v){ var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  function shortNum(v){ return v >= 1000 ? (v/1000).toFixed(v % 1000 ? 1 : 0) + 'k' : (Math.round(v*10)/10).toString(); }
  L.niceMax = niceMax;

  // quiz: items [{q, opts:[correct first...], why}] — options are shuffled once
  L.quiz = function(el, items){
    var r = L.rng(items.length * 7919 + items[0].q.length), score = 0, done = 0;
    el.innerHTML = items.map(function(it, qi){
      var order = it.opts.map(function(_, i){ return i; });
      for(var i = order.length - 1; i > 0; i--){ var j = Math.floor(r() * (i + 1)); var t = order[i]; order[i] = order[j]; order[j] = t; }
      return '<div class="lq" data-q="'+qi+'"><p class="q">'+(qi+1)+'. '+it.q+'</p><div class="opts">'+
        order.map(function(oi){ return '<button type="button" data-i="'+oi+'">'+it.opts[oi]+'</button>'; }).join('')+
        '</div><p class="why" hidden></p></div>';
    }).join('') + '<p class="lq-score" aria-live="polite"></p>';
    L.$$('.lq', el).forEach(function(box){
      var it = items[+box.dataset.q];
      L.$$('button', box).forEach(function(b){
        b.addEventListener('click', function(){
          var ok = b.dataset.i === '0';
          L.$$('button', box).forEach(function(x){ x.disabled = true; if(x.dataset.i === '0') x.classList.add('ok'); });
          if(!ok) b.classList.add('no');
          var why = L.$('.why', box); why.hidden = false; why.innerHTML = '<b>' + (ok ? 'Right. ' : 'Not quite. ') + '</b>' + it.why;
          done++; if(ok) score++;
          if(done === items.length) L.$('.lq-score', el).textContent = 'You got ' + score + ' of ' + items.length + '.' + (score === items.length ? ' Lesson mastered.' : ' Try the playground again for the ones you missed.');
        });
      });
    });
  };

  // run fn every frame while the element is visible (pauses off-screen)
  L.loop = function(el, step){
    var vis = true, last = 0, running = false;
    if('IntersectionObserver' in window){ new IntersectionObserver(function(es){ vis = es[0].isIntersecting; if(vis && running) req(); }).observe(el); }
    function frame(t){ if(!running || !vis){ last = 0; return; } var dt = last ? Math.min(t - last, 100) : 16; last = t; step(dt); req(); }
    var pending = false;
    function req(){ if(pending) return; pending = true; requestAnimationFrame(function(t){ pending = false; frame(t); }); }
    return { start: function(){ if(!running){ running = true; req(); } }, stop: function(){ running = false; }, get running(){ return running; } };
  };
})();
