// Auth Lab: real HS256 JWTs (Web Crypto), revocation, OAuth order.
export default function mount(lessonRoot, LSN) {
  const $ = LSN.byId;
  const SECRET = 's3cr3t-server-key';
  const enc = new TextEncoder();
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64uJson = (obj) => b64u(enc.encode(JSON.stringify(obj)));
  const unb64u = (s) => {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };
  const hmac = async (secret, data) => {
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))));
  };
  const now = () => Math.floor(Date.now() / 1000);
  const sign = async (payload, secret = SECRET, header = { alg: 'HS256', typ: 'JWT' }) => {
    const body = `${b64uJson(header)}.${b64uJson(payload)}`;
    return header.alg === 'none' ? `${body}.` : `${body}.${await hmac(secret, body)}`;
  };
  const basePayload = () => ({ sub: '42', name: 'Ana', role: 'user', iat: now(), exp: now() + 15 * 60 });

  // ── JWT ──
  const tok = $('j-tok');
  let checking = 0;
  async function verify() {
    const mine = ++checking;
    const t = tok.value.trim();
    const parts = t.split('.');
    const rows = [];
    const row = (ok, text) => rows.push(`<div class="brow"><span class="tag ${ok ? 'good' : 'bad'}">${ok ? 'pass' : 'fail'}</span><span>${text}</span></div>`);
    let header;
    let payload;
    try {
      if (parts.length !== 3) throw new Error('not three parts');
      header = JSON.parse(unb64u(parts[0]));
      payload = JSON.parse(unb64u(parts[1]));
      $('j-dec').textContent = `${JSON.stringify(header, null, 2)}\n${JSON.stringify(payload, null, 2)}`;
    } catch {
      $('j-dec').textContent = 'Cannot decode: a JWT is header.payload.signature in base64url.';
      $('j-checks').innerHTML = '<div class="verdict bad" style="margin:0"><b>Rejected:</b> malformed token.</div>';
      return;
    }
    const pin = $('j-pin').checked;
    let accepted = true;
    if (pin && header.alg !== 'HS256') { row(false, `alg is "${LSN.esc(header.alg)}", but only HS256 is allowed`); accepted = false; } else row(true, `alg "${LSN.esc(header.alg)}" ${pin ? 'is the pinned algorithm' : 'taken from the token itself'}`);
    if (accepted) {
      if (header.alg === 'none') row(true, '<b>no signature to check</b> (the token said so!)');
      else {
        const good = parts[2] === await hmac(SECRET, `${parts[0]}.${parts[1]}`);
        if (mine !== checking) return;
        row(good, good ? 'signature matches header + payload' : 'signature does not match: the token was changed or signed with another key');
        accepted = good;
      }
    }
    if (accepted) {
      const left = (payload.exp || 0) - now();
      row(left > 0, left > 0 ? `not expired (${Math.round(left / 60)} min left)` : `expired ${Math.round(-left / 60)} min ago`);
      accepted = left > 0;
    }
    $('j-checks').innerHTML = rows.join('') + (accepted
      ? `<div class="verdict ${payload.role === 'admin' ? 'bad' : 'good'}"><b>Accepted</b> as ${LSN.esc(payload.name || '?')} with role <b>${LSN.esc(payload.role || '?')}</b>.${payload.role === 'admin' ? ' An attacker just became admin.' : ''}</div>`
      : '<div class="verdict good"><b>Rejected.</b> The request gets 401.</div>');
  }
  const setTok = async (p) => { tok.value = await p; verify(); };
  $('j-sign').addEventListener('click', () => setTok(sign(basePayload())));
  $('j-admin').addEventListener('click', () => {
    const [h, p, s] = tok.value.trim().split('.');
    try {
      const payload = { ...JSON.parse(unb64u(p)), role: 'admin' };
      tok.value = `${h}.${b64uJson(payload)}.${s}`;
    } catch { /* leave it */ }
    verify();
  });
  $('j-none').addEventListener('click', () => setTok(sign({ ...basePayload(), role: 'admin' }, '', { alg: 'none', typ: 'JWT' })));
  $('j-exp').addEventListener('click', () => setTok(sign({ ...basePayload(), iat: now() - 3600, exp: now() - 45 * 60 })));
  $('j-guess').addEventListener('click', () => setTok(sign({ ...basePayload(), role: 'admin' }, 'password123')));
  $('j-pin').addEventListener('change', verify);
  tok.addEventListener('input', verify);
  setTok(sign(basePayload()));

  // ── Revocation ──
  const f = LSN.flow($('s-flow'), {
    h: 230,
    nodes: [['br', 'Ana\'s browser', 80, 115, 'client', 124], ['api', 'Orders API', 285, 115, 'api'], ['store', 'Redis', 480, 50, 'cache'], ['adm', 'Admin', 480, 185, 'user']],
  });
  const mode = LSN.seg($('s-mode'), () => reset());
  const verdict = $('s-verdict');
  let st = { in: false, banned: false };
  const say = (cls, html) => { verdict.hidden = false; verdict.className = `verdict ${cls}`; verdict.innerHTML = html; };
  function reset() {
    st = { in: false, banned: false };
    f.reset();
    verdict.hidden = true;
    $('s-deny-l').hidden = mode.get() !== 'jwt';
  }
  const login = LSN.scenario(async (s) => {
    reset();
    const jwt = mode.get() === 'jwt';
    await s.send(f, 'br', 'api', 'POST /login');
    if (jwt) {
      f.send('api', 'api', 'sign JWT', 'k');
      await s.wait(500);
      await s.send(f, 'api', 'br', 'JWT, exp 15 min', 'g');
      f.status('br', 'holds a JWT');
    } else {
      await s.send(f, 'api', 'store', 'SET sess:9f3…', 'k');
      f.status('store', 'sess:9f3… → user 42');
      await s.send(f, 'api', 'br', 'Set-Cookie: sid', 'g');
      f.status('br', 'holds sid cookie');
    }
    st.in = true;
  });
  const call = LSN.scenario(async (s) => {
    if (!st.in) { say('bad', 'Log in first.'); return; }
    const jwt = mode.get() === 'jwt';
    const deny = $('s-deny').checked;
    await s.send(f, 'br', 'api', jwt ? 'GET /orders + JWT' : 'GET /orders + sid');
    let ok;
    if (jwt) {
      await s.send(f, 'api', 'api', 'verify signature', 'k');
      if (deny) {
        await s.send(f, 'api', 'store', 'jti revoked?', 'k');
        await s.send(f, 'store', 'api', st.banned ? 'yes' : 'no', st.banned ? 'b' : 'g');
        ok = !st.banned;
      } else ok = true;
    } else {
      await s.send(f, 'api', 'store', 'GET sess:9f3…', 'k');
      await s.send(f, 'store', 'api', st.banned ? '(nil)' : 'user 42', st.banned ? 'b' : 'g');
      ok = !st.banned;
    }
    await s.send(f, 'api', 'br', ok ? '200 orders' : '401', ok ? 'g' : 'b');
    if (!st.banned) say('good', jwt ? `<b>200.</b> The API checked the signature${deny ? ' and the denylist' : ''}${deny ? '' : ' without any lookup: that is what makes JWTs fast and stateless'}.` : '<b>200.</b> One lookup in the session store per request.');
    else if (ok) say('bad', '<b>200: the banned user still gets in.</b> The JWT is validly signed and has 14 more minutes to live, and the API keeps no state to say otherwise. Short expiry plus refresh tokens, or a denylist, closes the gap.');
    else say('good', jwt ? '<b>401.</b> The denylist caught the revoked token id. Note the price: a lookup on every request, which is what sessions do anyway.' : '<b>401.</b> The session is gone, so access ended on the very next request.');
  });
  const ban = LSN.scenario(async (s) => {
    if (!st.in) { say('bad', 'Log in first.'); return; }
    const jwt = mode.get() === 'jwt';
    if (!jwt) {
      await s.send(f, 'adm', 'store', 'DEL sess:9f3…', 'b');
      f.status('store', 'session deleted');
    } else if ($('s-deny').checked) {
      await s.send(f, 'adm', 'store', 'deny jti 7c1…', 'b');
      f.status('store', 'denylist: 7c1…');
    } else {
      await s.send(f, 'adm', 'api', 'ban user 42', 'b');
      f.status('api', 'user 42 banned in DB');
    }
    st.banned = true;
    f.state('adm', 'on');
  });
  $('s-login').addEventListener('click', () => login());
  $('s-call').addEventListener('click', () => call());
  $('s-ban').addEventListener('click', () => ban());
  $('s-call2').addEventListener('click', () => call());
  reset();

  LSN.order($('o-order'), [
    'App makes a random code_verifier and sends its hash (code_challenge) with client_id, redirect_uri, scope and state',
    'User signs in at Google and approves the requested scopes',
    'Google redirects back to the redirect_uri with a short-lived code and the same state',
    'App checks state, then posts the code and the code_verifier to the token endpoint',
    'Google checks that the verifier hashes to the challenge, and returns an access token (and maybe a refresh token)',
    'App calls the API with Authorization: Bearer <access token>',
  ], 'The password only ever goes to Google, and the code is worthless to anyone without the verifier.');

  LSN.quiz($('quiz'), [
    { q: 'Who can read the payload of a signed JWT?', opts: ['Anyone who has the token: it is only base64url-encoded', 'Only the server with the secret', 'Only the user who logged in', 'Nobody: it is encrypted'], why: 'Signing proves it was not changed; it does not hide anything. Use JWE if the contents must be secret.' },
    { q: 'Why should a server pin the JWT algorithm instead of reading it from the token?', opts: ['Otherwise an attacker can send alg: none or switch algorithms and skip the real check', 'Pinned algorithms are faster', 'The header is encrypted', 'It makes tokens shorter'], why: 'The token is attacker-controlled input; it must not choose how it gets verified.' },
    { q: 'What is the main drawback of long-lived stateless JWTs?', opts: ['You cannot revoke them before they expire without adding state such as a denylist', 'They cannot hold a user id', 'They only work with cookies', 'They must be checked against the database'], why: 'Keep access tokens short-lived and use refresh tokens, or accept a lookup per request.' },
    { q: 'What does PKCE protect against?', opts: ['Someone who intercepts the authorization code using it to get tokens', 'Weak user passwords', 'Expired certificates', 'SQL injection'], why: 'Only the app knows the code_verifier, so a stolen code cannot be exchanged.' },
  ]);
}
