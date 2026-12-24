// Message Broker Lab: exchange routing, request-reply, queue depth.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Exchanges ──
  const BIND = {
    direct: { q1: 'order.eu.created', q2: 'order.us.created', q3: 'audit' },
    topic: { q1: 'order.eu.*', q2: 'order.us.*', q3: '#.refunded' },
    fanout: { q1: '(any)', q2: '(any)', q3: '(any)' },
  };
  const rf = LSN.flow($('r-flow'), {
    h: 240,
    nodes: [['p', 'Order service', 80, 120, 'api', 120], ['ex', 'orders', 262, 120, 'broker'], ['q1', 'eu-orders', 465, 40, 'queue', 124], ['q2', 'us-orders', 465, 120, 'queue', 124], ['q3', 'audit', 465, 200, 'queue', 124]],
  });
  const type = LSN.seg($('r-type'), () => showBindings());
  // AMQP topic matching: words split by dots, * = one word, # = zero or more.
  const topicMatch = (pattern, key) => {
    const p = pattern.split('.');
    const k = key.split('.');
    const go = (i, j) => {
      if (i === p.length) return j === k.length;
      if (p[i] === '#') return go(i + 1, j) || (j < k.length && go(i, j + 1));
      if (j === k.length) return false;
      return (p[i] === '*' || p[i] === k[j]) && go(i + 1, j + 1);
    };
    return go(0, 0);
  };
  const matches = (q, key) => {
    const t = type.get();
    if (t === 'fanout') return true;
    return t === 'direct' ? BIND.direct[q] === key : topicMatch(BIND.topic[q], key);
  };
  function showBindings() {
    ['q1', 'q2', 'q3'].forEach((q) => rf.status(q, `bind: ${BIND[type.get()][q]}`));
    rf.label('ex', `${type.get()} exchange`);
    rf.clear();
    $('r-note').textContent = '';
  }
  showBindings();
  LSN.$$('#r-keys button').forEach((b) => b.addEventListener('click', () => { $('r-key').value = b.textContent; publish(); }));
  const publish = LSN.scenario(async (s) => {
    const key = $('r-key').value.trim() || '(empty)';
    rf.clear();
    await s.send(rf, 'p', 'ex', key);
    const hit = ['q1', 'q2', 'q3'].filter((q) => matches(q, key));
    if (!hit.length) {
      await s.send(rf, 'ex', 'ex', 'no route', 'b');
      $('r-note').innerHTML = `<b>Unroutable.</b> No binding matches <code>${LSN.esc(key)}</code>, so the exchange drops the message. Publish with <code>mandatory</code> to get it returned, or set an alternate exchange to catch these.`;
      return;
    }
    $('r-note').innerHTML = `<code>${LSN.esc(key)}</code> → ${hit.map((q) => `<b>${rf.nodes[q].label}</b>`).join(', ')}`;
    await s.all(hit.map((q) => rf.send('ex', q, 'copy', 'g')));
  });
  $('r-send').addEventListener('click', () => publish());
  $('r-key').addEventListener('keydown', (e) => { if (e.key === 'Enter') publish(); });

  // ── Request-reply ──
  const qf = LSN.flow($('q-flow'), {
    h: 220,
    nodes: [['c', 'Checkout', 80, 110, 'client'], ['rq', 'price.requests', 280, 40, 'queue', 130], ['svc', 'Pricing', 478, 110, 'server'], ['rp', 'checkout.replies', 280, 180, 'queue', 140]],
  });
  const qlog = LSN.log($('q-log'));
  const ITEMS = [['A', 'mug', '£8'], ['B', 'lamp', '£45'], ['C', 'desk', '£210']];
  const askPrices = LSN.scenario(async (s) => {
    const corr = $('q-corr').checked;
    qf.reset();
    qlog.clear();
    for (const [id, item] of ITEMS) {
      qlog.add(`ask: price of ${item}${corr ? ` (correlation_id ${id})` : ''}`, 'k');
      await s.send(qf, 'c', 'rq', corr ? `${item} · id ${id}` : item);
    }
    await s.send(qf, 'rq', 'svc', '3 requests');
    qf.status('svc', 'working…');
    await s.wait(500);
    // The service finishes the jobs in a different order.
    const order = [ITEMS[2], ITEMS[0], ITEMS[1]];
    const expected = [...ITEMS];
    for (const [id, item, price] of order) {
      await s.send(qf, 'svc', 'rp', corr ? `${price} · id ${id}` : price, 'g');
      await s.send(qf, 'rp', 'c', price, 'g');
      if (corr) {
        qlog.add(`reply ${price} has id ${id} → it is the ${item}'s price`, 'good');
      } else {
        const guess = expected.shift();
        const right = guess[1] === item;
        qlog.add(`reply ${price}: assume it answers the oldest question (${guess[1]}) → ${right ? 'right, by luck' : `wrong, it was the ${item}`}`, right ? 'warn' : 'bad');
      }
    }
    qf.status('svc', '');
    qf.status('c', corr ? 'all 3 matched' : 'prices mixed up');
    qf.state('c', corr ? 'on' : 'down');
  });
  $('q-run').addEventListener('click', () => askPrices());

  // ── Queue depth ──
  const inR = LSN.range('m-in', (v) => `${v}/s`);
  const nR = LSN.range('m-n', (v) => `${v}`);
  const rateR = LSN.range('m-rate', (v) => `${v}/s`);
  let depth = 0;
  let acc = 0;
  const hist = [];
  const rnd = LSN.rng(42);
  const tick = () => {
    const arrivals = inR.get() * (0.85 + rnd() * 0.3);
    const cap = nR.get() * rateR.get();
    const through = Math.min(cap, depth + arrivals);
    depth += arrivals - through;
    hist.push(depth);
    if (hist.length > 60) hist.shift();
    LSN.stat('m-t-in', LSN.fmt(arrivals));
    LSN.stat('m-t-out', LSN.fmt(through), cap < inR.get() ? 'bad' : '');
    LSN.stat('m-t-depth', LSN.fmt(depth), depth > 2000 ? 'bad' : depth > 200 ? 'warn' : 'good');
    const wait = depth / Math.max(cap, 1);
    LSN.stat('m-t-wait', wait < 1 ? '<1 s' : wait < 120 ? `${wait.toFixed(0)} s` : `${(wait / 60).toFixed(1)} min`, wait > 30 ? 'bad' : wait > 5 ? 'warn' : 'good');
    LSN.chart($('m-chart'), [{ data: hist, color: LSN.css('--warn') || '#B46A00', fill: true }], { n: 60, xlab: ['60 s ago', 'now'] });
  };
  const loop = LSN.loop($('m-chart'), (dt) => {
    acc += dt;
    if (acc < 250) return;
    acc = 0;
    tick();
  });
  loop.start();
  $('m-burst').addEventListener('click', () => { depth += 3000; tick(); });
  $('m-clear').addEventListener('click', () => { depth = 0; tick(); });
  LSN.on(window, 'resize', tick);

  LSN.sorter($('s-sort'), ['RabbitMQ (AMQP)', 'Kafka', 'MQTT'], [
    ['10,000 battery-powered sensors on patchy mobile networks', 2, 'MQTT is tiny on the wire, keeps sessions over flaky links and has QoS levels per message.'],
    ['Keep every click event for 7 days so new services can replay history', 1, 'Kafka is a durable log: consumers keep their own offset and can re-read from any point.'],
    ['Route background jobs to different worker queues by type, with per-message acks and retries', 0, 'Exchanges, bindings and acks per message are what RabbitMQ is built around.'],
    ['Millions of events per second into a data lake and stream processors', 1, 'Partitioned, sequential disk writes give Kafka its very high throughput.'],
    ['Smart-home lights that subscribe to home/kitchen/+/state', 2, 'MQTT topics with + and # wildcards, made for device fleets.'],
    ['Priority queues and delayed retries for an email-sending service', 0, 'RabbitMQ supports priorities, TTLs and dead-letter exchanges for delayed retry patterns.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'A topic exchange has a queue bound with <code>order.*.created</code>. Which key reaches it?', opts: ['order.eu.created', 'order.created', 'order.eu.west.created', 'user.eu.created'], why: '<code>*</code> matches exactly one word, so only a three-word key with "order" first and "created" last matches.' },
    { q: 'What does a fanout exchange do with the routing key?', opts: ['Ignores it and copies the message to every bound queue', 'Uses it to pick one queue', 'Rejects messages that have one', 'Hashes it to choose a partition'], why: 'Fanout is pure broadcast: every bound queue gets a copy.' },
    { q: 'Why does a request-reply client need correlation IDs?', opts: ['Replies can arrive in a different order from the requests', 'Brokers refuse messages without them', 'They encrypt the reply', 'They make the broker faster'], why: 'Without an ID copied into the reply, the client cannot tell which question an answer belongs to.' },
    { q: 'Messages arrive at 300/s and 4 consumers each handle 50/s. What happens to the backlog?', opts: ['It grows by about 100 messages every second', 'It stays at zero', 'It grows, then levels off by itself', 'It shrinks by 100 per second'], why: 'Capacity is 200/s, so 100 extra messages pile up each second until you add consumers or shed load.' },
    { q: 'A backlog of 6,000 messages is drained at 200 messages per second. Roughly how long does a new message wait?', opts: ['30 seconds', '3 seconds', '6,000 seconds', '200 seconds'], why: "Little's law: wait ≈ backlog ÷ throughput = 6,000 ÷ 200 = 30 s." },
  ]);
}
