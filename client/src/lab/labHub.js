import { labState, saveLabCode, saveLabResult } from '../utils/lab';

// The bridge between the lab engine (labCore.js, ported from the original
// site) and this app. The engine reads and changes S the way the old site's
// hub.js kept it:
//   S.p.lab[id] = { b: best passing tests, t: total, ok: 1 once all passed }
//   S.l.code[id] / S.l.code['id~bak'] = app.js text
//   S.l.proj[id] = sandbox project { n, c, s, r, u },  S.l.cur = open project
// and calls persist('p') after a test run and persist('l') as code changes.
// Here persist sends what changed to utils/lab.js, which saves it to the
// account (or this browser when signed out).
export function createLabHub({ exerciseId, navigate, onError }) {
  const { results, saves } = labState();
  const lab = {};
  for (const [id, r] of Object.entries(results)) lab[id] = { b: r.best, t: r.total, ok: r.passed ? 1 : 0 };
  const l = { code: {}, proj: {}, cur: null };
  for (const [key, value] of Object.entries(saves)) {
    if (key.startsWith('ex:')) l.code[key.slice(3)] = value;
    else if (key.startsWith('proj:')) l.proj[key.slice(5)] = value;
    else if (key === 'cur') l.cur = value;
  }
  const S = { p: { lab }, l };

  // The code as save keys, to compare with what was last saved.
  const flat = () => {
    const out = {};
    for (const [k, v] of Object.entries(S.l.code || {})) if (typeof v === 'string') out[`ex:${k}`] = v;
    for (const [k, v] of Object.entries(S.l.proj || {})) out[`proj:${k}`] = v;
    if (S.l.cur) out.cur = S.l.cur;
    return out;
  };
  const saved = new Map(Object.entries(flat()).map(([k, v]) => [k, JSON.stringify(v)]));
  let timer = null;

  function flush() {
    clearTimeout(timer);
    timer = null;
    const now = flat();
    for (const [k, v] of Object.entries(now)) {
      const json = JSON.stringify(v);
      if (saved.get(k) !== json) {
        saved.set(k, json);
        saveLabCode(k, v, onError);
      }
    }
    for (const k of [...saved.keys()]) {
      if (!(k in now)) {
        saved.delete(k);
        saveLabCode(k, undefined, onError);
      }
    }
  }

  return {
    S,
    persist(part) {
      if (part === 'l') {
        clearTimeout(timer);
        timer = setTimeout(flush, 1000);
      } else if (part === 'p' && exerciseId && S.p.lab[exerciseId]) {
        const rec = S.p.lab[exerciseId];
        saveLabResult(exerciseId, rec.b, rec.t, onError);
      }
    },
    // The old site re-read state synced from another device; here the state
    // is loaded before the lab starts, so there's nothing to listen for.
    onState() {},
    act() {},
    // The old site could ask Claude to review code when it ran inside
    // claude.ai. Not here: the review box stays hidden.
    getSample() { return Promise.resolve(null); },
    navigate,
    flush,
  };
}
