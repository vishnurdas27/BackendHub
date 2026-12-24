// Study content (sections, topics, notes, quizzes, flashcards, glossary). It
// is the same for everyone, so it lives in JSON files under content/, made
// from the original site by scripts/extract-content.js, and is read once into
// memory. Only people's own progress goes in the database.
const fs = require('fs');
const path = require('path');

const CONTENT_DIR = path.join(__dirname, '..', 'content');

let hub = null;
const topicCache = new Map();
const lessonCache = new Map();

function loadHub() {
  if (!hub) {
    hub = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'hub.json'), 'utf8'));
    hub.slugs = new Set(hub.topics.map((t) => t.slug));
    hub.lessonNames = new Set((hub.allLessons || hub.lessons).map((l) => l.href.replace('/lessons/', '')));
  }
  return hub;
}

function getHub() {
  const { slugs, lessonNames, ...rest } = loadHub();
  return rest;
}

function hasTopic(slug) {
  return loadHub().slugs.has(slug);
}

function getTopic(slug) {
  if (!hasTopic(slug)) return null;
  if (!topicCache.has(slug)) {
    const file = path.join(CONTENT_DIR, 'topics', `${slug}.json`);
    topicCache.set(slug, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return topicCache.get(slug);
}

// One interactive lesson's markup (its styles and script are in the client).
function getLesson(name) {
  if (!loadHub().lessonNames.has(name)) return null;
  if (!lessonCache.has(name)) {
    const file = path.join(CONTENT_DIR, 'lessons', `${name}.json`);
    lessonCache.set(name, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return lessonCache.get(name);
}

module.exports = { getHub, getTopic, hasTopic, getLesson };
