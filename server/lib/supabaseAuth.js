// Checks a Supabase access token. Supabase signs tokens with a key pair (ES256)
// and publishes the public half, so the API needs no secret: it fetches the
// public keys once and caches them. Older projects sign with a shared secret
// (HS256); that works too when SUPABASE_JWT_SECRET is set.
const { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } = require('jose');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// keys: for tests; by default the project's published keys.
function supabaseVerifier(supabaseUrl, { keys, jwtSecret } = {}) {
  const issuer = `${supabaseUrl.replace(/\/$/, '')}/auth/v1`;
  const jwks = keys || createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  const secret = jwtSecret ? new TextEncoder().encode(jwtSecret) : null;

  return async function verifyToken(token) {
    const { alg } = decodeProtectedHeader(token);
    const shared = alg === 'HS256';
    if (shared && !secret) throw new Error('HS256 token but no SUPABASE_JWT_SECRET is set');

    // audience "authenticated" leaves out anon tokens and other roles.
    const { payload } = await jwtVerify(token, shared ? secret : jwks, {
      issuer,
      audience: 'authenticated',
      algorithms: shared ? ['HS256'] : ['ES256', 'RS256'],
    });
    if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) throw new Error('token has no user id');

    const meta = payload.user_metadata || {};
    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      name: meta.full_name || meta.name || null,
      avatarUrl: meta.avatar_url || meta.picture || null,
      // How they signed in ("google"); the admin check relies on Google
      // having verified the email.
      provider: typeof payload.app_metadata?.provider === 'string' ? payload.app_metadata.provider : null,
    };
  };
}

module.exports = { supabaseVerifier };
