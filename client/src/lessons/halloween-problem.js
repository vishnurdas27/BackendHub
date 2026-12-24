// Halloween Problem Lab: index-scan update loop, and OFFSET paging over a shrinking set.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Index scan ──
  const START = [['Asha', 18000], ['Ben', 19500], ['Chitra', 21000], ['Dev', 22400], ['Esha', 23800], ['Farid', 26000], ['Gita', 31000], ['Hari', 41000]];
  const LIMIT = 25000;
  const mode = LSN.seg($('h-mode'), () => reset());
  let emp;
  let pos; // last index key visited: [salary, name]
  let spool;
  let done;
  let lastHit;
  // naive: the scan follows the live index; spool/snapshot: it follows the original keys
  const key = (e) => (mode.get() === 'naive' ? [e.sal, e.name] : [e.orig, e.name]);
  const after = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  function reset() {
    emp = START.map(([name, sal]) => ({ name, sal, orig: sal, raises: 0 }));
    pos = [-Infinity, ''];
    spool = mode.get() === 'naive' ? null : emp.filter((e) => e.sal < LIMIT).map((e) => e.name);
    done = false;
    lastHit = null;
    $('h-step').disabled = false;
    $('h-res').hidden = true;
    draw();
  }
  function draw() {
    const sorted = [...emp].sort((a, b) => a.sal - b.sal || (a.name < b.name ? -1 : 1));
    $('h-idx').innerHTML = sorted.map((e) => {
      const passed = !after(key(e), pos) || done;
      const hit = e.name === lastHit;
      return `<div class="brow" style="transition:transform .3s;${hit ? 'background:color-mix(in srgb, var(--warn) 22%, transparent);border-radius:8px' : ''}${passed && !hit ? ';opacity:.55' : ''}"><span class="tag ${e.sal < LIMIT ? 'warn' : 'good'}">${LSN.fmt(e.sal, 0)}</span><span>${e.name}${hit ? ' ← just raised, moved down the index' : ''}</span></div>`;
    }).join('') + (done ? '' : `<p class="note" style="margin:4px 0 0">scan position: after ${pos[0] === -Infinity ? 'the start' : `${LSN.fmt(pos[0], 0)} (${pos[1]})`}</p>`);
    $('h-tbl').innerHTML = `<tr><th>Employee</th><th>Before</th><th>After</th><th>Raises</th></tr>${emp.filter((e) => e.orig < LIMIT).map((e) => `<tr><td>${e.name}</td><td>${LSN.fmt(e.orig, 0)}</td><td>${LSN.fmt(Math.round(e.sal), 0)}</td><td><span class="tag ${e.raises > 1 ? 'bad' : e.raises ? 'good' : ''}">${e.raises}</span></td></tr>`).join('')}`;
  }
  function step() {
    if (done) return false;
    const m = mode.get();
    const next = [...emp].filter((e) => after(key(e), pos)).sort((a, b) => key(a)[0] - key(b)[0] || (a.name < b.name ? -1 : 1))[0];
    if (!next) { finish(); return false; }
    pos = key(next);
    lastHit = null;
    const qualifies = m === 'naive' ? next.sal < LIMIT : spool.includes(next.name);
    if (qualifies) { next.sal = Math.round(next.sal * 1.1); next.raises++; lastHit = next.name; }
    draw();
    return true;
  }
  function finish() {
    done = true;
    lastHit = null;
    draw();
    $('h-step').disabled = true;
    const extra = emp.reduce((a, e) => a + Math.max(0, e.raises - 1), 0);
    $('h-res').hidden = false;
    $('h-res').className = `verdict ${extra ? 'bad' : 'good'}`;
    $('h-res').innerHTML = extra
      ? `<b>${extra} extra raises.</b> Each raise moved the row ahead of the scan, which met it again while it was still under ${LSN.fmt(LIMIT, 0)} and raised it again. The statement only stopped when everyone crossed the limit. IBM engineers found this on Halloween 1976.`
      : mode.get() === 'spool'
        ? '<b>Each qualifying row raised exactly once.</b> The engine first collected the IDs to update (a "spool" or "eager table"), then updated them. SQL Server adds this step to the plan automatically when it detects the risk.'
        : '<b>Each qualifying row raised exactly once.</b> With MVCC the statement reads from the snapshot taken when it started, so updated row versions are invisible to its own scan. This is how PostgreSQL avoids the problem.';
  }
  $('h-step').addEventListener('click', step);
  $('h-reset').addEventListener('click', reset);
  const run = LSN.scenario(async (s) => { while (step()) await s.wait(380); });
  $('h-run').addEventListener('click', () => run());
  reset();

  // ── Batch paging ──
  const bm = LSN.seg($('b-mode'), () => { sql(); idle(); });
  const N = 200;
  const PAGE = 20;
  const SQL = {
    offset: 'page = 0\nloop:\n  SELECT id FROM jobs WHERE status = \'pending\'\n  ORDER BY id LIMIT 20 OFFSET page * 20;\n  -- process each, which sets status = \'done\'\n  page += 1',
    keyset: 'last = 0\nloop:\n  SELECT id FROM jobs WHERE status = \'pending\' AND id > last\n  ORDER BY id LIMIT 20;\n  -- process each\n  last = max(id)',
    frozen: 'ids = SELECT id FROM jobs WHERE status = \'pending\' ORDER BY id;\nfor each chunk of 20 in ids:\n  -- process each',
  };
  const sql = () => { $('b-sql').textContent = SQL[bm.get()]; };
  const cells = () => [...$('b-cells').children];
  function idle() {
    $('b-cells').innerHTML = Array.from({ length: N }, (_, i) => `<span title="job ${i + 1}" style="width:14px;height:14px;border-radius:3px;background:var(--line);transition:background .2s"></span>`).join('');
    $('b-res').hidden = true;
  }
  const go = LSN.scenario(async (s) => {
    idle();
    const m = bm.get();
    const status = Array(N).fill('pending');
    let page = 0;
    let last = 0;
    let rounds = 0;
    const frozen = status.map((_, i) => i);
    for (;;) {
      let batch;
      if (m === 'offset') batch = status.map((st, i) => (st === 'pending' ? i : -1)).filter((i) => i >= 0).slice(page * PAGE, page * PAGE + PAGE);
      else if (m === 'keyset') batch = status.map((st, i) => (st === 'pending' && i + 1 > last ? i : -1)).filter((i) => i >= 0).slice(0, PAGE);
      else batch = frozen.slice(rounds * PAGE, rounds * PAGE + PAGE);
      if (!batch.length) break;
      batch.forEach((i) => { status[i] = 'done'; cells()[i].style.background = 'var(--good)'; });
      page++;
      rounds++;
      last = batch[batch.length - 1] + 1;
      await s.wait(260);
    }
    const left = status.filter((st) => st === 'pending').length;
    status.forEach((st, i) => { if (st === 'pending') cells()[i].style.background = 'var(--bad)'; });
    $('b-res').hidden = false;
    $('b-res').className = `verdict ${left ? 'bad' : 'good'}`;
    $('b-res').innerHTML = left
      ? `<b>${left} of ${N} jobs were skipped, and the job reported success.</b> After page 0 was processed, those 20 rows stopped being "pending", so OFFSET 20 now jumped over the next 20 pending jobs. Every page skips a page.`
      : m === 'keyset' ? `<b>All ${N} processed in ${rounds} pages.</b> Keyset paging remembers where it got to (the last id) instead of counting rows, so rows leaving the set cannot shift it.`
        : `<b>All ${N} processed.</b> Freezing the candidate IDs first separates "what to change" from "changing it", the same fix as spooling in the database.`;
  });
  $('b-go').addEventListener('click', () => go());
  sql();
  idle();

  LSN.quiz($('quiz'), [
    { q: 'What causes the Halloween problem?', opts: ['An update changes rows in a way that makes the same statement visit them again', 'Two transactions updating the same row', 'A missing index', 'Running updates at night'], why: 'The scan and the modification interfere with each other.' },
    { q: 'How does spooling prevent it?', opts: ['It collects the qualifying row IDs before updating any of them', 'It locks the table', 'It sorts the result', 'It disables the index'], why: 'Reading is finished before writing begins.' },
    { q: 'Why does PostgreSQL not suffer from it?', opts: ['A statement sees only the snapshot from when it started, not its own new row versions', 'It has no indexes', 'It updates rows in reverse order', 'It forbids updates on indexed columns'], why: 'MVCC makes new versions invisible to the running scan.' },
    { q: 'A batch job pages pending rows with OFFSET while marking them done. What happens?', opts: ['It skips rows, because the set shrinks under the offset', 'It processes every row twice', 'It deadlocks', 'It works correctly'], why: 'Use keyset paging or freeze the IDs first.' },
  ]);
}
