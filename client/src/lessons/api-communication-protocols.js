// Real-Time Delivery Lab: polling, long polling, SSE, WebSocket, webhook.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const EVENTS = [3.2, 11.5, 12.1, 26.8, 41.0, 44.4, 57.3]; // seconds at which updates happen
  const mode = LSN.seg($('d-mode'), () => { f.reset(); $('d-res').hidden = true; setup(); });
  const int = LSN.range('d-int', (v) => `${v} s`);
  const f = LSN.flow($('d-flow'), { h: 200, nodes: [['c', 'Client', 90, 100, 'client'], ['s', 'Server', 470, 100, 'server']] });
  const res = (cls, html) => { $('d-res').hidden = false; $('d-res').className = `verdict ${cls}`; $('d-res').innerHTML = html; };
  function setup() {
    const m = mode.get();
    $('d-int').closest('.ctl').hidden = m !== 'poll';
    f.label('c', m === 'hook' ? 'Your server' : 'Client');
    f.label('s', m === 'hook' ? 'Stripe' : 'Server');
  }
  // Compute the numbers for 60 s, then animate a sped-up replay.
  function simulate(m, every) {
    let req = 0;
    let empty = 0;
    const delays = [];
    if (m === 'poll') {
      for (let t = every; t <= 60; t += every) {
        req++;
        const got = EVENTS.filter((e) => e <= t && e > t - every);
        if (!got.length) empty++;
        got.forEach((e) => delays.push(t - e + 0.05));
      }
    } else if (m === 'long') {
      let t = 0;
      let i = 0;
      while (t < 60) {
        req++;
        const next = EVENTS[i];
        if (next == null || next - t > 30) { empty++; t += 30; continue; }
        const batch = EVENTS.filter((e, j) => j >= i && e <= next + 0.05);
        batch.forEach((e) => delays.push(0.05 + (next - e)));
        i += batch.length;
        t = next + 0.1;
      }
    } else {
      req = m === 'hook' ? EVENTS.length : EVENTS.length + 1;
      EVENTS.forEach(() => delays.push(0.05));
    }
    return { req, empty, avg: delays.reduce((a, b) => a + b, 0) / delays.length };
  }
  const run = LSN.scenario(async (s) => {
    f.reset();
    $('d-res').hidden = true;
    const m = mode.get();
    const every = int.get();
    const r = simulate(m, every);
    const SPEED = 60; // ms of animation per simulated second
    const pace = { dur: 420 };
    if (m === 'sse' || m === 'ws') {
      await s.send(f, 'c', 's', m === 'ws' ? 'GET Upgrade: websocket' : 'GET /events (Accept: text/event-stream)');
      await s.send(f, 's', 'c', m === 'ws' ? '101 Switching Protocols' : '200, stream stays open', 'g');
      f.status('c', 'connection open');
    }
    let t = 0;
    let ei = 0;
    const timeline = [];
    if (m === 'poll') for (let x = every; x <= 60; x += every) timeline.push(x);
    for (const tick of m === 'poll' ? timeline : EVENTS) {
      await s.wait(Math.max(0, (tick - t) * SPEED));
      t = tick;
      f.status('s', `t = ${tick.toFixed(1)} s`);
      if (m === 'poll') {
        const got = EVENTS.filter((e) => e <= tick && e > tick - every);
        f.send('c', 's', 'GET /updates', 'k', pace);
        await s.wait(pace.dur);
        f.send('s', 'c', got.length ? `${got.length} update${got.length > 1 ? 's' : ''}` : '200 []', got.length ? 'g' : 'w', pace);
      } else if (m === 'long') {
        f.send('s', 'c', `update (held request)`, 'g', pace);
        await s.wait(pace.dur);
        f.send('c', 's', 'GET /updates?wait=30', 'k', pace);
      } else if (m === 'hook') {
        f.send('s', 'c', `POST /webhooks (event ${++ei})`, 'g', pace);
        await s.wait(pace.dur);
        f.send('c', 's', '200 OK', 'k', pace);
      } else {
        f.send('s', 'c', m === 'ws' ? `frame: update ${++ei}` : `data: update ${++ei}`, 'g', pace);
      }
    }
    await s.wait(500);
    LSN.stat('d-t-req', r.req, r.req > 15 ? 'bad' : 'good');
    LSN.stat('d-t-empty', r.empty, r.empty > 3 ? 'bad' : 'good');
    LSN.stat('d-t-lag', `${r.avg < 0.1 ? '<0.1' : r.avg.toFixed(1)} <small>s</small>`, r.avg > 2 ? 'warn' : 'good');
    LSN.stat('d-t-conn', m === 'sse' || m === 'ws' ? 'yes, 60 s' : m === 'long' ? 'mostly' : 'no', m === 'poll' || m === 'hook' ? 'good' : 'warn');
    const NOTES = {
      poll: `Simple and works everywhere, but you trade freshness for wasted requests: every ${every} s, mostly to hear "nothing new".`,
      long: 'The server holds each request open until something happens, so updates arrive almost instantly with far fewer empty responses. Each update still costs a new request.',
      sse: 'One long-lived HTTP response streams events as they happen. Server to client only, with automatic reconnects. It is how LLM APIs stream tokens.',
      ws: 'One connection, messages in both directions, tiny framing overhead. Best for chat, games and collaboration, but every open socket is state your servers must hold.',
      hook: 'Server to server: the provider calls your URL when something happens. Nothing is held open, but your endpoint must be public, verify signatures, and handle retries and duplicates.',
    };
    res(r.empty > 3 ? 'warn' : 'good', `<b>${r.req} ${m === 'sse' || m === 'ws' ? 'messages' : 'requests'}, ${r.empty} wasted.</b> ${NOTES[m]}`);
  });
  $('d-go').addEventListener('click', () => run());
  setup();

  LSN.sorter($('s-sort'), ['REST', 'gRPC', 'WebSocket', 'SSE', 'Webhook'], [
    ['A public API that third-party developers call to manage orders', 0, 'Resource-oriented HTTP with JSON is the most widely understood choice.'],
    ['Internal calls between 40 microservices, with typed contracts and streaming', 1, 'Protobuf contracts and HTTP/2 suit service-to-service traffic.'],
    ['A multiplayer drawing board where every stroke goes both ways', 2, 'Full-duplex, low-latency messages.'],
    ['Streaming an AI answer token by token to the browser', 3, 'One-way server push over plain HTTP.'],
    ['Telling your backend that a payment succeeded at Stripe', 4, 'The provider calls you when the event happens.'],
    ['Live sports scores pushed to a web page', 3, 'Server to client only, and SSE reconnects automatically.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What is the main waste in short polling?', opts: ['Most requests return nothing new', 'It needs WebSockets', 'It cannot use HTTPS', 'Responses are too large'], why: 'You pay for a request every interval whether or not anything changed.' },
    { q: 'How does long polling cut delay?', opts: ['The server holds the request until there is an update, then responds', 'It polls faster', 'It uses UDP', 'It caches responses'], why: 'The client immediately re-requests after each response.' },
    { q: 'What can WebSockets do that SSE cannot?', opts: ['Send messages from the client over the same connection', 'Work over HTTP', 'Reconnect automatically', 'Push from server to client'], why: 'SSE is server to client only; WebSockets are full-duplex.' },
    { q: 'Your webhook endpoint sometimes receives the same event twice. Why, and what should you do?', opts: ['Providers retry until they get a 2xx; make handling idempotent using the event id', 'It is a bug at the provider; ignore it', 'Return 500 to stop retries', 'Switch to polling'], why: 'At-least-once delivery means duplicates; dedupe by event id.' },
  ]);
}
