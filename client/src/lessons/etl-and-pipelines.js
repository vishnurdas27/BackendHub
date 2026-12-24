// ETL Pipeline Lab: validation and quarantine, incremental loads, reruns.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Pipeline run ──
  const SRC = [
    [1, ' Ana@Mail.com ', '2026-03-01', 30],
    [2, 'bo@mail.com', '01/03/2026', 45],
    [3, '', '2026-03-02', 12],
    [2, 'bo@mail.com', '01/03/2026', 45],
    [4, 'cy@mail.com', '2026-03-02', -5],
    [5, 'DI@mail.com', '2026-03-03', 80],
    [6, 'ed@mail.com', 'yesterday', 20],
    [7, 'fa@mail.com', '2026-03-04', 15],
  ];
  const head = '<tr><th>id</th><th>email</th><th>signup</th><th>amount</th></tr>';
  const td = (v, cls) => `<td${cls ? ` style="color:var(--${cls});font-weight:700"` : ''}>${LSN.esc(String(v))}</td>`;
  const showSrc = (on) => {
    $('e-src').innerHTML = head + SRC.map((r, i) => `<tr${i === on ? ' style="background:var(--sc-bg,var(--accent-soft))"' : ''}>${r.map((v) => td(v === '' ? '∅' : v)).join('')}</tr>`).join('');
  };
  const isoDate = (d) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
  };
  const runE = LSN.scenario(async (s) => {
    const norm = $('e-norm').checked;
    const dedupe = $('e-dedupe').checked;
    const valid = $('e-valid').checked;
    const seen = new Set();
    let loaded = 0;
    let quarantined = 0;
    let problems = 0;
    $('e-dst').innerHTML = head;
    $('e-q').innerHTML = '<tr><th>id</th><th>reason</th></tr>';
    LSN.stat('e-t-x', SRC.length);
    for (let i = 0; i < SRC.length; i++) {
      showSrc(i);
      let [id, email, date, amount] = SRC[i];
      if (norm) {
        email = email.trim().toLowerCase();
        date = isoDate(date) || date;
      }
      const issues = [];
      if (!email.trim()) issues.push('missing email');
      if (amount < 0) issues.push('negative amount');
      if (!isoDate(date)) issues.push(`bad date "${date}"`);
      const dup = seen.has(id);
      await s.wait(380);
      if (dup && dedupe) {
        $('e-q').insertAdjacentHTML('beforeend', `<tr>${td(id)}${td('duplicate id (dropped)', 'warn')}</tr>`);
        quarantined += 1;
      } else if (issues.length && valid) {
        $('e-q').insertAdjacentHTML('beforeend', `<tr>${td(id)}${td(issues.join(', '), 'bad')}</tr>`);
        quarantined += 1;
      } else {
        seen.add(id);
        loaded += 1;
        const messy = !norm && (email !== email.trim().toLowerCase() || !/^\d{4}/.test(date));
        problems += (dup ? 1 : 0) + issues.length + (messy ? 1 : 0);
        $('e-dst').insertAdjacentHTML('beforeend', `<tr>${td(id, dup ? 'bad' : '')}${td(email || '∅', !email.trim() ? 'bad' : messy && email !== email.trim().toLowerCase() ? 'warn' : '')}${td(date, !isoDate(date) ? 'bad' : !/^\d{4}/.test(date) ? 'warn' : '')}${td(amount, amount < 0 ? 'bad' : '')}</tr>`);
      }
      LSN.stat('e-t-l', loaded);
      LSN.stat('e-t-q', quarantined, quarantined ? 'warn' : '');
      LSN.stat('e-t-bad', problems, problems ? 'bad' : 'good');
    }
    showSrc(-1);
  });
  $('e-run').addEventListener('click', () => runE());
  showSrc(-1);
  $('e-dst').innerHTML = head;
  $('e-q').innerHTML = '<tr><th>id</th><th>reason</th></tr>';

  // ── Incremental loads ──
  const read = LSN.seg($('i-read'));
  const write = LSN.seg($('i-write'));
  const ilog = LSN.log($('i-log'));
  let day = 0;
  let rows = 1000000;
  let dups = 0;
  let wm = 'never';
  const show = (readN, secs) => {
    LSN.stat('i-t-read', LSN.fmt(readN));
    LSN.stat('i-t-time', secs < 60 ? `${secs.toFixed(1)} s` : `${(secs / 60).toFixed(1)} min`, secs > 60 ? 'warn' : 'good');
    LSN.stat('i-t-rows', LSN.fmt(rows));
    LSN.stat('i-t-dup', LSN.fmt(dups), dups ? 'bad' : 'good');
  };
  const runNight = (crash) => {
    day += 1;
    const full = read.get() === 'full';
    const upsert = write.get() === 'upsert';
    const changed = 2000;
    const fresh = 500;
    const readN = full ? 1000000 + day * fresh : changed;
    const secs = readN / 20000;
    const once = () => {
      if (full && !upsert) { rows = 1000000 + day * fresh; return 'TRUNCATE + INSERT everything'; }
      if (upsert) { rows += fresh; return `MERGE ${LSN.fmt(readN)} rows: ${full ? 'mostly unchanged' : '1,500 updated, 500 inserted'}`; }
      rows += changed;
      dups += changed - fresh;
      return 'INSERT 2,000 rows: the 1,500 updated ones now exist twice';
    };
    if (crash) {
      ilog.add(`day ${day}: run starts, reads ${LSN.fmt(readN)} rows since ${full ? 'the beginning' : wm}`);
      if (full && !upsert) {
        rows = 500000;
        ilog.add('crash halfway: table was truncated, only half reloaded. Dashboards show half the customers until the rerun.', 'bad');
      } else if (upsert) {
        ilog.add('crash halfway: half the rows merged, watermark not saved. The rerun merges them again, which changes nothing.', 'warn');
      } else {
        rows += changed / 2;
        dups += changed / 2;
        ilog.add('crash halfway: 1,000 rows inserted, watermark not saved', 'warn');
        ilog.add('the rerun reads the same 2,000 rows and INSERTs them all again, so those 1,000 now exist twice', 'bad');
      }
    }
    ilog.add(`day ${day}: ${once()}`, !full && !upsert ? 'bad' : 'good');
    wm = `day ${day} 02:00`;
    ilog.add(`watermark saved: updated_at ≤ ${wm}`, 'k');
    show(readN, secs);
  };
  $('i-night').addEventListener('click', () => runNight(false));
  $('i-crash').addEventListener('click', () => runNight(true));
  $('i-reset').addEventListener('click', () => { day = 0; rows = 1000000; dups = 0; wm = 'never'; ilog.clear(); show(0, 0); });
  show(0, 0);

  LSN.order($('o-order'), [
    'Read the last saved watermark (e.g. updated_at ≤ 02:00 yesterday)',
    'Extract rows changed since that watermark',
    'Validate and transform them, quarantining bad rows',
    'MERGE them into the target table, inside a transaction',
    'Save the new watermark in the same transaction, then commit',
  ], 'If anything fails before the commit, neither the data nor the watermark moves, so the rerun starts from exactly the same place.');

  LSN.sorter($('s-sort'), ['ETL', 'ELT'], [
    ['Card numbers must be masked before they ever land in the warehouse', 0, 'Transforming first means raw sensitive data never reaches storage.'],
    ['Load raw JSON into Snowflake and model it with dbt', 1, 'The warehouse does the transforming, in SQL, after loading.'],
    ['Analysts want the raw data so they can build new models later', 1, 'ELT keeps the untouched source in the warehouse.'],
    ['An old on-premises warehouse with very little spare compute', 0, 'Do the heavy lifting in the pipeline, not the weak warehouse.'],
    ['Business rules change often and history must be recomputed', 1, 'Raw data is already loaded, so you just rerun the models.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What is a quarantine (or error) table for?', opts: ['Holding rows that failed validation, with the reason, so good rows still load', 'Storing a backup of the warehouse', 'Rows waiting to be extracted', 'Encrypted personal data'], why: 'Bad rows are kept for inspection instead of being silently dropped or loaded.' },
    { q: 'An incremental load uses INSERT and the job is rerun after a crash. What goes wrong?', opts: ['Rows from the failed run are inserted again as duplicates', 'Nothing: reruns are always safe', 'The watermark resets to zero', 'The source table is truncated'], why: 'INSERT is not idempotent. MERGE/UPSERT on the key makes a rerun harmless.' },
    { q: 'Why save the watermark in the same transaction as the data?', opts: ['So they always move together: a crash leaves both unchanged', 'Watermarks need their own table lock', 'It makes the query faster', 'The warehouse requires it'], why: 'If the data commits but the watermark does not (or the other way round), the next run reads too much or too little.' },
    { q: 'What makes ELT practical today when ETL used to be the norm?', opts: ['Cloud warehouses have cheap, scalable compute for transforming inside them', 'ELT needs no validation', 'Networks became slower', 'ETL tools stopped existing'], why: 'With elastic warehouse compute, loading raw data and transforming in SQL is simpler and keeps history.' },
  ]);
}
