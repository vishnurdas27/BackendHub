// Geometry and drawing helpers shared by the topic walkthroughs (VizPlayer)
// and the interactive lessons' flow diagrams (lessons/kit.js).

export const NS = 'http://www.w3.org/2000/svg';
export const COLOURS = { a: 'var(--sc, var(--accent))', g: 'var(--good)', b: 'var(--bad)', w: 'var(--warn)', k: 'var(--ink-2)', p: 'var(--purple)' };
export const KIND = { client: 'CLIENT', user: 'USER', server: 'SERVER', api: 'API', db: 'DATABASE', cache: 'CACHE', queue: 'QUEUE', lb: 'LOAD BAL.', proxy: 'PROXY', cdn: 'CDN', dns: 'DNS', worker: 'WORKER', broker: 'BROKER', node: 'NODE', store: 'STORE', ci: 'PIPELINE', task: 'TASK', box: '' };

export function svgEl(name, attrs, parent) {
  const el = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (parent) parent.appendChild(el);
  return el;
}

export const lerp = (p, q, f) => ({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });
export const ease = (f) => (f < 0.5 ? 4 * f * f * f : 1 - ((-2 * f + 2) ** 3) / 2);

// Where the line from a node's centre towards (tx, ty) leaves its box.
export function edgePoint(n, tx, ty) {
  const dx = tx - n.x;
  const dy = ty - n.y;
  if (!dx && !dy) return { x: n.x, y: n.y };
  const sx = (n.w / 2 + 5) / Math.abs(dx || 1e-9);
  const sy = (n.h / 2 + 5) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: n.x + dx * s, y: n.y + dy * s };
}

// The lane a message travels along: a cubic curve (points p0..p3). Between
// two nodes it bends to the left of the direction of travel, so a reply
// takes the other lane; a node talking to itself gets a loop above it (or
// below, when there is no room above).
export function lane(a, b) {
  if (a === b) {
    const top = a.y - a.h / 2;
    const up = top - 50 >= 2;
    const y0 = up ? top : a.y + a.h / 2;
    const dir = up ? -1 : 1;
    const p0 = { x: a.x - 20, y: y0 };
    const p3 = { x: a.x + 20, y: y0 };
    return { p0, p1: { x: a.x - 46, y: y0 + dir * 52 }, p2: { x: a.x + 46, y: y0 + dir * 52 }, p3, normal: { x: 0, y: dir }, self: true };
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const normal = { x: dy / len, y: -dx / len };
  const bend = Math.min(34, len * 0.14);
  const mid = { x: (a.x + b.x) / 2 + normal.x * bend * 1.4, y: (a.y + b.y) / 2 + normal.y * bend * 1.4 };
  const p0 = edgePoint(a, mid.x, mid.y);
  const p3 = edgePoint(b, mid.x, mid.y);
  const c = { x: (p0.x + p3.x) / 2 + normal.x * bend, y: (p0.y + p3.y) / 2 + normal.y * bend };
  return { p0, p1: lerp(p0, c, 0.66), p2: lerp(p3, c, 0.66), p3, normal, self: false };
}

// The part of the curve from 0 to f (de Casteljau), and its end point.
export function partial({ p0, p1, p2, p3 }, f) {
  const a = lerp(p0, p1, f);
  const b = lerp(p1, p2, f);
  const c = lerp(p2, p3, f);
  const d = lerp(a, b, f);
  const e = lerp(b, c, f);
  const end = lerp(d, e, f);
  return { d: `M${p0.x} ${p0.y}C${a.x} ${a.y} ${d.x} ${d.y} ${end.x} ${end.y}`, end };
}
export const pointAt = (curve, f) => partial(curve, f).end;
