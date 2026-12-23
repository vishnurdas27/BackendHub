const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { topicSlugParam, topicSlugBody, optionalToday } = require('./validators');
const { getProgress, updateTopic, setLastTopic } = require('../controllers/progress.controller');

router.get('/', auth, getProgress);

router.put(
  '/topics/:slug',
  auth,
  topicSlugParam,
  body('studied').optional().isBoolean({ strict: true }).withMessage('studied must be true or false'),
  body('inDeck').optional().isBoolean({ strict: true }).withMessage('inDeck must be true or false'),
  body('quizTotal').optional().isInt({ min: 1, max: 100 }).withMessage('quizTotal must be 1 to 100'),
  body('quizScore')
    .optional()
    .isInt({ min: 0, max: 100 })
    .custom((score, { req }) => req.body.quizTotal !== undefined && score <= req.body.quizTotal)
    .withMessage('quizScore needs a quizTotal and cannot be more than it'),
  optionalToday,
  validate,
  updateTopic,
);

router.put('/last', auth, topicSlugBody, validate, setLastTopic);

module.exports = router;
