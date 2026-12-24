// MapReduce Lab: word count, skew, job order.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const hash = (w) => [...w].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const COLOURS = ['#2347C9', '#16865A', '#B46A00'];

  // ── Word count ──
  const mR = LSN.range('w-m', (v) => `${v}`);
  const rR = LSN.range('w-r', (v) => `${v}`);
  const cols = $('w-cols');
  const cell = (text, colour) => `<span class="cell in"${colour ? ` style="background:${colour};color:#fff"` : ''}>${LSN.esc(text)}</span>`;
  const run = LSN.scenario(async (s) => {
    const lines = $('w-text').value.split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean);
    const M = Math.min(mR.get(), lines.length || 1);
    const R = rR.get();
    const comb = $('w-comb').checked;
    const splits = Array.from({ length: M }, () => []);
    lines.forEach((l, i) => splits[i % M].push(l));
    cols.innerHTML = `<div class="col"><h4>1 · Input splits</h4><div id="w-c1"></div></div><div class="col"><h4>2 · Map${comb ? ' + combine' : ''}</h4><div id="w-c2"></div></div><div class="col"><h4>3 · Shuffle</h4><div id="w-c3"></div></div><div class="col"><h4>4 · Reduce</h4><div id="w-c4"></div></div>`;
    LSN.stat('w-t-rec', lines.length);
    LSN.stat('w-t-pairs', '…');
    LSN.stat('w-t-keys', '…');
    $('w-c1').innerHTML = splits.map((sp, i) => `<div class="grp"><b>mapper ${i + 1}</b>${sp.map((l) => `<div class="mono" style="font-size:12.5px">${LSN.esc(l)}</div>`).join('')}</div>`).join('');
    await s.wait(500);
    // Map (and maybe combine) on each mapper.
    const mapped = splits.map((sp) => {
      const pairs = sp.flatMap((l) => l.split(/\s+/).filter(Boolean).map((w) => [w, 1]));
      if (!comb) return pairs;
      const sums = new Map();
      pairs.forEach(([w, n]) => sums.set(w, (sums.get(w) || 0) + n));
      return [...sums];
    });
    $('w-c2').innerHTML = mapped.map((_, i) => `<div class="grp"><b>mapper ${i + 1}</b><div class="cells" id="w-m${i}"></div></div>`).join('');
    for (let i = 0; i < mapped.length; i++) {
      for (const [w, n] of mapped[i]) {
        $(`w-m${i}`).insertAdjacentHTML('beforeend', cell(`${w},${n}`, COLOURS[hash(w) % R]));
        await s.wait(45);
      }
    }
    const sent = mapped.reduce((n, p) => n + p.length, 0);
    LSN.stat('w-t-pairs', sent, comb ? 'good' : '');
    await s.wait(300);
    // Shuffle: group by reducer, then by key.
    const parts = Array.from({ length: R }, () => new Map());
    mapped.flat().forEach(([w, n]) => {
      const p = parts[hash(w) % R];
      p.set(w, [...(p.get(w) || []), n]);
    });
    $('w-c3').innerHTML = parts.map((p, r) => `<div class="grp"><b style="color:${COLOURS[r]}">reducer ${r + 1}</b><div class="cells" id="w-s${r}"></div></div>`).join('');
    for (let r = 0; r < R; r++) {
      for (const [w, vals] of [...parts[r]].sort()) {
        $(`w-s${r}`).insertAdjacentHTML('beforeend', cell(`${w} [${vals.join(',')}]`));
        await s.wait(45);
      }
    }
    await s.wait(300);
    $('w-c4').innerHTML = parts.map((p, r) => `<div class="grp"><b style="color:${COLOURS[r]}">part-0000${r}</b><div class="cells" id="w-r${r}"></div></div>`).join('');
    let keys = 0;
    for (let r = 0; r < R; r++) {
      for (const [w, vals] of [...parts[r]].sort()) {
        keys += 1;
        $(`w-r${r}`).insertAdjacentHTML('beforeend', cell(`${w}: ${vals.reduce((a, b) => a + b, 0)}`, 'var(--good)'));
        await s.wait(45);
      }
    }
    LSN.stat('w-t-keys', keys);
  });
  $('w-run').addEventListener('click', () => run());
  run();

  // ── Skew ──
  const kR = LSN.range('k-r', (v) => `${v}`, () => skew());
  const hot = LSN.range('k-hot', (v) => `${v}%`, () => skew());
  $('k-salt').addEventListener('change', () => skew());
  function skew() {
    const R = kR.get();
    const share = hot.get() / 100;
    const salt = $('k-salt').checked;
    const total = 10;
    const load = new Array(R).fill(0);
    const rest = (total * (1 - share)) / 199;
    for (let k = 1; k < 200; k++) load[k % R] += rest;
    if (salt) load.forEach((_, r) => { load[r] += (total * share) / R; });
    else load[0] += total * share;
    const job = Math.max(...load) + (salt && share > 0 ? 0.15 : 0);
    const ideal = total / R;
    const eff = ideal / job;
    LSN.stat('k-t-job', `${job.toFixed(1)} <small>min</small>`, eff < 0.6 ? 'bad' : eff < 0.85 ? 'warn' : 'good');
    LSN.stat('k-t-ideal', `${ideal.toFixed(1)} <small>min</small>`);
    LSN.stat('k-t-eff', `${Math.round(eff * 100)}%`, eff < 0.6 ? 'bad' : eff < 0.85 ? 'warn' : 'good');
    const max = Math.max(...load);
    LSN.bars($('k-bars'), load.map((v, r) => ({ label: `reducer ${r + 1}`, value: v, color: v === max && max > ideal * 1.3 ? 'var(--bad)' : 'var(--sc, var(--accent))' })), { max: total * 0.75, fmt: (v) => `${v.toFixed(2)}M` });
  }
  skew();

  LSN.order($('o-order'), [
    'Wait for the day\'s input files to land in storage',
    'Split the input into chunks, one per map task',
    'Map: emit key/value pairs from each record',
    'Shuffle: sort pairs and send each key to its reducer',
    'Reduce: combine the values for each key',
    'Write the output to a new folder',
    'Swap the new output in for readers, atomically',
  ], 'Writing to a new folder and swapping at the end means a failed run never leaves half-written results behind.');

  LSN.sorter($('s-sort'), ['Batch', 'Stream'], [
    ['Monthly payroll for 40,000 employees', 0, 'A bounded set of data with a deadline, not a latency target.'],
    ['Block a card swipe that looks fraudulent', 1, 'The decision is needed within milliseconds, while the payment is happening.'],
    ['Rebuild the whole search index from scratch every Sunday', 0, 'Reprocess everything at once: classic batch.'],
    ['Live count of signups per minute on a launch-day dashboard', 1, 'Results must update continuously as events arrive.'],
    ['Train a recommendation model on a year of clicks', 0, 'A huge historical dataset processed in one go.'],
    ['Page the on-call engineer when the error rate spikes', 1, 'An alert an hour late is useless.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What happens in the shuffle phase?', opts: ['Pairs are sorted and moved so every copy of a key reaches the same reducer', 'Input files are randomly reordered', 'Mappers read their input chunks', 'Reducers write their output files'], why: 'The shuffle groups equal keys together across the network, which is usually the most expensive phase.' },
    { q: 'What does a combiner do?', opts: ['Pre-aggregates on each mapper so fewer pairs are shuffled', 'Merges the reducers\' output files', 'Joins two datasets', 'Combines mappers into one machine'], why: 'For word count, a mapper can send ("the", 4) once instead of ("the", 1) four times.' },
    { q: 'One key holds 40% of all records. Why does adding reducers barely help?', opts: ['That key still goes to a single reducer, which becomes the straggler', 'Reducers cannot run in parallel', 'More reducers make the shuffle disappear', 'Hash functions slow down with more reducers'], why: 'Job time is set by the slowest reducer. Salting splits the hot key so its load is shared.' },
    { q: 'Why write output to a new folder and swap it in at the end?', opts: ['A failed run never leaves readers with half-written results', 'It makes the map phase faster', 'Storage systems require it', 'It avoids the shuffle'], why: 'Atomic swaps make batch jobs safe to retry: rerun until it succeeds, then publish.' },
  ]);
}
