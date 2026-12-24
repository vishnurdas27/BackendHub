const interviewService = require('../services/interview.service');
const { clientToday } = require('../utils/dates');

const listAnswers = async (req, res, next) => {
  try {
    return res.json({ answers: await interviewService.listAnswers(req.user.id) });
  } catch (err) {
    next(err);
  }
};

const saveAnswer = async (req, res, next) => {
  try {
    const { answer, confident, today } = req.body;
    const saved = await interviewService.saveAnswer(req.user.id, req.params.questionId, { answer, confident }, clientToday(today));
    return res.json(saved);
  } catch (err) {
    next(err);
  }
};

module.exports = { listAnswers, saveAnswer };
