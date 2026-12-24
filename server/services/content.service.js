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

// Every flashcard, read once from the topic files: id -> { id, slug, front,
// back }, in hub order (section, then topic, then the topic's own order), so
// new cards come up in reading order.
let cardIndex = null;
function cardsById() {
  if (!cardIndex) {
    cardIndex = new Map();
    for (const { slug } of loadHub().topics) {
      for (const { id, front, back } of getTopic(slug).cards) cardIndex.set(id, { id, slug, front, back });
    }
  }
  return cardIndex;
}

function getCard(id) {
  return cardsById().get(id) || null;
}

function getCards(slug) {
  return hasTopic(slug) ? getTopic(slug).cards : null;
}

// Every interview question, read once, in hub order: { id, slug, section,
// level, question, model }. Also by id, to check the ids the API is sent.
let interview = null;
function loadInterview() {
  if (!interview) {
    const list = [];
    for (const { slug, section } of loadHub().topics) {
      for (const { id, level, question, model } of getTopic(slug).interview) {
        list.push({ id, slug, section, level, question, model });
      }
    }
    interview = { list, byId: new Map(list.map((q) => [q.id, q])) };
  }
  return interview;
}

const getInterview = () => loadInterview().list;
const hasQuestion = (id) => loadInterview().byId.has(id);

// Section tests and practice projects: small, read once.
let tests = null;
let projects = null;
function loadTests() {
  if (!tests) tests = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'tests.json'), 'utf8'));
  return tests;
}
function loadProjects() {
  if (!projects) projects = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'projects.json'), 'utf8'));
  return projects;
}

// The list, without the questions.
const listTests = () => loadTests().map(({ questions, ...t }) => ({ ...t, questionCount: questions.length }));
const getTest = (id) => loadTests().find((t) => t.id === id) || null;
const getProjects = () => loadProjects();
// 'rest:3' is step 4 of the REST project.
function hasProjectStep(stepId) {
  const m = /^([a-z0-9-]{1,40}):(\d{1,3})$/.exec(String(stepId));
  const project = m && loadProjects().find((p) => p.key === m[1]);
  return Boolean(project && Number(m[2]) < project.steps.length);
}

// Code examples and hands-on labs: a list to browse, and each item's body
// (notes and highlighted code, large) fetched when it's opened.
const LIBRARIES = new Set(['code', 'labs']);
const libraries = new Map();
function loadLibrary(name) {
  if (!LIBRARIES.has(name)) return null;
  if (!libraries.has(name)) {
    const data = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, `${name}.json`), 'utf8'));
    libraries.set(name, { ...data, byId: new Map(data.items.map((i) => [i.id, i])) });
  }
  return libraries.get(name);
}
function listLibrary(name) {
  const lib = loadLibrary(name);
  if (!lib) return null;
  return { description: lib.description, intro: lib.intro, items: lib.items.map(({ html, ...item }) => item) };
}
function getLibraryItem(name, id) {
  const item = loadLibrary(name)?.byId.get(id);
  return item ? { id: item.id, html: item.html } : null;
}

// The API Lab: its home page, and each exercise's workspace (markup, and the
// brief, starter code and tests the lab reads from it). 'sandbox' is the free
// workspace. The engine that runs it all is in the client (src/lab/).
let labHome = null;
const labPages = new Map();
function getLabHome() {
  if (!labHome) labHome = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'lab', 'home.json'), 'utf8'));
  return labHome;
}
// id -> { id, title, tests }
let labIndex = null;
function labExercise(id) {
  if (!labIndex) labIndex = new Map(getLabHome().index.map((x) => [x.id, { id: x.id, title: x.t, tests: x.n }]));
  return labIndex.get(id) || null;
}
function getLabPage(id) {
  if (id !== 'sandbox' && !labExercise(id)) return null;
  if (!labPages.has(id)) labPages.set(id, JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'lab', `${id}.json`), 'utf8')));
  return labPages.get(id);
}

module.exports = {
  getHub, getTopic, hasTopic, getLesson, cardsById, getCard, getCards, getInterview, hasQuestion,
  listTests, getTest, getProjects, hasProjectStep, listLibrary, getLibraryItem,
  getLabHome, getLabPage, labExercise,
};
