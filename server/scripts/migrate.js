// npm run db:migrate: applies any new db/migrations/*.sql to DATABASE_URL.
const { pool } = require('../lib/db');
const { migrate } = require('../lib/migrate');

(async () => {
  const client = await pool.connect();
  try {
    const { applied, alreadyApplied } = await migrate(client, { log: (line) => console.log(line) });
    console.log(applied.length
      ? `Applied ${applied.length} migration(s): ${applied.join(', ')}`
      : `Database is up to date (${alreadyApplied.length} migration(s) already applied).`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
