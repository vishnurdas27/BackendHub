// Defence in Depth Lab: controls vs attacks, incident response, control types.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const LAYERS = [
    ['seg', 'Network segmentation'],
    ['waf', 'WAF'],
    ['rate', 'Rate limits + lockout'],
    ['mfa', 'MFA'],
    ['priv', 'Least-privilege DB user'],
    ['enc', 'Encryption at rest'],
    ['log', 'Logging + alerts'],
  ];
  // For each attack: the layers it passes through, which of them stop it, and notes.
  const ATTACKS = {
    stuffing: { name: 'Credential stuffing', path: ['waf', 'rate', 'mfa'], stop: { rate: 'Lockouts and per-IP limits slow 10,000 guesses to a trickle', mfa: 'A correct password is not enough without the second factor' }, loot: '412 customer accounts taken over with reused passwords' },
    sqli: { name: 'SQL injection', path: ['waf', 'priv', 'enc'], stop: { waf: 'The WAF matches the classic payload (but obfuscated variants often slip through: fix the code too)', priv: 'The app\'s DB user can only read the products table; users and payments are off limits' }, loot: 'the whole users table, with password hashes, dumped through the search box' },
    disk: { name: 'Stolen backup disk', path: ['enc'], stop: { enc: 'The backup is encrypted and the key lives in a KMS, not on the disk' }, loot: 'a full copy of the production database, readable by anyone' },
    lateral: { name: 'Attacker on the office Wi-Fi', path: ['seg', 'priv'], stop: { seg: 'The database only accepts connections from the app subnet' }, loot: 'direct connections to the database from a compromised laptop' },
    phish: { name: 'Phished admin password', path: ['rate', 'mfa', 'priv'], stop: { mfa: 'A hardware key or passkey cannot be phished onto a fake login page' }, loot: 'admin access to every customer record' },
  };
  const on = new Set(['waf', 'log']);
  $('l-ctl').innerHTML = LAYERS.map(([id, label]) => `<label class="chk"><input type="checkbox" data-l="${id}"${on.has(id) ? ' checked' : ''}> ${label}</label>`).join('');
  $('l-atk').innerHTML = Object.entries(ATTACKS).map(([id, a]) => `<button class="btn-s" type="button" data-a="${id}">${a.name}</button>`).join('');
  LSN.$$('#l-ctl input').forEach((cb) => cb.addEventListener('change', () => { if (cb.checked) on.add(cb.dataset.l); else on.delete(cb.dataset.l); drawPath(null); }));
  function drawPath(active, state = {}) {
    $('l-path').innerHTML = `<span class="cell k">attacker</span>${LAYERS.map(([id, label]) => {
      const inPath = active ? ATTACKS[active].path.includes(id) || id === 'log' : true;
      const cls = state[id] || '';
      return `<span class="cell ${cls}" style="${inPath ? '' : 'opacity:.3;'}${on.has(id) ? '' : 'text-decoration:line-through;'}">${label}</span>`;
    }).join('')}<span class="cell ${state.target || ''}">your data</span>`;
  }
  const attack = LSN.scenario(async (s, key) => {
    const a = ATTACKS[key];
    const state = {};
    $('l-res').hidden = true;
    let stoppedBy = null;
    for (const [id] of LAYERS) {
      if (id === 'log' || !a.path.includes(id)) continue;
      state[id] = 'on';
      drawPath(key, state);
      await s.wait(450);
      if (on.has(id) && a.stop[id]) { state[id] = 'good'; stoppedBy = id; break; }
      state[id] = on.has(id) ? 'warn' : 'bad';
    }
    if (!stoppedBy) state.target = 'bad';
    state.log = on.has('log') ? 'good' : 'bad';
    drawPath(key, state);
    const detected = on.has('log');
    const name = (id) => LAYERS.find(([x]) => x === id)[1];
    const missed = Object.keys(a.stop).filter((id) => !on.has(id));
    $('l-res').hidden = false;
    $('l-res').className = `verdict ${stoppedBy ? 'good' : 'bad'}`;
    $('l-res').innerHTML = (stoppedBy
      ? `<b>Stopped by ${name(stoppedBy)}.</b> ${a.stop[stoppedBy]}.`
      : `<b>Breach: ${a.loot}.</b> ${missed.length ? `Would have helped: ${missed.map(name).join(', ')}.` : ''}`)
      + `<br>${detected ? 'Logging and alerts flagged it within minutes, so the response starts now.' : 'Nothing was logged centrally. The average breach goes unnoticed for months.'}`;
  });
  LSN.$$('#l-atk button').forEach((b) => b.addEventListener('click', () => attack(b.dataset.a)));
  drawPath(null);

  LSN.order($('o-order'), [
    'Preparation (done before): runbooks, on-call contacts, logs you can search',
    'Detect and analyse: confirm the alert is real and work out its scope',
    'Contain: revoke the leaked key, isolate affected hosts',
    'Eradicate: remove the attacker\'s access and fix the root cause',
    'Recover: restore service from clean state and watch closely',
    'Post-incident review: blameless write-up and follow-up actions',
  ], 'This is the NIST incident response cycle. Containment comes before cleanup: stop the bleeding first.');

  LSN.sorter($('s-sort'), ['Preventive', 'Detective', 'Corrective'], [
    ['Multi-factor authentication on admin accounts', 0, 'It stops a stolen password from being enough.'],
    ['An alert when one IP fails 50 logins in a minute', 1, 'It notices an attack in progress.'],
    ['Restoring the database from last night\'s backup after ransomware', 2, 'It repairs the damage after the fact.'],
    ['Parameterised queries everywhere', 0, 'They make SQL injection impossible.'],
    ['File integrity monitoring on servers', 1, 'It reports unexpected changes to system files.'],
    ['Automatically revoking and rotating a leaked API key', 2, 'It limits how long the leak can be used.'],
    ['A firewall rule that keeps the database off the internet', 0, 'The attack path simply does not exist.'],
  ]);

  LSN.quiz($('quiz'), [
    { q: 'What is the idea behind defence in depth?', opts: ['Independent layers, so one failure does not mean a breach', 'One very strong firewall', 'Keeping your architecture secret', 'Encrypting everything twice'], why: 'Every control fails sometimes; layers make the attacker beat several at once.' },
    { q: 'Which control best stops a phished password from being used?', opts: ['Phishing-resistant MFA, such as passkeys or hardware keys', 'A longer password policy', 'A WAF', 'Encryption at rest'], why: 'The password is already in the attacker\'s hands; only a second factor bound to the real site helps.' },
    { q: 'What does least privilege limit?', opts: ['How much damage a compromised account or service can do', 'How often users must log in', 'The size of the database', 'Network latency'], why: 'An injected query running as a read-only, single-table user cannot dump or drop everything.' },
    { q: 'In incident response, what comes right after confirming the incident?', opts: ['Containment', 'The post-mortem', 'Restoring from backup', 'Buying new servers'], why: 'Stop the attacker from doing more harm before cleaning up.' },
  ]);
}
