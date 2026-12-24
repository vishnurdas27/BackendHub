const express = require('express');
const { param, body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { hasQuestion } = require('../services/content.service');
const { listAnswers, saveAnswer } = require('../controllers/interview.controller');

const MAX_ANSWER = 6000;

// Interview practice: each person's own answers and "I can answer this"
// marks. The questions are public (/api/content/interview).
router.get('/', auth, listAnswers);

router.put(
  '/:questionId',
  auth,
  param('questionId').custom((id) => hasQuestion(id)).withMessage('Unknown question'),
  body('answer').optional().isString().withMessage('answer must be text')
    .isLength({ max: MAX_ANSWER }).withMessage(`Keep answers under ${MAX_ANSWER} characters`),
  body('confident').optional().isBoolean({ strict: true }).withMessage('confident must be true or false'),
  body().custom((b) => b.answer !== undefined || b.confident !== undefined).withMessage('Send an answer, confident, or both'),
  optionalToday,
  validate,
  saveAnswer,
);

module.exports = router;
