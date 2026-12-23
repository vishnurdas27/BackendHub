const { Pool } = require('pg');
const { DATABASE_URL } = require('../config/env');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);

// One shared pool for the whole process. Every service imports this same
// instance so we don't open a new connection pool per request.
const pool = new Pool({
  connectionString: DATABASE_URL,
  // Supabase's pooler presents a certificate Node does not know.
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX) || 5,
  connectionTimeoutMillis: 5000,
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
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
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

module.exports = { pool, withUser };
