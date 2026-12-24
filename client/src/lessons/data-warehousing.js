// Warehouse Lab: row vs column scans, and a live star-schema pivot.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Scan ──
  const COLS = ['id', 'date', 'store', 'product', 'customer', 'qty', 'amount', 'tax', '…', '…', '…', '…'];
  const ROWS = 12; // one row per quarter-ish slice, three of them in March for the picture
  const MARCH = [4, 5, 6];
  ['w-col', 'w-part', 'w-zip'].forEach((id) => $(id).addEventListener('change', () => scan()));
  function scan() {
    const col = $('w-col').checked;
    const part = $('w-part').checked;
    const zip = $('w-zip').checked;
    const read = (r, c) => (part ? MARCH.includes(r) : true) && (col ? c === 1 || c === 6 : true);
    $('w-grid').innerHTML = COLS.map((c) => `<small style="font:10px var(--f-mono);color:var(--muted);text-align:center;overflow:hidden">${c}</small>`).join('')
      + Array.from({ length: ROWS }, (_, r) => COLS.map((_, c) => `<span style="height:13px;border-radius:2px;background:${read(r, c) ? 'var(--sc, var(--accent))' : 'var(--line)'};opacity:${read(r, c) ? 1 : 0.5};transition:background .25s"></span>`).join('')).join('');
    let gb = 96;
    if (part) gb /= 36;
    if (col) gb *= 2 / 24;
    if (zip) gb /= col ? 6 : 2; // similar values in a column compress far better than mixed rows
    LSN.stat('w-t-gb', gb >= 1 ? `${gb.toFixed(gb < 10 ? 1 : 0)} <small>GB</small>` : `${Math.round(gb * 1024)} <small>MB</small>`, gb > 10 ? 'bad' : gb > 1 ? 'warn' : 'good');
    const s = gb / 2;
    LSN.stat('w-t-s', s >= 1 ? `${s.toFixed(s < 10 ? 1 : 0)} <small>s</small>` : `${Math.round(s * 1000)} <small>ms</small>`, s > 5 ? 'bad' : 'good');
    const usd = gb / 1024 * 6.25;
    LSN.stat('w-t-usd', usd >= 0.01 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`, usd > 0.1 ? 'bad' : 'good');
    const parts = [];
    if (!col) parts.push('A row store reads whole rows, including the 22 columns this query never uses.');
    else parts.push('Column storage reads only <code>sale_date</code> and <code>amount</code>: 2 of 24 columns.');
    if (!part) parts.push('Without partitions, every month is scanned to find March.');
    else parts.push('Partition pruning skips the other 35 months entirely.');
    if (zip) parts.push(col ? 'A column of dates or amounts is very repetitive, so it compresses about 6×.' : 'Mixed values in a row compress only about 2×.');
    $('w-res').className = `verdict ${gb < 1 ? 'good' : 'warn'}`;
    $('w-res').innerHTML = `${parts.join(' ')} ${col && part && zip ? `<b>From 96 GB to ${Math.round(gb * 1024)} MB: ${Math.round(96 / gb)}× less work for the same answer.</b>` : ''}`;
  }
  scan();

  // ── Star schema ──
  const rnd = LSN.rng(12);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PRODUCTS = [['Laptop', 'Electronics', 900], ['Phone', 'Electronics', 600], ['Headphones', 'Electronics', 120], ['Desk', 'Furniture', 300], ['Chair', 'Furniture', 180], ['Lamp', 'Furniture', 45], ['Novel', 'Books', 15], ['Cookbook', 'Books', 28]];
  const STORES = [['Kochi', 'South', 'store'], ['Chennai', 'South', 'store'], ['Mumbai', 'West', 'store'], ['Pune', 'West', 'store'], ['Delhi', 'North', 'store'], ['Online', 'All', 'web']];
  const FACTS = Array.from({ length: 2000 }, () => {
    const m = Math.floor(rnd() * 12);
    const p = Math.floor(rnd() * PRODUCTS.length);
    const s = Math.floor(rnd() * STORES.length);
    const season = m >= 9 ? 1.6 : 1; // festive season bump
    const units = 1 + Math.floor(rnd() * 3 * season);
    return { m, p, s, units, rev: units * PRODUCTS[p][2] };
  });
  const rowsSeg = LSN.seg($('s-rows'), () => star());
  const colsSeg = LSN.seg($('s-cols'), () => star());
  const meas = LSN.seg($('s-meas'), () => star());
  const ROWK = { month: (f) => MONTHS[f.m], category: (f) => PRODUCTS[f.p][1], store: (f) => STORES[f.s][0] };
  const COLK = { region: (f) => STORES[f.s][1], channel: (f) => (STORES[f.s][2] === 'web' ? 'Online' : 'In store'), none: () => 'Total' };
  function star() {
    const rk = ROWK[rowsSeg.get()];
    const ck = COLK[colsSeg.get()];
    const mk = meas.get();
    const rowVals = [...new Set(FACTS.map(rk))];
    if (rowsSeg.get() === 'month') rowVals.sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b));
    const colVals = [...new Set(FACTS.map(ck))].sort();
    const cell = {};
    FACTS.forEach((f) => { const k = `${rk(f)}|${ck(f)}`; cell[k] = (cell[k] || 0) + f[mk]; });
    const max = Math.max(...Object.values(cell));
    const inr = (v) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${LSN.fmt(v, 0)}`);
    const fmt = (v) => (mk === 'rev' ? inr(v * 80) : LSN.fmt(v, 0));
    $('s-tbl').innerHTML = `<tr><th></th>${colVals.map((c) => `<th>${c}</th>`).join('')}${colVals.length > 1 ? '<th>Total</th>' : ''}</tr>${rowVals.map((r) => {
      const vals = colVals.map((c) => cell[`${r}|${c}`] || 0);
      return `<tr><td>${r}</td>${vals.map((v) => `<td style="background:color-mix(in srgb, var(--sc, var(--accent)) ${Math.round(v / max * 35)}%, transparent)">${fmt(v)}</td>`).join('')}${colVals.length > 1 ? `<td><b>${fmt(vals.reduce((a, b) => a + b, 0))}</b></td>` : ''}</tr>`;
    }).join('')}`;
    const RS = { month: ['d.month_name', 'JOIN dim_date d ON d.date_key = f.date_key'], category: ['p.category', 'JOIN dim_product p ON p.product_key = f.product_key'], store: ['s.city', 'JOIN dim_store s ON s.store_key = f.store_key'] };
    const CS = { region: ['s.region', 'JOIN dim_store s ON s.store_key = f.store_key'], channel: ['s.channel', 'JOIN dim_store s ON s.store_key = f.store_key'], none: null };
    const r = RS[rowsSeg.get()];
    const c = CS[colsSeg.get()];
    const joins = [...new Set([r[1], ...(c ? [c[1]] : [])])];
    $('s-sql').textContent = `SELECT ${r[0]}${c ? `, ${c[0]}` : ''},\n       SUM(f.${mk === 'rev' ? 'revenue' : 'units'})\nFROM fact_sales f\n${joins.join('\n')}\nGROUP BY ${r[0]}${c ? `, ${c[0]}` : ''};`;
  }
  star();

  LSN.sorter($('s-sort'), ['Fact (measure)', 'Dimension (attribute)'], [
    ['Revenue of a sale', 0, 'A number you add up.'],
    ['Product category', 1, 'Describes the product; you group by it.'],
    ['Units sold', 0, 'Additive measure.'],
    ['Store region', 1, 'Describes where the sale happened.'],
    ['Discount amount', 0, 'A number per sale.'],
    ['Calendar month and holiday flag', 1, 'Attributes of the date dimension.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why are column stores fast for analytics?', opts: ['Queries read only the columns they use, and similar values compress well', 'They keep everything in RAM', 'They have no indexes', 'They store rows in order of insertion'], why: 'Analytical queries touch few columns of many rows.' },
    { q: 'What does partition pruning do?', opts: ['Skips whole partitions that cannot match the filter', 'Deletes old partitions', 'Compresses partitions', 'Adds indexes'], why: 'Filtering on the partition key avoids reading irrelevant data.' },
    { q: 'In a star schema, what sits at the centre?', opts: ['A fact table of events with foreign keys to dimensions', 'A dimension table', 'An index', 'A staging table'], why: 'Dimensions surround the facts, like points of a star.' },
    { q: 'ETL vs ELT: what changes in ELT?', opts: ['Raw data is loaded first and transformed inside the warehouse', 'Data is never transformed', 'Transform happens on the client', 'Loading happens last'], why: 'Modern warehouses are powerful enough to do the transformation themselves.' },
  ]);
}
