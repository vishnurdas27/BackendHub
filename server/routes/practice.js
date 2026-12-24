const express = require('express');
const { param, body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { getTest, hasProjectStep } = require('../services/content.service');
const { getPractice, saveTestResult, setStep } = require('../controllers/practice.controller');

// Section tests and practice projects: each person's own scores and ticked
// steps. The tests and projects are public (/api/content/tests, /projects).
router.get('/', auth, getPractice);

router.post(
  '/tests/:id',
  auth,
  param('id').custom((id) => Boolean(getTest(id))).withMessage('Unknown test'),
  body('score').custom((n) => Number.isInteger(n) && n >= 0).withMessage('score must be a whole number, 0 or more'),
  optionalToday,
  validate,
  saveTestResult,
);

router.put(
  '/steps/:stepId',
  auth,
  param('stepId').custom((id) => hasProjectStep(id)).withMessage('Unknown project step'),
  body('done').isBoolean({ strict: true }).withMessage('done must be true or false'),
  optionalToday,
  validate,
  setStep,
);

module.exports = router;
