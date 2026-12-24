// Builds the topic lessons: one interactive lesson for every topic that the
// original site had no lesson for. Run after extract-content.js (which calls
// it at the end), or alone with `npm run lessons:build`.
//
// Source: lessons-src/<topic-slug>.html. The file starts with a comment of
// "key: value" lines (title, topic, desc, blurb), then <section id title>
// blocks. Each becomes a numbered section; a "Check yourself" section with an
// empty #quiz is added at the end (the lesson's script fills it).
//
// Writes content/lessons/<name>.json (the same shape as the original labs),
// adds hub.allLessons (every lesson, in topic order), and points each topic's
// "Interactive lesson available" banner at its lesson.
const fs = require('fs');
const path = require('path');
const { parse } = require('node-html-parser');

const SRC = path.join(__dirname, '..', 'lessons-src');
const OUT = path.join(__dirname, '..', 'content');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
const pad = (n) => String(n).padStart(2, '0');
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function readSource(file) {
  const raw = fs.readFileSync(path.join(SRC, file), 'utf8');
  const m = /^\s*<!--([\s\S]*?)-->/.exec(raw);
  if (!m) throw new Error(`${file}: missing the metadata comment at the top`);
  const meta = {};
  m[1].split('\n').forEach((line) => {
    const kv = /^\s*([a-z]+):\s*(.*?)\s*$/.exec(line);
    if (kv) meta[kv[1]] = kv[2];
  });
  ['title', 'topic', 'desc', 'blurb'].forEach((k) => {
    if (!meta[k]) throw new Error(`${file}: metadata is missing "${k}"`);
  });
  return { name: file.replace(/\.html$/, ''), meta, body: raw.slice(m[0].length) };
}

function buildLessons() {
  if (!fs.existsSync(SRC)) return { built: 0, total: 0 };
  const hub = readJson(path.join(OUT, 'hub.json'));
  const topicIndex = new Map(hub.topics.map((t, i) => [t.slug, i]));
  const topicsBySlug = new Map(hub.topics.map((t) => [t.slug, t]));
  const sections = new Map(hub.sections.map((s) => [s.id, s]));

  // The original site's lessons, as extracted.
  const all = hub.lessons.map((card) => {
    const name = card.href.replace('/lessons/', '');
    const lesson = readJson(path.join(OUT, 'lessons', `${name}.json`));
    return { name, href: card.href, title: card.title, topic: lesson.topic, section: lesson.section, text: card.text, original: true };
  });

  const sources = fs.readdirSync(SRC).filter((f) => f.endsWith('.html')).sort().map(readSource);
  sources.forEach(({ name, meta }) => {
    const topic = topicsBySlug.get(meta.topic);
    if (!topic) throw new Error(`${name}.html: unknown topic "${meta.topic}"`);
    if (all.some((l) => l.name === name)) throw new Error(`${name}.html: a lesson with this name already exists`);
    all.push({ name, href: `/lessons/${name}`, title: meta.title, topic: meta.topic, section: topic.section, text: meta.blurb, original: false });
  });
  all.sort((a, b) => topicIndex.get(a.topic) - topicIndex.get(b.topic) || a.name.localeCompare(b.name));

  sources.forEach(({ name, meta, body }) => {
    const topic = topicsBySlug.get(meta.topic);
    const section = sections.get(topic.section);
    const root = parse(`<div>${body}</div>`);
    const secs = root.querySelectorAll('section');
    if (!secs.length) throw new Error(`${name}.html: no <section> blocks`);
    const toc = [];
    const parts = secs.map((sec, i) => {
      const id = sec.getAttribute('id');
      const title = sec.getAttribute('title');
      if (!id || !title) throw new Error(`${name}.html: every section needs an id and a title`);
      toc.push({ id, n: pad(i + 1), title });
      return `<section class="ls-sec" id="${id}">\n<div class="ls-h"><span class="n">${pad(i + 1)}</span><h2>${escapeHtml(title)}</h2></div>\n${sec.innerHTML.trim()}\n</section>`;
    });
    toc.push({ id: 'quiz', n: pad(secs.length + 1), title: 'Check yourself' });
    parts.push(`<section class="ls-sec" id="quiz">\n<div class="ls-h"><span class="n">${pad(secs.length + 1)}</span><h2>Check yourself</h2></div>\n<div id="quiz"></div>\n</section>`);

    const at = all.findIndex((l) => l.name === name);
    const next = all[(at + 1) % all.length];
    const lesson = {
      name,
      kind: 'lab',
      title: meta.title,
      eyebrow: `${section.id} · ${section.name} · Interactive lesson`,
      desc: meta.desc,
      topic: meta.topic,
      section: section.id,
      toc,
      endLinks: [
        { href: `/topics/${meta.topic}`, label: `Read the ${topic.title} notes` },
        { href: `/tests/${section.id}`, label: `${section.name} section test` },
        { href: next.href, label: `Next lesson: ${next.title} →` },
      ],
      html: parts.join('\n\n'),
    };
    writeJson(path.join(OUT, 'lessons', `${name}.json`), lesson);

    // The topic page's banner.
    const topicFile = path.join(OUT, 'topics', `${meta.topic}.json`);
    const full = readJson(topicFile);
    full.lesson = { title: meta.title, text: meta.blurb, href: `/lessons/${name}` };
    writeJson(topicFile, full);
    topic.hasLesson = true;
  });

  hub.allLessons = all.map(({ original, ...l }) => l);
  // Each topic's lesson address, from its page's lesson banner (one lesson can
  // serve two topics: TCP & HTTP).
  hub.topics.forEach((topic) => {
    const href = readJson(path.join(OUT, 'topics', `${topic.slug}.json`)).lesson?.href;
    if (href) topic.lesson = href;
  });
  writeJson(path.join(OUT, 'hub.json'), hub);
  return { built: sources.length, total: all.length };
}

module.exports = { buildLessons };

if (require.main === module) {
  const { built, total } = buildLessons();
  console.log(`Built ${built} topic lessons; ${total} lessons in all.`);
}
