const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { importOldSite } = require('../controllers/import.controller');

// Brings progress over from the original Backend Hub site: state is what
// that site kept in the browser (localStorage 'hub-v2'). app.js gives this
// route a larger body limit, since lab code and notes can add up.
router.post(
  '/',
  auth,
  body('state').custom((s) => Boolean(s) && typeof s === 'object' && !Array.isArray(s) && (typeof s.p === 'object' || typeof s.n === 'object' || typeof s.l === 'object'))
    .withMessage('This is not progress saved by the old Backend Hub site'),
  optionalToday,
  validate,
  importOldSite,
);

module.exports = router;
