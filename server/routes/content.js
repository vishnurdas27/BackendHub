const express = require('express');
const router = express.Router();
const { getHub, getTopic } = require('../controllers/content.controller');

// Public: anyone can read the study material; only progress needs sign-in.
router.get('/hub', getHub);
router.get('/topics/:slug', getTopic);

module.exports = router;
