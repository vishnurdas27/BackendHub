const progressService = require('../services/progress.service');
const { clientToday } = require('../utils/dates');

const getProgress = async (req, res, next) => {
  try {
    const progress = await progressService.getProgress(req.user.id, clientToday(req.query.today));
    return res.json(progress);
  } catch (err) {
    next(err);
  }
};

const updateTopic = async (req, res, next) => {
  try {
    const { studied, inDeck, quizScore, quizTotal, today } = req.body;
    const topic = await progressService.updateTopic(
      req.user.id,
      req.params.slug,
      { studied, inDeck, quizScore, quizTotal },
      clientToday(today),
    );
    return res.json(topic);
  } catch (err) {
    next(err);
  }
};

const setLastTopic = async (req, res, next) => {
  try {
    const result = await progressService.setLastTopic(req.user.id, req.body.slug);
    return res.json(result);
  } catch (err) {
    next(err);
  }
};

module.exports = { getProgress, updateTopic, setLastTopic };
