// Starts everything the API needs, on this PC, for tests:
// - Postgres: PGlite (Postgres compiled to WebAssembly) behind a socket
//   server, so the API's normal pg pool connects to it like to Supabase.
// - Supabase auth: a key pair made here; tests sign their own tokens and the
//   API checks them against the public half, as it does with Supabase's keys.
const fs = require('fs');
const path = require('path');
const net = require('net');

const SUPABASE_URL = 'https://test-project.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function startTestServer() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const jose = await import('jose');

  const db = await PGlite.create();
  await db.exec(fs.readFileSync(path.join(__dirname, 'supabase-stub.sql'), 'utf8'));

  const dbPort = await freePort();
  const socketServer = new PGLiteSocketServer({ db, port: dbPort, host: '127.0.0.1' });
  await socketServer.start();

  // config/env.js reads these when first required, so set them before.
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: '0',
    CLIENT_URL: 'http://localhost:5173',
    DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres`,
    SUPABASE_URL,
    PG_POOL_MAX: '1',
    RATE_LIMIT_DISABLED: 'true',
  });

  const { pool, withUser } = require('../lib/db');
  const { migrate } = require('../lib/migrate');
  const { supabaseVerifier } = require('../lib/supabaseAuth');
  const { createApp } = require('../app');

  const client = await pool.connect();
  const migrated = await migrate(client);
  client.release();

  const { publicKey, privateKey } = await jose.generateKeyPair('ES256');
  const jwk = { ...(await jose.exportJWK(publicKey)), kid: 'test-key', alg: 'ES256' };
  const keys = jose.createLocalJWKSet({ keys: [jwk] });

  const app = createApp({ verifyToken: supabaseVerifier(SUPABASE_URL, { keys }) });
  const http = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${http.address().port}/api`;

  // A token like the ones Supabase issues after Google sign-in.
  async function tokenFor(userId, { email = 'learner@example.com', key = privateKey, audience = 'authenticated', expiresIn = '1h', meta = {}, provider = 'google' } = {}) {
    return new jose.SignJWT({ email, role: audience, user_metadata: meta, app_metadata: { provider, providers: [provider] } })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(key);
  }

  // Adds an account the way Supabase does when someone first signs in.
  async function createUser(id, { email, name } = {}) {
    await pool.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
      id, email || null, JSON.stringify(name ? { full_name: name, avatar_url: 'https://example.com/a.png' } : {}),
    ]);
  }

  async function request(method, urlPath, { token, body } = {}) {
    const res = await fetch(baseUrl + urlPath, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  async function close() {
    await new Promise((resolve) => http.close(resolve));
    await pool.end();
    await socketServer.stop();
    await db.close();
  }

  return { baseUrl, request, tokenFor, createUser, withUser, pool, migrated, otherKey: (await jose.generateKeyPair('ES256')).privateKey, close };
}

module.exports = { startTestServer };
