const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const { getUsage } = require('../controllers/usage.controller');

// For the site's admins only (ADMIN_EMAILS): everyone's usage.
router.get('/usage', auth, requireAdmin, getUsage);

module.exports = router;
