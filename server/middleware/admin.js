const { ADMIN_EMAILS } = require('../config/env');

// The site's admins: people signed in with a Google account whose email is
// in ADMIN_EMAILS (server/.env). Google has verified those emails, which an
// email-and-password sign-up would not have.
function isAdmin(user) {
  return Boolean(user?.email) && user.provider === 'google' && ADMIN_EMAILS.includes(user.email.toLowerCase());
}

// After auth: lets only admins through.
const requireAdmin = (req, res, next) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Only the site admin can see this page' });
  next();
};

module.exports = { isAdmin, requireAdmin };
