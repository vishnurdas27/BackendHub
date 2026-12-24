const reviewService = require('../services/review.service');
const { clientToday } = require('../utils/dates');

const getSession = async (req, res, next) => {
  try {
    const session = await reviewService.getSession(req.user.id, clientToday(req.query.today));
    return res.json(session);
  } catch (err) {
    next(err);
  }
};

const gradeCard = async (req, res, next) => {
  try {
    const result = await reviewService.gradeCard(req.user.id, req.params.cardId, req.body.grade, clientToday(req.body.today));
    return res.json(result);
  } catch (err) {
    next(err);
  }
};

const getStats = async (req, res, next) => {
  try {
    return res.json(await reviewService.getStats(req.user.id));
  } catch (err) {
    next(err);
  }
};

module.exports = { getSession, gradeCard, getStats };
