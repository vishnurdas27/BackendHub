// CI/CD Pipeline Lab: a pipeline on a timeline, and build-once-promote.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Pipeline ──
  // [id, label, minutes, needs (sequential), needs (parallel), catches]
  const JOBS = [
    ['lint', 'Lint', 0.5, [], [], 'lint'],
    ['unit', 'Unit tests', 3, ['lint'], [], 'unit'],
    ['build', 'Build image', 4, ['unit'], [], null],
    ['scan', 'Dependency scan', 1.5, ['build'], ['build'], 'cve'],
    ['stage', 'Deploy staging', 2, ['scan'], ['lint', 'unit', 'scan'], null],
    ['e2e', 'E2E tests', 6, ['stage'], ['stage'], 'e2e'],
    ['prod', 'Deploy production', 2, ['e2e'], ['e2e'], null],
  ];
  const bug = LSN.seg($('p-bug'));
  const res = (cls, html) => { $('p-res').hidden = false; $('p-res').className = `verdict ${cls}`; $('p-res').innerHTML = html; };
  let approve = null;
  function gantt(state, scale) {
    $('p-gantt').innerHTML = JOBS.map(([id, label]) => {
      const j = state[id];
      const left = (j.start ?? 0) / scale * 100;
      const width = j.start == null ? 0 : Math.max(0.6, (j.end - j.start) / scale * 100);
      const color = { done: 'var(--good)', run: 'var(--sc, var(--accent))', fail: 'var(--bad)', wait: 'var(--warn)', skip: 'var(--line)', cancel: 'var(--line)' }[j.st] || 'var(--line)';
      const note = { fail: 'failed', skip: 'skipped', cancel: 'cancelled', wait: 'waiting for approval' }[j.st] || '';
      return `<div style="display:grid;grid-template-columns:128px 1fr;gap:8px;align-items:center;margin:5px 0"><span style="font-size:13px;font-weight:600">${label}</span><div style="position:relative;height:20px;background:var(--tint);border-radius:6px"><div style="position:absolute;top:0;bottom:0;left:${left}%;width:${width}%;background:${color};border-radius:6px;transition:width .12s linear"></div>${note ? `<small style="position:absolute;left:${Math.min(left + width, 70)}%;top:2px;padding-left:6px;color:var(--muted)">${note}</small>` : ''}</div></div>`;
    }).join('') + `<div style="display:grid;grid-template-columns:128px 1fr;gap:8px"><span></span><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);font-family:var(--f-mono)"><span>0 min</span><span>${Math.round(scale)} min</span></div></div>`;
  }
  const run = LSN.scenario(async (s) => {
    const par = $('p-par').checked;
    const gate = $('p-gate').checked;
    const b = bug.get();
    const state = Object.fromEntries(JOBS.map(([id]) => [id, { st: 'todo' }]));
    const scale = par ? 16 : 22;
    $('p-res').hidden = true;
    $('p-ok').disabled = true;
    ['p-t-fb', 'p-t-total', 'p-t-prod'].forEach((id) => LSN.stat(id, '–'));
    let t = 0;
    let failedAt = null;
    const STEP = 0.25;
    gantt(state, scale);
    while (true) {
      // start everything whose needs are done
      for (const [id, , mins, seqNeeds, parNeeds, catches] of JOBS) {
        const j = state[id];
        if (j.st !== 'todo') continue;
        const needs = par ? parNeeds : seqNeeds;
        if (needs.some((n) => ['fail', 'skip', 'cancel'].includes(state[n].st))) { j.st = 'skip'; continue; }
        if (failedAt != null) { j.st = 'skip'; continue; }
        if (needs.every((n) => state[n].st === 'done')) {
          if (id === 'prod' && gate) {
            j.st = 'wait';
            j.start = t;
            j.end = t;
            $('p-ok').disabled = false;
            gantt(state, scale);
            LSN.stat('p-t-fb', `${t} <small>min</small>`, 'good');
            res('warn', '<b>Everything passed. Waiting for a human</b> to approve the production deploy. That is <i>continuous delivery</i>: always releasable, released on a decision.');
            await new Promise((ok) => { approve = ok; });
            $('p-ok').disabled = true;
          }
          j.st = 'run';
          j.start = t;
          j.end = t;
          j.mins = mins;
          j.failsAt = catches === b ? mins * (catches === 'unit' ? 0.6 : 0.9) : null;
        }
      }
      const running = JOBS.filter(([id]) => state[id].st === 'run');
      if (!running.length) { gantt(state, scale); break; }
      t += STEP;
      for (const [id] of running) {
        const j = state[id];
        j.end = t;
        if (j.failsAt != null && t - j.start >= j.failsAt) {
          j.st = 'fail';
          if (failedAt == null) failedAt = t;
          JOBS.forEach(([o]) => { if (state[o].st === 'run' && o !== id) state[o].st = 'cancel'; });
        } else if (t - j.start >= j.mins) j.st = 'done';
      }
      gantt(state, scale);
      await s.wait(70);
    }
    const shipped = state.prod.st === 'done';
    const name = failedAt != null ? JOBS.find(([id]) => state[id].st === 'fail')[1] : '';
    LSN.stat('p-t-fb', `${failedAt ?? t} <small>min</small>`, failedAt != null ? (failedAt > 8 ? 'bad' : 'warn') : 'good');
    LSN.stat('p-t-total', `${t} <small>min</small>`);
    LSN.stat('p-t-prod', shipped ? 'deployed' : 'untouched', shipped ? 'good' : failedAt != null ? 'good' : '');
    if (failedAt != null) {
      res(failedAt > 8 ? 'warn' : 'good', `<b>${name} failed after ${failedAt} minutes</b>, and everything after it was ${par ? 'cancelled or ' : ''}skipped. Production never saw the change.${b === 'e2e' ? ' E2E tests catch what unit tests miss, but they are slow and come late: push as many checks as possible into fast unit tests.' : b === 'lint' ? ' The cheapest check ran first, so you heard in seconds.' : ''}${!par && b === 'cve' ? ' Try parallel jobs: the scan can start as soon as the image is built.' : ''}`);
    } else res('good', `<b>Shipped in ${t} minutes.</b>${par ? ' Running lint, tests and the build side by side cut the wait.' : ' Tick parallel jobs to see how much of that was waiting in line.'}`);
  });
  $('p-go').addEventListener('click', () => { if (approve) { approve(); approve = null; } run(); });
  $('p-ok').addEventListener('click', () => { if (approve) { const a = approve; approve = null; a(); } });
  gantt(Object.fromEntries(JOBS.map(([id]) => [id, { st: 'todo' }])), 22);

  // ── Build once, promote ──
  const f = LSN.flow($('a-flow'), {
    h: 240,
    nodes: [['ci', 'CI', 70, 120, 'ci', 90], ['npm', 'npm registry', 250, 40, 'store', 130], ['reg', 'Image registry', 250, 200, 'store', 130], ['stg', 'Staging', 470, 60, 'server', 110], ['prd', 'Production', 470, 180, 'server', 110]],
  });
  const mode = LSN.seg($('a-mode'), () => { f.reset(); $('a-res').hidden = true; });
  const ares = (cls, html) => { $('a-res').hidden = false; $('a-res').className = `verdict ${cls}`; $('a-res').innerHTML = html; };
  const ship = LSN.scenario(async (s) => {
    f.reset();
    $('a-res').hidden = true;
    const promote = mode.get() === 'promote';
    await s.send(f, 'ci', 'npm', 'npm install (lodash ^4.17)');
    await s.send(f, 'npm', 'ci', '4.17.21', 'g');
    await s.send(f, 'ci', 'reg', 'push sha256:ab12…', 'a');
    await s.send(f, 'reg', 'stg', 'deploy ab12', 'a');
    f.status('stg', 'ab12 ✓ tests pass');
    f.state('stg', 'on');
    f.status('npm', '2 h later: 4.17.22 published, with a bug');
    f.pulse('npm', 'b');
    await s.wait(900);
    if (promote) {
      await s.send(f, 'reg', 'prd', 'deploy ab12 (same digest)', 'g');
      f.status('prd', 'ab12 = what staging tested');
      ares('good', '<b>Production runs the exact bytes staging tested.</b> The artifact is built once and identified by its digest; each environment only changes configuration. A new library release cannot sneak in between.');
    } else {
      await s.send(f, 'ci', 'npm', 'npm install again');
      await s.send(f, 'npm', 'ci', '4.17.22', 'b');
      await s.send(f, 'ci', 'reg', 'push sha256:7f9c…', 'w');
      await s.send(f, 'reg', 'prd', 'deploy 7f9c', 'b');
      f.state('prd', 'down');
      f.status('prd', '7f9c: never tested');
      ares('bad', '<b>Production runs something nobody tested.</b> The rebuild picked up a newer dependency, so staging and production differ. Lockfiles help, but the real fix is to build once and promote the same artifact.');
    }
  });
  $('a-go').addEventListener('click', () => ship());

  LSN.sorter($('s-sort'), ['Continuous integration', 'Continuous delivery', 'Continuous deployment'], [
    ['Every push to a branch runs the build and the tests', 0, 'Integrating and checking changes many times a day is CI.'],
    ['Every passing commit is ready to release, but someone clicks "Deploy" for production', 1, 'Always releasable, released by a human decision.'],
    ['Every commit that passes the pipeline goes to production automatically', 2, 'No manual gate: the pipeline is the release process.'],
    ['Merging small changes to main daily instead of long-lived branches', 0, 'Frequent merging is the core habit of CI.'],
    ['A release button in the pipeline that a product manager presses', 1, 'A manual approval step before production.'],
    ['Feature flags hide unfinished work that is already in production', 2, 'They make it safe to deploy every commit, even half-finished features.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why put lint and unit tests before slow stages?', opts: ['To fail fast: most problems are caught in seconds and cheaply', 'They are required by Git', 'Slow stages need their output', 'To save disk space'], why: 'Fast feedback keeps developers in flow and saves pipeline time.' },
    { q: 'What is the difference between continuous delivery and continuous deployment?', opts: ['Delivery keeps every change releasable; deployment also releases it automatically', 'They are the same thing', 'Delivery skips tests', 'Deployment only applies to mobile apps'], why: 'The difference is the manual approval before production.' },
    { q: 'Why build an artifact once and promote it?', opts: ['So production runs exactly what was tested', 'Builds are expensive in cloud credits', 'Registries require it', 'It makes the image smaller'], why: 'Rebuilding can pull different dependencies or base images.' },
    { q: 'A job fails halfway through the pipeline. What should happen to the later stages?', opts: ['They are skipped, and nothing is deployed', 'They run anyway', 'Only production is skipped', 'The pipeline retries forever'], why: 'A failed check must block everything that depends on it.' },
  ]);
}
