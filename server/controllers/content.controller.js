const contentService = require('../services/content.service');

// Content changes only when the site is redeployed, so browsers may keep it
// for a few minutes and then revalidate with the ETag Express adds.
const CACHE = 'public, max-age=300';

const getHub = (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json(contentService.getHub());
  } catch (err) {
    next(err);
  }
};

const getTopic = (req, res, next) => {
  try {
    const topic = contentService.getTopic(req.params.slug);
    if (!topic) return res.status(404).json({ error: 'Topic not found' });
    res.set('Cache-Control', CACHE);
    return res.json(topic);
  } catch (err) {
    next(err);
  }
};

const getLesson = (req, res, next) => {
  try {
    const lesson = contentService.getLesson(req.params.name);
    if (!lesson) return res.status(404).json({ error: 'Lesson not found' });
    res.set('Cache-Control', CACHE);
    return res.json(lesson);
  } catch (err) {
    next(err);
  }
};

// One topic's flashcards alone, for practising them on the review page.
const getCards = (req, res, next) => {
  try {
    const cards = contentService.getCards(req.params.slug);
    if (!cards) return res.status(404).json({ error: 'Topic not found' });
    res.set('Cache-Control', CACHE);
    return res.json({ slug: req.params.slug, cards });
  } catch (err) {
    next(err);
  }
};

// Every interview question with its model answer, for the interview page.
const getInterview = (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json({ questions: contentService.getInterview() });
  } catch (err) {
    next(err);
  }
};

const listTests = (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json({ tests: contentService.listTests() });
  } catch (err) {
    next(err);
  }
};

const getTest = (req, res, next) => {
  try {
    const test = contentService.getTest(req.params.id);
    if (!test) return res.status(404).json({ error: 'Test not found' });
    res.set('Cache-Control', CACHE);
    return res.json(test);
  } catch (err) {
    next(err);
  }
};

const getProjects = (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json({ projects: contentService.getProjects() });
  } catch (err) {
    next(err);
  }
};

// /code and /labs: the list, and one item's body.
const listLibrary = (name) => (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json(contentService.listLibrary(name));
  } catch (err) {
    next(err);
  }
};

const getLibraryItem = (name) => (req, res, next) => {
  try {
    const item = contentService.getLibraryItem(name, req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.set('Cache-Control', CACHE);
    return res.json(item);
  } catch (err) {
    next(err);
  }
};

const getLabHome = (req, res, next) => {
  try {
    res.set('Cache-Control', CACHE);
    return res.json(contentService.getLabHome());
  } catch (err) {
    next(err);
  }
};

const getLabPage = (req, res, next) => {
  try {
    const page = contentService.getLabPage(req.params.id);
    if (!page) return res.status(404).json({ error: 'Exercise not found' });
    res.set('Cache-Control', CACHE);
    return res.json(page);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getHub, getTopic, getLesson, getCards, getInterview, listTests, getTest, getProjects, listLibrary, getLibraryItem,
  getLabHome, getLabPage,
};
