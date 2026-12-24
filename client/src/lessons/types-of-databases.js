// Database Types Lab: one dataset in five models, a requirement scorer, and a sorter.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const MODELS = ['Relational', 'Document', 'Key-value', 'Wide-column', 'Graph'];
  // [fit: good|ok|bad, code, cost note]
  const Q = {
    order: [
      ['good', 'SELECT * FROM orders o\nJOIN order_items i ON i.order_id = o.id\nWHERE o.id = 1042;', '2 index lookups + a join'],
      ['good', 'db.orders.findOne({ _id: 1042 })\n// items are embedded', '1 read: the whole order is one document'],
      ['ok', 'GET order:1042\n// app decodes the JSON blob', '1 read, but no way to query inside it'],
      ['ok', 'SELECT * FROM order_items\nWHERE order_id = 1042;', '1 partition read, if the table is keyed by order'],
      ['ok', 'MATCH (o:Order {id:1042})-[:CONTAINS]->(p)\nRETURN o, p', 'works, but it is not what graphs are for'],
    ],
    session: [
      ['ok', 'SELECT data FROM sessions\nWHERE id = $1;', 'index lookup; fine, but heavier than needed'],
      ['ok', 'db.sessions.findOne({ _id: sid })', '1 read'],
      ['good', 'GET session:9f2c…\n// with EXPIRE 1800', 'O(1) in memory, built-in expiry'],
      ['ok', 'SELECT * FROM sessions WHERE id = ?', 'fast single-partition read'],
      ['bad', 'MATCH (s:Session {id: $sid}) RETURN s', 'a graph adds nothing here'],
    ],
    daily: [
      ['ok', 'SELECT date_trunc(\'day\', created_at), SUM(total)\nFROM orders GROUP BY 1;', 'scans every order row (all columns)'],
      ['bad', 'db.orders.aggregate([{ $group: … }])', 'scans every document'],
      ['bad', '// no query language: read every key\n// and sum in the app', 'impossible at scale'],
      ['good', 'SELECT day, SUM(total) FROM sales_by_day\nWHERE day >= ?', 'rows pre-grouped by day: reads only the partitions needed'],
      ['bad', '// traverse every Order node…', 'wrong tool'],
    ],
    recs: [
      ['ok', 'SELECT DISTINCT i2.product_id\nFROM order_items i1 JOIN orders o1 …\nJOIN orders o2 … JOIN order_items i2 …\nWHERE o1.customer_id = $ana;', '4 joins; gets painful at 3+ hops'],
      ['bad', '// $lookup across collections, twice', 'awkward multi-stage pipeline'],
      ['bad', '// not expressible', 'you would build the index yourself'],
      ['bad', '// denormalise per product, then fan out', 'only with precomputed tables'],
      ['good', 'MATCH (:Customer {name:"Ana"})-[:BOUGHT]->(p)\n  <-[:BOUGHT]-(c)-[:BOUGHT]->(rec)\nRETURN rec, count(*) ORDER BY 2 DESC', 'follows edges directly, hop by hop'],
    ],
    report: [
      ['good', 'SELECT c.country, p.category, SUM(i.qty)\nFROM … 3 joins … GROUP BY 1, 2;', 'any question, any time: SQL\'s superpower'],
      ['ok', '// $lookup + $group pipeline', 'possible, slower, and only if indexes exist'],
      ['bad', '// export everything first', 'not a query engine'],
      ['bad', '// only queries the table was designed for', 'wide-column tables are built per query'],
      ['ok', '// Cypher can aggregate', 'possible, not its strength'],
    ],
  };
  const NOTE = {
    order: 'Fetching one aggregate (an order and its items) is the document model\'s sweet spot: everything you need lives together.',
    session: 'Look-ups by a single key with an expiry time are exactly what key-value stores like Redis are built for.',
    daily: 'Aggregating a huge, append-only series by time suits a wide-column or time-series design, partitioned by day (or a column-store warehouse).',
    recs: '"People who bought this also bought" is a multi-hop relationship question. Graph databases store edges directly, so each hop is a pointer chase, not a join.',
    report: 'Questions nobody planned for are where relational databases win: normalised tables plus SQL can answer almost anything, with constraints and transactions to keep the data right.',
  };
  const q = LSN.seg($('m-q'), () => models());
  function models() {
    const rows = Q[q.get()];
    $('m-cols').innerHTML = rows.map(([fit, code, cost], i) => `<div class="col" style="animation:lg-in .3s ${i * 0.06}s both"><h4>${MODELS[i]} <span class="tag ${fit === 'good' ? 'good' : fit === 'bad' ? 'bad' : 'warn'}">${fit === 'good' ? 'natural' : fit === 'bad' ? 'poor fit' : 'works'}</span></h4><pre class="codebox" style="font-size:11px;margin:6px 0">${LSN.esc(code)}</pre><small>${cost}</small></div>`).join('');
    $('m-res').className = 'verdict good';
    $('m-res').innerHTML = NOTE[q.get()];
  }
  models();

  // ── Requirement scorer ──
  const TYPES = ['Relational (PostgreSQL)', 'Document (MongoDB)', 'Key-value (Redis, DynamoDB)', 'Wide-column (Cassandra)', 'Graph (Neo4j)', 'Time-series (TimescaleDB)'];
  const REQS = [
    ['Multi-row transactions and constraints (money, stock)', [3, 1, -1, -2, 1, 1]],
    ['Ad-hoc queries and reports nobody has planned yet', [3, 1, -2, -2, 0, 1]],
    ['Each record has a different, evolving shape', [0, 3, 1, 1, 1, -1]],
    ['Millions of writes per second across regions', [-2, 0, 2, 3, -1, 1]],
    ['Look-ups only by id, at sub-millisecond latency', [0, 1, 3, 1, -1, -1]],
    ['Questions about relationships many hops deep', [-1, -1, -2, -2, 3, -2]],
    ['Metrics and events queried by time window', [0, -1, -1, 2, -1, 3]],
  ];
  $('p-reqs').innerHTML = REQS.map(([label], i) => `<label class="chk"><input type="checkbox" data-r="${i}"${i < 2 ? ' checked' : ''}> ${label}</label>`).join('');
  function pick() {
    const on = REQS.filter((_, i) => $('p-reqs').querySelector(`[data-r="${i}"]`).checked);
    const score = TYPES.map((_, t) => on.reduce((a, [, w]) => a + w[t], 0));
    const best = Math.max(...score);
    LSN.bars($('p-bars'), TYPES.map((name, t) => ({ label: name, value: Math.max(0, score[t] + 6), color: score[t] === best && on.length ? 'var(--good)' : 'var(--sc, var(--accent))', note: `${score[t] > 0 ? '+' : ''}${score[t]}` })), { max: 6 + Math.max(3, best), fmt: () => '' });
    const winners = TYPES.filter((_, t) => score[t] === best);
    $('p-res').className = `verdict ${on.length ? 'good' : 'warn'}`;
    $('p-res').innerHTML = !on.length ? 'Tick at least one requirement.'
      : on.length >= 4 ? `<b>${winners.join(' or ')}</b> scores best, but needs this varied usually mean two stores: a relational system of record plus a specialised one (a cache, a search index, or a time-series store) fed from it.`
        : `<b>${winners.join(' or ')}</b> fits best. ${winners[0].startsWith('Relational') ? 'When in doubt, start relational: PostgreSQL also has JSON columns, full-text search and extensions for time series and graphs.' : ''}`;
  }
  $('p-reqs').addEventListener('change', pick);
  pick();

  LSN.sorter($('s-sort'), ['Relational', 'Document', 'Key-value', 'Wide-column', 'Graph'], [
    ['MySQL', 0, 'Tables, SQL, joins, ACID.'],
    ['MongoDB', 1, 'JSON-like documents in collections.'],
    ['Redis', 2, 'In-memory keys with rich value types.'],
    ['Apache Cassandra', 3, 'Partitioned rows designed per query, built for writes.'],
    ['Neo4j', 4, 'Nodes and relationships queried with Cypher.'],
    ['Amazon DynamoDB', 2, 'A managed key-value (and document) store.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Where do document databases shine?', opts: ['Reading and writing a whole aggregate (like an order with its items) in one go', 'Joining many tables in ad-hoc reports', 'Multi-hop relationship queries', 'Time-window aggregations'], why: 'Data that is used together is stored together.' },
    { q: 'Why might you choose a graph database?', opts: ['Queries follow relationships several hops deep', 'You need the fastest key lookups', 'Your data has no relationships', 'You need columnar compression'], why: 'Each hop is a direct pointer, not a join over a growing table.' },
    { q: 'What do wide-column stores like Cassandra trade away for write scale?', opts: ['Ad-hoc queries and joins: tables are designed around known queries', 'Durability', 'Horizontal scaling', 'Replication'], why: 'You model one table per access pattern.' },
    { q: 'A typical modern system uses…', opts: ['A relational system of record plus specialised stores where needed', 'Exactly one database type for everything', 'Only key-value stores', 'Only graph databases'], why: 'Polyglot persistence: each store for what it does best.' },
  ]);
}
