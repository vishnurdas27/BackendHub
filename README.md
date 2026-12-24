# Backend Hub

A web app for learning backend engineering one topic at a time: 67 topics in
10 sections, from how APIs talk to how distributed systems agree. Every topic
opens with a plain-English primer and an animated walkthrough, keeps the full
notes, and ends with interview questions, a quiz and flashcards.

Learners sign in with Google, and their progress (topics studied, review
deck, quiz scores, notes, study streak) is saved to their account, so it
follows them to every device.

## Features

- **Roadmap.** Eight phases from a first Express route to interview-ready,
  each pairing reading with hands-on building and a self-check.
- **Topic pages.** A 2-minute primer, a step-by-step animated walkthrough,
  the full notes with code and diagrams, real-world case studies, interview
  questions with model answers, and a short quiz.
- **Flashcard review.** 698 cards on a spaced schedule at `/review`: each
  day brings the cards that are due, plus up to 20 new ones from your deck.
  Answer Again, Hard, Good or Easy (keys 1 to 4, Space shows the answer);
  a card you know comes back after 1, 3, 7, 16, 35, then 90 days, and one
  you miss comes back in 10 minutes. Topics you mark studied join your
  deck, or tick them on the review page. Any topic's cards can also be
  practised without changing the schedule. The top bar shows how many
  cards are due.
- **Notes.** Keep your own notes for each topic.
- **Progress.** Mark topics studied, keep your best quiz score, and build a
  daily study streak.
- **Simple navigation.** The top bar (a tab bar on phones) has four
  places: Topics (`/topics`, every topic by section), Lessons, Review and
  the Roadmap (`/roadmap`). Search finds any topic or lesson (press `/`).
  Tools still being rebuilt are listed once, as coming soon, instead of
  being linked from the menus.
- **Interactive lessons.** One for every topic: 66 lessons, listed by
  section at `/lessons`, each at `/lessons/:name`. The original eight (REST,
  GraphQL and gRPC field guides, and labs for caching, indexes, load
  balancing, isolation levels and TCP & HTTP) look and behave as on the
  original site. The other 58 add simulators, step-through animations and a
  quiz for every remaining topic, from Redis commands and cache stampedes to
  leader elections and SQL injection.
- Light theme, readable fonts, and a layout that works down to 390px phones.

Still being rebuilt from the original static site: the dashboard,
interview prep, section tests, projects and the API Lab. See
[docs/MIGRATION-PLAN.md](docs/MIGRATION-PLAN.md).

## Tech stack

**Frontend**

- React 19 with React Router 7
- Vite (build tool and dev server)
- Axios for HTTP requests
- Google's own sign-in button (Google Identity Services), handed to the Supabase JS client
- Mermaid (loaded only on pages with diagrams)
- Plain CSS with custom properties

**Backend**

- Node.js with Express
- PostgreSQL on Supabase, through `pg`
- Row-level security: each signed-in request runs as that user
- `jose` to check Supabase sign-in tokens against Supabase's public keys
- Numbered SQL migrations with a small runner

**Security and middleware**

- Helmet for secure HTTP headers
- express-rate-limit for abuse protection
- express-validator for request validation
- cors, compression, morgan

**Testing**

- Node's test runner, with PGlite (Postgres in WebAssembly) standing in for
  Supabase, so the API and its security rules are tested without a network

## Project structure

```
BackendHub/
  client/            React + Vite frontend
    src/
      pages/         Home, Topics, Topic, Lessons, Lesson, Review, Roadmap,
                     Login, AuthCallback, ComingSoon, NotFound
      components/    Layout, search, section bar, roadmap, animated walkthrough,
                     quiz, flashcards, notes, Google sign-in button
      lessons/       Each interactive lesson's script (and styles), loaded
                     when the lesson opens, plus the kit they share
      context/       Auth, Content, Progress, Toast providers
      api/           Axios instance (adds the sign-in token)
      lib/           Supabase client
  server/            Node + Express API
    routes/          API endpoints
    controllers/     Request handlers
    services/        Progress, notes, profile, content
    lib/             Database pool, token checks, migration runner
    middleware/      Auth, validation, rate limiting, errors
    db/migrations/   Numbered SQL migrations
    content/         Study content as JSON (generated)
    lessons-src/     The topic lessons' markup, one HTML file per topic
    scripts/         Migrate, extract content, build the topic lessons
    test/            API tests
  prototype/         The original static site the content comes from
  docs/              Setup guide and rebuild plan
```

## Getting started

You need Node.js 22.12 or newer, a Supabase project and a Google OAuth
client. [docs/SETUP.md](docs/SETUP.md) walks through creating them and
filling in the `.env` files.

```powershell
cd server; npm install; npm run db:migrate; npm run dev
```

```powershell
cd client; npm install; npm run dev
```

Then open <http://localhost:5173>.

## API

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/health` | anyone | Server and database status |
| GET | `/api/content/hub` | anyone | Sections, topic list, roadmap, lessons, search index |
| GET | `/api/content/topics/:slug` | anyone | One topic's full content |
| GET | `/api/content/lessons/:name` | anyone | One interactive lesson's markup |
| GET | `/api/auth/me` | signed in | Your profile |
| GET | `/api/progress` | signed in | Topics studied, deck, quiz bests, activity, streak |
| PUT | `/api/progress/topics/:slug` | signed in | Mark studied, add to deck, record a quiz score |
| PUT | `/api/progress/last` | signed in | Remember the last topic opened |
| GET, PUT | `/api/notes/:slug` | signed in | Your notes for a topic |
| GET | `/api/content/cards/:slug` | anyone | One topic's flashcards, for practice |
| GET | `/api/review` | signed in | Today's cards: due ones, then new ones (up to 20 a day) |
| POST | `/api/review/cards/:cardId` | signed in | Answer a card (grade 0 to 3) and schedule it |

Signed-in requests send the Supabase access token as `Authorization: Bearer`.

## Scripts

In `server/`:

- `npm run dev`: API with auto-reload
- `npm test`: API tests (no network or Supabase needed)
- `npm run db:migrate`: apply new SQL migrations
- `npm run content:extract`: rebuild `content/` from `prototype/site`
  (it builds the topic lessons at the end)
- `npm run lessons:build`: rebuild only the topic lessons from
  `lessons-src/` (restart the API afterwards: it caches the hub)

In `client/`:

- `npm run dev`, `npm run build`, `npm run lint`

## Credits

Notes from [Backend Engineer's Guide](https://github.com/djeada/Backend-Engineers-Guide)
by Adam Djellouli, MIT License. Primers, quizzes, flashcards, interview
questions, projects, interactive lessons and this hub were added for study.
