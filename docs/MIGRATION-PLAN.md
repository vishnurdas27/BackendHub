# Rebuilding the static site as a web app

The original Backend Hub is a static site (kept in `prototype/`). It saved
everything in the browser's `localStorage`, so progress stayed on one device.
The web app keeps the same content and look, adds Google sign-in, and saves
progress to Supabase through the Express API.

## Phase 1: foundation (done)

- Repo layout like Action-plan-Tracker: `client/` (React + Vite) and
  `server/` (Express, CommonJS).
- Content: `npm run content:extract` (in `server/`) turns the static pages
  into JSON in `server/content/`, served by public API routes.
- Database: migration `001_core.sql` (profiles, topic progress, study days,
  notes), with row-level security; the API runs each signed-in request as
  that user, so the database itself keeps people's data apart.
- Sign-in: Google through Supabase; the API checks Supabase's tokens.
- Pages: home (roadmap, sections, lessons, tools) and all 67 topic pages
  (primer, animated walkthrough, notes, real-world cases, interview questions,
  quiz, flashcards, my notes, mark as studied).
- Tests: `npm test` in `server/` runs the API against an in-memory Postgres.

## Phase 2: study tools (done)

Each tool's saved state has its own migration: `002_card_reviews` (card
schedule), `003_usage`, `004_interview` (answers and marks), `005_practice`
(test scores and project steps).

- Flashcard review with spaced repetition (intervals 1, 3, 7, 16, 35, 90 days;
  20 new cards a day), as on the original `review.html`: done, at `/review`.
  The schedule is worked out on the server (`server/utils/srs.js`).
- Dashboard: progress by section, quiz scores, activity heatmap, weak spots:
  done, at `/dashboard`.
- Site usage for the admin (not on the original site): done, at `/admin`,
  with migration `003_usage` (time and answers per person per day, last
  seen).
- Interview prep: done, at `/interview` (all 283 questions, filters, saved
  answers, "I can answer this"), and on each topic page.
- Section tests (10, at `/tests`), practice projects (12, at `/projects`)
  with step checklists, glossary (`/glossary`), code examples (`/code`) and
  hands-on labs (`/labs`): done, under Practice (`/practice`).
- Glossary pop-ups inside the notes: done (the first use of each term).
- Import of progress from the old site's `localStorage` (`hub-v2`): done,
  at `/import`. The old site's dashboard now has an *Export progress*
  section; older copies can use `copy(localStorage.getItem('hub-v2'))` in
  the browser console.

Not carried over:

- Highlights in the notes (the old site let you highlight passages; the
  import keeps the note text, not the highlights).
- "Claude feedback" on interview answers. It only worked when the old site
  ran inside claude.ai; here it would need an Anthropic API key on the
  server and a cost per answer. The API Lab's code review was the same.

## Phase 3: API Lab (done)

The 30 in-browser Express + PostgreSQL exercises and the sandbox, at `/lab`.
`server/scripts/build-lab.js` (run by `npm run content:extract`) ports the
original lab without rewriting it:

- `lab-core.js` becomes `client/src/lab/labCore.js`, an ES module whose
  `mountLab(root, hub)` returns a cleanup function. PostgreSQL comes from the
  `@electric-sql/pglite` package instead of files in the repository, and
  CodeMirror 5 from npm instead of a CDN. `lab-runtime.js` (Express, pg,
  bcryptjs, jsonwebtoken in a Web Worker) is imported as text.
- `lab.css` is scoped under `.labx` so its class names can't clash.
- Each exercise page (brief, starter code, tests, solution) becomes
  `server/content/lab/<id>.json`; the home page and sandbox too.
- `client/src/lab/labHub.js` stands in for the old `window.Hub`: results go
  to `lab_results` and code to `lab_saves` (migration `006_lab`), or to this
  browser when signed out.

The edits to `lab-core.js` are exact text replacements; if the prototype
changes so one no longer applies, the script stops with an error.

## Phase 5: deploy (next)

Hosting for the API (Node 22) and the client (static files), production
`.env` values, the Supabase redirect URLs and Google OAuth origins for the
real domain, and `ADMIN_EMAILS`. The host is Render's free plan
(`render.yaml`); the steps are in [DEPLOY.md](DEPLOY.md).

## Phase 4: interactive lessons (done)

The 8 lessons (REST, GraphQL, gRPC, TCP & HTTP, caching, indexes, isolation
levels, load balancing), each as its own route under `/lessons/:name`, the
same as on the original site and in the claude.ai artifact.

- Markup: `npm run content:extract` writes `server/content/lessons/<name>.json`;
  the API serves it at `/api/content/lessons/:name`.
- Behaviour: each lesson's script is in `client/src/lessons/<name>.js`, ported
  as it was and run on the lesson's own element (`mount(lessonRoot, LSN)`).
  `kit.js` is the old `lessons.js` (charts, quizzes, controls, the animation
  loop), limited to that element; it stops every timer, window listener and
  animation when you leave the lesson.
- Styles: `lessons.css` (the five labs) and `rest.css`, `graphql.css`,
  `grpc.css` (the three notebook-style lessons) are the originals with every
  rule limited to the lesson. `pages/Lesson/Lesson.css` undoes the few app
  styles that would otherwise reach into them. Compared element by element
  with the original pages at 1280px and 390px: no differences.
- Not moved yet: the notebook lessons remember which sections you marked
  studied in this browser's `localStorage` (`rest-done`, `gql-done`,
  `grpc-done`), as before, not in your account.

## Phase 4b: a lesson for every topic (done)

58 new lessons, so each of the 67 topics now has one (the TCP & HTTP lab
covers two). 66 lessons in all, listed by section at `/lessons`.

- Source: `server/lessons-src/<topic-slug>.html`, a metadata comment (title,
  topic, desc, blurb) and `<section id title>` blocks. `npm run
  lessons:build` numbers the sections, adds the "Check yourself" quiz
  section, writes `content/lessons/<name>.json`, points the topic page's
  lesson banner at it and lists it in `hub.allLessons`.
- Behaviour: `client/src/lessons/<name>.js`, built from the shared kit:
  segmented controls, sliders, charts, bar lists, flow diagrams with moving
  messages (`LSN.flow`), step-through scenarios (`LSN.scenario`), sorters and
  the quiz. New widget styles are in `labkit.css`.
- The simulations compute real results where they can: Redis CRC16 hash
  slots, SHA-1 WebSocket accept keys, Protobuf and MessagePack encodings,
  gzip sizes, Bloom-filter false positives, eviction policies replayed over
  a 60,000-request trace.
- The original eight stay featured on the home page; the API test opens
  every lesson and checks each topic's banner points at a real one.

## Known issues carried over from the static site

- `labs.html` has 66 links to `../../scripts` and `../../notes`, which only
  exist inside `prototype/source/Backend-Engineers-Guide.zip`. The rebuilt
  Labs and Code pages point them at the GitHub repository instead.
