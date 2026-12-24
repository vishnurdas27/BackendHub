// Secrets Lab: secret scanner, git history, exposure windows, dynamic secrets.
// Sample keys are assembled from pieces so this file never holds a token-shaped literal.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const join = (...p) => p.join('');
  const AWS = join('AKIA', 'IOSFODNN7', 'EXAMPLE');
  const AWS_SECRET = join('wJalrXUtnFEMI/K7MDENG/', 'bPxRfiCYEXAMPLEKEY');
  const GH = join('ghp', '_', 'Zx81Qv0TnB4cLm7Ka2Wy9pR3dF6hJ0sE5uG1');
  const PEM = join('-----BEGIN ', 'RSA PRIVATE KEY-----');

  // ── Scanner ──
  const SAMPLE = `// config.js
const db = "postgres://app:${join('Tr0ub4', 'dor&3')}@db.internal:5432/shop";
const awsKeyId = "${AWS}";
const awsSecret = "${AWS_SECRET}";
const githubToken = "${GH}";
const featureFlag = "new-checkout-enabled";
const commitSha = "9fceb02d0ae598e95dc970b74767f19372d61af8";
const apiKey = process.env.PAYMENTS_API_KEY; // read at run time: fine
const key = \`${PEM}
MIIEowIBAAKCAQEA…\`;`;
  const RULES = [
    ['AWS access key id', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g],
    ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36}\b/g],
    ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
    ['Password in a connection string', /\b[a-z]+:\/\/[^:\s/"'`]+:([^@\s"'`]+)@/g],
    ['Hardcoded password', /\b(password|passwd|pwd|secret)\s*[:=]\s*["'][^"']{6,}["']/gi],
  ];
  const entropy = (s) => {
    const n = {};
    for (const c of s) n[c] = (n[c] || 0) + 1;
    return Object.values(n).reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
  };
  function scan() {
    const src = $('k-src').value;
    const hits = [];
    src.split('\n').forEach((line, i) => {
      const seen = [];
      RULES.forEach(([name, re]) => {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(line))) { hits.push({ line: i + 1, name, text: m[0], how: 'pattern' }); seen.push(m.index); }
      });
      const strRe = /["'`]([^"'`\s]{20,})["'`]/g;
      let m;
      while ((m = strRe.exec(line))) {
        const s = m[1];
        if (seen.some((at) => at >= m.index - 2 && at <= m.index + s.length)) continue;
        const h = entropy(s);
        const hexOnly = /^[0-9a-f]+$/.test(s);
        const limit = hexOnly ? 3.9 : 4.3;
        if (h <= limit && !(/\d/.test(s) && /[a-z]/i.test(s))) continue;
        hits.push({ line: i + 1, name: `High entropy (${h.toFixed(2)} bits per char${hexOnly ? ', hex' : ''})`, text: s, how: h > limit ? 'entropy' : 'low', h });
      }
    });
    const real = hits.filter((x) => x.how !== 'low');
    const mask = (t) => (t.length > 14 ? `${t.slice(0, 8)}…${t.slice(-4)}` : t);
    $('k-out').innerHTML = `<p class="note" style="margin:0 0 6px"><b>${real.length} finding${real.length === 1 ? '' : 's'}</b></p>${hits.map((x) => `<div class="brow"><span class="tag ${x.how === 'low' ? '' : 'bad'}">line ${x.line}</span><span><b>${x.how === 'low' ? 'Looks random-ish, below the threshold' : LSN.esc(x.name)}</b> <code>${LSN.esc(mask(x.text))}</code>${x.how === 'low' ? `<br><small>${LSN.esc(x.name)}: probably a hash or id, not reported</small>` : ''}</span></div>`).join('')}${real.length ? '<div class="verdict bad" style="margin-top:8px">Run a scanner such as gitleaks or trufflehog as a <b>pre-commit hook</b> and in CI, so these never reach the remote.</div>' : '<div class="verdict good" style="margin-top:8px">Nothing flagged. Secrets come from the environment or a secrets manager at run time.</div>'}`;
  }
  $('k-src').value = SAMPLE;
  $('k-src').addEventListener('input', scan);
  scan();

  // ── Git history ──
  const glog = LSN.log($('g-log'), 20);
  const gres = $('g-res');
  let g = { committed: false, removed: false, rotated: false };
  const say = (cls, html) => { gres.hidden = false; gres.className = `verdict ${cls}`; gres.innerHTML = html; };
  $('g-1').addEventListener('click', () => {
    g = { committed: true, removed: false, rotated: false };
    glog.clear();
    gres.hidden = true;
    glog.add(`<b>a1f3c2e</b> Add payments config: <code>+ const awsKeyId = "${AWS.slice(0, 8)}…"</code>`, 'bad');
    glog.add('$ git push origin main', 'k');
  });
  $('g-2').addEventListener('click', () => {
    if (!g.committed) { say('warn', 'Commit the key first.'); return; }
    g.removed = true;
    glog.add('<b>b7d901a</b> Remove key: <code>- const awsKeyId = …</code>', 'good');
    glog.add('$ git push origin main: the latest version of config.js is clean', 'k');
  });
  $('g-3').addEventListener('click', () => {
    if (!g.committed) { say('warn', 'Commit the key first.'); return; }
    glog.add('$ git clone … &amp;&amp; git log -p | grep AKIA', 'k');
    if (g.rotated) {
      glog.add(`found ${AWS.slice(0, 8)}… in a1f3c2e, tries it → <b>InvalidClientTokenId</b>`, 'good');
      say('good', '<b>The key is still in history, but it is dead.</b> Rotation is what actually fixed the leak. Rewriting history (git filter-repo) is optional clean-up, and forks and clones keep the old copy anyway.');
    } else {
      glog.add(`found ${AWS.slice(0, 8)}… in a1f3c2e, tries it → <b>works</b>, lists S3 buckets`, 'bad');
      say('bad', `<b>${g.removed ? 'Removing it changed nothing.' : 'The key works.'}</b> Every commit is kept, so the key is one <code>git log -p</code> away. Bots scan public pushes within minutes. Treat any pushed secret as compromised: rotate it.`);
    }
  });
  $('g-4').addEventListener('click', () => {
    if (!g.committed) { say('warn', 'Commit the key first.'); return; }
    g.rotated = true;
    glog.add('Cloud console: old key deactivated, new key stored in the secrets manager', 'good');
  });

  // ── Exposure window ──
  const days = (d) => (d >= 1 ? `${LSN.fmt(d, d < 10 ? 1 : 0)} day${d === 1 ? '' : 's'}` : `${LSN.fmt(d * 24, 0)} hour${Math.round(d * 24) === 1 ? '' : 's'}`);
  const notice = LSN.range('w-notice', (v) => `${v} days`, () => windows());
  const rot = LSN.range('w-rot', (v) => `${v} days`, () => windows());
  const ttl = LSN.range('w-ttl', (v) => `${v} h`, () => windows());
  function windows() {
    const n = notice.get();
    const staticD = n;
    const rotD = Math.min(n, rot.get() / 2);
    const dynD = Math.min(n, ttl.get() / 24);
    LSN.bars($('w-bars'), [
      { label: 'Static, never rotated', value: staticD, color: 'var(--bad)', note: 'until someone notices' },
      { label: `Rotated every ${rot.get()} days`, value: rotD, color: 'var(--warn)', note: rotD === n ? 'noticed first' : 'until the next rotation' },
      { label: `Dynamic, ${ttl.get()} h lease`, value: dynD, color: 'var(--good)', note: 'until the lease expires' },
    ], { max: Math.max(staticD, 1), fmt: (v) => days(v) });
  }
  windows();

  // ── Dynamic secrets ──
  const f = LSN.flow($('v-flow'), {
    h: 230,
    nodes: [['app', 'Orders app', 80, 115, 'server'], ['vault', 'Vault', 280, 45, 'store'], ['db', 'Postgres', 480, 115, 'db'], ['atk', 'Attacker', 280, 190, 'user']],
  });
  const vmode = LSN.seg($('v-mode'), () => { f.reset(); $('v-res').hidden = true; started = false; });
  let started = false;
  const vres = (cls, html) => { $('v-res').hidden = false; $('v-res').className = `verdict ${cls}`; $('v-res').innerHTML = html; };
  const start = LSN.scenario(async (s) => {
    f.reset();
    $('v-res').hidden = true;
    if (vmode.get() === 'static') {
      f.status('app', 'DB_PASSWORD from env');
      await s.send(f, 'app', 'db', 'login app / same pw since 2021');
      await s.send(f, 'db', 'app', 'connected', 'g');
      f.status('db', 'user app (never expires)');
    } else {
      await s.send(f, 'app', 'vault', 'login with k8s identity');
      await s.send(f, 'vault', 'db', 'CREATE ROLE v-orders-x7k2', 'k');
      f.status('db', 'v-orders-x7k2, valid 1 h');
      await s.send(f, 'vault', 'app', 'user + password, lease 1 h', 'g');
      f.status('vault', 'lease 1 h, renewable');
      await s.send(f, 'app', 'db', 'login v-orders-x7k2');
      await s.send(f, 'db', 'app', 'connected', 'g');
    }
    started = true;
  });
  const leak = LSN.scenario(async (s) => {
    if (!started) { vres('warn', 'Start the app first.'); return; }
    f.clear();
    if (vmode.get() === 'dynamic') {
      f.status('vault', '1 h later: lease expired');
      await s.send(f, 'vault', 'db', 'DROP ROLE v-orders-x7k2', 'b');
      f.status('db', 'role dropped');
      await s.wait(300);
      await s.send(f, 'atk', 'db', 'login v-orders-x7k2', 'w');
      await s.send(f, 'db', 'atk', 'role does not exist', 'b');
      vres('good', '<b>Useless.</b> The leaked login was deleted when its lease ended. Every app instance gets its own user too, so the database audit log shows exactly which one was used.');
    } else {
      await s.send(f, 'atk', 'db', 'login app / leaked pw', 'w');
      await s.send(f, 'db', 'atk', 'connected', 'b');
      f.state('db', 'down');
      vres('bad', '<b>The attacker is in, and will be until someone changes the password</b>, which means updating every service that shares it. Shared static passwords are hard to rotate, so they rarely are.');
    }
  });
  $('v-start').addEventListener('click', () => start());
  $('v-leak').addEventListener('click', () => leak());

  LSN.sorter($('s-sort'), ['Safe', 'Risky'], [
    ['An API key written in the source code', 1, 'It is in every clone, fork and backup of the repo, forever.'],
    ['A .env file for local development, listed in .gitignore', 0, 'Fine for local dev, as long as it never gets committed.'],
    ['A database password passed as a Docker build ARG', 1, 'Build args are visible in the image history.'],
    ['Secrets fetched from a secrets manager when the app starts', 0, 'Access is controlled, audited and easy to rotate.'],
    ['CI prints the environment with <code>env</code> to debug a failure', 1, 'Logs get stored and shared; mask or never print secrets.'],
    ['CI gets short-lived cloud credentials through OIDC', 0, 'No long-lived key is stored in CI at all.'],
    ['A Kubernetes Secret treated as encrypted because it is base64', 1, 'base64 is an encoding. Turn on encryption at rest and restrict who can read Secrets.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'You pushed an API key, then removed it in the next commit. What must you do?', opts: ['Rotate (revoke) the key: it is still in history and may already be copied', 'Nothing: it is removed', 'Make the repo private', 'Force-push to hide the commit, and that is enough'], why: 'Assume any pushed secret is compromised. Rotation is the fix; history rewriting is clean-up.' },
    { q: 'Why do scanners also check entropy, not just known formats?', opts: ['Many secrets have no fixed prefix but look random', 'Entropy makes scanning faster', 'To find spelling mistakes', 'Formats are not allowed in code'], why: 'Random-looking strings of 20+ characters are often keys, so they get flagged.' },
    { q: 'What is the main benefit of dynamic secrets?', opts: ['Each credential is short-lived and unique, so a leak expires quickly and is traceable', 'They never need a secrets manager', 'They are longer passwords', 'They do not need TLS'], why: 'The secrets manager creates and revokes credentials on demand.' },
    { q: 'Where should a production app get its database password?', opts: ['From a secrets manager or the environment at run time', 'From a constant in the code', 'From the Docker image', 'From the README'], why: 'Keep secrets out of code and images; inject them at run time.' },
  ]);
}
