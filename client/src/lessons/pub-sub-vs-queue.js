// Queues vs Pub/Sub Lab: message playground, delivery guarantees, DLQ.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── Playground ──
  const NAMES = { queue: ['Worker 1', 'Worker 2', 'Worker 3'], pubsub: ['Email', 'Analytics', 'Search'], groups: ['Billing #1', 'Billing #2', 'Search #1'] };
  const BROKER = { queue: 'orders queue', pubsub: 'order.placed', groups: 'order.placed log' };
  const C = ['c1', 'c2', 'c3'];
  const f = LSN.flow($('p-flow'), {
    h: 240,
    keep: 9,
    nodes: [['prod', 'Checkout', 78, 120, 'client'], ['br', BROKER.queue, 262, 120, 'broker', 132], ['c1', 'Worker 1', 472, 40, 'worker'], ['c2', 'Worker 2', 472, 120, 'worker'], ['c3', 'Worker 3', 472, 200, 'worker']],
  });
  const log = LSN.log($('p-log'));
  let mode = 'queue';
  let epoch = 0;
  let sent = 0;
  let missed = 0;
  let got = {};
  let held = {};
  let rr = {};
  let chain = Promise.resolve();
  const online = (c) => LSN.$(`.p-on[data-c="${c}"]`).checked;
  const groupsOf = () => (mode === 'queue' ? [['q', C]] : mode === 'groups' ? [['billing', ['c1', 'c2']], ['search', ['c3']]] : C.map((c) => [c, [c]]));
  const pick = (key, members) => {
    const up = members.filter(online);
    if (!up.length) return null;
    rr[key] = ((rr[key] ?? -1) + 1) % up.length;
    return up[rr[key]];
  };
  const heldCount = () => Object.values(held).reduce((n, list) => n + list.length, 0);
  function update() {
    LSN.stat('p-sent', sent);
    LSN.stat('p-got', Object.values(got).reduce((a, b) => a + b, 0));
    LSN.stat('p-held', heldCount(), heldCount() ? 'warn' : '');
    LSN.stat('p-miss', missed, missed ? 'bad' : '');
    C.forEach((c) => {
      f.status(c, got[c] ? `${got[c]} received` : '');
      f.state(c, online(c) ? '' : 'dim');
    });
    f.status('br', heldCount() ? `${heldCount()} waiting` : '');
  }
  const deliver = (n, c) => {
    got[c] = (got[c] || 0) + 1;
    log.add(`order #${n} → ${NAMES[mode][C.indexOf(c)]}`, 'good');
    f.send('br', c, `#${n}`, 'g');
  };
  function route(n) {
    groupsOf().forEach(([key, members]) => {
      const c = pick(key, members);
      if (c) { deliver(n, c); return; }
      const keep = mode !== 'pubsub' || $('p-durable').checked;
      if (keep) {
        (held[key] = held[key] || []).push(n);
        log.add(`order #${n} kept for ${mode === 'pubsub' ? NAMES.pubsub[C.indexOf(key)] : key === 'q' ? 'the next free worker' : `the ${key} group`}`, 'warn');
      } else {
        missed += 1;
        log.add(`order #${n} missed by ${NAMES.pubsub[C.indexOf(key)]} (offline, not durable)`, 'bad');
        f.send('br', key, `#${n}`, 'b', { lost: true, lostText: '✕ missed' });
      }
    });
    update();
  }
  function flushHeld() {
    groupsOf().forEach(([key, members]) => {
      const list = held[key] || [];
      while (list.length && members.some(online)) deliver(list.shift(), pick(key, members));
    });
    update();
  }
  const publish = (count) => {
    const mine = epoch;
    for (let i = 0; i < count; i++) {
      chain = chain.then(async () => {
        if (mine !== epoch) return;
        sent += 1;
        const n = sent;
        update();
        await f.send('prod', 'br', `order #${n}`);
        if (mine !== epoch) return;
        route(n);
        await LSN.sleep(count > 1 ? 160 : 0);
      });
    }
  };
  function reset() {
    epoch += 1;
    sent = 0; missed = 0; got = {}; held = {}; rr = {};
    chain = Promise.resolve();
    f.reset();
    log.clear();
    update();
  }
  function setMode(m) {
    mode = m;
    f.label('br', BROKER[m]);
    C.forEach((c, i) => {
      f.label(c, NAMES[m][i]);
      LSN.$$('.p-name')[i].textContent = NAMES[m][i];
    });
    $('p-durable-l').hidden = m !== 'pubsub';
    reset();
  }
  LSN.seg($('p-mode'), setMode);
  LSN.$$('.p-on').forEach((cb) => cb.addEventListener('change', () => { if (cb.checked) flushHeld(); else update(); }));
  $('p-one').addEventListener('click', () => publish(1));
  $('p-six').addEventListener('click', () => publish(6));
  $('p-reset').addEventListener('click', reset);
  setMode('queue');

  // ── Delivery guarantees ──
  const af = LSN.flow($('a-flow'), {
    h: 190,
    nodes: [['q', 'payments queue', 92, 95, 'queue', 130], ['w', 'Worker', 290, 95, 'worker'], ['pay', 'Card charges', 478, 95, 'store']],
  });
  const sem = LSN.seg($('a-sem'));
  const crash = LSN.seg($('a-crash'));
  const verdict = $('a-verdict');
  const say = (cls, html) => { verdict.hidden = false; verdict.className = `verdict ${cls}`; verdict.innerHTML = html; };
  const runAck = LSN.scenario(async (s) => {
    const most = sem.get() === 'most';
    const when = crash.get();
    const idem = $('a-idem').checked;
    let charges = 0;
    verdict.hidden = true;
    af.reset();
    af.status('q', 'msg: charge #42');
    const charge = async (again) => {
      if (again && idem) {
        af.status('w', 'key seen: skip');
        await s.wait(500);
        return;
      }
      await s.send(af, 'w', 'pay', 'charge £30', 'g');
      charges += 1;
      af.status('pay', `${charges} charge${charges > 1 ? 's' : ''}`);
      if (charges > 1) af.state('pay', 'down');
    };
    const ack = async () => {
      await s.send(af, 'w', 'q', 'ack', 'k');
      af.status('q', 'deleted');
    };
    const crashNow = async () => {
      af.state('w', 'down');
      af.status('w', 'crashed!');
      await s.wait(700);
    };
    await s.send(af, 'q', 'w', 'charge #42');
    if (most) await ack();
    if (when === 'before') await crashNow();
    else await charge(false);
    if (when === 'after') await crashNow();
    if (when === 'none') {
      if (!most) await ack();
      say('good', '<b>Charged once.</b> With no crash, both guarantees behave the same. The difference only shows up when something fails.');
      return;
    }
    if (most) {
      say(when === 'before' ? 'bad' : 'good', when === 'before'
        ? '<b>Order lost.</b> The broker deleted the message when it handed it over, so nobody will ever charge this card. At-most-once trades lost messages for never repeating work.'
        : '<b>Charged once</b>, but only because the crash came after the work. Had it crashed a moment earlier, the order would be gone.');
      return;
    }
    af.status('q', 'no ack: wait…');
    await s.wait(900);
    af.status('q', 'redeliver');
    af.state('w', '');
    af.status('w', 'restarted');
    await s.send(af, 'q', 'w', 'charge #42 (again)', 'w');
    await charge(when === 'after');
    await ack();
    if (when === 'before') say('good', '<b>Charged once.</b> The message stayed in the queue until a worker finished it. At-least-once never loses work.');
    else if (idem) say('good', '<b>Charged once.</b> The message was delivered twice, but the worker saw its idempotency key and skipped the repeat. That is how you get exactly-once <i>effects</i>.');
    else say('bad', '<b>Customer charged twice.</b> The worker charged the card, died before acking, and the redelivered message charged it again. Tick <b>Idempotency key</b> and run it again.');
  });
  $('a-run').addEventListener('click', () => runAck());

  // ── Dead-letter queue ──
  const df = LSN.flow($('d-flow'), {
    h: 220,
    nodes: [['q', 'orders queue', 95, 110, 'queue', 130], ['w', 'Worker', 290, 110, 'worker'], ['ok', 'Fulfilled', 478, 40, 'store'], ['dlq', 'dead letters', 478, 180, 'queue', 120]],
  });
  const dlog = LSN.log($('d-log'));
  const max = LSN.range('d-max', (v) => `${v}`);
  const runDlq = LSN.scenario(async (s) => {
    const limit = max.get();
    const dlq = $('d-on').checked;
    df.reset();
    dlog.clear();
    let done = 0;
    df.status('q', 'poison + 3 waiting');
    const tries = dlq ? limit : 6;
    for (let a = 1; a <= tries; a++) {
      await s.send(df, 'q', 'w', 'poison', 'b');
      await s.send(df, 'w', 'w', 'fail', 'b');
      dlog.add(`attempt ${a}: JSON parse error`, 'bad');
      df.status('w', `${a} failure${a > 1 ? 's' : ''}`);
      await s.send(df, 'w', 'q', 'nack', 'k');
      if (a < tries) {
        dlog.add(`retry in ${100 * 2 ** a} ms (backoff)`);
        await s.wait(250);
      }
    }
    if (!dlq) {
      dlog.add('…and so on, forever. In an ordered queue (FIFO, a Kafka partition) the 3 good orders are stuck behind it.', 'bad');
      df.status('q', '3 good orders stuck');
      df.state('q', 'down');
      return;
    }
    await s.send(df, 'q', 'dlq', 'poison', 'b');
    df.status('dlq', '1 to inspect');
    dlog.add(`moved to the dead-letter queue after ${limit} attempt${limit > 1 ? 's' : ''}`, 'warn');
    df.status('w', '');
    for (let n = 1; n <= 3; n++) {
      df.status('q', `${3 - n + 1} waiting`);
      await s.send(df, 'q', 'w', `order ${n}`);
      await s.send(df, 'w', 'ok', 'done', 'g');
      done += 1;
      df.status('ok', `${done} done`);
      dlog.add(`order ${n} fulfilled`, 'good');
    }
    df.status('q', 'empty');
  });
  $('d-run').addEventListener('click', () => runDlq());

  // ── Sort ──
  LSN.sorter($('s-sort'), ['Queue', 'Pub/Sub'], [
    ['Resize 10,000 uploaded photos as fast as possible', 0, 'Each photo needs doing once. More workers on one queue get through it faster.'],
    ['When someone signs up: send a welcome email, create a CRM record and start a trial', 1, 'Three independent reactions to one event: publish it once, let each service subscribe.'],
    ['Send each password-reset email exactly one time', 0, 'One job, one email. With pub/sub, every subscriber would send its own copy.'],
    ['Push live price changes to every open dashboard', 1, 'Every dashboard needs every update: a broadcast.'],
    ['Spread video transcoding jobs across a pool of GPU machines', 0, 'Competing consumers: whichever GPU is free takes the next job.'],
    ['Clear a cached product on every API server when it changes', 1, 'Each server holds its own copy, so each server has to hear about the change.'],
    ['Absorb a spike of 50,000 checkouts so payments work at their own pace', 0, 'Load levelling: the queue holds the burst and workers drain it steadily.'],
    ['Let a new fraud service start reading order events without touching checkout code', 1, 'A new subscriber attaches to the topic; the publisher never changes.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'A queue has 4 workers and gets 100 messages. Roughly how many does each worker handle?', opts: ['About 25: each message goes to one worker', '100: every worker gets every message', 'All 100 go to the first worker', 'It depends on the number of subscribers'], why: 'Workers on a queue compete for messages, so the load is split between them.' },
    { q: 'Which guarantee can deliver the same message twice?', opts: ['At-least-once', 'At-most-once', 'Neither: brokers never duplicate', 'Only exactly-once'], why: 'If a worker finishes the job but dies before acking, the broker redelivers the message.' },
    { q: 'How do real systems get exactly-once results?', opts: ['At-least-once delivery plus idempotent handlers', 'A faster, more reliable network', 'At-most-once delivery with retries', 'Turning acks off'], why: 'Redelivery guarantees nothing is lost; idempotency makes the repeats harmless.' },
    { q: 'A message fails every time because its JSON is malformed. What should happen after a few attempts?', opts: ['Move it to a dead-letter queue for someone to inspect', 'Keep retrying it forever', 'Delete the whole queue', 'Publish it to every subscriber'], why: 'A DLQ stops one bad message from blocking or wasting the workers, and keeps it for debugging.' },
    { q: 'Two Kafka consumer groups read one topic. Group A has 3 consumers, group B has 1. Who sees each message?', opts: ['One consumer in A, and the consumer in B', 'All four consumers', 'Exactly one consumer in total', 'Only group A'], why: 'Every group gets every message (pub/sub); inside a group, one member handles it (queue).' },
  ]);
}
