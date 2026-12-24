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

## Phase 2: study tools

Migration `002_card_reviews` holds each person's card schedule. Test results,
interview answers and project steps will need migrations of their own.

- Flashcard review with spaced repetition (intervals 1, 3, 7, 16, 35, 90 days;
  20 new cards a day), as on the original `review.html`: done, at `/review`.
  The schedule is worked out on the server (`server/utils/srs.js`).
- Dashboard: progress by section, quiz scores, activity heatmap, weak spots.
- Interview prep: all 283 questions, saved answers, "I can answer this".
- Section tests (10), practice projects (12) with step checklists, glossary,
  code examples, hands-on labs.
- Highlights and glossary pop-ups inside the notes.
- One-time import of progress from the old site's `localStorage` (`hub-v2`).

## Phase 3: API Lab

The 30 in-browser Express + PostgreSQL exercises and the sandbox: port
`lab-core.js`, `lab-runtime.js` and the PGlite setup into React, with lab
progress saved per user.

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
  exist inside `prototype/source/Backend-Engineers-Guide.zip`. Point them at
  the GitHub repository when the Labs page is rebuilt.
