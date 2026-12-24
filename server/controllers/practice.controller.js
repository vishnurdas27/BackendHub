const practiceService = require('../services/practice.service');
const { getTest } = require('../services/content.service');
const { clientToday } = require('../utils/dates');

const getPractice = async (req, res, next) => {
  try {
    return res.json(await practiceService.getPractice(req.user.id));
  } catch (err) {
    next(err);
  }
};

const saveTestResult = async (req, res, next) => {
  try {
    const total = getTest(req.params.id).questions.length;
    if (req.body.score > total) return res.status(400).json({ error: `score must be between 0 and ${total}` });
    const result = await practiceService.saveTestResult(req.user.id, req.params.id, req.body.score, total, clientToday(req.body.today));
    return res.json(result);
  } catch (err) {
    next(err);
  }
};

const setStep = async (req, res, next) => {
  try {
    return res.json(await practiceService.setStep(req.user.id, req.params.stepId, req.body.done, clientToday(req.body.today)));
  } catch (err) {
    next(err);
  }
};

module.exports = { getPractice, saveTestResult, setStep };
