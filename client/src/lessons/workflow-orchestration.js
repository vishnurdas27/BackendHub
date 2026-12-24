// Workflow Orchestration Lab: DAG runs, task order, backfills.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── DAG ──
  const f = LSN.flow($('d-flow'), {
    h: 240,
    nodes: [['eo', 'extract_orders', 70, 50, 'task', 124], ['eu', 'extract_users', 70, 190, 'task', 124], ['join', 'join', 230, 120, 'task', 100], ['agg', 'aggregate', 382, 50, 'task', 104], ['dq', 'quality_check', 382, 190, 'task', 118], ['pub', 'publish', 506, 120, 'task', 96]],
    edges: [['eo', 'join'], ['eu', 'join'], ['join', 'agg'], ['join', 'dq'], ['agg', 'pub'], ['dq', 'pub']],
  });
  const fail = LSN.seg($('d-fail'));
  const retries = LSN.range('d-retries', (v) => `${v}`);
  const log = LSN.log($('d-log'));
  const ALL = ['eo', 'eu', 'join', 'agg', 'dq', 'pub'];
  const set = (id, st) => {
    f.status(id, st);
    f.state(id, st === 'running' ? 'on' : st === 'failed' ? 'down' : st === 'upstream_failed' ? 'dim' : '');
  };
  const runDag = LSN.scenario(async (s) => {
    f.reset();
    log.clear();
    ALL.forEach((id) => set(id, 'queued'));
    const mode = fail.get();
    const maxTries = retries.get() + 1;
    const task = async (id, ms = 600) => {
      for (let attempt = 1; attempt <= (id === 'join' ? maxTries : 1); attempt++) {
        set(id, attempt > 1 ? `running (try ${attempt})` : 'running');
        f.state(id, 'on');
        log.add(`${f.nodes[id].label}: started${attempt > 1 ? ` (attempt ${attempt})` : ''}`, 'k');
        await s.wait(ms);
        const broken = id === 'join' && (mode === 'broken' || (mode === 'flaky' && attempt <= 2));
        if (!broken) { set(id, 'success'); log.add(`${f.nodes[id].label}: success`, 'good'); return true; }
        if (attempt < maxTries) {
          set(id, 'up_for_retry');
          f.state(id, 'down');
          log.add(`${f.nodes[id].label}: failed (connection reset); retry in ${30 * 2 ** (attempt - 1)} s`, 'warn');
          await s.wait(500);
        } else {
          set(id, 'failed');
          log.add(`${f.nodes[id].label}: failed, no retries left`, 'bad');
        }
      }
      return false;
    };
    const both = await s.all([task('eo'), task('eu', 800)]);
    await s.all([f.send('eo', 'join', 'done', 'g'), f.send('eu', 'join', 'done', 'g')]);
    if (!both.every(Boolean) || !(await task('join'))) {
      ['agg', 'dq', 'pub'].forEach((id) => set(id, 'upstream_failed'));
      log.add('aggregate, quality_check, publish: upstream_failed (never started)', 'bad');
      log.add('run failed: alert sent to the on-call channel', 'bad');
      return;
    }
    await s.all([f.send('join', 'agg', 'done', 'g'), f.send('join', 'dq', 'done', 'g')]);
    await s.all([task('agg', 700), task('dq', 500)]);
    await s.all([f.send('agg', 'pub', 'done', 'g'), f.send('dq', 'pub', 'done', 'g')]);
    await task('pub', 400);
    log.add('run succeeded', 'good');
  });
  $('d-run').addEventListener('click', () => runDag());
  ALL.forEach((id) => set(id, ''));

  LSN.order($('o-order'), [
    'download_raw_files',
    'validate_schema',
    'load_staging_tables',
    'run_dbt_models',
    'refresh_dashboard',
    'notify_slack',
  ], 'Each task depends on the one before it: there is only one valid order.');

  // ── Backfills ──
  const mode = LSN.seg($('b-mode'));
  const FAILED = [4, 8, 9];
  let writes = [];
  const reset = () => { writes = Array.from({ length: 14 }, (_, i) => (FAILED.includes(i) ? 0 : 1)); draw(); };
  function draw(pop = []) {
    $('b-cells').innerHTML = writes.map((w, i) => {
      const cls = w === 0 ? 'bad' : w > 1 ? 'warn' : 'good';
      return `<span class="cell ${cls}${pop.includes(i) ? ' pop' : ''}" title="Dec ${i + 1}">${i + 1}: ${w === 0 ? '✕' : w > 1 ? `×${w}` : '✓'}</span>`;
    }).join('');
    LSN.stat('b-t-ok', writes.filter((w) => w === 1).length, 'good');
    LSN.stat('b-t-dup', writes.filter((w) => w > 1).length, writes.some((w) => w > 1) ? 'bad' : '');
    LSN.stat('b-t-miss', writes.filter((w) => w === 0).length, writes.some((w) => w === 0) ? 'warn' : '');
  }
  const rerun = LSN.scenario(async (s, days) => {
    for (const d of days) {
      writes[d] = mode.get() === 'append' ? writes[d] + 1 : 1;
      draw([d]);
      await s.wait(120);
    }
    draw();
  });
  $('b-failed').addEventListener('click', () => rerun(writes.map((w, i) => (w === 0 ? i : -1)).filter((i) => i >= 0)));
  $('b-all').addEventListener('click', () => rerun(writes.map((_, i) => i)));
  $('b-reset').addEventListener('click', reset);
  reset();

  LSN.quiz($('quiz'), [
    { q: 'When does a task in a DAG start?', opts: ['When all of its upstream tasks have succeeded', 'At a random time', 'Only after every other task finished', 'When the previous run is deleted'], why: 'Dependencies decide the order; independent branches run in parallel.' },
    { q: 'A task fails for good. What happens to the tasks downstream of it?', opts: ['They are marked upstream_failed and never run', 'They run anyway with empty input', 'They retry the failed task', 'They are skipped and marked successful'], why: 'Running them on missing input would publish wrong results.' },
    { q: 'Why should a daily task overwrite its own partition instead of appending?', opts: ['Reruns and backfills then replace the day instead of duplicating it', 'Appending is not allowed in SQL', 'It makes tasks run in parallel', 'Overwriting is always faster'], why: 'An idempotent task can be run any number of times with the same result, which makes retries and backfills safe.' },
    { q: 'Which failures are retries meant for?', opts: ['Transient ones: timeouts, a busy API, a dropped connection', 'Bugs in the task\'s code', 'A missing table that will never exist', 'Wrong credentials'], why: 'Retrying a permanent failure just delays the alert; transient faults often clear on their own.' },
  ]);
}
