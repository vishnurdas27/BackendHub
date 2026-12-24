// Operational Transform Lab: character-level OT with a central server.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const BASE = 'Hello world';
  let base = BASE;
  let ops = { A: [], B: [] };
  let prev = { A: BASE, B: BASE };

  // Turn one edit into single-character ops, relative to the text before it.
  function diffOps(old, now, site) {
    let p = 0;
    while (p < old.length && p < now.length && old[p] === now[p]) p++;
    let s = 0;
    while (s < old.length - p && s < now.length - p && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
    const out = [];
    for (let i = 0; i < old.length - p - s; i++) out.push({ t: 'del', pos: p, site, ch: old[p + i] });
    [...now.slice(p, now.length - s)].forEach((ch, i) => out.push({ t: 'ins', pos: p + i, ch, site }));
    return out;
  }
  const apply = (doc, op) => (!op ? doc : op.t === 'ins' ? doc.slice(0, op.pos) + op.ch + doc.slice(op.pos) : doc.slice(0, op.pos) + doc.slice(op.pos + 1));
  // x transformed so it can run after y has already been applied.
  function T(x, y) {
    if (!x || !y) return x;
    if (x.t === 'ins' && y.t === 'ins') return x.pos < y.pos || (x.pos === y.pos && x.site < y.site) ? x : { ...x, pos: x.pos + 1 };
    if (x.t === 'ins' && y.t === 'del') return x.pos <= y.pos ? x : { ...x, pos: x.pos - 1 };
    if (x.t === 'del' && y.t === 'ins') return x.pos < y.pos ? x : { ...x, pos: x.pos + 1 };
    if (x.pos < y.pos) return x;
    if (x.pos > y.pos) return { ...x, pos: x.pos - 1 };
    return null; // both deleted the same character
  }
  const show = (op) => (!op ? 'no-op' : op.t === 'ins' ? `insert(${op.pos}, "${op.ch}")` : `delete(${op.pos}) "${op.ch}"`);
  function names() {
    $('o-na').textContent = ops.A.length ? `${ops.A.length} op${ops.A.length > 1 ? 's' : ''} queued` : '';
    $('o-nb').textContent = ops.B.length ? `${ops.B.length} op${ops.B.length > 1 ? 's' : ''} queued` : '';
  }
  function onInput(site) {
    const el = $(site === 'A' ? 'o-a' : 'o-b');
    ops[site].push(...diffOps(prev[site], el.value, site));
    prev[site] = el.value;
    names();
  }
  $('o-a').addEventListener('input', () => onInput('A'));
  $('o-b').addEventListener('input', () => onInput('B'));
  // Server applies A, then B transformed against all of A (or unchanged, without OT).
  function merge(A, B, xf) {
    let Aprime = A.slice();
    const Bprime = [];
    const shown = [];
    for (let b of B) {
      const orig = b;
      if (xf) {
        const nextA = [];
        for (const a of Aprime) {
          const b2 = T(b, a);
          nextA.push(T(a, b));
          b = b2;
        }
        Aprime = nextA;
      }
      Bprime.push(b);
      shown.push([orig, b]);
    }
    return {
      server: Bprime.reduce(apply, A.reduce(apply, base)),
      alice: Bprime.reduce(apply, prev.A),
      bob: Aprime.reduce(apply, prev.B),
      shown,
    };
  }
  function sync() {
    const xf = $('o-xf').checked;
    const A = ops.A.slice();
    const B = ops.B.slice();
    const { server, alice, bob, shown } = merge(A, B, xf);
    const correct = merge(A, B, true).server;
    const lines = [`<span class="k">base:</span> "${LSN.esc(base)}"`, '<span class="k">Alice\'s ops arrive first</span> and apply as they are.'];
    lines.push(`<span class="k">Bob's ops${xf ? ', transformed against Alice\'s' : ', applied unchanged'}:</span>`);
    shown.slice(0, 12).forEach(([o, n]) => lines.push(`  ${show(o)}${xf && show(o) !== show(n) ? ` <span class="w">→ ${show(n)}</span>` : ''}`));
    if (shown.length > 12) lines.push(`  … ${shown.length - 12} more`);
    lines.push(`<span class="k">Alice gets Bob's ops${xf ? ' (transformed)' : ''}; Bob gets Alice's ops${xf ? ' transformed against his' : ' unchanged'}.</span>`);
    lines.push('', `Alice:  "${LSN.esc(alice)}"`, `Server: "${LSN.esc(server)}"`, `Bob:    "${LSN.esc(bob)}"`);
    if (!xf) lines.push(`<span class="g">With OT:  "${LSN.esc(correct)}"</span>`);
    $('o-log').innerHTML = lines.join('\n');
    const same = alice === server && server === bob;
    const right = same && server === correct;
    $('o-res').hidden = false;
    $('o-res').className = `verdict ${right ? 'good' : 'bad'}`;
    $('o-res').innerHTML = !same
      ? '<b>Diverged.</b> The same operations were applied in a different order on each copy, and positions meant different things on each side. Everyone now sees a different document, and nobody knows it.'
      : !right ? `<b>Converged, but on the wrong text.</b> Every copy says "${LSN.esc(server)}", but the users' edits should give "${LSN.esc(correct)}". The untransformed positions hit characters nobody meant to touch.`
        : A.length && B.length ? `<b>Converged on "${LSN.esc(server)}"</b>, and both people's intent survived. Each of Bob's positions was shifted to account for what Alice had already inserted or deleted before it.`
          : '<b>In sync.</b> Only one side had changes, so nothing needed transforming. Edit both sides before syncing.';
    $('o-a').value = alice;
    $('o-b').value = bob;
    prev = { A: alice, B: bob };
    if (same) base = server;
    ops = { A: [], B: [] };
    names();
  }
  function reset(a = BASE, b = BASE) {
    base = BASE;
    $('o-a').value = BASE;
    $('o-b').value = BASE;
    prev = { A: BASE, B: BASE };
    ops = { A: [], B: [] };
    $('o-log').textContent = 'Edit both boxes, then sync.';
    $('o-res').hidden = true;
    if (a !== BASE) { $('o-a').value = a; onInput('A'); }
    if (b !== BASE) { $('o-b').value = b; onInput('B'); }
    names();
  }
  $('o-sync').addEventListener('click', sync);
  $('o-reset').addEventListener('click', () => reset());
  $('o-ex1').addEventListener('click', () => { reset('Oh, Hello world', 'Hello world!'); sync(); });
  $('o-ex2').addEventListener('click', () => { reset('Hello, world', 'Hello big world'); sync(); });
  $('o-ex3').addEventListener('click', () => { reset('Helloworld', 'Helloworld'); sync(); });
  $('o-xf').addEventListener('change', () => reset());
  reset();

  LSN.sorter($('s-sort'), ['OT', 'CRDT'], [
    ['Google Docs\' original collaboration engine', 0, 'It sends operations through a central server that transforms them.'],
    ['Replicas can merge edits in any order, even peer to peer and offline for days', 1, 'Unique, ordered character IDs make merges commutative.'],
    ['Needs correct transform functions for every pair of operation types', 0, 'That is OT\'s notorious source of bugs.'],
    ['Stores extra metadata per character, such as IDs and tombstones', 1, 'The price of merge-anywhere: documents carry more overhead.'],
    ['A central server decides one order of operations', 0, 'Server-based OT avoids the hardest peer-to-peer cases.'],
    ['Libraries like Yjs and Automerge', 1, 'Popular CRDT implementations for local-first apps.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Alice inserts 3 characters at position 0. Bob concurrently inserts "!" at position 11. After transformation, Bob\'s op becomes…', opts: ['insert(14, "!")', 'insert(11, "!")', 'insert(8, "!")', 'a no-op'], why: 'Alice\'s insert sits before Bob\'s position, so his position shifts right by 3.' },
    { q: 'Both users delete the same character. What does the transform do?', opts: ['Turns the second delete into a no-op', 'Deletes the next character too', 'Rejects both', 'Restores the character'], why: 'Otherwise a neighbouring character would be deleted by mistake.' },
    { q: 'Two users insert at exactly the same position. How does OT keep copies identical?', opts: ['A fixed tie-break, such as site ID, decides which goes first everywhere', 'It drops one insert', 'It asks the users', 'It uses timestamps from each client'], why: 'Every replica must make the same choice.' },
    { q: 'What is the convergence property OT must guarantee?', opts: ['Applying the same set of operations in different orders yields the same document', 'Every edit is saved to disk', 'Users never edit the same line', 'Operations arrive in order'], why: 'Transformations make the different orders equivalent.' },
  ]);
}
