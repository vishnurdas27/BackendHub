// Lambda vs Kappa Lab: event flow, live query, recomputing history.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Architectures ──
  const f = LSN.flow($('a-flow'), {
    h: 250,
    nodes: [['src', 'Click events', 72, 125, 'client'], ['log', 'event log', 222, 125, 'queue'], ['batch', 'Batch layer', 380, 40, 'worker'], ['speed', 'Speed layer', 380, 210, 'worker'], ['serve', 'Serving DB', 500, 125, 'db', 104]],
  });
  const arch = LSN.seg($('a-arch'), () => setArch());
  let batchView = 0;
  let live = 0;
  let total = 0;
  const note = (html) => { $('a-note').innerHTML = html; };
  function setArch() {
    const kappa = arch.get() === 'kappa';
    f.reset();
    f.state('batch', kappa ? 'dim' : '');
    f.label('speed', kappa ? 'Stream job' : 'Speed layer');
    $('a-batch').disabled = kappa;
    batchView = 0; live = 0; total = 0;
    note(kappa ? 'Kappa: one stream job writes the counts. The batch layer is gone.' : 'Lambda: the batch layer keeps the master dataset; the speed layer covers what the last batch run has not seen yet.');
  }
  const events = LSN.scenario(async (s) => {
    const kappa = arch.get() === 'kappa';
    const n = 300 + Math.round(Math.random() * 200);
    await s.send(f, 'src', 'log', `${n} clicks`);
    total += n;
    const jobs = [f.send('log', 'speed', `${n}`)];
    if (!kappa) jobs.push(f.send('log', 'batch', 'append', 'k'));
    await s.all(jobs);
    live += n;
    await s.send(f, 'speed', 'serve', kappa ? `count +${n}` : `live +${n}`, 'g');
    if (!kappa) f.status('batch', `${LSN.fmt(total)} stored`);
    f.status('serve', kappa ? `count ${LSN.fmt(total)}` : `batch ${LSN.fmt(batchView)} · live ${LSN.fmt(live)}`);
  });
  const batch = LSN.scenario(async (s) => {
    f.status('batch', 'recomputing…');
    f.state('batch', 'on');
    await s.wait(900);
    f.state('batch', '');
    await s.send(f, 'batch', 'serve', `batch view ${LSN.fmt(total)}`, 'g');
    batchView = total;
    live = 0;
    f.status('batch', `${LSN.fmt(total)} stored`);
    f.status('speed', 'live view reset');
    f.status('serve', `batch ${LSN.fmt(batchView)} · live 0`);
    note('The new batch view covers everything so far, so the speed layer throws its results away and starts again from here.');
  });
  const query = LSN.scenario(async (s) => {
    const kappa = arch.get() === 'kappa';
    await s.send(f, 'serve', 'serve', 'views today?', 'k');
    note(kappa
      ? `<b>${LSN.fmt(total)} views.</b> One number, from one job.`
      : `<b>${LSN.fmt(batchView + live)} views</b> = batch view ${LSN.fmt(batchView)} (exact, as of the last run) + speed view ${LSN.fmt(live)} (since then). The serving layer merges the two at query time.`);
  });
  $('a-events').addEventListener('click', () => events());
  $('a-batch').addEventListener('click', () => batch());
  $('a-query').addEventListener('click', () => query());
  setArch();

  // ── Recomputing history ──
  const days = LSN.range('f-days', (v) => `${v} day${v > 1 ? 's' : ''}`, () => fix());
  const speed = LSN.range('f-speed', (v) => `${v}× real time`, () => fix());
  const ret = LSN.range('f-ret', (v) => `${v} days`, () => fix());
  const hrs = (h) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);
  function fix() {
    const d = days.get();
    const lambdaH = 0.5 + d * 0.05; // batch over the master dataset: efficient bulk reads
    const kappaH = (d * 24) / speed.get();
    const possible = ret.get() >= d;
    LSN.bars($('f-bars'), [
      { label: 'Lambda: rerun batch', value: lambdaH, color: 'var(--sc, var(--accent))' },
      { label: 'Kappa: replay the log', value: possible ? kappaH : 0, color: possible ? (kappaH > lambdaH * 3 ? 'var(--warn)' : 'var(--good)') : 'var(--bad)', note: possible ? '' : 'not possible' },
    ], { max: Math.max(lambdaH, possible ? kappaH : 0) * 1.15, fmt: (v, r) => (r.note ? '' : hrs(v)) });
    $('f-note').innerHTML = possible
      ? `Kappa replays ${d} days at ${speed.get()}× real time while the old job keeps serving. ${kappaH > lambdaH * 3 ? 'Replay is slow here: Kappa needs fast, parallel replay to compete.' : 'One codebase, and a fast enough replay: this is Kappa\'s case.'}`
      : `<b>The log only keeps ${ret.get()} days.</b> Kappa cannot recompute what it no longer has. Keep the log longer (or tiered storage), or Lambda's master dataset wins.`;
  }
  fix();

  LSN.sorter($('s-sort'), ['Lambda', 'Kappa'], [
    ['A small team that wants one codebase for both real-time and historical results', 1, 'Kappa avoids keeping two implementations of the same logic in sync.'],
    ['Huge historical recomputes that are far cheaper as bulk batch jobs than replaying events one by one', 0, 'Batch engines chew through years of files efficiently.'],
    ['Events are kept forever in Kafka with tiered storage', 1, 'Long retention makes replaying history practical.'],
    ['Existing nightly Spark jobs are trusted, and a fast but approximate live view is wanted on top', 0, 'Add a speed layer next to the batch layer you already have.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'In Lambda, what does the speed layer cover?', opts: ['Only the data since the last batch run', 'All history, more accurately than batch', 'Only failed events', 'Nothing: it only caches queries'], why: 'Its results are temporary: replaced when the next batch view includes that data.' },
    { q: 'What is the main cost of Lambda?', opts: ['The same logic lives in two codebases that must stay in sync', 'It cannot answer real-time queries', 'It needs no storage', 'It cannot recompute history'], why: 'Batch and speed layers often use different frameworks, so every change is made twice.' },
    { q: 'How does Kappa recompute after a bug fix?', opts: ['Run a new version of the stream job over the retained log, then switch over', 'Run a nightly batch job', 'Edit the stored results by hand', 'It cannot recompute'], why: 'History is a replayable log, so the stream job itself rebuilds the results.' },
    { q: 'Kappa\'s log keeps 7 days. You must fix 30 days of results. What now?', opts: ['Kappa cannot replay data it no longer holds: retention limits it', 'Replay at 30× speed', 'It works the same as for 7 days', 'Restart the broker'], why: 'Kappa depends on keeping history in the log for as long as you may need to recompute it.' },
  ]);
}
