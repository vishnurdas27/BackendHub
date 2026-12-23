const { param, body } = require('express-validator');
const { hasTopic } = require('../services/content.service');

// Shared request checks, used by several route files.
const topicSlugParam = param('slug')
  .custom((slug) => hasTopic(slug))
  .withMessage('Unknown topic');

const topicSlugBody = body('slug')
  .isString()
  .custom((slug) => hasTopic(slug))
  .withMessage('Unknown topic');

const optionalToday = body('today').optional().isISO8601({ strict: true }).withMessage('today must be YYYY-MM-DD');

module.exports = { topicSlugParam, topicSlugBody, optionalToday };
