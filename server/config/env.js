const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const required = [
  'PORT',
  'CLIENT_URL',
  'DATABASE_URL',
  'SUPABASE_URL',
];

// Fail fast on boot rather than blowing up mid-request with a confusing error
// when something like SUPABASE_URL turns out to be undefined.
const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error(`\nMissing required environment variables:\n  ${missing.join('\n  ')}\n`);
  console.error('Copy .env.example to .env and fill in the values (see docs/SETUP.md).');
  process.exit(1);
}

module.exports = {
  PORT: process.env.PORT,
  // Comma-separated, so a deployed frontend and localhost can both be allowed.
  CLIENT_URLS: process.env.CLIENT_URL.split(',').map((url) => url.trim().replace(/\/$/, '')).filter(Boolean),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_URL: process.env.SUPABASE_URL.replace(/\/$/, ''),
  SUPABASE_JWT_SECRET: process.env.SUPABASE_JWT_SECRET || '',
  // Who may open the admin usage page: comma-separated emails of Google
  // accounts. Empty means nobody.
  ADMIN_EMAILS: (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
};
