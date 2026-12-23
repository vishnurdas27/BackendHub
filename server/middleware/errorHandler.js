const { NODE_ENV } = require('../config/env');

// Catch-all error handler. Always log the full error server-side, but only
// leak the message + stack to the client in development - in production the
// caller just gets a generic 500 so we don't expose internals.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || err.status || 500;

  // Bad JSON bodies and similar client mistakes are not worth a stack trace.
  if (statusCode < 500) {
    return res.status(statusCode).json({ error: err.expose ? err.message : 'Bad request' });
  }

  console.error(err);

  if (NODE_ENV === 'development') {
    return res.status(statusCode).json({
      error: err.message,
      stack: err.stack,
    });
  }

  return res.status(statusCode).json({
    error: 'Internal server error',
  });
};

module.exports = errorHandler;
