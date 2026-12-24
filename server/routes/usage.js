const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { MAX_PING_SECONDS } = require('../services/usage.service');
const { ping } = require('../controllers/usage.controller');

// The browser's once-a-minute "still here", with the seconds spent using the
// site since the last one.
router.post(
  '/ping',
  auth,
  body('seconds')
    .optional()
    .custom((s) => Number.isInteger(s) && s >= 0 && s <= MAX_PING_SECONDS)
    .withMessage(`seconds must be a whole number from 0 to ${MAX_PING_SECONDS}`),
  optionalToday,
  validate,
  ping,
);

module.exports = router;
