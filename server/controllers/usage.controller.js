const usageService = require('../services/usage.service');
const { clientToday } = require('../utils/dates');

const ping = async (req, res, next) => {
  try {
    return res.json(await usageService.ping(req.user.id, req.body.seconds ?? 0, clientToday(req.body.today)));
  } catch (err) {
    next(err);
  }
};

const getUsage = async (req, res, next) => {
  try {
    return res.json(await usageService.getUsage(clientToday(req.query.today)));
  } catch (err) {
    next(err);
  }
};

module.exports = { ping, getUsage };
