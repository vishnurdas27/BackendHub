// JSON Lab: strict parsing, precision, JSON Schema, payload size.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Parse ──
  const OK = `{
  "id": 1042,
  "customer": "Ana Silva",
  "paid": true,
  "total": 61.0,
  "coupon": null,
  "tags": ["gift", "express"]
}`;
  const BAD = {
    ok: OK,
    comma: OK.replace('"express"]', '"express"],'),
    single: OK.replace('"Ana Silva"', "'Ana Silva'"),
    comment: OK.replace('"paid": true,', '"paid": true, // paid by card'),
    key: OK.replace('"customer"', 'customer'),
    nan: OK.replace('61.0', 'NaN'),
    big: OK.replace('1042', '9007199254740993'),
  };
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  function check() {
    const src = $('j-src').value;
    const v = $('j-verdict');
    let data;
    try {
      data = JSON.parse(src);
    } catch (e) {
      v.className = 'verdict bad';
      v.innerHTML = `<b>Invalid JSON.</b> ${LSN.esc(e.message).slice(0, 200)}`;
      $('j-types').innerHTML = '';
      return;
    }
    const lost = (src.match(/-?\d{16,}/g) || []).filter((lit) => String(BigInt(lit)) !== BigInt(Math.round(Number(lit))).toString());
    v.className = `verdict ${lost.length ? 'bad' : 'good'}`;
    v.innerHTML = lost.length
      ? `<b>Parsed, but a number changed.</b> ${lost.map((l) => `<code>${l}</code> became <code>${BigInt(Math.round(Number(l)))}</code>`).join(', ')}. No error, just a different id.`
      : '<b>Valid JSON.</b> These are the types the parser produced:';
    const rows = data && typeof data === 'object' && !Array.isArray(data) ? Object.entries(data) : [['(value)', data]];
    $('j-types').innerHTML = rows.map(([k, val]) => `<dt>${LSN.esc(k)}</dt><dd>${typeOf(val)} · ${LSN.esc(JSON.stringify(val)).slice(0, 60)}</dd>`).join('');
  }
  $('j-src').value = OK;
  $('j-src').addEventListener('input', check);
  LSN.$$('#j-bad button').forEach((b) => b.addEventListener('click', () => { $('j-src').value = BAD[b.dataset.k]; check(); }));
  check();

  // ── Schema ──
  const SCHEMA = {
    type: 'object',
    required: ['id', 'email', 'items', 'status'],
    properties: {
      id: { type: 'integer', minimum: 1 },
      email: { type: 'string', format: 'email' },
      status: { enum: ['pending', 'paid', 'shipped'] },
      items: {
        type: 'array',
        minItems: 1,
        items: { type: 'object', required: ['sku', 'qty'], properties: { sku: { type: 'string' }, qty: { type: 'integer', minimum: 1 } } },
      },
    },
  };
  // A small validator for the keywords this schema uses.
  const validate = (val, sch, path, errs) => {
    const t = typeOf(val);
    if (sch.type) {
      const okType = sch.type === 'integer' ? Number.isInteger(val) : t === sch.type;
      if (!okType) { errs.push([path, `must be ${sch.type === 'integer' ? 'an integer' : `a${/^[aeiou]/.test(sch.type) ? 'n' : ''} ${sch.type}`}, got ${t} ${JSON.stringify(val)}`]); return; }
    }
    if (sch.enum && !sch.enum.includes(val)) errs.push([path, `must be one of ${sch.enum.map((e) => `"${e}"`).join(', ')}`]);
    if (sch.minimum != null && typeof val === 'number' && val < sch.minimum) errs.push([path, `must be ≥ ${sch.minimum}, got ${val}`]);
    if (sch.format === 'email' && typeof val === 'string' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) errs.push([path, 'must be an email address']);
    if (sch.minItems != null && Array.isArray(val) && val.length < sch.minItems) errs.push([path, `needs at least ${sch.minItems} item`]);
    if (sch.items && Array.isArray(val)) val.forEach((item, i) => validate(item, sch.items, `${path}[${i}]`, errs));
    if (t === 'object') {
      (sch.required || []).forEach((k) => { if (!(k in val)) errs.push([path, `is missing required property "${k}"`]); });
      Object.entries(sch.properties || {}).forEach(([k, s]) => { if (k in val) validate(val[k], s, `${path}.${k}`, errs); });
    }
  };
  const ORDER = { id: 1042, email: 'ana@example.com', status: 'paid', items: [{ sku: 'MUG-01', qty: 2 }, { sku: 'LMP-07', qty: 1 }] };
  const VBAD = {
    ok: ORDER,
    missing: (({ email, ...rest }) => rest)(ORDER),
    type: { ...ORDER, id: '1042' },
    neg: { ...ORDER, items: [{ sku: 'MUG-01', qty: -3 }] },
    enum: { ...ORDER, status: 'refunded-ish' },
    empty: { ...ORDER, items: [] },
  };
  $('v-schema').textContent = JSON.stringify(SCHEMA, null, 2);
  function vcheck() {
    const out = $('v-out');
    let data;
    try { data = JSON.parse($('v-src').value); } catch (e) {
      out.innerHTML = `<div class="verdict bad" style="margin:0"><b>Not even JSON:</b> ${LSN.esc(e.message).slice(0, 160)}</div>`;
      return;
    }
    const errs = [];
    validate(data, SCHEMA, '$', errs);
    out.innerHTML = errs.length
      ? `<div class="verdict bad" style="margin:0"><b>Valid JSON, invalid order: ${errs.length} error${errs.length > 1 ? 's' : ''}.</b>${errs.map(([p, m]) => `<div class="mono" style="font-size:13px;margin-top:3px">${LSN.esc(p)} ${LSN.esc(m)}</div>`).join('')}</div>`
      : '<div class="verdict good" style="margin:0"><b>Valid against the schema.</b> Safe to hand to the rest of your code.</div>';
  }
  $('v-src').value = JSON.stringify(ORDER, null, 2);
  $('v-src').addEventListener('input', vcheck);
  LSN.$$('#v-bad button').forEach((b) => b.addEventListener('click', () => { $('v-src').value = JSON.stringify(VBAD[b.dataset.k], null, 2); vcheck(); }));
  vcheck();

  // ── Size ──
  const n = LSN.range('z-n', (v) => `${v}`, () => size());
  const enc = new TextEncoder();
  const gzip = async (text) => {
    if (typeof CompressionStream === 'undefined') return null;
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return (await new Response(stream).arrayBuffer()).byteLength;
  };
  let token = 0;
  async function size() {
    const mine = ++token;
    const rnd = LSN.rng(5);
    const rows = Array.from({ length: n.get() }, (_, i) => ({ id: 1000 + i, email: `user${i}@example.com`, status: ['pending', 'paid', 'shipped'][i % 3], total: Math.round(rnd() * 20000) / 100, express: rnd() < 0.3 }));
    const pretty = enc.encode(JSON.stringify(rows, null, 2)).length;
    const mini = enc.encode(JSON.stringify(rows)).length;
    const gz = await gzip(JSON.stringify(rows));
    if (mine !== token) return;
    const kb = (b) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);
    const bars = [
      { label: 'Pretty-printed', value: pretty, color: 'var(--warn)' },
      { label: 'Minified', value: mini },
    ];
    if (gz != null) bars.push({ label: 'Minified + gzip', value: gz, color: 'var(--good)' });
    LSN.bars($('z-bars'), bars, { max: pretty, fmt: kb });
    $('z-note').textContent = gz != null
      ? `Minifying saves ${Math.round((1 - mini / pretty) * 100)}%. gzip then removes another ${Math.round((1 - gz / mini) * 100)}%, mostly the keys repeated in every record. Servers usually compress JSON automatically (Content-Encoding: gzip or br).`
      : `Minifying saves ${Math.round((1 - mini / pretty) * 100)}%.`;
  }
  size();

  LSN.quiz($('quiz'), [
    { q: 'Which of these is valid JSON?', opts: ['{"a": [1, 2, null]}', "{'a': 1}", '{"a": 1,}', '{a: 1}'], why: 'Keys and strings need double quotes, and trailing commas are not allowed.' },
    { q: 'Why do some APIs send large ids as strings?', opts: ['JavaScript numbers lose precision above 2^53 − 1', 'Strings are smaller than numbers', 'JSON has no number type', 'To stop them being sorted'], why: 'A 64-bit id like 9007199254740993 silently becomes 9007199254740992 when parsed as a JS number.' },
    { q: '<code>{"qty": -3}</code> parsed without errors. What does that prove?', opts: ['Only that the syntax is valid, not that the data makes sense', 'That the order is valid', 'That qty is an integer above 0', 'Nothing at all'], why: 'Parsing checks syntax. Business rules need validation, for example with a JSON Schema.' },
    { q: 'Why does gzip shrink JSON arrays of objects so much?', opts: ['The same keys repeat in every record', 'JSON is already binary', 'gzip deletes whitespace inside strings', 'It drops null values'], why: 'Compression replaces repeated byte sequences, and JSON repeats every key in every object.' },
  ]);
}
