// npm run content:extract
//
// Turns the original static site (prototype/site) into the JSON the API serves:
//   content/hub.json            sections, topic list, roadmap, lessons, tools,
//                               glossary, tests, projects, lab list, search
//   content/topics/<slug>.json  one topic page: primer, animation, notes,
//                               real-world cases, interview questions, quiz,
//                               flashcards
//   content/lessons/<name>.json one interactive lesson's markup (its styles
//                               and behaviour live in client/src/lessons/)
//   content/tests.json          the ten section tests
//   content/projects.json       the practice projects and their steps
//   content/code.json           code examples (code.html)
//   content/labs.json           hands-on labs (labs.html)
//   content/lab/                the API Lab (lab*.html), see build-lab.js
// Links between pages are rewritten to the React app's routes. Re-run it after
// changing the prototype; the output is committed so the API needs no build.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parse } = require('node-html-parser');
const { buildLessons } = require('./build-lessons');
const { buildLab } = require('./build-lab');

const SITE = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'prototype', 'site'));
const OUT = path.join(__dirname, '..', 'content');

// ── Data from hub-data.js (window.HUB, window.HUB_LAB) and hub.js (roadmap) ──

function loadWindowData(file) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(SITE, file), 'utf8'), sandbox, { filename: file });
  return sandbox.window;
}

const { HUB, HUB_LAB } = loadWindowData('hub-data.js');
const TOPIC_SLUGS = new Set(HUB.topics.map((t) => t.s));

// The roadmap is a literal array in hub.js ("var RM=[ ... ];" on the home page part).
function loadRoadmap() {
  const js = fs.readFileSync(path.join(SITE, 'hub.js'), 'utf8');
  const start = js.indexOf('var RM=[', js.indexOf('roadmap (home page)'));
  if (start < 0) throw new Error('Could not find the roadmap (var RM=[) in hub.js');
  const end = js.indexOf('];', start);
  return vm.runInNewContext(`(${js.slice(start + 'var RM='.length, end + 1)})`);
}

// ── Links ─────────────────────────────────────────────────────────────────────

const PAGES = {
  'index.html': '/',
  'review.html': '/review',
  'dashboard.html': '/dashboard',
  'interview.html': '/interview',
  'glossary.html': '/glossary',
  'projects.html': '/projects',
  'code.html': '/code',
  'labs.html': '/labs',
  'lab.html': '/lab',
  'lab-sandbox.html': '/lab/sandbox',
};
const unknownLinks = new Set();

function route(href) {
  if (!href || /^(https?:|mailto:|tel:|#|\/)/i.test(href)) return href;
  const [file, hash] = href.split('#');
  const tail = hash ? `#${hash}` : '';
  let m;
  if (PAGES[file]) return PAGES[file] + tail;
  if ((m = /^([a-z0-9-]+)\.html$/.exec(file)) && TOPIC_SLUGS.has(m[1])) return `/topics/${m[1]}${tail}`;
  if ((m = /^([a-z0-9-]+)-lesson\.html$/.exec(file))) return `/lessons/${m[1]}${tail}`;
  if ((m = /^test-(\d\d)\.html$/.exec(file))) return `/tests/${m[1]}${tail}`;
  if ((m = /^lab-([a-z0-9-]+)\.html$/.exec(file))) return `/lab/${m[1]}${tail}`;
  unknownLinks.add(href);
  return href;
}

// Rewrites every href inside an HTML fragment.
function rewriteLinks(el) {
  for (const a of el.querySelectorAll('[href]')) a.setAttribute('href', route(a.getAttribute('href')));
  return el;
}

const html = (el) => (el ? rewriteLinks(el).innerHTML.trim() : null);
const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

// ── Section tests and practice projects ─────────────────────────────────────

// test-01.html … test-10.html: one test per section, multiple choice, each
// question tagged with the topic it checks.
function extractTests() {
  return Object.keys(HUB.tests).sort().map((id) => {
    const page = parse(fs.readFileSync(path.join(SITE, `test-${id}.html`), 'utf8')).querySelector('div.page');
    if (!page) throw new Error(`test-${id}.html has no <div class="page">`);
    return {
      id,
      section: id,
      title: text(page.querySelector('h1')),
      description: text(page.querySelector('p.desc')),
      questions: page.querySelectorAll('section.quiz div.qq').map((q) => ({
        topic: q.getAttribute('data-topic'),
        question: html(q.querySelector('.qt')).replace(/^\d+\.\s*/, ''),
        options: q.querySelectorAll('.opts button').map((b) => b.innerHTML.trim()),
        answer: Number(q.getAttribute('data-a')),
        why: html(q.querySelector('.why')),
      })),
    };
  });
}

// projects.html: twelve projects, each a list of steps to tick off.
function extractProjects() {
  const page = parse(fs.readFileSync(path.join(SITE, 'projects.html'), 'utf8')).querySelector('div.page');
  const sectionOfProject = (key) => (/^sec-(\d\d)$/.exec(key) || [])[1] || sectionOf(key);
  return page.querySelectorAll('article.proj').map((a) => {
    const key = a.getAttribute('data-proj');
    const head = a.querySelector('.proj-h');
    return {
      key,
      section: sectionOfProject(key),
      label: text(head.querySelector('.lab')).replace(/\s*·\s*practice project$/i, ''),
      title: text(head.querySelector('h3')),
      stack: text(head.querySelector('.stack')),
      summary: html(a.querySelector(':scope > p')),
      steps: a.querySelectorAll('ol.steps li').map((li) => {
        const span = li.querySelector('label > span');
        const b = span.querySelector('b');
        const title = text(b);
        b.remove();
        return { title, detail: html(span) };
      }),
      stretch: a.querySelectorAll('ul.stretch li').map((li) => html(li)),
      links: a.querySelectorAll('.proj-links a').map((l) => ({ href: route(l.getAttribute('href')), label: text(l) })),
    };
  });
}

// The labs come from github.com/djeada/Backend-Engineers-Guide (projects/<lab>/),
// and link to its scripts and notes by relative path: send those to GitHub.
const SOURCE_REPO = 'https://github.com/djeada/Backend-Engineers-Guide';
function fixRepoLinks(el) {
  for (const a of el.querySelectorAll('a.hd-anchor')) a.remove();
  for (const a of el.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    const m = /^\.\.\/\.\.\/(.+)$/.exec(href);
    if (m) a.setAttribute('href', `${SOURCE_REPO}/${m[1].endsWith('/') ? 'tree' : 'blob'}/HEAD/${m[1]}`);
    else if (/^[\w-]+\.md$/.test(href)) a.replaceWith(a.innerHTML);
  }
  return el;
}

// code.html and labs.html: collapsible items, each a short description and a
// body of notes and highlighted code. Code examples are grouped by section.
function extractLibrary(file) {
  const page = parse(fs.readFileSync(path.join(SITE, file), 'utf8')).querySelector('div.page');
  if (!page) throw new Error(`${file} has no <div class="page">`);
  let section = null;
  const items = [];
  for (const el of page.childNodes) {
    if (el.tagName === 'H2' && el.classList.contains('grp-h')) section = (el.getAttribute('id') || '').replace(/^sec-/, '') || null;
    if (el.tagName === 'DETAILS' && el.classList.contains('item')) {
      const summary = el.querySelector('summary');
      items.push({
        id: el.getAttribute('id'),
        section,
        title: text(summary.querySelector('.it-t')),
        description: text(summary.querySelector('.it-d')),
        html: html(fixRepoLinks(el.querySelector('.item-b'))),
      });
    }
  }
  const intro = page.querySelector(':scope > div.blk');
  return { description: text(page.querySelector('p.desc')), intro: intro ? html(parse(intro.outerHTML)) : null, items };
}

// ── One topic page ──────────────────────────────────────────────────────────

function chipSlugs(prereq) {
  return prereq ? prereq.querySelectorAll('a[data-slug-link]').map((a) => a.getAttribute('data-slug-link')).filter((s) => TOPIC_SLUGS.has(s)) : [];
}

function extractTopic(topic, index) {
  const file = path.join(SITE, `${topic.s}.html`);
  const main = parse(fs.readFileSync(file, 'utf8')).querySelector('main.main');
  if (!main) throw new Error(`${topic.s}.html has no <main class="main">`);

  const prereqs = main.querySelectorAll('div.prereq');
  const builds = prereqs.find((p) => /builds on/i.test(text(p.querySelector('.lab'))));
  const related = prereqs.find((p) => /related/i.test(text(p.querySelector('.lab'))));

  const banner = main.querySelector('div.lesson-banner');
  const lesson = banner
    ? {
        title: text(banner.querySelector('b')).replace(/^Interactive lesson:\s*/i, ''),
        text: text(banner.querySelector('p')).replace(text(banner.querySelector('b')), '').trim(),
        href: route(banner.querySelector('a').getAttribute('href')),
      }
    : null;

  const primer = main.querySelector('section.primer');
  const figure = main.querySelector('figure.viz');
  const sceneJson = figure && figure.querySelector('script[type="application/json"]');
  const viz = sceneJson ? JSON.parse(sceneJson.textContent) : null;

  // Notes: drop the per-block "Copy" buttons; the React page adds its own.
  const notes = main.querySelector('article.notes');
  for (const b of notes.querySelectorAll('button.copy')) b.remove();

  const realWorld = main.querySelector('section#real-world');
  if (realWorld) realWorld.querySelector('h2')?.remove();

  const interview = main.querySelectorAll('section#interview div.iq').map((q) => {
    const model = q.querySelector('.model');
    model?.querySelector('.lab')?.remove();
    return {
      id: q.getAttribute('data-iq'),
      level: q.getAttribute('data-level'),
      question: html(q.querySelector('.iq-q')),
      model: html(model),
    };
  });

  const projEl = main.querySelector('section#project article.proj');
  const project = projEl
    ? {
        key: projEl.getAttribute('data-proj'),
        steps: Number(projEl.getAttribute('data-steps')),
        label: text(projEl.querySelector('.proj-h .lab')),
        title: text(projEl.querySelector('h3')),
        stack: text(projEl.querySelector('.stack')),
        summary: text(projEl.querySelector(':scope > p')),
      }
    : null;

  const quiz = main.querySelectorAll('section.quiz div.qq').map((q) => ({
    question: text(q.querySelector('.qt')).replace(/^\d+\.\s*/, ''),
    options: q.querySelectorAll('.opts button').map((b) => b.innerHTML.trim()),
    answer: Number(q.getAttribute('data-a')),
    why: html(q.querySelector('.why')),
  }));

  const readMinutes = Number(text(main.querySelector('div.meta b'))) || null;
  const prev = HUB.topics[index - 1];
  const next = HUB.topics[index + 1];

  return {
    slug: topic.s,
    title: topic.t,
    summary: topic.d,
    section: topic.sec,
    readMinutes,
    buildsOn: chipSlugs(builds),
    related: chipSlugs(related),
    lesson,
    primer: primer ? html(primer.querySelector('.primer-b')) : null,
    viz,
    toc: topic.h.map(([title, id]) => ({ title, id })),
    notes: html(notes),
    realWorld: realWorld ? html(realWorld) : null,
    interview,
    project,
    quiz,
    cards: (HUB.cards[topic.s] || []).map(([id, front, back]) => ({ id, front, back })),
    prev: prev ? { slug: prev.s, title: prev.t } : null,
    next: next ? { slug: next.s, title: next.t } : null,
  };
}

// ── Home page pieces that are written in index.html ────────────────────────────

function extractHome() {
  const root = parse(fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'));
  const lessons = root.querySelectorAll('.lessons a.lesson').map((a) => ({
    href: route(a.getAttribute('href')),
    kicker: text(a.querySelector('.k')),
    title: text(a.querySelector('b')),
    text: text(a.querySelector('p')),
    icon: a.querySelector('svg')?.innerHTML.trim() || '',
  }));
  const tools = root.querySelectorAll('.tools a.tool').map((a) => ({
    href: route(a.getAttribute('href')),
    title: text(a.querySelector('b')),
    text: text(a.querySelector('p')),
  }));
  // One-line description of each section, from its card under "All topics".
  const blurbs = Object.fromEntries(root.querySelectorAll('.station').map((st) => [
    st.getAttribute('id').replace('sec-', ''),
    text(st.querySelector('.st-card > p')),
  ]));
  return { lessons, tools, blurbs };
}

// ── Interactive lessons ─────────────────────────────────────────────────────────
//
// Two kinds, as on the original site:
//   lab       caching, indexes, load-balancing, isolation-levels, tcp-http.
//             Hub look (lessons.css): a hero with contents chips, then numbered
//             sections of simulators, then links to the notes, the section
//             test and the next lesson.
//   notebook  rest, graphql, grpc. Self-contained pages with their own styles
//             and a contents rail that tracks which sections you've studied.
// Only the markup is extracted. The client keeps each lesson's styles and
// script (client/src/lessons/<name>/), which find their elements by id.

function sectionOf(topicSlug) {
  const t = HUB.topics.find((x) => x.s === topicSlug);
  return t ? t.sec : null;
}

function extractLesson(card) {
  const name = card.href.replace('/lessons/', '');
  const root = parse(fs.readFileSync(path.join(SITE, `${name}-lesson.html`), 'utf8'));

  const page = root.querySelector('div.lsn-page');
  if (page) {
    const topic = route(page.querySelectorAll('nav.crumb a')[1].getAttribute('href')).replace('/topics/', '');
    const hero = page.querySelector('header.lsn-hero');
    const toc = hero.querySelectorAll('.lsn-toc a').map((a) => {
      const n = text(a.querySelector('i'));
      return { id: a.getAttribute('href').slice(1), n, title: text(a).slice(n.length).trim() };
    });
    const endLinks = page.querySelector('div.lsn-end').querySelectorAll('a').map((a) => ({
      href: route(a.getAttribute('href')),
      label: text(a),
    }));
    for (const el of [page.querySelector('nav.crumb'), hero, page.querySelector('div.lsn-end')]) el.remove();
    return {
      name,
      kind: 'lab',
      title: text(hero.querySelector('h1')),
      eyebrow: text(hero.querySelector('.eyebrow')),
      desc: text(hero.querySelector('h1 + p')),
      topic,
      section: sectionOf(topic),
      toc,
      endLinks,
      html: html(page),
    };
  }

  const shell = root.querySelector('div.shell');
  if (!shell) throw new Error(`${name}-lesson.html has neither div.lsn-page nor div.shell`);
  // The page's own little top bar links to the topic's full notes.
  const notes = root.querySelectorAll('a').find((a) => TOPIC_SLUGS.has((a.getAttribute('href') || '').replace(/\.html$/, '')));
  const topic = notes.getAttribute('href').replace(/\.html$/, '');
  return {
    name,
    kind: 'notebook',
    title: text(root.querySelector('title')),
    topic,
    section: sectionOf(topic),
    notesLabel: text(notes),
    html: rewriteLinks(shell).outerHTML,
  };
}

// ── Write everything ────────────────────────────────────────────────────────────

function main() {
  fs.mkdirSync(path.join(OUT, 'topics'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'lessons'), { recursive: true });

  const topics = HUB.topics.map((t, i) => {
    const full = extractTopic(t, i);
    fs.writeFileSync(path.join(OUT, 'topics', `${t.s}.json`), JSON.stringify(full));
    return {
      slug: t.s,
      title: t.t,
      summary: t.d,
      section: t.sec,
      readMinutes: full.readMinutes,
      quizCount: full.quiz.length,
      cardCount: full.cards.length,
      hasLesson: Boolean(full.lesson),
    };
  });

  const { lessons, tools, blurbs } = extractHome();
  for (const card of lessons) {
    const lesson = extractLesson(card);
    fs.writeFileSync(path.join(OUT, 'lessons', `${lesson.name}.json`), JSON.stringify(lesson));
  }
  const roadmap = loadRoadmap().map((p) => ({
    title: p.t,
    weeks: p.w,
    goal: p.g,
    core: p.core,
    optional: p.opt,
    labs: p.lab,
    checks: p.chk.map(([href, label]) => ({ href: route(href), label })),
  }));

  const code = extractLibrary('code.html');
  fs.writeFileSync(path.join(OUT, 'code.json'), JSON.stringify(code));
  const labs = extractLibrary('labs.html');
  fs.writeFileSync(path.join(OUT, 'labs.json'), JSON.stringify(labs));

  const hub = {
    sections: HUB.sections.map((sec) => ({ ...sec, blurb: blurbs[sec.id] || '' })),
    topics,
    roadmap,
    lessons,
    tools,
    glossary: HUB.glossary.map(([term, definition, slug]) => ({ term, definition, slug })),
    tests: Object.entries(HUB.tests)
      .map(([id, t]) => ({ id, title: t.title, questions: t.n }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    projects: HUB.projects.map((p) => ({ key: p.key, title: p.proj, steps: p.steps })),
    interviewCounts: Object.fromEntries(HUB.iv.map((x) => [x.s, x.n])),
    lab: {
      tracks: HUB_LAB.tracks.map(([id, name]) => ({ id, name })),
      exercises: HUB_LAB.ex.map((e) => ({ id: e.id, title: e.t, track: e.tr, level: e.lv, tests: e.n, companies: e.co })),
    },
    library: { code: code.items.length, labs: labs.items.length },
    search: HUB.extra.map((e) => ({ href: route(e.href), title: e.t, sub: e.sub })),
  };
  fs.writeFileSync(path.join(OUT, 'hub.json'), JSON.stringify(hub));
  const tests = extractTests();
  fs.writeFileSync(path.join(OUT, 'tests.json'), JSON.stringify(tests));
  const projects = extractProjects();
  fs.writeFileSync(path.join(OUT, 'projects.json'), JSON.stringify(projects));

  const size = (f) => `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0)} KB`;
  console.log(`Wrote content/hub.json (${size('hub.json')}), ${topics.length} topics to content/topics/ and ${lessons.length} lessons to content/lessons/.`);
  console.log(`Cards: ${topics.reduce((n, t) => n + t.cardCount, 0)} · quiz questions: ${topics.reduce((n, t) => n + t.quizCount, 0)} · lessons: ${lessons.length} · roadmap phases: ${roadmap.length}`);
  console.log(`Code examples: ${code.items.length} · hands-on labs: ${labs.items.length}`);
  console.log(`Section tests: ${tests.length} (${tests.reduce((n, t) => n + t.questions.length, 0)} questions) · projects: ${projects.length} (${projects.reduce((n, p) => n + p.steps.length, 0)} steps)`);
  const lab = buildLab({ site: SITE, out: OUT, client: path.join(__dirname, '..', '..', 'client'), route });
  console.log(`API Lab: ${lab.exercises} exercises to content/lab/, engine and styles to client/src/lab/`);
  const built = buildLessons();
  console.log(`Built ${built.built} topic lessons from lessons-src/; ${built.total} lessons in all.`);
  if (unknownLinks.size) console.warn(`Links left as they were (no matching route): ${[...unknownLinks].join(', ')}`);
}

main();
