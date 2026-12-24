// The lesson kit: helpers every lesson script uses (charts, quizzes,
// controls, an animation loop). A port of prototype/site/lessons.js, with two
// changes for a single-page app:
//   - Lookups ($, $$, byId, range) search only the lesson's own element.
//   - Everything that would outlive the lesson (timers, window listeners, the
//     animation loop and its observer) is tracked, and destroy() undoes it
//     when the lesson closes. Listeners on the lesson's own elements need no
//     undoing: they go away with the elements.

import { VIZ_ICONS } from '../components/VizPlayer/vizIcons';
import { COLOURS, KIND, ease, lane, partial, pointAt, svgEl } from '../components/VizPlayer/vizGeometry';

export function createKit(root) {
  const cleanups = [];
  const timers = new Set();
  const L = {};

  L.root = root;
  L.$ = (s, r) => (r || root).querySelector(s);
  L.$$ = (s, r) => Array.prototype.slice.call((r || root).querySelectorAll(s));
  L.byId = (id) => root.querySelector(`#${CSS.escape(id)}`);
  L.reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Read from the lesson's element, so section colours set on it count too.
  // Theme colours are light-dark(…) or color-mix(…), which a canvas can't
  // use, so those are resolved to the colour the theme shows now.
  L.css = (name) => {
    const raw = getComputedStyle(root).getPropertyValue(name).trim();
    if (!/^(light-dark|color-mix)\(/.test(raw)) return raw;
    const probe = document.createElement('i');
    probe.style.cssText = `display:none;color:var(${name})`;
    root.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  };
  L.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  L.fmt = (n, d) => {
    if (!isFinite(n)) return '–';
    return n >= 1000 && !d ? Math.round(n).toLocaleString('en-IN') : n.toFixed(d || 0);
  };
  // Seeded random, so comparisons are fair.
  L.rng = (seed) => {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  };

  // ── Lifetime ──
  L.on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };
  L.setTimeout = (fn, ms, ...args) => {
    const id = setTimeout(() => { timers.delete(id); fn(...args); }, ms);
    timers.add(id);
    return id;
  };
  L.setInterval = (fn, ms, ...args) => {
    const id = setInterval(fn, ms, ...args);
    timers.add(id);
    return id;
  };
  L.onCleanup = (fn) => cleanups.push(fn);
  L.destroy = () => {
    // clearTimeout and clearInterval share ids, so either clears both kinds.
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
    while (cleanups.length) {
      try { cleanups.pop()(); } catch { /* keep undoing the rest */ }
    }
  };

  // Segmented control: <div class="seg"><button data-v="x">..</button></div>
  L.seg = (el, onChange) => {
    const btns = L.$$('button', el);
    function set(v, quiet) {
      btns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'));
      el.dataset.value = v;
      if (!quiet && onChange) onChange(v);
    }
    btns.forEach((b) => { b.type = 'button'; b.addEventListener('click', () => set(b.dataset.v)); });
    const init = btns.filter((b) => b.getAttribute('aria-pressed') === 'true')[0] || btns[0];
    set(init.dataset.v, true);
    return { get: () => el.dataset.value, set };
  };

  // Range with a live <output>: L.range('id', fmt, onInput)
  L.range = (id, fmt, cb) => {
    const r = L.byId(id);
    const o = root.querySelector(`output[for="${id}"]`);
    function up(init) {
      if (o) o.textContent = fmt ? fmt(+r.value) : r.value;
      if (cb && init !== true) cb(+r.value);
    }
    r.addEventListener('input', up);
    up(true);
    return { get: () => +r.value, el: r };
  };

  // Line or bar chart on a canvas. series: [{data:[], color, bars, fill, width}],
  // opts: {max, min, n, fmt, xlab:[left,right], marks:[{x, label, color}]}
  L.chart = (cv, series, opts) => {
    opts = opts || {};
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const padL = 44, padR = 10, padT = 10, padB = opts.xlab ? 22 : 10;
    const n = opts.n || Math.max(...series.map((s) => s.data.length).concat([2]));
    let max = opts.max;
    if (max == null) {
      max = 0;
      series.forEach((s) => s.data.forEach((v) => { if (v > max) max = v; }));
      max = max ? niceMax(max) : 1;
    }
    const min = opts.min || 0;
    const muted = L.css('--muted') || '#5A6678';
    const line = L.css('--line') || '#DCE2EC';
    c.font = '11px "JetBrains Mono", monospace';
    c.fillStyle = muted;
    c.strokeStyle = line;
    c.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padT + (h - padT - padB) * g / 4;
      const val = max - (max - min) * g / 4;
      c.beginPath(); c.moveTo(padL, Math.round(y) + 0.5); c.lineTo(w - padR, Math.round(y) + 0.5); c.stroke();
      c.textAlign = 'right'; c.textBaseline = 'middle';
      c.fillText(opts.fmt ? opts.fmt(val) : shortNum(val), padL - 6, y);
    }
    if (opts.xlab) {
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(opts.xlab[0], padL, h - 6);
      c.textAlign = 'right'; c.fillText(opts.xlab[1], w - padR, h - 6);
    }
    const X = (i) => padL + (w - padL - padR) * i / Math.max(n - 1, 1);
    const Y = (v) => padT + (h - padT - padB) * (1 - (Math.min(v, max) - min) / (max - min || 1));
    (opts.marks || []).forEach((m) => {
      c.strokeStyle = m.color || muted;
      c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(X(m.x) + 0.5, padT); c.lineTo(X(m.x) + 0.5, h - padB); c.stroke();
      c.setLineDash([]);
      if (m.label) {
        c.fillStyle = m.color || muted; c.textAlign = 'left'; c.textBaseline = 'top';
        c.fillText(m.label, X(m.x) + 4, padT + 2);
      }
    });
    series.forEach((s) => {
      if (!s.data.length) return;
      c.strokeStyle = s.color; c.lineWidth = s.width || 2; c.lineJoin = 'round';
      if (s.bars) {
        c.fillStyle = s.color;
        const bw = Math.max(1, (w - padL - padR) / n - 1);
        s.data.forEach((v, i) => { const y = Y(v); c.fillRect(padL + (w - padL - padR) * i / n, y, bw, h - padB - y); });
        return;
      }
      c.beginPath();
      s.data.forEach((v, i) => { if (i) c.lineTo(X(i), Y(v)); else c.moveTo(X(i), Y(v)); });
      c.stroke();
      if (s.fill) {
        c.lineTo(X(s.data.length - 1), Y(min)); c.lineTo(X(0), Y(min)); c.closePath();
        c.globalAlpha = 0.12; c.fillStyle = s.color; c.fill(); c.globalAlpha = 1;
      }
    });
  };
  function niceMax(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function shortNum(v) {
    return v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : (Math.round(v * 10) / 10).toString();
  }
  L.niceMax = niceMax;

  // Quiz: items [{q, opts:[correct first, ...], why}]. Options are shuffled
  // once, with a seed, so the order is the same every visit.
  L.quiz = (el, items) => {
    const r = L.rng(items.length * 7919 + items[0].q.length);
    let score = 0, done = 0;
    el.innerHTML = items.map((it, qi) => {
      const order = it.opts.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = order[i]; order[i] = order[j]; order[j] = t;
      }
      return `<div class="lq" data-q="${qi}"><p class="q">${qi + 1}. ${it.q}</p><div class="opts">${
        order.map((oi) => `<button type="button" data-i="${oi}">${it.opts[oi]}</button>`).join('')
      }</div><p class="why" hidden></p></div>`;
    }).join('') + '<p class="lq-score" aria-live="polite"></p>';
    L.$$('.lq', el).forEach((box) => {
      const it = items[+box.dataset.q];
      L.$$('button', box).forEach((b) => {
        b.addEventListener('click', () => {
          const ok = b.dataset.i === '0';
          L.$$('button', box).forEach((x) => { x.disabled = true; if (x.dataset.i === '0') x.classList.add('ok'); });
          if (!ok) b.classList.add('no');
          const why = L.$('.why', box);
          why.hidden = false;
          why.innerHTML = `<b>${ok ? 'Right. ' : 'Not quite. '}</b>${it.why}`;
          done++;
          if (ok) score++;
          if (done === items.length) {
            L.$('.lq-score', el).textContent = `You got ${score} of ${items.length}.` +
              (score === items.length ? ' Lesson mastered.' : ' Try the playground again for the ones you missed.');
          }
        });
      });
    });
  };

  // Runs step(dt) every frame while running and while the element is on
  // screen (pauses off-screen). Stops for good when the lesson closes.
  L.loop = (el, step) => {
    let vis = true, last = 0, running = false, pending = false, frameId = 0;
    let io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => { vis = es[0].isIntersecting; if (vis && running) req(); });
      io.observe(el);
    }
    function frame(t) {
      if (!running || !vis) { last = 0; return; }
      const dt = last ? Math.min(t - last, 100) : 16;
      last = t;
      step(dt);
      req();
    }
    function req() {
      if (pending) return;
      pending = true;
      frameId = requestAnimationFrame((t) => { pending = false; frame(t); });
    }
    cleanups.push(() => { running = false; cancelAnimationFrame(frameId); if (io) io.disconnect(); });
    return {
      start() { if (!running) { running = true; req(); } },
      stop() { running = false; },
      get running() { return running; },
    };
  };

  // ── Added for the topic lessons ─────────────────────────────────────────

  L.sleep = (ms) => new Promise((res) => { L.setTimeout(res, L.reduced ? Math.min(ms, 40) : ms); });

  // Runs an async scene. Starting it again, or leaving the lesson, stops the
  // run in progress at its next wait or send. fn(s, ...args) gets s.wait(ms),
  // s.send(flow, from, to, label, colour, opts), s.all([...]) and s.alive().
  L.scenario = (fn) => {
    let gen = 0;
    const STOP = {};
    cleanups.push(() => { gen += 1; });
    return (...args) => {
      gen += 1;
      const me = gen;
      const check = (v) => { if (me !== gen) throw STOP; return v; };
      const s = {
        alive: () => me === gen,
        wait: (ms) => L.sleep(ms).then(check),
        send: (flow, ...a) => flow.send(...a).then(check),
        all: (ps) => Promise.all(ps).then(check),
      };
      return Promise.resolve().then(() => fn(s, ...args)).catch((e) => { if (e !== STOP) throw e; });
    };
  };

  // Flow diagram, drawn like the topic walkthroughs: boxes, and labelled
  // messages that travel between them on curved lanes.
  // L.flow(el, { nodes: [[id, label, x, y, kind, width]], edges: [[a, b]], w, h, keep })
  L.flow = (el, opts) => {
    const W = opts.w || 560;
    const H = opts.h || 240;
    el.classList.add('fl');
    el.innerHTML = '';
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.label || 'Diagram' }, el);
    const uid = `fl${Math.random().toString(36).slice(2, 8)}`;
    const defs = svgEl('defs', {}, svg);
    Object.entries(COLOURS).forEach(([c, col]) => {
      const m = svgEl('marker', { id: `${uid}-${c}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6.5, markerHeight: 6.5, orient: 'auto-start-reverse' }, defs);
      svgEl('path', { d: 'M0 0L10 5L0 10z', fill: col }, m);
    });
    const edgeLayer = svgEl('g', {}, svg);
    const fx = svgEl('g', {}, svg);
    const nodeLayer = svgEl('g', {}, svg);
    const msgLayer = svgEl('g', {}, svg);
    const nodes = {};
    let alive = true;
    cleanups.push(() => { alive = false; });

    const fit = (t, max) => {
      t.removeAttribute('textLength');
      try { if (t.getComputedTextLength() > max) { t.setAttribute('textLength', max); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); } } catch { /* not drawn */ }
    };
    (opts.nodes || []).forEach(([id, label, x, y, kind = 'box', w]) => {
      const n = { id, label, x, y, kind, w: w || 112, h: 48, cls: '' };
      const g = svgEl('g', { class: `vz-node vz-${kind}`, transform: `translate(${x - n.w / 2},${y - n.h / 2})` }, nodeLayer);
      if (kind === 'db') {
        svgEl('path', { class: 'vz-body', d: `M0 7 Q0 0 ${n.w / 2} 0 Q${n.w} 0 ${n.w} 7 V${n.h - 7} Q${n.w} ${n.h} ${n.w / 2} ${n.h} Q0 ${n.h} 0 ${n.h - 7}Z` }, g);
        svgEl('path', { class: 'vz-line', fill: 'none', d: `M0 7 Q0 14 ${n.w / 2} 14 Q${n.w} 14 ${n.w} 7` }, g);
      } else if (kind === 'queue') {
        svgEl('rect', { class: 'vz-body', width: n.w, height: n.h, rx: 8 }, g);
        [1, 2, 3, 4].forEach((i) => svgEl('line', { class: 'vz-line', x1: (n.w * i) / 5, y1: n.h - 12, x2: (n.w * i) / 5, y2: n.h }, g));
      } else {
        svgEl('rect', { class: 'vz-body', width: n.w, height: n.h, rx: kind === 'client' || kind === 'user' ? 18 : 9 }, g);
      }
      const icon = kind === 'db' || kind === 'queue' ? null : VIZ_ICONS[kind];
      if (icon) svgEl('path', { d: icon }, svgEl('g', { class: 'vz-ico', transform: 'translate(5 5) scale(.72)' }, g));
      if (KIND[kind]) svgEl('text', { class: 'vz-kind', x: n.w / 2 + (icon ? 4 : 0), y: 13, 'text-anchor': 'middle' }, g).textContent = KIND[kind];
      n.lab = svgEl('text', { class: 'vz-lab', x: n.w / 2, y: KIND[kind] ? 31 : 29, 'text-anchor': 'middle' }, g);
      n.lab.textContent = label;
      n.st = svgEl('text', { class: 'vz-st', x: n.w / 2, y: n.h + 15, 'text-anchor': 'middle' }, g);
      n.g = g;
      nodes[id] = n;
      fit(n.lab, n.w - 10);
    });

    (opts.edges || []).forEach(([a, b]) => {
      const p = nodes[a];
      const q = nodes[b];
      if (p && q) svgEl('line', { class: 'vz-edge', x1: p.x, y1: p.y, x2: q.x, y2: q.y }, edgeLayer);
    });

    const live = [];
    const ping = (n, colour, small) => {
      if (L.reduced) return;
      const r = svgEl('rect', { class: small ? 'vz-ping small' : 'vz-ping', x: n.x - n.w / 2, y: n.y - n.h / 2, width: n.w, height: n.h, rx: 12, stroke: colour }, fx);
      L.setTimeout(() => r.remove(), 900);
    };

    const flow = {
      nodes,
      speed: 1,
      // Resolves true when the message lands, false when it is lost.
      send(from, to, label = '', c = 'a', o = {}) {
        const a = nodes[from];
        const b = nodes[to];
        if (!a || !b || !alive) return Promise.resolve(false);
        const colour = COLOURS[c] || c;
        const curve = lane(a, b);
        const key = `${from}>${to}`;
        const same = live.filter((m) => m.key === key).length;
        const rest = curve.self ? 0.5 : Math.min(0.78, 0.36 + same * 0.2);
        live.forEach((m) => m.g.classList.add('vz-old'));
        const g = svgEl('g', { class: 'vz-msg' }, msgLayer);
        const glow = svgEl('path', { class: 'vz-glow', stroke: colour }, g);
        const path = svgEl('path', { class: 'vz-arrow', stroke: colour, 'marker-end': curve.self || !COLOURS[c] ? '' : `url(#${uid}-${c})` }, g);
        const pill = svgEl('g', { class: 'vz-pill' }, g);
        const rect = svgEl('rect', { y: -11, height: 22, rx: 11, fill: colour }, pill);
        const text = svgEl('text', { x: 0, y: 4.5, class: 'vz-pl', 'text-anchor': 'middle' }, pill);
        text.textContent = label;
        let tw = (text.getComputedTextLength ? text.getComputedTextLength() : 0) + 18;
        if (!tw || Number.isNaN(tw) || tw < 19) tw = String(label).length * 6.6 + 18;
        tw = Math.max(26, tw);
        rect.setAttribute('x', -tw / 2);
        rect.setAttribute('width', tw);
        if (!label) pill.style.display = 'none';
        pill.style.opacity = 0;
        live.push({ g, key });
        while (live.length > (opts.keep || 5)) {
          const old = live.shift();
          old.g.classList.add('vz-gone');
          L.setTimeout(() => old.g.remove(), 260);
        }
        const reach = o.lost ? 0.55 : 1;
        const dur = L.reduced ? 0 : (o.dur || 750) / (flow.speed || 1);
        const place = (f, off) => {
          const p = pointAt(curve, f);
          pill.setAttribute('transform', `translate(${p.x + curve.normal.x * off},${p.y + curve.normal.y * off})`);
        };
        const draw = (f) => {
          const { d } = partial(curve, f);
          path.setAttribute('d', d);
          glow.setAttribute('d', d);
        };
        return new Promise((resolve) => {
          const land = () => {
            draw(reach);
            pill.style.opacity = 1;
            if (o.lost) {
              place(0.55, 0);
              g.classList.add('vz-dropped');
              const p = pointAt(curve, 0.55);
              svgEl('text', { x: p.x, y: p.y - 18, class: 'vz-lost', 'text-anchor': 'middle' }, g).textContent = o.lostText || '✕ lost';
              resolve(false);
              return;
            }
            ping(b, colour, curve.self);
            const off = curve.self ? 0 : 13;
            if (!dur) { place(rest, off); resolve(true); return; }
            const t1 = performance.now();
            const back = (now) => {
              if (!alive) return;
              const k = ease(Math.min(1, (now - t1) / 280));
              place(1 - (1 - rest) * k, off * k);
              if (k < 1) requestAnimationFrame(back);
            };
            requestAnimationFrame(back);
            resolve(true);
          };
          if (!dur) { land(); return; }
          const t0 = performance.now();
          const tick = (now) => {
            if (!alive) return;
            const f = Math.min(1, (now - t0) / dur);
            const e = ease(f) * reach;
            draw(e);
            place(e, 0);
            pill.style.opacity = 1;
            if (f < 1) requestAnimationFrame(tick); else land();
          };
          requestAnimationFrame(tick);
        });
      },
      status(id, value) {
        const n = nodes[id];
        const v = value == null ? '' : String(value);
        if (!n || n.st.textContent === v) return;
        const t = n.st.cloneNode(false);
        t.textContent = v;
        n.st.replaceWith(t);
        n.st = t;
      },
      // 'on', 'down', 'dim' (space separated), or '' to clear.
      state(id, cls = '') {
        const n = nodes[id];
        if (!n) return;
        n.cls = cls;
        n.g.setAttribute('class', `vz-node vz-${n.kind}${cls ? ` ${cls}` : ''}`);
      },
      label(id, value) {
        const n = nodes[id];
        if (!n) return;
        n.lab.textContent = value;
        fit(n.lab, n.w - 10);
      },
      pulse(id, c = 'a') { if (nodes[id]) ping(nodes[id], COLOURS[c] || c); },
      // Remove the messages; reset() also clears statuses and states.
      clear() { live.splice(0).forEach((m) => m.g.remove()); fx.innerHTML = ''; },
      reset() {
        flow.clear();
        Object.keys(nodes).forEach((id) => { flow.status(id, ''); flow.state(id, ''); });
      },
    };
    return flow;
  };

  // Event log: log.add(html, 'good' | 'bad' | 'warn' | 'k'), log.clear()
  L.log = (el, max = 60) => {
    el.classList.add('lg');
    el.setAttribute('aria-live', 'polite');
    let n = 0;
    return {
      add(html, cls = '') {
        n += 1;
        const d = document.createElement('div');
        d.className = `lg-r ${cls}`;
        d.innerHTML = `<span class="lg-t">${String(n).padStart(2, '0')}</span><span>${html}</span>`;
        el.appendChild(d);
        while (el.children.length > max) el.firstChild.remove();
        el.scrollTop = el.scrollHeight;
      },
      clear() { el.innerHTML = ''; n = 0; },
    };
  };

  // Horizontal bars. rows: [{ label, value, color, note }], o: { max, fmt }.
  // Called again with the same number of rows, the bars move to their new size.
  L.bars = (el, rows, o = {}) => {
    const max = o.max || Math.max(...rows.map((r) => r.value), 1e-9);
    el.classList.add('bars');
    const fmtV = (r) => (o.fmt ? o.fmt(r.value, r) : L.fmt(r.value)) + (r.note ? ` <small>${r.note}</small>` : '');
    const width = (r) => `${Math.max(0.6, Math.min(100, (r.value / max) * 100))}%`;
    const colour = (r) => r.color || 'var(--sc, var(--accent))';
    if (el.children.length === rows.length * 3) {
      rows.forEach((r, i) => {
        el.children[i * 3].innerHTML = r.label;
        const bar = el.children[i * 3 + 1].firstChild;
        bar.style.width = width(r);
        bar.style.background = colour(r);
        el.children[i * 3 + 2].innerHTML = fmtV(r);
      });
      return;
    }
    el.innerHTML = rows.map((r) => `<span class="bar-l">${r.label}</span><span class="bar-t"><i style="width:${width(r)};background:${colour(r)}"></i></span><b class="bar-v">${fmtV(r)}</b>`).join('');
  };

  // A stat tile: <div class="tile2" id="x"><span>Label</span><b>–</b></div>
  L.stat = (id, value, tone) => {
    const t = L.byId(id);
    if (!t) return;
    L.$('b', t).innerHTML = value;
    t.classList.remove('good', 'bad', 'warn');
    if (tone) t.classList.add(tone);
  };

  // "Put these in order": tap the steps in the right order. steps are given
  // in the correct order and shown shuffled.
  L.order = (el, steps, doneText) => {
    el.classList.add('ord');
    const r = L.rng(steps.join('').length * 31 + steps.length);
    let order;
    do {
      order = steps.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    } while (steps.length > 1 && order.every((v, i) => v === i));
    const start = () => {
      let next = 0;
      let slips = 0;
      el.innerHTML = `<ol class="ord-done"></ol><div class="ord-pool">${order.map((i) => `<button type="button" data-i="${i}">${steps[i]}</button>`).join('')}</div><p class="ord-msg" aria-live="polite">Tap step 1.</p>`;
      const doneList = L.$('.ord-done', el);
      const msg = L.$('.ord-msg', el);
      L.$$('.ord-pool button', el).forEach((b) => b.addEventListener('click', () => {
        if (+b.dataset.i === next) {
          const li = document.createElement('li');
          li.innerHTML = steps[next];
          doneList.appendChild(li);
          b.remove();
          next += 1;
          if (next === steps.length) {
            msg.innerHTML = `<b>${slips ? `Done, with ${slips} slip${slips > 1 ? 's' : ''}.` : 'Perfect order.'}</b> ${doneText || ''} <button type="button" class="btn-s ord-again">Shuffle again</button>`;
            L.$('.ord-again', msg).addEventListener('click', start);
          } else {
            msg.textContent = `Good. Now step ${next + 1}.`;
          }
        } else {
          slips += 1;
          b.classList.remove('no');
          void b.offsetWidth;
          b.classList.add('no');
          msg.textContent = `Not yet: that one comes later. Which is step ${next + 1}?`;
        }
      }));
    };
    start();
  };

  // Sort cards into buckets, one at a time. items: [[text, bucketIndex, why]]
  L.sorter = (el, buckets, items) => {
    el.classList.add('srt');
    let i = 0;
    let score = 0;
    const show = () => {
      if (i >= items.length) {
        el.innerHTML = `<p class="srt-end"><b>You sorted ${score} of ${items.length} correctly.</b> ${score === items.length ? 'Spot on.' : 'Read the notes on the ones you missed and try again.'}</p><button type="button" class="btn-s">Go again</button>`;
        L.$('button', el).addEventListener('click', () => { i = 0; score = 0; show(); });
        return;
      }
      const [text, ans, why] = items[i];
      el.innerHTML = `<div class="srt-card"><span class="srt-n">${i + 1} / ${items.length}</span><p>${text}</p></div><div class="srt-b">${buckets.map((b, bi) => `<button type="button" data-b="${bi}">${b}</button>`).join('')}</div><p class="srt-why" hidden></p>`;
      const why2 = L.$('.srt-why', el);
      L.$$('.srt-b button', el).forEach((b) => b.addEventListener('click', () => {
        const ok = +b.dataset.b === ans;
        if (ok) score += 1;
        L.$$('.srt-b button', el).forEach((x) => { x.disabled = true; if (+x.dataset.b === ans) x.classList.add('ok'); });
        if (!ok) b.classList.add('no');
        why2.hidden = false;
        why2.innerHTML = `<b>${ok ? 'Right.' : `It's ${buckets[ans]}.`}</b> ${why || ''} <button type="button" class="btn-s pri">${i + 1 < items.length ? 'Next' : 'See score'}</button>`;
        L.$('button', why2).addEventListener('click', () => { i += 1; show(); });
      }));
    };
    show();
  };

  return L;
}
