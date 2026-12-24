// Payload and Protocol Lab: real encodings + gzip, and an HTTP version waterfall.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const enc = new TextEncoder();

  // ── Encoders ──
  const order = (n) => ({
    id: 98231,
    customer: 'ana@example.com',
    paid: true,
    items: Array.from({ length: n }, (_, i) => ({ sku: `SKU-${1000 + i}`, qty: 1 + (i % 3), priceCents: 499 + i * 25 })),
  });
  const toXml = (o) => `<order><id>${o.id}</id><customer>${o.customer}</customer><paid>${o.paid}</paid><items>${o.items.map((it) => `<item><sku>${it.sku}</sku><qty>${it.qty}</qty><priceCents>${it.priceCents}</priceCents></item>`).join('')}</items></order>`;
  function msgpack(v, out = []) {
    const u16 = (n) => out.push(n >> 8, n & 255);
    const u32 = (n) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    if (v === null) out.push(0xc0);
    else if (typeof v === 'boolean') out.push(v ? 0xc3 : 0xc2);
    else if (typeof v === 'number') {
      if (v >= 0 && v < 128) out.push(v);
      else if (v >= 0 && v < 256) out.push(0xcc, v);
      else if (v >= 0 && v < 65536) { out.push(0xcd); u16(v); } else { out.push(0xce); u32(v); }
    } else if (typeof v === 'string') {
      const b = enc.encode(v);
      if (b.length < 32) out.push(0xa0 | b.length); else if (b.length < 256) out.push(0xd9, b.length); else { out.push(0xda); u16(b.length); }
      out.push(...b);
    } else if (Array.isArray(v)) {
      if (v.length < 16) out.push(0x90 | v.length); else { out.push(0xdc); u16(v.length); }
      v.forEach((x) => msgpack(x, out));
    } else {
      const keys = Object.keys(v);
      if (keys.length < 16) out.push(0x80 | keys.length); else { out.push(0xde); u16(keys.length); }
      keys.forEach((k) => { msgpack(k, out); msgpack(v[k], out); });
    }
    return out;
  }
  // Protobuf: Order {1 id, 2 customer, 3 paid, 4 repeated Item}; Item {1 sku, 2 qty, 3 price_cents}
  const varint = (n, out) => { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); return out; };
  const field = (no, wt, out) => varint(no * 8 + wt, out);
  const str = (no, s, out) => { const b = enc.encode(s); field(no, 2, out); varint(b.length, out); out.push(...b); };
  function proto(o) {
    const out = [];
    field(1, 0, out); varint(o.id, out);
    str(2, o.customer, out);
    field(3, 0, out); varint(o.paid ? 1 : 0, out);
    o.items.forEach((it) => {
      const m = [];
      str(1, it.sku, m);
      field(2, 0, m); varint(it.qty, m);
      field(3, 0, m); varint(it.priceCents, m);
      field(4, 2, out); varint(m.length, out); out.push(...m);
    });
    return out;
  }
  async function gzip(bytes) {
    if (!('CompressionStream' in window)) return null;
    const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream('gzip'));
    return (await new Response(stream).arrayBuffer()).byteLength;
  }
  const NETS = { '3g': [1.5e6, 150], '4g': [20e6, 50], fiber: [500e6, 10] };
  const n = LSN.range('f-n', (v) => v, () => formats());
  const net = LSN.seg($('f-net'), () => formats());
  $('f-gz').addEventListener('change', () => formats());
  let run = 0;
  async function formats() {
    const mine = ++run;
    const o = order(n.get());
    const json = JSON.stringify(o);
    const xml = toXml(o);
    const all = [['JSON', [...enc.encode(json)]], ['XML', [...enc.encode(xml)]], ['MessagePack', msgpack(o)], ['Protocol Buffers', proto(o)]];
    const gz = $('f-gz').checked;
    const sizes = await Promise.all(all.map(async ([name, b]) => [name, b.length, gz ? await gzip(b) : null]));
    if (mine !== run) return;
    const [bw, rtt] = NETS[net.get()];
    const ms = (bytes) => rtt + (bytes * 8 / bw) * 1000;
    LSN.bars($('f-bars'), sizes.map(([name, raw, z]) => {
      const b = z ?? raw;
      return { label: name, value: b, color: name.startsWith('Proto') ? 'var(--good)' : name === 'XML' ? 'var(--bad)' : 'var(--sc, var(--accent))', note: `${z != null ? `${LSN.fmt(raw, 0)} B raw → ` : ''}${ms(b).toFixed(ms(b) < 100 ? 1 : 0)} ms` };
    }), { max: Math.max(...sizes.map(([, raw, z]) => z ?? raw)), fmt: (v) => `${LSN.fmt(v, 0)} B` });
    const hex = (b) => b.slice(0, 64).map((x) => x.toString(16).padStart(2, '0')).join(' ') + (b.length > 64 ? ' …' : '');
    $('f-show').textContent = `JSON:\n${json.slice(0, 300)}${json.length > 300 ? '…' : ''}\n\nXML:\n${xml.slice(0, 300)}${xml.length > 300 ? '…' : ''}\n\nMessagePack (hex):\n${hex(all[2][1])}\n\nProtocol Buffers (hex):\n${hex(all[3][1])}`;
    const [jRaw, jz] = [sizes[0][1], sizes[0][2]];
    const [pRaw, pz] = [sizes[3][1], sizes[3][2]];
    const bigger = sizes.filter(([, raw, z]) => z != null && z > raw).map(([name]) => name);
    $('f-res').className = 'verdict good';
    $('f-res').innerHTML = gz
      ? `Raw, Protobuf is ${Math.round((1 - pRaw / jRaw) * 100)}% smaller than JSON; gzipped, the gap shrinks to ${Math.round((1 - pz / jz) * 100)}%, because compression removes the repeated field names. ${n.get() < 10 ? 'For one small order, the round trip time dominates anyway: compare the milliseconds.' : 'On slow networks, bytes matter; CPU time for parsing also favours binary formats.'}${bigger.length ? ` gzip made ${bigger.join(' and ')} <i>bigger</i>: its header costs about 20 bytes, which is why servers skip compressing tiny responses.` : ''}`
      : `Without compression, JSON repeats "sku", "qty" and "priceCents" for every item; Protobuf sends a one-byte field tag instead. XML repeats every name twice.`;
  }
  formats();

  // ── HTTP versions ──
  const proto2 = LSN.seg($('h-proto'), () => fall());
  const loss = LSN.range('h-loss', (v) => `${v}%`, () => fall());
  const RTT = 60;
  const BW = 10e6 / 8 / 1000; // bytes per ms
  const SIZES = Array.from({ length: 24 }, (_, i) => 15000 + ((i * 7919) % 25000));
  function fall() {
    const p = proto2.get();
    const rnd = LSN.rng(5);
    const lossP = loss.get() / 100;
    const packets = (bytes) => Math.ceil(bytes / 1400);
    const lostIn = (bytes) => { let l = 0; for (let i = 0; i < packets(bytes); i++) if (rnd() < lossP) l++; return l; };
    const hs = p === 'h3' ? RTT : 2 * RTT;
    const rows = [];
    let stalled = 0;
    if (p === 'h1') {
      const conns = Array(6).fill(hs);
      SIZES.forEach((sz, i) => {
        const c = i % 6;
        const start = conns[c];
        const l = lostIn(sz);
        stalled += l ? 1 : 0;
        const end = start + RTT + sz / (BW / 6) + l * RTT;
        conns[c] = end;
        rows.push([start, end, l]);
      });
    } else {
      const total = SIZES.reduce((a, b) => a + b, 0);
      // all streams share the link; each finishes in proportion to its size
      let t = hs + RTT;
      const ends = SIZES.map((sz) => sz / total);
      let acc = 0;
      const base = ends.map((share) => { acc += share; return acc; });
      const linkTime = total / BW;
      const losses = [];
      SIZES.forEach((sz, i) => { const l = lostIn(sz); for (let k = 0; k < l; k++) losses.push({ at: hs + RTT + base[i] * linkTime * rnd(), stream: i }); });
      SIZES.forEach((sz, i) => {
        let end = t + base[i] * linkTime;
        const hits = p === 'h2' ? losses.filter((x) => x.at < end) : losses.filter((x) => x.stream === i);
        end += hits.length * RTT;
        if (hits.length) stalled++;
        rows.push([hs, end, hits.length]);
      });
      t = Math.max(...rows.map((r) => r[1]));
    }
    const max = Math.max(...rows.map((r) => r[1]));
    const scale = Math.max(max, 600);
    $('h-fall').innerHTML = rows.map(([s, e, l], i) => `<div style="display:grid;grid-template-columns:44px 1fr;gap:6px;align-items:center;height:12px;margin:2px 0"><small style="font:10px var(--f-mono);color:var(--muted)">#${i + 1}</small><div style="position:relative;height:9px"><div style="position:absolute;left:0;width:${hs / scale * 100}%;top:3px;height:3px;background:var(--line)"></div><div style="position:absolute;left:${s / scale * 100}%;width:${Math.max(0.5, (e - s) / scale * 100)}%;top:0;bottom:0;border-radius:3px;background:${l ? 'var(--warn)' : 'var(--sc, var(--accent))'}"></div></div></div>`).join('') + `<div style="display:grid;grid-template-columns:44px 1fr;gap:6px"><span></span><div style="display:flex;justify-content:space-between;font:11px var(--f-mono);color:var(--muted)"><span>0 ms</span><span>${Math.round(scale)} ms</span></div></div>`;
    LSN.stat('h-t-total', `${Math.round(max)} <small>ms</small>`, max > 900 ? 'bad' : max > 500 ? 'warn' : 'good');
    LSN.stat('h-t-conn', p === 'h1' ? '6 TCP' : p === 'h2' ? '1 TCP' : '1 QUIC');
    LSN.stat('h-t-stall', `${stalled} <small>of 24</small>`, stalled > 8 ? 'bad' : stalled ? 'warn' : 'good');
    const NOTE = {
      h1: 'Six connections each fetch one file at a time, so files queue behind each other. A lost packet only delays its own connection.',
      h2: lossP ? 'Everything shares one TCP connection, and TCP delivers bytes in order: each lost packet holds up <b>every</b> stream until it is resent. Under heavy loss HTTP/2 can be slower than HTTP/1.1.' : 'All 24 requests go out at once over one connection, so there is no queueing. Add some packet loss.',
      h3: lossP ? 'QUIC orders bytes per stream, so a lost packet only delays the file it belonged to. The handshake is also one round trip shorter.' : 'Like HTTP/2, everything is multiplexed, and QUIC saves a round trip on the handshake. Add packet loss to see the real difference.',
    };
    $('h-res').className = `verdict ${p === 'h2' && lossP ? 'bad' : 'good'}`;
    $('h-res').innerHTML = NOTE[p];
  }
  fall();

  LSN.quiz($('quiz'), [
    { q: 'Why does gzip shrink JSON so much more than Protobuf?', opts: ['JSON repeats field names and text that compress well; Protobuf is already compact', 'gzip only works on text', 'Protobuf is encrypted', 'JSON is binary'], why: 'Compression removes redundancy, and JSON has much more of it.' },
    { q: 'What is head-of-line blocking in HTTP/2?', opts: ['One lost TCP packet stalls every stream on the connection until it is retransmitted', 'Requests must be sent one at a time', 'Headers are too large', 'Only six connections are allowed'], why: 'TCP delivers bytes in order, so all multiplexed streams wait.' },
    { q: 'How does HTTP/3 avoid it?', opts: ['QUIC runs streams independently over UDP, so a loss only stalls its own stream', 'It uses more TCP connections', 'It disables encryption', 'It sends everything twice'], why: 'Ordering is per stream, not per connection.' },
    { q: 'For a single small API response on a mobile network, what usually dominates the time?', opts: ['Round-trip latency', 'The number of bytes', 'JSON parsing', 'DNS caching'], why: 'A few hundred bytes take microseconds to send; each round trip takes tens of milliseconds.' },
  ]);
}
