const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { topicSlugParam } = require('./validators');
const { getNote, saveNote } = require('../controllers/notes.controller');

router.get('/:slug', auth, topicSlugParam, validate, getNote);

router.put(
  '/:slug',
  auth,
  topicSlugParam,
  body('body').isString().isLength({ max: 20000 }).withMessage('A note can be up to 20,000 characters'),
  validate,
  saveNote,
);

module.exports = router;
