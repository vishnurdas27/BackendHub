const env = require('./config/env');
const { createApp } = require('./app');
const { pool } = require('./lib/db');

const app = createApp();
const PORT = env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT} [${env.NODE_ENV}]`);
});

// Close the DB pool cleanly on Ctrl-C / container stop so we don't leave
// dangling Postgres connections behind on restart.
const shutdown = async () => {
  console.log('\nShutting down, closing database connections...');
  server.close();
  await pool.end();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
