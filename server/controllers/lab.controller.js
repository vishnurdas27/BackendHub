const labService = require('../services/lab.service');
const { labExercise } = require('../services/content.service');
const { clientToday } = require('../utils/dates');

const getLab = async (req, res, next) => {
  try {
    return res.json(await labService.getLab(req.user.id));
  } catch (err) {
    next(err);
  }
};

const saveResult = async (req, res, next) => {
  try {
    const { tests } = labExercise(req.params.id);
    if (req.body.passing > tests) return res.status(400).json({ error: `passing must be between 0 and ${tests}` });
    return res.json(await labService.saveResult(req.user.id, req.params.id, req.body.passing, tests, clientToday(req.body.today)));
  } catch (err) {
    next(err);
  }
};

const putSave = async (req, res, next) => {
  try {
    return res.json(await labService.putSave(req.user.id, req.params.key, req.body.value));
  } catch (err) {
    next(err);
  }
};

const deleteSave = async (req, res, next) => {
  try {
    return res.json(await labService.deleteSave(req.user.id, req.params.key));
  } catch (err) {
    next(err);
  }
};

module.exports = { getLab, saveResult, putSave, deleteSave };
