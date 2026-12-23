const profileService = require('../services/profile.service');

const getMe = async (req, res, next) => {
  try {
    const profile = await profileService.getMe(req.user);
    return res.json(profile);
  } catch (err) {
    next(err);
  }
};

module.exports = { getMe };
