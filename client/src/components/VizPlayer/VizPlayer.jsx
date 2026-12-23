import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import './VizPlayer.css';

// Step-by-step animated walkthrough at the top of each topic (port of the
// original site's tools/viz.js). A scene is JSON:
//   t: title · n: nodes [id, label, x, y, kind, width?] · e: edges [from, to]
//   s: steps { c: caption HTML, m: messages [from, to, label, colour, mode],
//              st: status text per node, h: highlighted, x: down, d: dimmed }
// Messages animate as an arrow with a label pill. mode 'p' runs in parallel
// with the previous message, 'x' is lost on the way, 'px' both.

const NS = 'http://www.w3.org/2000/svg';
const W = 560;
const H = 250;
const NW = 112;
const NH = 48;
const COLOURS = { a: 'var(--accent)', g: 'var(--good)', b: 'var(--bad)', w: 'var(--warn)', k: 'var(--ink-2)', p: '#7A3FC4' };
const KIND = { client: 'CLIENT', user: 'USER', server: 'SERVER', api: 'API', db: 'DATABASE', cache: 'CACHE', queue: 'QUEUE', lb: 'LOAD BAL.', proxy: 'PROXY', cdn: 'CDN', dns: 'DNS', worker: 'WORKER', broker: 'BROKER', node: 'NODE', store: 'STORE', ci: 'PIPELINE', box: '' };
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function svgEl(name, attrs, parent) {
  const el = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (parent) parent.appendChild(el);
  return el;
}

function svgText(parent, x, y, value, cls) {
  const t = svgEl('text', { x, y, class: cls, 'text-anchor': 'middle' }, parent);
  t.textContent = value;
  return t;
}

// Where the line from a node's centre towards (tx, ty) leaves its box.
function edgePoint(n, tx, ty) {
  const dx = tx - n.x;
  const dy = ty - n.y;
  if (!dx && !dy) return { x: n.x, y: n.y };
  const sx = (n.w / 2 + 4) / Math.abs(dx || 1e-9);
  const sy = (n.h / 2 + 4) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: n.x + dx * s, y: n.y + dy * s };
}

function NodeShape({ node }) {
  const { w, h, kind } = node;
  if (kind === 'db') {
    return (
      <>
        <path className="vz-body" d={`M0 7 Q0 0 ${w / 2} 0 Q${w} 0 ${w} 7 V${h - 7} Q${w} ${h} ${w / 2} ${h} Q0 ${h} 0 ${h - 7}Z`} />
        <path className="vz-line" fill="none" d={`M0 7 Q0 14 ${w / 2} 14 Q${w} 14 ${w} 7`} />
      </>
    );
  }
  if (kind === 'queue') {
    return (
      <>
        <rect className="vz-body" width={w} height={h} rx={8} />
        {[1, 2, 3, 4].map((i) => <line key={i} className="vz-line" x1={(w * i) / 5} y1={h - 12} x2={(w * i) / 5} y2={h} />)}
      </>
    );
  }
  return <rect className="vz-body" width={w} height={h} rx={kind === 'client' || kind === 'user' ? 18 : 9} />;
}

export default function VizPlayer({ scene }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const figRef = useRef(null);
  const stageRef = useRef(null);
  const msgRef = useRef(null);
  const labelsRef = useRef([]);
  const timer = useRef(null);
  const stepTiming = useRef({ startedAt: 0, duration: 0 });
  const steps = scene.s;
  const [cur, setCur] = useState(0);
  const [run, setRun] = useState(0); // bumps each time a step's messages should play
  const [playing, setPlaying] = useState(false);

  const nodes = useMemo(() => {
    const map = {};
    (scene.n || []).forEach(([id, label, x, y, kind = 'box', width]) => {
      map[id] = { id, label, x, y, kind, w: width || NW, h: NH };
    });
    return map;
  }, [scene]);

  const status = useMemo(() => {
    const st = {};
    for (let j = 0; j <= cur; j += 1) Object.assign(st, steps[j].st || {});
    return st;
  }, [steps, cur]);

  const go = useCallback((i, keepPlaying = false) => {
    if (!keepPlaying) setPlaying(false);
    setCur(Math.max(0, Math.min(steps.length - 1, i)));
    setRun((r) => r + 1);
  }, [steps.length]);

  const play = useCallback(() => {
    setPlaying(true);
    setCur((c) => (run === 0 || c >= steps.length - 1 ? 0 : c + 1));
    setRun((r) => r + 1);
  }, [run, steps.length]);

  // Shrink labels that don't fit their box (fonts vary by device).
  useEffect(() => {
    const fit = () => labelsRef.current.forEach((t) => {
      if (!t) return;
      t.removeAttribute('textLength');
      t.removeAttribute('lengthAdjust');
      const max = Number(t.dataset.max);
      try {
        if (t.getComputedTextLength() > max) {
          t.setAttribute('textLength', max);
          t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      } catch { /* not rendered yet */ }
    });
    fit();
    document.fonts?.ready.then(fit);
    const mq = window.matchMedia?.('(max-width:560px)');
    mq?.addEventListener('change', fit);
    return () => mq?.removeEventListener('change', fit);
  }, [nodes]);

  // Play the current step's messages; when playing, move on afterwards.
  useEffect(() => {
    const layer = msgRef.current;
    if (!layer || run === 0) return undefined;
    const reduced = reducedMotion();
    let dead = false;
    const timeouts = [];
    const later = (fn, ms) => timeouts.push(setTimeout(() => { if (!dead) fn(); }, ms));
    while (layer.firstChild) layer.removeChild(layer.firstChild);

    const seen = {};
    let t0 = 0;
    let total = 0;
    (steps[cur].m || []).forEach((m) => {
      const a = nodes[m[0]];
      const b = nodes[m[1]];
      if (!a || !b) return;
      const pairKey = `${m[0]}>${m[1]}`;
      seen[pairKey] = seen[pairKey] == null ? 0 : seen[pairKey] + 1;
      const rest = Math.min(0.8, 0.3 + seen[pairKey] * 0.21);
      const c = m[3] || 'a';
      const parallel = m[4] === 'p' || m[4] === 'px';
      const lost = m[4] === 'x' || m[4] === 'px';
      if (!parallel) t0 = total;
      const dur = reduced ? 0 : 820;
      const start = t0;
      total = Math.max(total, start + dur + (reduced ? 0 : 140));

      const g = svgEl('g', { class: 'vz-msg' }, layer);
      let p1;
      let p2;
      let offset = { x: 0, y: 0 };
      if (a === b) {
        p1 = { x: a.x, y: a.y - a.h / 2 };
        p2 = { x: a.x, y: a.y - a.h / 2 - 30 };
      } else {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const ux = -dy / len;
        const uy = dx / len;
        p1 = edgePoint(a, b.x, b.y);
        p2 = edgePoint(b, a.x, a.y);
        p1 = { x: p1.x + ux * 6, y: p1.y + uy * 6 };
        p2 = { x: p2.x + ux * 6, y: p2.y + uy * 6 };
        offset = { x: ux * 12, y: uy * 12 };
      }
      const line = svgEl('line', { class: 'vz-arrow', x1: p1.x, y1: p1.y, x2: p1.x, y2: p1.y, stroke: COLOURS[c], 'marker-end': a === b ? '' : `url(#vz-${c}-${uid})` }, g);
      const pill = svgEl('g', { class: 'vz-pill' }, g);
      const label = m[2] || '';
      const rect = svgEl('rect', { x: -20, y: -11, width: 40, height: 22, rx: 11, fill: COLOURS[c] }, pill);
      const text = svgText(pill, 0, 4.5, label, 'vz-pl');
      let tw = (text.getComputedTextLength ? text.getComputedTextLength() : label.length * 6.6) + 16;
      if (!tw || Number.isNaN(tw)) tw = label.length * 6.6 + 16;
      tw = Math.max(26, tw);
      rect.setAttribute('x', -tw / 2);
      rect.setAttribute('width', tw);
      pill.setAttribute('transform', `translate(${p1.x},${p1.y})`);
      pill.style.opacity = 0;

      const at = (f) => ({ x: p1.x + (p2.x - p1.x) * f, y: p1.y + (p2.y - p1.y) * f });
      const put = (f, k = 0) => {
        const p = at(f);
        pill.setAttribute('transform', `translate(${p.x + offset.x * k},${p.y + offset.y * k})`);
      };
      const frame = (f) => {
        if (dead) return;
        const p = at(f * (lost ? 0.55 : 1));
        line.setAttribute('x2', p.x);
        line.setAttribute('y2', p.y);
        put(f * (lost ? 0.55 : 1));
        pill.style.opacity = 1;
      };
      const settle = () => {
        if (lost) {
          pill.style.opacity = 0.35;
          const p = at(0.55);
          svgText(g, p.x, p.y - 16, '✕ lost', 'vz-lost');
          return;
        }
        if (a === b) return;
        const t2 = performance.now();
        const back = (now) => {
          if (dead) return;
          const k = Math.min(1, (now - t2) / 260);
          put(1 - (1 - rest) * k, k);
          if (k < 1) requestAnimationFrame(back);
        };
        requestAnimationFrame(back);
      };

      if (reduced) {
        frame(1);
        if (lost) settle();
        else if (a !== b) put(rest, 1);
        return;
      }
      later(() => {
        const t1 = performance.now();
        const tick = (now) => {
          if (dead) return;
          let f = Math.min(1, (now - t1) / dur);
          f = f < 0.5 ? 2 * f * f : 1 - ((-2 * f + 2) ** 2) / 2;
          frame(f);
          if (f < 1) requestAnimationFrame(tick);
          else later(settle, 120);
        };
        requestAnimationFrame(tick);
      }, start);
    });

    stepTiming.current = { startedAt: performance.now(), duration: total };

    return () => {
      dead = true;
      timeouts.forEach(clearTimeout);
    };
  }, [run, cur, steps, nodes, uid]);

  // While playing, move to the next step once this one's messages have
  // landed and there has been time to read the caption.
  useEffect(() => {
    if (!playing || run === 0) return undefined;
    const captionLength = steps[cur].c.replace(/<[^>]+>/g, '').length;
    const { startedAt, duration } = stepTiming.current;
    const wait = duration + Math.min(4200, 1100 + captionLength * 28) - (performance.now() - startedAt);
    const t = setTimeout(() => {
      if (cur < steps.length - 1) go(cur + 1, true);
      else setPlaying(false);
    }, Math.max(0, wait));
    return () => clearTimeout(t);
  }, [playing, run, cur, steps, go]);

  // Start playing the first time the animation scrolls into view.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || reducedMotion() || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        timer.current = setTimeout(play, 0);
      }
    }, { threshold: 0.6 });
    io.observe(stage);
    return () => { io.disconnect(); clearTimeout(timer.current); };
    // Only once per scene; `play` changes as state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
  };

  const step = steps[cur];
  const highlighted = step.h || [];
  const down = step.x || [];
  const dimmed = step.d || [];

  return (
    <section className="viz-wrap" id="viz" aria-label="Animated walkthrough">
      <figure className="viz" tabIndex={0} ref={figRef} onKeyDown={onKeyDown}>
        <div className="viz-h">
          <span className="lab">See it in motion</span>
          <b>{scene.t}</b>
          <span className="viz-n">{cur + 1} / {steps.length}</span>
        </div>
        <div className="viz-stage" ref={stageRef}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={scene.t}>
            <defs>
              {Object.entries(COLOURS).map(([c, colour]) => (
                <marker key={c} id={`vz-${c}-${uid}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0L10 5L0 10z" fill={colour} />
                </marker>
              ))}
            </defs>
            <g>
              {(scene.e || []).map(([from, to]) => {
                const a = nodes[from];
                const b = nodes[to];
                return a && b ? <line key={`${from}-${to}`} className="vz-edge" x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null;
              })}
            </g>
            <g>
              {Object.values(nodes).map((n, i) => {
                const kindLabel = KIND[n.kind];
                const cls = ['vz-node', `vz-${n.kind}`, highlighted.includes(n.id) && 'on', down.includes(n.id) && 'down', dimmed.includes(n.id) && 'dim'].filter(Boolean).join(' ');
                return (
                  <g key={n.id} className={cls} transform={`translate(${n.x - n.w / 2},${n.y - n.h / 2})`}>
                    <NodeShape node={n} />
                    {kindLabel && <text className="vz-kind" x={n.w / 2} y={13} textAnchor="middle">{kindLabel}</text>}
                    <text className="vz-lab" x={n.w / 2} y={kindLabel ? 30 : 28} textAnchor="middle" data-max={n.w - 10} ref={(el) => { labelsRef.current[i] = el; }}>{n.label}</text>
                    <text className="vz-st" x={n.w / 2} y={n.h + 15} textAnchor="middle">{status[n.id] ?? ''}</text>
                  </g>
                );
              })}
            </g>
            <g ref={msgRef} />
          </svg>
        </div>
        <figcaption className="viz-cap" aria-live="polite" dangerouslySetInnerHTML={{ __html: step.c }} />
        <div className="viz-ctl">
          <button type="button" className="vbtn" aria-label="Restart" onClick={() => go(0)}>↺</button>
          <button type="button" className="vbtn" aria-label="Previous step" disabled={cur <= 0} onClick={() => go(cur - 1)}>←</button>
          <button type="button" className="btn-s solid vplay" aria-pressed={playing} onClick={() => (playing ? setPlaying(false) : play())}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="vbtn" aria-label="Next step" disabled={cur >= steps.length - 1} onClick={() => go(cur + 1)}>→</button>
          <div className="viz-dots">
            {steps.map((s, i) => (
              <button key={i} type="button" aria-label={`Step ${i + 1}`} className={i === cur ? 'on' : i < cur ? 'past' : ''} onClick={() => go(i)} />
            ))}
          </div>
        </div>
      </figure>
    </section>
  );
}
