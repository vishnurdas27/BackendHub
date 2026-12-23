# Backend Hub

A static study site for backend engineering, built for a PERN-stack developer (PostgreSQL, Express, React, Node).
Plain HTML, CSS and vanilla JS. No framework and no build step: `site/` is what gets served.

## Commands

- `npm run dev`: serve `site/` at http://localhost:5173 (zero-dependency Node server in `scripts/serve.mjs`). Always use a server; the API Lab loads WebAssembly and will not work from `file://`.
- `npm test`: Playwright smoke test. Opens every page at 1280px and 390px and fails on JS errors or sideways scrolling. Run `npx playwright install chromium` once first. To check only some pages: `npm test -- rest.html caching-lesson.html`.
- `npm run lessons`: regenerate the 5 newer interactive lessons from `tools/lessons/` (see below).

## Layout of `site/`

| What | Files |
|---|---|
| Home (roadmap, lessons, all topics) | `index.html` |
| 67 topic pages, in 10 sections | `<slug>.html`, e.g. `rest.html`, `caching-strategies.html` |
| Shared look and behaviour | `hub.css`, `hub.js` |
| All data: sections, topics, 698 flashcards, glossary, tests, 283 interview Qs, projects, search entries, lab list | `hub-data.js` (sets `window.HUB`) |
| Study tools | `dashboard.html`, `review.html` (spaced repetition), `interview.html`, `glossary.html`, `projects.html`, `test-01.html` … `test-10.html` |
| Interactive lessons, older style (standalone pages with their own CSS) | `rest-lesson.html`, `graphql-lesson.html`, `grpc-lesson.html` |
| Interactive lessons, newer style (hub chrome + `lessons.css` + `lessons.js`) | `caching-lesson.html`, `indexes-lesson.html`, `load-balancing-lesson.html`, `isolation-levels-lesson.html`, `tcp-http-lesson.html` |
| API Lab: write Express + PostgreSQL code that runs in the browser | `lab.html` (index), `lab-<exercise>.html` (30 exercises), `lab-sandbox.html`, `lab-core.js`, `lab-runtime.js`, `lab.css` |
| PostgreSQL in the browser | `pg/` is PGlite 0.5.7 (`@electric-sql/pglite`); `index.js` is lightly patched, `pglite-data.b64.txt` is the data bundle in base64 |
| Runnable code examples / hands-on labs | `code.html`, `labs.html` |

### How a topic page is put together
Each topic page has, in order: lesson banner (if a lesson exists) → beginner primer → animated walkthrough (`figure[data-viz]`, an inline JSON scene played by the engine in `hub.js`) → the notes → `section.extra` blocks (real-world cases, interview questions, project link) → quiz (`#quiz`) → flashcards and my notes. The left sidebar (all topics) and right "On this page" list are static HTML repeated on every topic page, so a change to the sidebar means editing every topic page (do it with a script).

### State and storage
`hub.js` keeps progress (`S.p`), notes (`S.n`) and lab progress (`S.l`) in `localStorage` under one key. When the page runs as a claude.ai artifact, `window.claude` exists and the same state also syncs to the artifact's database; buttons that ask Claude for feedback appear only there. Locally they stay hidden, and that is expected.

## Conventions

- **Light theme only** (the owner asked for it). Colours come from CSS variables in `hub.css` `:root`; each section has its own `--sc` / `--sc-bg` colour (see `HUB.sections`).
- Fonts: Bricolage Grotesque (headings), Atkinson Hyperlegible (body), JetBrains Mono (code), from Google Fonts.
- Beginner-friendly writing: short sentences, a concrete example for every idea, Indian context where natural (₹, Kochi, Zomato, Swiggy).
- Must work at phone width (390px) with no sideways scrolling. Tables, code and diagrams scroll inside their own `overflow-x:auto` box.
- Vanilla JS everywhere. The only outside library is CodeMirror 5 (from cdnjs) on the API Lab pages, plus PGlite in `pg/`.
- `hub.css` has short, generic class names (`.qq`, `.tiles`, `.why`, `.big`, `.lsn` …). Before adding a class in a lesson or page, grep `hub.css` to avoid a clash.
- New pages should include `<meta name="claude:search" content="…">` after `<title>` and load `hub-data.js` then `hub.js` at the end of `<body>`, so they get the top bar, Menu, search and progress.

## Adding things

- **A new interactive lesson**: write `tools/lessons/<name>.html` (sections as `<section class="ls-sec" id="…"><div class="ls-h"><span class="n">01</span><h2>…</h2></div>…`) and `tools/lessons/<name>.js` (use the helpers in `lessons.js`: `LSN.seg`, `LSN.range`, `LSN.chart`, `LSN.quiz`, `LSN.loop`, `LSN.rng`). Add an entry to `LESSONS` in `tools/lessons/mk.py`, then run `npm run lessons`. Then wire it in by hand: home card in `index.html` (`.lessons`), `NAV_LESSONS` and the roadmap `chk` list in `hub.js`, a search entry in `HUB.extra` in `hub-data.js`, a `.lesson-banner` on the topic page, and the ★ in the sidebar on every page. `tools/archive/integrate-lessons.py` shows exactly how this was done for the last five.
- **Flashcards / interview questions / tests**: edit `hub-data.js` (`cards`, `iv`, `tests`). Card format: `[id, front, backHTML]`.
- **An API Lab exercise**: copy an existing `lab-*.html`, change its exercise config (the JSON in `<script type="application/json" id="lab-ch">`: starter code, schema, tests), and add it to the lab list in `hub-data.js` (`/*LAB*/` block → `HUB_LAB`).

## tools/ and source/

- `tools/lessons/`: sources and generator for the five newer lessons (re-runnable).
- `tools/topic-content/s01.py … s10.py`: the content that was injected into topic pages (cases, interview Qs, cards, tests, projects). Already applied; kept as the readable source of that content.
- `tools/scenes.cjs`, `tools/viz.js`, `tools/viz.css`: the 67 animation scenes and the animation engine (already merged into the pages, `hub.js` and `hub.css`).
- `tools/archive/`: one-shot build scripts from earlier rounds. They have hard-coded paths and expect a pristine copy of the site, so do not re-run them; read them for reference only.
- `source/`: the original material: `Backend-Engineers-Guide.zip` (notes by Adam Djellouli, MIT licence, credited on every page) and the owner's REST and GraphQL notes.

## Live copy
A copy of this site also lives as a claude.ai artifact ("Backend Hub", owner-only). Changes made here do not update it automatically; ask Claude in the claude.ai app to update the artifact from these files if you want both in sync.
