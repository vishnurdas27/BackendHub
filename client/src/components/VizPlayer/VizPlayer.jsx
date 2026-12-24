import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { VIZ_ICONS } from './vizIcons';
import { COLOURS, KIND, ease, lane, partial, pointAt, svgEl } from './vizGeometry';
import './VizPlayer.css';

// Step-by-step animated walkthrough at the top of each topic (port of the
// original site's tools/viz.js, reworked). A scene is JSON:
//   t: title · n: nodes [id, label, x, y, kind, width?] · e: edges [from, to]
//   s: steps { c: caption HTML, m: messages [from, to, label, colour, mode],
//              st: status text per node, h: highlighted, x: down, d: dimmed }
// Each message travels as a labelled packet along a curved lane (replies take
// the opposite lane), and the receiver pulses when it lands. Mode 'p' runs in
// parallel with the previous message, 'x' is lost on the way, 'px' both.

const W = 560;
const H = 250;
const NW = 112;
const NH = 48;
const SPEEDS = [0.5, 1, 2];
const TRAVEL = 900; // ms per message at 1×
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const plain = (html) => html.replace(/<[^>]+>/g, '');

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
  const stageRef = useRef(null);
  const msgRef = useRef(null);
  const fxRef = useRef(null);
  const labelsRef = useRef([]);
  const chipsRef = useRef(null);
  const fillRef = useRef(null);
  const speedRef = useRef(1);
  const stepTiming = useRef({ startedAt: 0, total: 0 });
  const steps = scene.s;
  const [cur, setCur] = useState(0);
  const [run, setRun] = useState(0); // bumps each time a step's messages should play
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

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

  const changeSpeed = (s) => {
    speedRef.current = s;
    setSpeed(s);
  };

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

  // Play the current step's messages on one clock (scaled by the speed).
  useEffect(() => {
    const layer = msgRef.current;
    const fx = fxRef.current;
    if (!layer || run === 0) return undefined;
    const reduced = reducedMotion();
    let dead = false;
    let frameId = 0;
    const chipEls = chipsRef.current ? [...chipsRef.current.children] : [];

    // Let the previous step's messages fade away instead of vanishing.
    [...layer.children].forEach((g) => {
      g.classList.add('vz-gone');
      setTimeout(() => g.remove(), 260);
    });

    const seen = {};
    let t0 = 0;
    let total = 0;
    const items = [];
    (steps[cur].m || []).forEach((m, idx) => {
      const a = nodes[m[0]];
      const b = nodes[m[1]];
      if (!a || !b) return;
      const pairKey = `${m[0]}>${m[1]}`;
      seen[pairKey] = seen[pairKey] == null ? 0 : seen[pairKey] + 1;
      const c = m[3] || 'a';
      const parallel = m[4] === 'p' || m[4] === 'px';
      const lost = m[4] === 'x' || m[4] === 'px';
      if (!parallel) t0 = total;
      const start = t0;
      const dur = a === b ? TRAVEL * 1.1 : TRAVEL;
      total = Math.max(total, start + dur + 420);

      const curve = lane(a, b);
      const rest = curve.self ? 0.5 : Math.min(0.78, 0.34 + seen[pairKey] * 0.2);
      const g = svgEl('g', { class: `vz-msg vz-c-${c}` }, layer);
      const glow = svgEl('path', { class: 'vz-glow', d: '', stroke: COLOURS[c] }, g);
      const path = svgEl('path', { class: 'vz-arrow', d: '', stroke: COLOURS[c], 'marker-end': curve.self ? '' : `url(#vz-${c}-${uid})` }, g);
      const pill = svgEl('g', { class: 'vz-pill' }, g);
      const label = m[2] || '';
      const rect = svgEl('rect', { x: -20, y: -11, width: 40, height: 22, rx: 11, fill: COLOURS[c] }, pill);
      const text = svgEl('text', { x: 0, y: 4.5, class: 'vz-pl', 'text-anchor': 'middle' }, pill);
      text.textContent = label;
      let tw = (text.getComputedTextLength ? text.getComputedTextLength() : 0) + 18;
      if (!tw || Number.isNaN(tw) || tw < 19) tw = label.length * 6.6 + 18;
      tw = Math.max(26, tw);
      rect.setAttribute('x', -tw / 2);
      rect.setAttribute('width', tw);
      pill.style.opacity = 0;
      items.push({ g, glow, path, pill, curve, rest, lost, start, dur, to: b, colour: COLOURS[c], chip: chipEls[idx], landed: false, begun: false, settledAt: 0 });
    });
    stepTiming.current = { startedAt: performance.now(), total };

    const place = (it, f, off) => {
      const p = pointAt(it.curve, f);
      it.pill.setAttribute('transform', `translate(${p.x + it.curve.normal.x * off},${p.y + it.curve.normal.y * off})`);
    };
    const draw = (it, f) => {
      const { d } = partial(it.curve, f);
      it.path.setAttribute('d', d);
      it.glow.setAttribute('d', d);
    };
    const pulse = (node, colour, small) => {
      if (!fx || reduced) return;
      const r = svgEl('rect', {
        class: small ? 'vz-ping small' : 'vz-ping', x: node.x - node.w / 2, y: node.y - node.h / 2, width: node.w, height: node.h, rx: 12, stroke: colour,
      }, fx);
      setTimeout(() => r.remove(), 900);
    };
    const lostMark = (it) => {
      const p = pointAt(it.curve, 0.55);
      const t = svgEl('text', { x: p.x, y: p.y - 18, class: 'vz-lost', 'text-anchor': 'middle' }, it.g);
      t.textContent = '✕ lost';
    };

    if (reduced) {
      items.forEach((it) => {
        draw(it, it.lost ? 0.55 : 1);
        it.pill.style.opacity = it.lost ? 0.4 : 1;
        if (it.lost) { place(it, 0.55, 0); lostMark(it); } else place(it, it.rest, it.curve.self ? 0 : 13);
        it.chip?.classList.add('on');
      });
      return () => { dead = true; };
    }

    let elapsed = 0;
    let last = performance.now();
    const tick = (now) => {
      if (dead) return;
      elapsed += (now - last) * speedRef.current;
      last = now;
      items.forEach((it, i) => {
        const t = elapsed - it.start;
        if (t < 0) return;
        if (!it.begun) {
          it.begun = true;
          it.chip?.classList.add('on');
          // Earlier messages step back so the newest one stands out.
          items.forEach((o, j) => { if (j < i && o.start < it.start) o.g.classList.add('vz-old'); });
          it.pill.style.opacity = 1;
        }
        const reach = it.lost ? 0.55 : 1;
        const f = Math.min(1, t / it.dur);
        const e = ease(f) * reach;
        if (f < 1) {
          draw(it, e);
          place(it, e, 0);
          return;
        }
        if (!it.landed) {
          it.landed = true;
          draw(it, reach);
          it.settledAt = t;
          if (it.lost) {
            it.g.classList.add('vz-dropped');
            lostMark(it);
          } else {
            pulse(it.to, it.colour, it.curve.self);
          }
        }
        if (it.lost) return;
        // Ease the label back along the lane, a little off the line.
        const k = Math.min(1, (t - it.settledAt) / 320);
        const kk = ease(k);
        place(it, 1 - (1 - it.rest) * kk, (it.curve.self ? 0 : 13) * kk);
      });
      if (elapsed < total + 400) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    return () => {
      dead = true;
      cancelAnimationFrame(frameId);
    };
  }, [run, cur, steps, nodes, uid]);

  // While playing, move to the next step once this one's messages have
  // landed and there has been time to read the caption. The current segment
  // of the progress bar fills over that time.
  useEffect(() => {
    const fill = fillRef.current;
    if (!playing || run === 0) {
      if (fill) { fill.style.transition = 'none'; fill.style.width = '100%'; }
      return undefined;
    }
    const read = Math.min(4200, 1100 + plain(steps[cur].c).length * 28);
    const { startedAt, total } = stepTiming.current;
    const wait = Math.max(0, (total + read) / speed - (performance.now() - startedAt));
    if (fill) {
      fill.style.transition = 'none';
      fill.style.width = '0%';
      void fill.offsetWidth; // restart the transition
      fill.style.transition = `width ${wait}ms linear`;
      fill.style.width = '100%';
    }
    const t = setTimeout(() => {
      if (cur < steps.length - 1) go(cur + 1, true);
      else setPlaying(false);
    }, wait);
    return () => clearTimeout(t);
  }, [playing, run, cur, steps, go, speed]);

  // Start playing the first time the animation scrolls into view.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || reducedMotion() || !('IntersectionObserver' in window)) return undefined;
    let t = 0;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        t = setTimeout(play, 0);
      }
    }, { threshold: 0.6 });
    io.observe(stage);
    return () => { io.disconnect(); clearTimeout(t); };
    // Only once per scene; `play` changes as state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
    else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); if (playing) setPlaying(false); else play(); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
  };

  const step = steps[cur];
  const highlighted = step.h || [];
  const down = step.x || [];
  const dimmed = step.d || [];
  const chips = (step.m || []).map((m) => {
    const a = nodes[m[0]];
    const b = nodes[m[1]];
    return a && b ? { from: a.label, to: b.label, self: a === b, label: m[2] || '', c: m[3] || 'a', lost: m[4] === 'x' || m[4] === 'px' } : null;
  });

  return (
    <section className="viz-wrap" id="viz" aria-label="Animated walkthrough">
      <figure className="viz" tabIndex={0} onKeyDown={onKeyDown}>
        <div className="viz-h">
          <span className="lab">See it in motion</span>
          <b>{scene.t}</b>
          <span className="viz-n">Step {cur + 1} / {steps.length}</span>
        </div>
        <div className="viz-stage" ref={stageRef}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={scene.t}>
            <defs>
              {Object.entries(COLOURS).map(([c, colour]) => (
                <marker key={c} id={`vz-${c}-${uid}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                  <path d="M0 0L10 5L0 10z" fill={colour} />
                </marker>
              ))}
              <pattern id={`vz-dots-${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="10" cy="10" r="1" className="vz-dot" />
              </pattern>
            </defs>
            <rect width={W} height={H} fill={`url(#vz-dots-${uid})`} />
            <g>
              {(scene.e || []).map(([from, to]) => {
                const a = nodes[from];
                const b = nodes[to];
                return a && b ? <line key={`${from}-${to}`} className="vz-edge" x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null;
              })}
            </g>
            <g ref={fxRef} />
            <g>
              {Object.values(nodes).map((n, i) => {
                const kindLabel = KIND[n.kind];
                // The database and queue shapes already say what they are.
                const icon = n.kind === 'db' || n.kind === 'queue' ? null : VIZ_ICONS[n.kind];
                const cls = ['vz-node', `vz-${n.kind}`, highlighted.includes(n.id) && 'on', down.includes(n.id) && 'down', dimmed.includes(n.id) && 'dim'].filter(Boolean).join(' ');
                return (
                  <g key={n.id} className={cls} transform={`translate(${n.x - n.w / 2},${n.y - n.h / 2})`}>
                    <NodeShape node={n} />
                    {icon && (
                      <g className="vz-ico" transform="translate(5 5) scale(.72)">
                        <path d={icon} />
                      </g>
                    )}
                    {kindLabel && <text className="vz-kind" x={n.w / 2 + (icon ? 4 : 0)} y={13} textAnchor="middle">{kindLabel}</text>}
                    <text className="vz-lab" x={n.w / 2} y={kindLabel ? 31 : 29} textAnchor="middle" data-max={n.w - 10} ref={(el) => { labelsRef.current[i] = el; }}>{n.label}</text>
                    <text key={status[n.id] ?? ''} className="vz-st" x={n.w / 2} y={n.h + 15} textAnchor="middle">{status[n.id] ?? ''}</text>
                  </g>
                );
              })}
            </g>
            <g ref={msgRef} />
          </svg>
        </div>
        <div className="viz-prog" role="group" aria-label="Steps">
          {steps.map((s, i) => (
            <button key={i} type="button" aria-label={`Step ${i + 1}`} aria-current={i === cur ? 'step' : undefined} className={i < cur ? 'past' : i === cur ? 'on' : ''} onClick={() => go(i)}>
              {i === cur && <i ref={fillRef} />}
            </button>
          ))}
        </div>
        <div className="viz-body">
          {chips.some(Boolean) && (
            <ol className="viz-chips" ref={chipsRef} key={`${cur}-${run}`}>
              {chips.map((c, i) => (c ? (
                <li key={i} className={`vc-${c.c}${c.lost ? ' lost' : ''}`}>
                  <span>{c.self ? c.from : `${c.from} → ${c.to}`}</span>
                  {c.label && <b>{c.label}</b>}
                </li>
              ) : <li key={i} hidden />))}
            </ol>
          )}
          <figcaption className="viz-cap" aria-live="polite" dangerouslySetInnerHTML={{ __html: step.c }} />
        </div>
        <div className="viz-ctl">
          <button type="button" className="vbtn" aria-label="Restart" title="Restart (Home)" onClick={() => go(0)}>↺</button>
          <button type="button" className="vbtn" aria-label="Previous step" title="Previous (←)" disabled={cur <= 0} onClick={() => go(cur - 1)}>←</button>
          <button type="button" className="btn-s solid vplay" aria-pressed={playing} title="Play or pause (space)" onClick={() => (playing ? setPlaying(false) : play())}>
            {playing ? 'Pause' : cur >= steps.length - 1 && run ? 'Replay' : 'Play'}
          </button>
          <button type="button" className="vbtn" aria-label="Next step" title="Next (→)" disabled={cur >= steps.length - 1} onClick={() => go(cur + 1)}>→</button>
          <div className="viz-speed" role="group" aria-label="Speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => changeSpeed(s)}>{s}×</button>
            ))}
          </div>
        </div>
      </figure>
    </section>
  );
}
