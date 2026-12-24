const express = require('express');
const router = express.Router();
const {
  getHub, getTopic, getLesson, getCards, getInterview, listTests, getTest, getProjects, listLibrary, getLibraryItem,
  getLabHome, getLabPage,
} = require('../controllers/content.controller');

// Public: anyone can read the study material; only progress needs sign-in.
router.get('/hub', getHub);
router.get('/topics/:slug', getTopic);
router.get('/cards/:slug', getCards);
router.get('/interview', getInterview);
router.get('/tests', listTests);
router.get('/tests/:id', getTest);
router.get('/projects', getProjects);
router.get('/code', listLibrary('code'));
router.get('/code/:id', getLibraryItem('code'));
router.get('/labs', listLibrary('labs'));
router.get('/labs/:id', getLibraryItem('labs'));
router.get('/lessons/:name', getLesson);
router.get('/lab', getLabHome);
router.get('/lab/:id', getLabPage);

module.exports = router;
