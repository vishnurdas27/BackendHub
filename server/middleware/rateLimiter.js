const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const API_MAX = parseInt(process.env.API_RATE_LIMIT_MAX, 10) || 1000;

// Escape hatch: set RATE_LIMIT_DISABLED=true in .env to bypass rate limiting
// (e.g. while diagnosing a proxy/IP issue). Leave unset in normal operation.
const RATE_LIMIT_DISABLED = process.env.RATE_LIMIT_DISABLED === 'true';

function ipKey(req) {
  let ip = req.ip || '127.0.0.1';
  if (ip.startsWith('[')) {
    // Bracketed IPv6 with port: "[::1]:50539"
    ip = ip.slice(1, ip.indexOf(']'));
  } else if ((ip.match(/:/g) || []).length === 1) {
    // IPv4 with port: "10.87.6.92:50539"
    ip = ip.split(':')[0];
  }
  return ipKeyGenerator(ip);
}

const apiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: API_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKey,
  skip: () => RATE_LIMIT_DISABLED,
  message: { error: 'Too many requests, please try again later' },
});

module.exports = { apiLimiter };
