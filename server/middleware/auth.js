// Gatekeeper for protected routes. Reads the Supabase access token from the
// Authorization header ("Bearer <token>"), checks it and hangs the user on
// req.user. The checker lives on app.locals.verifyToken (set in app.js) so
// tests can swap in their own keys.
async function readUser(req) {
  const match = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (!match) return null;
  return req.app.locals.verifyToken(match[1]);
}

const auth = async (req, res, next) => {
  try {
    const user = await readUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in first' });
    req.user = user;
    next();
  } catch {
    // Expired/forged/malformed token all land here - keep the message vague
    // on purpose so we don't hint to an attacker which part failed.
    return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
  }
};

module.exports = auth;
