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

Needs migration `002` for card reviews, test results, interview answers and
project steps.

- Flashcard review with spaced repetition (intervals 1, 3, 7, 16, 35, 90 days;
  20 new cards a day), as on the original `review.html`.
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

## Phase 4: interactive lessons

The 8 lessons (REST, GraphQL, gRPC, TCP & HTTP, caching, indexes, isolation
levels, load balancing), each as its own route under `/lessons/:name`.

## Known issues carried over from the static site

- `labs.html` has 66 links to `../../scripts` and `../../notes`, which only
  exist inside `prototype/source/Backend-Engineers-Guide.zip`. Point them at
  the GitHub repository when the Labs page is rebuilt.
