// Protobuf Wire Format Lab: live encoding, varints, schema evolution.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const enc = new TextEncoder();
  const hex = (b) => b.toString(16).toUpperCase().padStart(2, '0');
  const varint = (n) => {
    let v = BigInt.asUintN(64, BigInt(n));
    const out = [];
    do {
      let byte = Number(v & 0x7fn);
      v >>= 7n;
      if (v) byte |= 0x80;
      out.push(byte);
    } while (v);
    return out;
  };
  const COL = ['var(--sc, var(--accent))', 'var(--good)', 'var(--purple)'];
  const cells = (bytes, colour, tagCount = 1) => bytes.map((b, i) => `<span class="cell${i < tagCount ? ' k' : ''}"${i >= tagCount ? ` style="background:${colour};color:var(--on-fill)"` : ''}>${hex(b)}</span>`).join('');

  // ── Live encoding ──
  function encode() {
    const id = Math.max(-2147483648, Math.min(2147483647, Math.trunc(+$('w-id').value || 0)));
    const name = $('w-name').value;
    const active = $('w-active').checked;
    const rows = [];
    let size = 0;
    const field = (num, label, wire, valueBytes, explain, isDefault) => {
      if (isDefault) {
        rows.push(`<div class="brow"><span class="tag">field ${num} · ${label}</span><small>default value: not written at all (0 bytes)</small></div>`);
        return;
      }
      const tag = varint((num << 3) | wire);
      const bytes = [...tag, ...valueBytes];
      size += bytes.length;
      rows.push(`<div class="brow"><span class="tag">field ${num} · ${label}</span><span class="cells">${cells(bytes, COL[num - 1], tag.length)}</span><small>tag ${hex(tag[0])} = (${num} &lt;&lt; 3) | ${wire} · ${explain}</small></div>`);
    };
    const idBytes = varint(id);
    field(1, 'id', 0, idBytes, `varint ${id} → ${idBytes.length} byte${idBytes.length > 1 ? 's' : ''}`, id === 0);
    const nb = [...enc.encode(name)];
    const len = varint(nb.length);
    field(2, 'name', 2, [...len, ...nb], `length ${nb.length}, then the UTF-8 bytes of "${LSN.esc(name)}"`, name === '');
    field(3, 'active', 0, [1], 'varint 1 = true', !active);
    $('w-rows').innerHTML = rows.join('');
    const json = enc.encode(JSON.stringify({ id, name, active })).length;
    LSN.stat('w-t-pb', `${size} <small>bytes</small>`, 'good');
    LSN.stat('w-t-json', `${json} <small>bytes</small>`);
    LSN.stat('w-t-save', json ? `${Math.round((1 - size / json) * 100)}%` : '–');
  }
  ['w-id', 'w-name'].forEach((id) => $(id).addEventListener('input', encode));
  $('w-active').addEventListener('change', encode);
  encode();

  // ── Varints ──
  function showVarint() {
    const n = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.trunc(+$('v-n').value || 0)));
    const bytes = varint(n);
    const bin = n.toString(2);
    const groups = [];
    for (let i = bin.length; i > 0; i -= 7) groups.unshift(bin.slice(Math.max(0, i - 7), i).padStart(7, '0'));
    const rows = bytes.map((b, i) => `<div class="brow"><span class="cell k">${hex(b)}</span><span class="bin"><i>${b >> 7}</i>${(b & 0x7f).toString(2).padStart(7, '0')}</span><small>${i < bytes.length - 1 ? 'top bit 1: another byte follows' : 'top bit 0: last byte'} · bits ${i * 7}–${i * 7 + 6} of the number</small></div>`).join('');
    $('v-out').innerHTML = `<p style="margin:0 0 8px"><b>${LSN.fmt(n)}</b> in binary is <span class="bin">${bin}</span>. Split it into 7-bit groups from the right: <span class="bin">${groups.join(' ')}</span>. Write the lowest group first, and set the top bit on every byte except the last:</p>${rows}<p class="note">${bytes.length} byte${bytes.length > 1 ? 's' : ''} as a varint, against 4 bytes for a fixed 32-bit integer.</p>`;
  }
  $('v-n').addEventListener('input', showVarint);
  LSN.$$('#v-quick button').forEach((b) => b.addEventListener('click', () => { $('v-n').value = b.textContent; showVarint(); }));
  showVarint();

  LSN.sorter($('s-sort'), ['Safe', 'Breaks old readers'], [
    ['Add a new field <code>string email = 4;</code>', 0, 'Old readers skip field numbers they do not know. New readers see a default when it is missing.'],
    ['Rename field 2 from <code>name</code> to <code>full_name</code>', 0, 'Names never go on the wire, only numbers. (The JSON mapping and code that uses the name do change.)'],
    ['Change <code>name</code> from field number 2 to 5', 1, 'Old data says field 2. New code looks for 5 and finds nothing: every name silently disappears.'],
    ['Change <code>id</code> from <code>int32</code> to <code>string</code>', 1, 'The wire type changes from varint to length-delimited, so old readers cannot parse it.'],
    ['Delete field 3, then later reuse number 3 for a new <code>int32 age</code>', 1, 'Old messages still contain field 3 as a bool and are now misread as an age. Mark removed numbers <code>reserved</code>.'],
    ['Delete field 3 and add <code>reserved 3;</code>', 0, 'Readers ignore the old data, and the compiler stops anyone reusing the number.'],
    ['Change <code>int32 id</code> to <code>int64 id</code>', 0, 'Both are varints, so the bytes are the same. Only values too big for int32 get truncated by old readers.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What identifies a field in the encoded bytes?', opts: ['Its field number (inside the tag)', 'Its name', 'Its position in the .proto file', 'A hash of its type'], why: 'Names are only in the schema. That is why renaming is safe and renumbering is not.' },
    { q: 'How many bytes does the varint for 300 take?', opts: ['2', '1', '4', '8'], why: '300 needs 9 bits, which is two 7-bit groups.' },
    { q: 'In proto3 you set <code>id = 0</code>. What is written for that field?', opts: ['Nothing: default values are left out', 'A tag and a zero byte', 'The text "0"', 'A null marker'], why: 'Defaults cost nothing on the wire; the reader fills them in.' },
    { q: 'You removed a field. How do you stop someone reusing its number later?', opts: ['Declare it reserved', 'Leave a comment', 'Give it a new name', 'Nothing is needed'], why: '<code>reserved 3;</code> makes the compiler reject any new field that uses that number.' },
  ]);
}
