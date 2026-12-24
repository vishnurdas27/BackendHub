const env = require('./config/env');

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const compression = require('compression');

const { pool } = require('./lib/db');
const { supabaseVerifier } = require('./lib/supabaseAuth');
const { apiLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const contentRoutes = require('./routes/content');
const progressRoutes = require('./routes/progress');
const notesRoutes = require('./routes/notes');
const reviewRoutes = require('./routes/review');

// Builds the Express app without starting it, so tests can run it on any port
// and swap in their own token checker.
function createApp({ verifyToken } = {}) {
  const app = express();

  app.locals.verifyToken = verifyToken || supabaseVerifier(env.SUPABASE_URL, { jwtSecret: env.SUPABASE_JWT_SECRET });

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cors({
    origin: env.CLIENT_URLS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiLimiter);

  // Lightweight readiness probe - also pings Postgres so a green health check
  // actually means the DB is reachable, not just that Node is up.
  app.get('/api/health', async (req, res) => {
    try {
      await pool.query('select now()');
      return res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
    } catch (err) {
      return res.status(503).json({ status: 'error', db: 'disconnected', error: err.message });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/content', contentRoutes);
  app.use('/api/progress', progressRoutes);
  app.use('/api/notes', notesRoutes);
  app.use('/api/review', reviewRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Error handler is mounted last so it catches anything the routes throw.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
