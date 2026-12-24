// VPS Hardening Lab: SSH key login, a day of bot traffic, setup order.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;

  // ── SSH keys ──
  const f = LSN.flow($('k-flow'), {
    h: 220,
    nodes: [['me', 'Your laptop', 90, 110, 'client', 124], ['srv', 'Droplet', 470, 110, 'server', 124], ['atk', 'Attacker', 280, 190, 'user']],
  });
  const mode = LSN.seg($('k-mode'), () => { f.reset(); $('k-res').hidden = true; status(); });
  const res = (cls, html) => { $('k-res').hidden = false; $('k-res').className = `verdict ${cls}`; $('k-res').innerHTML = html; };
  function status() {
    const key = mode.get() === 'key';
    f.status('me', key ? 'holds id_ed25519 (private)' : 'remembers the password');
    f.status('srv', key ? 'authorized_keys: public key' : '/etc/shadow: password hash');
  }
  const login = LSN.scenario(async (s) => {
    f.reset();
    $('k-res').hidden = true;
    status();
    const key = mode.get() === 'key';
    await s.send(f, 'me', 'srv', 'hello, key exchange');
    await s.send(f, 'srv', 'me', 'host key fingerprint', 'k');
    if (key) {
      await s.send(f, 'me', 'srv', 'I have key SHA256:x9Q…');
      await s.send(f, 'srv', 'me', 'sign this nonce: 7f3a…', 'w');
      f.send('me', 'me', 'sign with private key', 'k');
      await s.wait(700);
      await s.send(f, 'me', 'srv', 'signature', 'a');
      f.send('srv', 'srv', 'verify with public key', 'k');
      await s.wait(700);
    } else {
      await s.send(f, 'me', 'srv', 'password (encrypted)', 'w');
      f.send('srv', 'srv', 'hash and compare', 'k');
      await s.wait(700);
    }
    await s.send(f, 'srv', 'me', 'Welcome, deploy', 'g');
    res('good', key
      ? '<b>Logged in, and no secret crossed the network.</b> The signature only works for this one random challenge, so recording it is useless.'
      : '<b>Logged in.</b> The password itself was sent (inside the encrypted SSH channel) and can be guessed by anyone who can reach port 22.');
  });
  const steal = LSN.scenario(async (s) => {
    f.reset();
    status();
    const key = mode.get() === 'key';
    f.state('srv', 'down');
    await s.send(f, 'srv', 'atk', key ? 'copies authorized_keys' : 'copies /etc/shadow', 'b');
    res(key ? 'good' : 'bad', key
      ? '<b>Only your public key.</b> It is public by design: it cannot sign anything, so it does not help the attacker log in anywhere else.'
      : '<b>Your password hash.</b> Weak or reused passwords crack quickly offline, and then work on every other server where you used them.');
  });
  $('k-go').addEventListener('click', () => login());
  $('k-steal').addEventListener('click', () => steal());
  status();

  // ── Bots ──
  const log = LSN.log($('b-log'), 40);
  const USERS = ['root', 'admin', 'ubuntu', 'test', 'deploy', 'oracle', 'postgres', 'user'];
  const IPS = ['45.148.10.', '193.32.162.', '218.92.0.', '61.177.172.', '185.224.128.', '141.98.11.'];
  const opt = () => ({ root: $('b-root').checked, pw: $('b-pw').checked, weak: $('b-weak').checked, f2b: $('b-f2b').checked, fw: $('b-fw').checked });
  const run = LSN.scenario(async (s) => {
    const o = opt();
    const rnd = LSN.rng(7);
    log.clear();
    $('b-res').hidden = true;
    let attempts = 0;
    let banned = 0;
    let probes = 0;
    let owned = null;
    // Hours until a weak password is guessed; fail2ban slows guessing about tenfold.
    const guessHour = o.pw && o.weak ? (o.root ? 3 : 9) * (o.f2b ? 10 : 1) : Infinity;
    for (let hour = 1; hour <= 24 && !owned; hour++) {
      const perHour = o.f2b ? 60 + Math.floor(rnd() * 40) : 900 + Math.floor(rnd() * 400);
      attempts += perHour;
      if (o.f2b) banned += 8 + Math.floor(rnd() * 6);
      if (!o.fw) probes += 120 + Math.floor(rnd() * 80);
      const ip = `${IPS[Math.floor(rnd() * IPS.length)]}${Math.floor(rnd() * 250)}`;
      const user = USERS[Math.floor(rnd() * USERS.length)];
      const why = !o.pw ? 'Permission denied (publickey)' : user === 'root' && !o.root ? 'root login refused' : 'Failed password';
      log.add(`<span class="mono">${String(hour).padStart(2, '0')}:00</span> sshd: ${why} for ${user} from ${ip}`, o.pw ? 'warn' : 'k');
      if (o.f2b && hour % 3 === 0) log.add(`<span class="mono">${String(hour).padStart(2, '0')}:10</span> fail2ban: Ban ${ip}`, 'good');
      if (!o.fw && hour % 4 === 0) log.add(`<span class="mono">${String(hour).padStart(2, '0')}:30</span> port 3306 (MySQL) probed from ${ip}: it answers`, 'bad');
      if (hour >= guessHour) owned = { hour, user: o.root ? 'root' : 'deploy' };
      LSN.stat('b-t-att', LSN.fmt(attempts, 0), o.pw ? 'warn' : '');
      LSN.stat('b-t-ban', banned, banned ? 'good' : '');
      LSN.stat('b-t-other', LSN.fmt(probes, 0), probes ? 'bad' : 'good');
      await s.wait(160);
    }
    if (owned) log.add(`<span class="mono">${String(owned.hour).padStart(2, '0')}:41</span> sshd: <b>Accepted password for ${owned.user}</b> from 218.92.0.77`, 'bad');
    LSN.stat('b-t-res', owned ? 'owned' : o.pw ? 'holding' : 'safe', owned ? 'bad' : o.pw ? 'warn' : 'good');
    $('b-res').hidden = false;
    $('b-res').className = `verdict ${owned ? 'bad' : o.pw || !o.fw ? 'warn' : 'good'}`;
    $('b-res').innerHTML = owned
      ? `<b>Compromised after ${owned.hour} hours</b> as ${owned.user}${owned.user === 'root' ? ': the attacker owns the whole machine' : ''}. ${o.root ? 'Disabling root login helps, but the real fix is turning password login off.' : 'Disabling root login was not enough: bots guess other usernames too. Turn password login off.'}`
      : o.pw ? `<b>Nobody got in today${o.weak && o.f2b ? ', because fail2ban slowed them down' : ''}.</b> But every one of those ${LSN.fmt(attempts, 0)} attempts was a real guess at a password. With key-only login they would all be pointless.${!o.fw ? ' And MySQL is answering the whole internet.' : ''}`
        : `<b>Every attempt failed instantly</b>: without a private key there is nothing to guess.${!o.fw ? ' Still, close the ports you do not need: MySQL is answering the whole internet.' : ' Keys, no root login and a tight firewall: this server is boring to attack.'}`;
  });
  $('b-go').addEventListener('click', () => run());

  LSN.order($('o-order'), [
    'Create the droplet with your SSH public key added',
    'Log in as root with the key and update all packages',
    'Create a non-root user and give it sudo (the wheel group)',
    'Copy your public key to the new user\'s ~/.ssh/authorized_keys',
    'In a second terminal, check that you can log in as the new user and use sudo',
    'Set PermitRootLogin no and PasswordAuthentication no, then restart sshd',
    'Enable the firewall with only SSH, HTTP and HTTPS allowed',
  ], 'Testing the new login before disabling root and passwords is the step that keeps you from locking yourself out.');

  LSN.quiz($('quiz'), [
    { q: 'What does the server store for SSH key login?', opts: ['Your public key, in authorized_keys', 'Your private key', 'A hash of your private key', 'Nothing: keys are checked by DigitalOcean'], why: 'The private key never leaves your machine; the server checks signatures with the public key.' },
    { q: 'Which single change does most to stop SSH brute-force attacks?', opts: ['PasswordAuthentication no (key-only login)', 'Changing the SSH port to 2222', 'A longer MOTD banner', 'Installing a newer kernel'], why: 'Without passwords there is nothing to guess. Moving the port only cuts log noise.' },
    { q: 'Why create a non-root user with sudo?', opts: ['Mistakes and compromises are limited, and sudo actions are logged', 'Root cannot run web servers', 'It makes the server faster', 'DigitalOcean requires it'], why: 'Day-to-day work should not happen with full power over the machine.' },
    { q: 'Before disabling root login, what must you do?', opts: ['Confirm the new user can log in with the key and use sudo', 'Reboot the server', 'Delete the root user', 'Disable the firewall'], why: 'Otherwise one typo in sshd_config can lock you out.' },
  ]);
}
