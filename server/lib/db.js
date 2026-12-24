const { Pool } = require('pg');
const { DATABASE_URL } = require('../config/env');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
const POOL_MAX = Number(process.env.PG_POOL_MAX) || 5;

// One shared pool for the whole process. Every service imports this same
// instance so we don't open a new connection pool per request.
const pool = new Pool({
  connectionString: DATABASE_URL,
  // Supabase's pooler presents a certificate Node does not know.
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: POOL_MAX,
  // Keep connections open between requests. Opening one to Supabase's pooler
  // takes several round trips (over 2 s from a far region), so closing idle
  // connections after pg's default 10 s made the next request slow. 0 keeps
  // them until the server stops; PG_IDLE_TIMEOUT_MS overrides it.
  idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS) || 0,
  keepAlive: true,
  connectionTimeoutMillis: 10000,
  query_timeout: 15000,
});

pool.on('error', (err) => console.error('Database pool error:', err.message));

// Runs fn(client) in a transaction as this user, so row-level security applies.
//
// The API connects as the database owner, which row-level security does not
// filter. For every request we open a transaction, switch to Supabase's
// "authenticated" role and set the user's id where auth.uid() reads it, the
// same way Supabase's own API does. Both settings end with the transaction.
async function withUser(userId, fn) {
  if (!UUID.test(userId)) throw new Error('withUser needs a user id (uuid)');
  const client = await pool.connect();
  try {
    // One round trip instead of three: start the transaction, switch role
    // (set_config('role', …, true) is SET LOCAL ROLE) and set the claims in a
    // single multi-statement query. That form can't take $1 parameters, so
    // the id goes in the text; it passed the uuid check above, so it holds
    // only hex digits and dashes.
    await client.query(
      `begin; select set_config('role', 'authenticated', true), set_config('request.jwt.claims', '{"sub":"${userId}","role":"authenticated"}', true)`,
    );
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Opens the pool's connections up front, so the first requests after the
// server starts don't each wait to connect. Also reports a bad DATABASE_URL
// at startup instead of on the first request.
async function warmUp() {
  await Promise.all(Array.from({ length: POOL_MAX }, () => pool.query('select 1')));
}

module.exports = { pool, withUser, warmUp };
