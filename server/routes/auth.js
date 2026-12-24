const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { getMe, deleteMe } = require('../controllers/auth.controller');

// Sign-in itself happens in the browser with Supabase (Google). The API only
// checks the token and returns the person's profile.
router.get('/me', auth, getMe);
// Deletes the account and everything saved to it (the privacy page's button).
router.delete('/me', auth, deleteMe);

module.exports = router;
