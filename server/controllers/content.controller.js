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

module.exports = { getHub, getTopic, getLesson, getCards };
