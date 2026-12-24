const express = require('express');
const { param, body } = require('express-validator');
const router = express.Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { optionalToday } = require('./validators');
const { getCard } = require('../services/content.service');
const { getSession, gradeCard, getStats } = require('../controllers/review.controller');

// Flashcard review (spaced repetition). The cards themselves are public
// (/api/content/cards/:slug); the schedule is each person's own.
router.get('/', auth, getSession);

// For the dashboard: answers given and the cards missed most.
router.get('/stats', auth, getStats);

router.post(
  '/cards/:cardId',
  auth,
  param('cardId').custom((id) => Boolean(getCard(id))).withMessage('Unknown card'),
  body('grade')
    .custom((grade) => Number.isInteger(grade) && grade >= 0 && grade <= 3)
    .withMessage('grade must be 0 (again), 1 (hard), 2 (good) or 3 (easy)'),
  optionalToday,
  validate,
  gradeCard,
);

module.exports = router;
