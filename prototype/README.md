# Backend Hub

A light-theme study hub for backend engineering: 67 topics in 10 sections, animated walkthroughs, 698 flashcards with spaced repetition, 283 interview questions, 10 section tests, 12 practice projects, 8 interactive lessons, and an API Lab with 30 Express + PostgreSQL exercises that run in the browser.

## Run it

```bash
npm run dev          # http://localhost:5173
```

Needs Node 18+. No install is needed to run the site.

## Test it

```bash
npm install
npx playwright install chromium
npm test
```

## Work on it with Claude Code

```bash
cd backend-hub
claude
```

`CLAUDE.md` explains the layout and conventions. Slash commands:

- `/new-lesson redis`: build a new interactive lesson for a topic and wire it in
- `/add-cards web-sockets 10`: add flashcards for a topic
- `/check`: run the smoke test and fix what it finds

Notes content: [Backend Engineer's Guide](https://github.com/djeada/Backend-Engineers-Guide) by Adam Djellouli (MIT).
