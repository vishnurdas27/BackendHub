const importService = require('../services/import.service');
const { clientToday } = require('../utils/dates');

const importOldSite = async (req, res, next) => {
  try {
    return res.json({ imported: await importService.importOldSite(req.user.id, req.body.state, clientToday(req.body.today)) });
  } catch (err) {
    next(err);
  }
};

module.exports = { importOldSite };
