// Applies db/migrations/NNN_name.sql in order, each in its own transaction,
// and records it in backendhub_admin.schema_migrations with a checksum, so a
// migration that was edited after it ran is caught instead of silently skipped.
const { createHash } = require('crypto');
const { readdir, readFile } = require('fs/promises');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');

async function readMigrations(dir = MIGRATIONS_DIR) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const seen = new Set();
  const migrations = [];
  for (const file of files) {
    const match = /^(\d{3})_[a-z0-9_]+\.sql$/.exec(file);
    if (!match) throw new Error(`Migration file names look like 001_core.sql: ${file}`);
    if (seen.has(match[1])) throw new Error(`Two migrations are numbered ${match[1]}`);
    seen.add(match[1]);
    // Git on Windows may turn LF into CRLF; the checksum should not care.
    const sql = (await readFile(path.join(dir, file), 'utf8')).replace(/\r\n/g, '\n');
    migrations.push({ version: file.slice(0, -4), sql, checksum: createHash('sha256').update(sql).digest('hex') });
  }
  return migrations;
}

// client: anything with query(text, params) that returns { rows }, e.g. a pg Client.
async function migrate(client, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  await client.query(`
    create schema if not exists backendhub_admin;
    revoke all on schema backendhub_admin from public;
    create table if not exists backendhub_admin.schema_migrations (
      version    text primary key,
      checksum   text not null,
      applied_at timestamptz not null default now()
    );
  `);
  const { rows } = await client.query('select version, checksum from backendhub_admin.schema_migrations');
  const done = new Map(rows.map((r) => [r.version, r.checksum]));
  const result = { applied: [], alreadyApplied: [] };

  for (const m of await readMigrations(dir)) {
    const previous = done.get(m.version);
    if (previous !== undefined) {
      if (previous !== m.checksum) {
        throw new Error(`${m.version}.sql changed after it was applied. Put the change in a new migration instead.`);
      }
      result.alreadyApplied.push(m.version);
      continue;
    }
    log(`Applying ${m.version}…`);
    await client.query('begin');
    try {
      await client.query(m.sql);
      await client.query('insert into backendhub_admin.schema_migrations (version, checksum) values ($1, $2)', [m.version, m.checksum]);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw new Error(`${m.version}.sql failed, nothing from it was kept: ${err.message}`, { cause: err });
    }
    result.applied.push(m.version);
  }
  return result;
}

module.exports = { migrate, readMigrations, MIGRATIONS_DIR };
