const { validationResult } = require('express-validator');

// Runs after express-validator chains: answers 400 with the first problem.
const validate = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const first = result.array({ onlyFirstError: true })[0];
  return res.status(400).json({ error: first.msg, field: first.path });
};

module.exports = validate;
