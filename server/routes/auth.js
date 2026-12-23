const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { getMe } = require('../controllers/auth.controller');

// Sign-in itself happens in the browser with Supabase (Google). The API only
// checks the token and returns the person's profile.
router.get('/me', auth, getMe);

module.exports = router;
