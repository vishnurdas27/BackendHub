// Session State Lab: memory vs sticky vs shared store vs token.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const USERS = ['Ana', 'Ben', 'Chen', 'Dara', 'Eli', 'Fay'];
  const store = LSN.seg($('s-store'), () => reset());
  let servers;
  let redis;
  let truth;
  let seen;
  let token;
  let rnd;
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  function reset() {
    servers = [1, 2, 3].map((id) => ({ id, sessions: {}, up: true }));
    redis = {};
    token = {};
    truth = Object.fromEntries(USERS.map((u) => [u, 0]));
    seen = Object.fromEntries(USERS.map((u) => [u, 0]));
    rnd = LSN.rng(3);
    $('s-res').hidden = true;
    draw();
  }
  const alive = () => servers.filter((sv) => sv.up);
  function route(user) {
    const list = alive();
    if (store.get() === 'sticky') return list[hash(user) % list.length];
    // other clients' traffic is interleaved, so a user's next request can land anywhere
    return list[Math.floor(rnd() * list.length)];
  }
  function request(user, flash) {
    const sv = route(user);
    const m = store.get();
    truth[user]++;
    let prev;
    if (m === 'redis') prev = redis[user] || 0;
    else if (m === 'jwt') prev = token[user] || 0;
    else prev = sv.sessions[user];
    if (prev === undefined) prev = 0;
    const now = prev + 1;
    if (m === 'redis') redis[user] = now;
    else if (m === 'jwt') token[user] = now;
    else sv.sessions[user] = now;
    seen[user] = now;
    flash[sv.id] = (flash[sv.id] || 0) + 1;
  }
  function draw(flash = {}) {
    const m = store.get();
    $('s-servers').innerHTML = servers.map((sv) => `<div class="col"${sv.up ? '' : ' style="opacity:.5"'}><h4>app-${sv.id} ${flash[sv.id] ? `<span class="tag">${flash[sv.id]} req</span>` : ''}</h4><div class="cells">${
      m === 'redis' || m === 'jwt' ? '<small>no session state</small>' : Object.entries(sv.sessions).map(([u, n]) => `<span class="cell">${u}: ${n}</span>`).join('') || '<small>empty</small>'
    }</div></div>`).join('') + (m === 'redis' ? `<div class="col"><h4>Redis</h4><div class="cells">${Object.entries(redis).map(([u, n]) => `<span class="cell on">${u}: ${n}</span>`).join('') || '<small>empty</small>'}</div></div>` : '');
    $('s-users').innerHTML = `<tr><th>User</th><th>Items added</th><th>Cart shows</th></tr>${USERS.map((u) => {
      const ok = seen[u] === truth[u];
      return `<tr><td>${u}${m === 'jwt' && token[u] ? ' <small>(token: cart=' + token[u] + ', signed)</small>' : ''}</td><td>${truth[u]}</td><td><span class="tag ${!truth[u] ? '' : ok ? 'good' : 'bad'}">${seen[u]}</span></td></tr>`;
    }).join('')}`;
  }
  function verdict(event) {
    const wrong = USERS.filter((u) => seen[u] !== truth[u]);
    const m = store.get();
    $('s-res').hidden = false;
    $('s-res').className = `verdict ${wrong.length ? 'bad' : 'good'}`;
    const NOTE = {
      mem: 'Each server only knows the sessions it created, so round-robin sends users to servers that have never seen them.',
      sticky: 'Sticky sessions keep each user on one server, which works until that server restarts or the pool changes size and users get re-routed.',
      redis: 'Every server reads and writes the same store, so any server can handle any request. The app servers are stateless; Redis now holds the state (and must be highly available).',
      jwt: 'The state travels with each request in a signed token, so servers need no storage at all. Downsides: tokens grow, and you cannot revoke or change them server-side before they expire.',
    };
    $('s-res').innerHTML = `${wrong.length ? `<b>${wrong.length} user${wrong.length > 1 ? 's see' : ' sees'} the wrong cart</b> (${wrong.join(', ')})` : '<b>Every cart is right</b>'}${event ? ` after ${event}` : ''}. ${NOTE[m]}`;
  }
  $('s-send').addEventListener('click', () => {
    const flash = {};
    USERS.forEach((u) => request(u, flash));
    draw(flash);
    verdict('');
  });
  $('s-restart').addEventListener('click', () => {
    servers[1].sessions = {};
    draw();
    verdict('restarting app-2 (its memory was wiped)');
  });
  $('s-scale').addEventListener('click', () => {
    if (servers.length >= 5) return;
    servers.push({ id: servers.length + 1, sessions: {}, up: true });
    draw();
    verdict(`adding app-${servers.length}; send more requests to see who gets re-routed`);
  });
  $('s-reset').addEventListener('click', reset);
  reset();

  LSN.sorter($('s-sort'), ['Stateless', 'Stateful'], [
    ['A REST API that reads the user from a JWT on every request and keeps nothing in memory', 0, 'Any instance can serve any request.'],
    ['A WebSocket chat server holding open connections and room membership', 1, 'Connections and rooms live on that server; clients are tied to it.'],
    ['An image-resizing function that receives a URL and returns a thumbnail', 0, 'Output depends only on the input.'],
    ['A PostgreSQL primary', 1, 'Databases are where state is supposed to live.'],
    ['An app that keeps login sessions in a local in-memory map', 1, 'Restart it and everyone is logged out.'],
    ['An app server that stores sessions in Redis', 0, 'The server itself holds nothing; it can be replaced at any time.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'Why is it hard to scale out an app that keeps sessions in memory?', opts: ['Requests for one user may land on a server that does not have their session', 'Memory is too slow', 'Load balancers cannot route HTTP', 'Sessions are encrypted'], why: 'Without shared state or stickiness, servers disagree about who is logged in.' },
    { q: 'What is the main weakness of sticky sessions?', opts: ['Users lose their session when their server restarts or the pool changes', 'They are slower than Redis', 'They require JWTs', 'They do not work with HTTPS'], why: 'The state is still on one machine; stickiness just hides that until it fails.' },
    { q: 'What makes an app server "stateless"?', opts: ['It keeps no client state between requests; state is in the request or an external store', 'It has no database', 'It never writes logs', 'It runs in a container'], why: 'Stateless servers can be added, removed or restarted freely.' },
    { q: 'A drawback of putting session data in a signed token?', opts: ['It cannot be revoked or changed server-side before it expires', 'Servers must store it', 'It cannot be verified', 'It only works with cookies'], why: 'The server trusts whatever validly signed token arrives.' },
  ]);
}
