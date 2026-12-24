# Backend Hub

A web app for learning backend engineering one topic at a time: 67 topics in
10 sections, from how APIs talk to how distributed systems agree. Every topic
opens with a plain-English primer and an animated walkthrough, keeps the full
notes, and ends with interview questions, a quiz and flashcards.

Learners sign in with Google, and their progress (topics studied, review
deck, quiz and test scores, notes, interview answers, project steps, API Lab
code and results, study streak) is saved to their account, so it follows
them to every device.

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
- **Your dashboard** (`/dashboard`, from the account menu): topics studied,
  quiz average, streak, cards mastered and answers given; what's due and the
  roadmap phase you're on; a 16-week study calendar; progress by section with
  one block per topic; the topics that need another look (low quiz scores,
  missed flashcards, studied but not quizzed); and the cards you keep
  forgetting.
- **Practice** (`/practice`): everything for checking what you've read.
  - *Interview prep* (`/interview`): 283 questions from every topic with
    model answers. Write your own answer (it saves as you type), then tick
    the ones you could answer; filter by section, topic and level.
  - *Section tests* (`/tests`): one 15-question test per section, with your
    best score and a breakdown that shows which topics to go back to.
  - *Practice projects* (`/projects`): 12 projects to build with Node.js,
    Express and PostgreSQL, 120 steps to tick off.
  - *API Lab* (`/lab`): 30 exercises, from a first Express route to
    machine-coding interview problems. You write `app.js`; it runs in the
    browser against a real PostgreSQL database (PGlite, WebAssembly), you
    send requests like Postman, and 322 tests check your work. A sandbox
    (`/lab/sandbox`) holds your own projects. Code and results are saved to
    your account (or this browser when signed out).
  - *Hands-on labs* (`/labs`) and *code examples* (`/code`): 13 guided
    walkthroughs and 46 runnable scripts from the original guide.
  - *Glossary* (`/glossary`): 87 terms; the first use of a term in a
    topic's notes opens its definition.
- **Import from the original site** (`/import`): bring progress saved in
  the old Backend Hub's browser storage into your account. Importing only
  adds, so it's safe to run twice.
- **Site usage for the admin** (`/admin`): people signed up, on the site now
  and active today, this week and this month; time spent and flashcard
  answers per day for 30 days; everyone's last visit, time and answers; and
  the most studied topics. Only Google accounts listed in `ADMIN_EMAILS`
  (`server/.env`) can open it. Time is counted while a signed-in person has
  the site in front of them and is using it.
- **Simple navigation.** The top bar (a tab bar on phones) has five
  places: Topics (`/topics`, every topic by section), Lessons, Review,
  Practice and the Roadmap (`/roadmap`). Search finds any topic or lesson
  (press `/`).
- **Interactive lessons.** One for every topic: 66 lessons, listed by
  section at `/lessons`, each at `/lessons/:name`. The original eight (REST,
  GraphQL and gRPC field guides, and labs for caching, indexes, load
  balancing, isolation levels and TCP & HTTP) look and behave as on the
  original site. The other 58 add simulators, step-through animations and a
  quiz for every remaining topic, from Redis commands and cache stampedes to
  leader elections and SQL injection.
- Light and dark themes: the site follows your system setting until you
  pick one with the button in the top bar. Readable fonts, and a layout
  that works down to 390px phones.

Everything from the original static site has been rebuilt; see
[docs/MIGRATION-PLAN.md](docs/MIGRATION-PLAN.md) for how, and what's left
(deployment).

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
      pages/         Home, Topics, Topic, Lessons, Lesson, Review, Dashboard,
                     Practice, Interview, Tests, Projects, Library (code
                     examples and labs), Glossary, Lab, Import, Admin,
                     Roadmap, Login, AuthCallback, NotFound
      components/    Layout, search, section bar, roadmap, animated walkthrough,
                     quiz, flashcards, notes, Google sign-in button
      lessons/       Each interactive lesson's script (and styles), loaded
                     when the lesson opens, plus the kit they share
      lab/           The API Lab engine, runtime and styles (generated from
                     the original site) and the bridge that saves your work
      utils/         Shared stores (interview, practice, lab), helpers
      context/       Auth, Content, Progress, Toast providers
      api/           Axios instance (adds the sign-in token)
      lib/           Supabase client
  server/            Node + Express API
    routes/          API endpoints
    controllers/     Request handlers
    services/        Progress, notes, review, interview, practice, lab,
                     import, usage, content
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

Then open <http://localhost:5173>. To put it online (on Render's free plan,
set up by `render.yaml`), follow [docs/DEPLOY.md](docs/DEPLOY.md).

## API

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/health` | anyone | Server and database status |
| GET | `/api/content/hub` | anyone | Sections, topic list, roadmap, lessons, search index |
| GET | `/api/content/topics/:slug` | anyone | One topic's full content |
| GET | `/api/content/lessons/:name` | anyone | One interactive lesson's markup |
| GET | `/api/content/interview` | anyone | Every interview question with its model answer |
| GET | `/api/content/tests`, `/tests/:id` | anyone | The section tests, then one test's questions |
| GET | `/api/content/projects` | anyone | The practice projects and their steps |
| GET | `/api/content/code`, `/code/:id` | anyone | Code examples, then one example's body |
| GET | `/api/content/labs`, `/labs/:id` | anyone | Hands-on labs, then one lab's body |
| GET | `/api/content/lab`, `/lab/:id` | anyone | The API Lab home, then one exercise (or `sandbox`) |
| GET | `/api/auth/me` | signed in | Your profile |
| GET | `/api/progress` | signed in | Topics studied, deck, quiz bests, activity, streak |
| PUT | `/api/progress/topics/:slug` | signed in | Mark studied, add to deck, record a quiz score |
| PUT | `/api/progress/last` | signed in | Remember the last topic opened |
| GET, PUT | `/api/notes/:slug` | signed in | Your notes for a topic |
| GET | `/api/content/cards/:slug` | anyone | One topic's flashcards, for practice |
| GET | `/api/review` | signed in | Today's cards: due ones, then new ones (up to 20 a day) |
| POST | `/api/review/cards/:cardId` | signed in | Answer a card (grade 0 to 3) and schedule it |
| GET | `/api/review/stats` | signed in | Answers given, and the cards you miss most |
| GET | `/api/interview` | signed in | Your interview answers and "I can answer this" marks |
| PUT | `/api/interview/:questionId` | signed in | Save an answer and/or the mark |
| GET | `/api/practice` | signed in | Your test scores and project steps done |
| POST | `/api/practice/tests/:id` | signed in | Record a finished test's score |
| PUT | `/api/practice/steps/:stepId` | signed in | Tick a project step off, or un-tick it |
| GET | `/api/lab` | signed in | Your API Lab results and saved code |
| POST | `/api/lab/results/:id` | signed in | Record a test run (passing tests) |
| PUT, DELETE | `/api/lab/saves/:key` | signed in | Save or remove lab code (`ex:<id>`, `proj:<id>`, `cur`) |
| POST | `/api/import` | signed in | Import progress from the original site |
| POST | `/api/usage/ping` | signed in | "Still here", with the seconds of use since the last ping |
| GET | `/api/admin/usage` | admin | Everyone's usage, for the site usage page |

Signed-in requests send the Supabase access token as `Authorization: Bearer`.

## Scripts

In `server/`:

- `npm run dev`: API with auto-reload
- `npm test`: API tests (no network or Supabase needed)
- `npm run db:migrate`: apply new SQL migrations
- `npm run content:extract`: rebuild `content/` from `prototype/site`
  (it also writes the API Lab engine to `client/src/lab/` and builds the
  topic lessons at the end)
- `npm run lessons:build`: rebuild only the topic lessons from
  `lessons-src/` (restart the API afterwards: it caches the hub)

In `client/`:

- `npm run dev`, `npm run build`, `npm run lint`

## Credits

Notes from [Backend Engineer's Guide](https://github.com/djeada/Backend-Engineers-Guide)
by Adam Djellouli, MIT License. Primers, quizzes, flashcards, interview
questions, projects, interactive lessons and this hub were added for study.
