const express = require('express');
const { param, body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { labExercise } = require('../services/content.service');
const { getLab, saveResult, putSave, deleteSave } = require('../controllers/lab.controller');

// What a lab save may hold, by key (see migration 006): an exercise's code is
// text, a sandbox project is an object, 'cur' names a project.
const MAX_SAVE = 100000;
function saveKeyOk(key) {
  const m = /^(?:ex:([a-z0-9-]{1,40})(?:~bak)?|proj:[a-z0-9]{1,40}|cur)$/.exec(String(key));
  return Boolean(m && (!m[1] || labExercise(m[1])));
}
function saveValueOk(value, { req }) {
  const key = req.params.key;
  const isProject = key.startsWith('proj:');
  if (isProject ? !(value && typeof value === 'object' && !Array.isArray(value)) : typeof value !== 'string') {
    throw new Error(isProject ? 'value must be an object' : 'value must be text');
  }
  if (JSON.stringify(value).length > MAX_SAVE) throw new Error(`value must be under ${MAX_SAVE} characters`);
  return true;
}

// Each person's own lab results and saved code. The exercises are public
// (/api/content/lab).
router.get('/', auth, getLab);

router.post(
  '/results/:id',
  auth,
  param('id').custom((id) => Boolean(labExercise(id))).withMessage('Unknown exercise'),
  body('passing').custom((n) => Number.isInteger(n) && n >= 0).withMessage('passing must be a whole number, 0 or more'),
  optionalToday,
  validate,
  saveResult,
);

router.put(
  '/saves/:key',
  auth,
  param('key').custom(saveKeyOk).withMessage('Unknown save key'),
  body('value').custom(saveValueOk),
  validate,
  putSave,
);

router.delete(
  '/saves/:key',
  auth,
  param('key').custom(saveKeyOk).withMessage('Unknown save key'),
  validate,
  deleteSave,
);

module.exports = router;
