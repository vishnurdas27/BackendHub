const profileService = require('../services/profile.service');
const { isAdmin } = require('../middleware/admin');

const getMe = async (req, res, next) => {
  try {
    const profile = await profileService.getMe(req.user);
    return res.json({ ...profile, isAdmin: isAdmin(req.user) });
  } catch (err) {
    next(err);
  }
};

module.exports = { getMe };
