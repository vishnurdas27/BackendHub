// Concurrent Writes Lab: LWW vs version vectors vs OR-Set, and vector comparison.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const DEV = { P: 'Phone', L: 'Laptop' };
  const ITEMS = ['milk', 'eggs', 'bread', 'coffee'];
  const mode = LSN.seg($('c-mode'), () => reset());
  const log = LSN.log($('c-log'), 24);
  let clock;
  let tagSeq;
  let st;
  let truth; // a shadow add-wins set that records what the users intended
  const vvMax = (a, b) => ({ P: Math.max(a.P, b.P), L: Math.max(a.L, b.L) });
  const vvLeq = (a, b) => a.P <= b.P && a.L <= b.L;
  const vvStr = (v) => `[P:${v.P}, L:${v.L}]`;
  const orNew = () => ({ adds: new Map(), rm: new Set() });
  const orItems = (o) => new Set([...o.adds].filter(([t]) => !o.rm.has(t)).map(([, x]) => x));
  const orMerge = (a, b) => ({ adds: new Map([...a.adds, ...b.adds]), rm: new Set([...a.rm, ...b.rm]) });
  const orOp = (o, op, item) => {
    if (op === 'add') o.adds.set(`t${++tagSeq}`, item);
    else [...o.adds].forEach(([t, x]) => { if (x === item) o.rm.add(t); });
  };
  const visible = (d) => {
    const r = st[d];
    if (mode.get() === 'lww') return new Set(r.items);
    if (mode.get() === 'vv') return new Set(r.sib.flatMap((s) => [...s.items]));
    return orItems(r);
  };
  function reset() {
    clock = 3000;
    tagSeq = 0;
    const base = orNew();
    orOp(base, 'add', 'milk');
    truth = { P: orMerge(base, orNew()), L: orMerge(base, orNew()) };
    st = {};
    ['P', 'L'].forEach((d) => {
      st[d] = mode.get() === 'lww' ? { items: new Set(['milk']), ts: 3000 }
        : mode.get() === 'vv' ? { sib: [{ items: new Set(['milk']), vv: { P: 1, L: 0 } }] }
          : orMerge(base, orNew());
    });
    log.clear();
    log.add('Both devices: cart = {milk}. Network goes down.', 'k');
    $('c-res').hidden = true;
    $('c-skew-l').hidden = mode.get() !== 'lww';
    draw();
  }
  function op(d, kind, item) {
    clock += 7;
    const m = mode.get();
    const r = st[d];
    if (m === 'lww') {
      if (kind === 'add') r.items.add(item); else r.items.delete(item);
      r.ts = clock - (d === 'L' && $('c-skew').checked ? 120 : 0);
    } else if (m === 'vv') {
      const items = visible(d);
      if (kind === 'add') items.add(item); else items.delete(item);
      const vv = r.sib.reduce((acc, s) => vvMax(acc, s.vv), { P: 0, L: 0 });
      vv[d]++;
      r.sib = [{ items, vv }];
    } else orOp(r, kind, item);
    orOp(truth[d], kind, item);
    log.add(`${DEV[d]}: ${kind} ${item}${m === 'lww' ? ` @ ${fmtTs(r.ts)}` : m === 'vv' ? ` → ${vvStr(r.sib[0].vv)}` : ''}`, 'k');
    draw();
  }
  const fmtTs = (t) => `12:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  function sync() {
    const m = mode.get();
    if (m === 'lww') {
      const win = st.L.ts > st.P.ts ? 'L' : 'P';
      const lose = win === 'P' ? 'L' : 'P';
      log.add(`compare timestamps: ${DEV.P} ${fmtTs(st.P.ts)} vs ${DEV.L} ${fmtTs(st.L.ts)} → ${DEV[win]} wins, ${DEV[lose]}'s cart is discarded`, 'warn');
      st[lose] = { items: new Set(st[win].items), ts: st[win].ts };
    } else if (m === 'vv') {
      const all = [...st.P.sib, ...st.L.sib];
      const keep = all.filter((s, i) => !all.some((o, j) => j !== i && vvLeq(s.vv, o.vv) && (vvStr(s.vv) !== vvStr(o.vv) || j < i)));
      log.add(keep.length > 1 ? `${keep.map((s) => vvStr(s.vv)).join(' and ')} are concurrent: keep both as siblings; the app shows their union` : `${vvStr(keep[0].vv)} is newest: it replaces the older version`, keep.length > 1 ? 'warn' : 'good');
      st.P = { sib: keep.map((s) => ({ items: new Set(s.items), vv: { ...s.vv } })) };
      st.L = { sib: keep.map((s) => ({ items: new Set(s.items), vv: { ...s.vv } })) };
    } else {
      const merged = orMerge(st.P, st.L);
      log.add(`merge: union of all adds (${merged.adds.size} tags) minus union of removals (${merged.rm.size} tombstones)`, 'good');
      st.P = orMerge(merged, orNew());
      st.L = orMerge(merged, orNew());
    }
    const intended = orItems(orMerge(truth.P, truth.L));
    truth.P = orMerge(truth.P, truth.L);
    truth.L = orMerge(truth.P, orNew());
    const got = visible('P');
    const lost = [...intended].filter((x) => !got.has(x));
    const zombie = [...got].filter((x) => !intended.has(x));
    $('c-res').hidden = false;
    $('c-res').className = `verdict ${lost.length || zombie.length ? 'bad' : 'good'}`;
    $('c-res').innerHTML = `Both devices now show <b>{${[...got].join(', ')}}</b>. ${lost.length ? `<b>Lost: ${lost.join(', ')}.</b> ${m === 'lww' ? 'Last write wins keeps one whole version and silently drops the other.' : ''}` : ''}${zombie.length ? `<b>Came back: ${zombie.join(', ')}.</b> ${m === 'lww' ? 'The winning version was written after the removal but still contained the item, so the removal was thrown away with the losing version.' : 'A union of siblings cannot tell "never added" from "removed", so deleted items reappear (Amazon\'s Dynamo cart was famous for this).'}` : ''}${!lost.length && !zombie.length ? 'Nothing lost, nothing resurrected.' : ''}${m === 'or' && !lost.length ? ' Each add has a unique tag and each removal records exactly the tags it saw, so concurrent changes combine as intended.' : ''}`;
    draw();
  }
  function draw() {
    const m = mode.get();
    $('c-devices').innerHTML = ['P', 'L'].map((d) => {
      const r = st[d];
      const detail = m === 'lww' ? `written ${fmtTs(r.ts)}${d === 'L' && $('c-skew').checked ? ' (clock 2 min slow)' : ''}`
        : m === 'vv' ? r.sib.map((s) => `{${[...s.items].join(', ')}} ${vvStr(s.vv)}`).join('<br>') + (r.sib.length > 1 ? '<br><b style="color:var(--warn)">2 siblings</b>' : '')
          : `${r.adds.size} add tags, ${r.rm.size} tombstones`;
      return `<div class="col"><h4>${DEV[d]}</h4><div class="cells">${[...visible(d)].map((x) => `<span class="cell on">${x}</span>`).join('') || '<small>empty cart</small>'}</div><p class="note" style="margin:8px 0">${detail}</p><div class="btns">${ITEMS.map((x) => (visible(d).has(x) ? `<button class="btn-s" type="button" data-d="${d}" data-op="rm" data-x="${x}">− ${x}</button>` : `<button class="btn-s" type="button" data-d="${d}" data-op="add" data-x="${x}">+ ${x}</button>`)).join('')}</div></div>`;
    }).join('');
    LSN.$$('[data-op]', $('c-devices')).forEach((b) => b.addEventListener('click', () => op(b.dataset.d, b.dataset.op === 'rm' ? 'rm' : 'add', b.dataset.x)));
  }
  $('c-sync').addEventListener('click', sync);
  $('c-reset').addEventListener('click', reset);
  $('c-skew').addEventListener('change', reset);
  $('c-p1').addEventListener('click', () => { reset(); op('P', 'add', 'eggs'); op('L', 'add', 'bread'); sync(); });
  $('c-p2').addEventListener('click', () => { reset(); op('P', 'rm', 'milk'); op('L', 'add', 'eggs'); sync(); });
  reset();

  // ── Version vector comparison ──
  const A = { R1: 2, R2: 1, R3: 0 };
  const B = { R1: 2, R2: 0, R3: 1 };
  function vectors() {
    const keys = Object.keys(A);
    const row = (name, v) => `<div style="display:flex;align-items:center;gap:10px;margin:6px 0;flex-wrap:wrap"><b style="width:70px">${name}</b>${keys.map((k) => `<span class="cell" style="gap:6px;display:inline-flex;align-items:center">${k}: <button class="btn-s" type="button" data-v="${name}" data-k="${k}" data-d="-1" style="padding:0 6px">−</button><b>${v[k]}</b><button class="btn-s" type="button" data-v="${name}" data-k="${k}" data-d="1" style="padding:0 6px">+</button></span>`).join('')}</div>`;
    $('v-ui').innerHTML = row('Version A', A) + row('Version B', B);
    LSN.$$('[data-v]', $('v-ui')).forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.v === 'Version A' ? A : B;
      v[b.dataset.k] = Math.max(0, v[b.dataset.k] + +b.dataset.d);
      vectors();
    }));
    const le = keys.every((k) => A[k] <= B[k]);
    const ge = keys.every((k) => A[k] >= B[k]);
    const [cls, text] = le && ge ? ['good', '<b>Equal:</b> the same version.']
      : le ? ['good', '<b>A happened before B.</b> B has seen everything A has, so B can replace A.']
        : ge ? ['good', '<b>B happened before A.</b> A can replace B.']
          : ['warn', `<b>Concurrent.</b> A is ahead on ${keys.filter((k) => A[k] > B[k]).join(', ')}, B on ${keys.filter((k) => B[k] > A[k]).join(', ')}. Neither saw the other's write: keep both and merge (or ask the user).`];
    $('v-res').className = `verdict ${cls}`;
    $('v-res').innerHTML = text;
  }
  vectors();

  LSN.quiz($('quiz'), [
    { q: 'What is the main risk of last-write-wins?', opts: ['Concurrent writes are silently discarded, and clock skew decides which', 'It is slow', 'It needs a leader', 'It keeps too many versions'], why: 'LWW turns conflicts into data loss, chosen by timestamps that may be wrong.' },
    { q: 'Version A = [2,1,0], B = [2,0,1]. What is their relation?', opts: ['Concurrent', 'A happened before B', 'B happened before A', 'Equal'], why: 'Each is ahead in one position, so neither saw the other.' },
    { q: 'Why did deleted items come back when merging siblings by union?', opts: ['A union cannot tell a removed item from one the other side never had', 'The network replayed old messages', 'Clocks were skewed', 'Version vectors were wrong'], why: 'Removals need to be recorded (tombstones), which is what an OR-Set does.' },
    { q: 'When is last-write-wins a reasonable choice?', opts: ['When each key is written once (immutable) or losing a concurrent update is acceptable', 'For shopping carts', 'For bank balances', 'Never'], why: 'Caches, sensor readings and write-once keys tolerate it well.' },
  ]);
}
