// Memory-Mapped Files Lab: page faults and readahead, read() vs mmap, MAP_SHARED vs MAP_PRIVATE.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Page faults ──
  const P = 128;
  const AROUND = 16; // fault-around: on a fault, map cached neighbours in the same 16-page block
  const MAJ_US = 100; // one SSD read request
  const PAGE_US = 1; // per extra page in that request
  const MIN_US = 1;
  const pat = LSN.seg($('f-pat'), () => faults());
  const adv = LSN.seg($('f-adv'), () => faults());
  $('f-warm').addEventListener('change', () => faults());
  const COL = { disk: 'var(--tint)', cache: 'color-mix(in srgb, var(--warn) 45%, var(--tint))', mapped: 'var(--good)', fault: 'var(--bad)' };
  $('f-leg').innerHTML = [['on disk only', COL.disk], ['in page cache', COL.cache], ['mapped (no fault next time)', COL.mapped], ['major fault', COL.fault]].map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('');
  $('f-cells').innerHTML = Array.from({ length: P }, (_, i) => `<span data-p="${i}" title="page ${i}" style="width:12px;height:12px;border-radius:3px;transition:background .2s, transform .2s"></span>`).join('');
  const cells = [...$('f-cells').children];
  function accesses(kind) {
    if (kind === 'seq') return Array.from({ length: P }, (_, i) => i);
    const rnd = LSN.rng(kind === 'rand' ? 17 : 23);
    if (kind === 'rand') return Array.from({ length: 20 }, () => Math.floor(rnd() * P));
    const hot = [3, 19, 20, 44, 58, 71, 90, 91, 105, 122];
    return Array.from({ length: 120 }, () => hot[Math.floor(rnd() * hot.length)]);
  }
  function simulate() {
    const st = Array(P).fill($('f-warm').checked ? 'cache' : 'disk');
    const used = Array(P).fill(false);
    const fromDisk = Array(P).fill(false);
    const steps = [];
    let maj = 0;
    let min = 0;
    let us = 0;
    for (const p of accesses(pat.get())) {
      used[p] = true;
      if (st[p] === 'mapped') { steps.push([p, 'hit', []]); continue; }
      const read = [];
      if (st[p] === 'disk') {
        maj++;
        let a = p;
        let b = p + 1;
        if (adv.get() === 'normal') { a = Math.max(0, p - 4); b = Math.min(P, a + 8); }
        if (adv.get() === 'seq') b = Math.min(P, p + 16);
        for (let i = a; i < b; i++) if (st[i] === 'disk') { st[i] = 'cache'; fromDisk[i] = true; read.push(i); }
        us += MAJ_US + PAGE_US * (read.length - 1);
      } else { min++; us += MIN_US; }
      const blk = Math.floor(p / AROUND) * AROUND;
      for (let i = blk; i < blk + AROUND; i++) if (st[i] === 'cache') st[i] = 'mapped';
      st[p] = 'mapped';
      steps.push([p, read.length ? 'major' : 'minor', read, [...st]]);
    }
    const waste = fromDisk.filter((d, i) => d && !used[i]).length;
    return { steps, maj, min, us, waste, read: fromDisk.filter(Boolean).length, final: st, used };
  }
  function paint(st) { cells.forEach((c, i) => { c.style.background = COL[st[i]]; c.style.transform = ''; }); }
  const play = LSN.scenario(async (s, r) => {
    paint(Array(P).fill($('f-warm').checked ? 'cache' : 'disk'));
    const delay = Math.max(8, Math.round(1600 / r.steps.length));
    for (const [p, kind, , st] of r.steps) {
      if (!s.alive()) return;
      if (st) paint(st);
      cells[p].style.transform = 'scale(1.5)';
      if (kind === 'major') cells[p].style.background = COL.fault;
      await s.wait(kind === 'major' ? delay * 3 : delay);
      cells[p].style.transform = '';
      if (kind === 'major') cells[p].style.background = COL.mapped;
    }
    paint(r.final);
    r.final.forEach((_, i) => { if (!r.used[i] && r.final[i] !== 'disk' && !$('f-warm').checked) cells[i].style.outline = '2px solid var(--bad)'; });
  });
  function faults() {
    const r = simulate();
    cells.forEach((c) => { c.style.outline = ''; });
    LSN.stat('f-t-maj', r.maj, r.maj > 40 ? 'bad' : r.maj > 12 ? 'warn' : 'good');
    LSN.stat('f-t-min', r.min);
    LSN.stat('f-t-waste', `${r.waste} <small>of ${r.read} read</small>`, r.waste > 30 ? 'bad' : r.waste ? 'warn' : 'good');
    LSN.stat('f-t-time', r.us >= 1000 ? `${(r.us / 1000).toFixed(1)} <small>ms</small>` : `${r.us} <small>µs</small>`, r.us > 5000 ? 'bad' : r.us > 1500 ? 'warn' : 'good');
    const k = pat.get();
    const a = adv.get();
    let msg;
    let tone = 'good';
    if ($('f-warm').checked) msg = `<b>No disk reads at all</b>: every page was already in the page cache, so each fault only had to map it (about a microsecond). Fault-around maps up to 16 cached neighbours at once, which is why ${r.min} faults covered ${new Set(accesses(k)).size} pages.`;
    else if (k === 'seq') {
      msg = a === 'seq'
        ? `<b>${r.maj} disk reads for 128 pages.</b> MADV_SEQUENTIAL reads far ahead, so the scan rarely waits.`
        : a === 'rand'
          ? `<b>${r.maj} separate disk reads, one per page.</b> MADV_RANDOM switched readahead off, the wrong hint for a scan.`
          : `<b>${r.maj} disk reads.</b> The default read-around helps, but a SEQUENTIAL hint reads further ahead.`;
      tone = a === 'seq' ? 'good' : 'warn';
    } else if (k === 'rand') {
      msg = a === 'rand'
        ? `<b>No wasted reads.</b> For scattered lookups, MADV_RANDOM reads exactly the page you touch.`
        : `<b>${r.waste} of the ${r.read} pages read from disk were never used.</b> In a file this small a neighbour sometimes gets used later, so read-around can even save a few faults. In a real database file much bigger than RAM, lookups rarely land near each other: the extra pages waste disk bandwidth and push useful pages out of the page cache. For scattered lookups, use MADV_RANDOM.`;
      tone = a === 'rand' ? 'good' : 'warn';
    } else msg = `<b>${r.maj} faults, then ${accesses('hot').length - r.maj - r.min} plain memory reads.</b> Once a hot page is mapped, reading it costs no system call and no copy. This is where mmap shines.`;
    $('f-res').className = `verdict ${tone}`;
    $('f-res').innerHTML = msg;
    play(r);
  }
  $('f-go').addEventListener('click', () => faults());
  faults();

  // ── read() vs mmap ──
  const rm = LSN.seg($('r-m'), () => rvm());
  const rn = LSN.range('r-n', (v) => v, () => rvm());
  const f = LSN.flow($('r-flow'), { h: 200, nodes: [['d', 'Disk', 70, 100, 'store', 90], ['pc', 'Page cache (1 GB)', 260, 100, 'cache', 150], ['p1', 'Process 1', 470, 35, 'server', 110], ['p2', 'Process 2', 470, 100, 'server', 110], ['p3', 'Process 3+', 470, 165, 'server', 110]] });
  const PAGES = 262144;
  function rvm() {
    const m = rm.get();
    const n = rn.get();
    f.reset();
    if (n < 2) f.state('p2', 'dim');
    if (n < 3) f.state('p3', 'dim');
    const sys = m === 'mmap' ? 2 * n : (m === 'r4' ? PAGES : 1024) * n;
    LSN.stat('r-t-sys', LSN.fmt(sys, 0), sys > 100000 ? 'bad' : 'good');
    LSN.stat('r-t-copy', m === 'mmap' ? '0' : `${n} GB`, m === 'mmap' ? 'good' : 'warn');
    LSN.stat('r-t-ram', m === 'mmap' ? '1 GB <small>(shared)</small>' : `${n + 1} GB`, m === 'mmap' || n === 1 ? 'good' : 'bad');
    const NOTE = {
      r4: `<b>${LSN.fmt(sys, 0)} system calls</b>, each crossing into the kernel to copy just 4 KB. Small buffers make read() slow; nobody should do this.`,
      r1m: `<b>Each process copies the file out of the page cache into its own buffer</b>, so ${n} processes hold ${n} copies plus the page cache. For a single pass over a file this is fine (and simple): a big buffer makes system calls rare.`,
      mmap: `<b>Every process points at the same page-cache pages</b>: no copies, ${n > 1 ? 'one shared 1 GB instead of ' + (n + 1) + ' GB, ' : ''}and the kernel can drop pages under memory pressure and re-read them later. The cost is page faults (about ${LSN.fmt(PAGES / 16 * n, 0)} minor faults here) and less control: databases like PostgreSQL keep their own buffer pool and use read()/write() so they decide what to evict and when pages reach disk.`,
    };
    $('r-res').className = `verdict ${m === 'r4' ? 'bad' : 'good'}`;
    $('r-res').innerHTML = NOTE[m];
  }
  const load = LSN.scenario(async (s) => {
    rvm();
    const m = rm.get();
    const procs = ['p1', 'p2', 'p3'].slice(0, Math.min(3, rn.get()));
    await s.send(f, 'd', 'pc', 'read once from disk');
    f.status('pc', 'cached');
    await Promise.all(procs.map((p) => s.send(f, 'pc', p, m === 'mmap' ? 'map pages, no copy' : 'copy 1 GB', m === 'mmap' ? 'g' : 'w').then(() => f.status(p, m === 'mmap' ? 'shares the cache' : 'own 1 GB copy'))));
  });
  $('r-go').addEventListener('click', () => load());
  rvm();

  // ── Shared vs private ──
  const wm = LSN.seg($('w-m'), () => resetW());
  let w;
  function resetW() { w = { file: ['host', 'port', 'tz=UTC', 'end'], cache: ['host', 'port', 'tz=UTC', 'end'], dirty: [], priv: {}, size: 4, dead: false, msg: '', tone: '' }; drawW(); }
  const cell = (txt, cls, note) => `<span class="cell ${cls || ''}" style="min-width:74px">${LSN.esc(txt)}${note ? `<small style="opacity:.8">&nbsp;${note}</small>` : ''}</span>`;
  function drawW() {
    const row = (label, fn) => `<tr><td><b>${label}</b></td><td><div class="cells">${[0, 1, 2, 3].map(fn).join('')}</div></td></tr>`;
    const gone = (i) => i >= w.size;
    $('w-tbl').innerHTML = [
      row('Process A sees', (i) => (w.dead ? cell('—', 'bad') : w.priv[i] != null ? cell(w.priv[i], 'warn in', 'private') : gone(i) ? cell('beyond EOF', 'bad') : cell(w.cache[i], w.cache[i] !== w.file[i] ? 'on' : ''))),
      row('Page cache (RAM)', (i) => (gone(i) ? cell('dropped', '') : cell(w.cache[i], w.dirty.includes(i) ? 'on in' : '', w.dirty.includes(i) ? 'dirty' : ''))),
      row('Process B sees', (i) => (gone(i) ? cell('beyond EOF', 'bad') : cell(w.cache[i], w.cache[i] !== w.file[i] ? 'on' : ''))),
      row('File on disk', (i) => (gone(i) ? cell('(truncated)', '') : cell(w.file[i], w.file[i] !== 'tz=UTC' && i === 2 ? 'good in' : ''))),
    ].join('');
    $('w-res').className = `verdict ${w.tone}`;
    $('w-res').innerHTML = w.msg || 'Pick a mapping type and press "A writes page 2".';
  }
  $('w-write').addEventListener('click', () => {
    if (w.dead) return;
    if (wm.get() === 'shared') {
      w.cache[2] = 'tz=IST';
      if (!w.dirty.includes(2)) w.dirty.push(2);
      w.msg = '<b>A wrote straight into the shared page-cache page</b>, so B sees "tz=IST" immediately, with no system call. The page is now dirty; the file on disk is updated at writeback.';
      w.tone = 'good';
    } else {
      w.priv[2] = 'tz=IST';
      w.msg = '<b>Copy-on-write:</b> the kernel gave A its own private copy of page 2 and changed that. B and the file still see "tz=UTC", and A\'s change will never reach the file. fork() shares memory between parent and child the same way.';
      w.tone = 'warn';
    }
    drawW();
  });
  $('w-sync').addEventListener('click', () => {
    if (w.dead) return;
    if (!w.dirty.length) { w.msg = wm.get() === 'private' ? '<b>Nothing to write back.</b> Private copies are anonymous memory; msync has nothing of A\'s to flush to the file.' : 'No dirty pages yet.'; w.tone = 'warn'; drawW(); return; }
    w.dirty.forEach((i) => { w.file[i] = w.cache[i]; });
    w.dirty = [];
    w.msg = '<b>The dirty page reached the file.</b> The kernel does this on its own every few seconds; msync(MS_SYNC) forces it and waits, which you need before telling anyone the data is safe.';
    w.tone = 'good';
    drawW();
  });
  $('w-trunc').addEventListener('click', () => {
    if (w.dead) return;
    w.size = 2;
    w.dead = true;
    w.msg = '<b>SIGBUS: process A was killed.</b> The mapping still covers 4 pages but the file now has 2, so page 3 has nothing behind it. read() would just have returned 0 bytes; with mmap the error arrives as a signal. Don\'t map files that other programs may shrink, or handle SIGBUS.';
    w.tone = 'bad';
    drawW();
  });
  $('w-reset').addEventListener('click', resetW);
  resetW();

  LSN.quiz($('quiz'), [
    { q: 'What is a major page fault on a mapped file?', opts: ['The page is not in RAM, so the kernel must read it from disk', 'The page is in the page cache and only needs mapping', 'A segmentation fault', 'A write to a read-only page'], why: 'Minor faults only map a page already in the page cache.' },
    { q: 'Which madvise hint suits scattered single-page lookups?', opts: ['MADV_RANDOM', 'MADV_SEQUENTIAL', 'MADV_NORMAL', 'MADV_WILLNEED on the whole file'], why: 'It stops readahead from loading pages you will not use.' },
    { q: 'Process A writes to a MAP_PRIVATE mapping. What happens?', opts: ['A gets its own copy of that page; others and the file are unchanged', 'The file is updated', 'All processes see the change', 'The write fails'], why: 'Copy-on-write, the same mechanism fork() uses.' },
    { q: 'Why do many databases manage their own buffer pool instead of mmap?', opts: ['They need control over eviction and when pages are written, e.g. log before data', 'mmap cannot read files', 'mmap is always slower', 'mmap does not use the page cache'], why: 'The kernel may write dirty mapped pages at any time.' },
  ]);
}
