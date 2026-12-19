# AutoBabbel

A personal, installable web app (PWA) for learning Swedish from French: one AI-written lesson a day. See [SPEC.md](SPEC.md) for the full specification.

**Status: milestones 1 and 2, the core loop and AI grading.** Generate today's lesson, play it, get a recap, everything stored on the device. Lessons include translation, error correction and free writing, corrected by the AI right after each answer; if a correction fails, the answer is kept and corrected again at the end of the lesson. Placement test, streaks, rewards and listening come in later milestones.

![Home](screenshots/02-home-ready.png) ![Exercise](screenshots/10-word-order-correct.png) ![Recap](screenshots/13-recap.png)

## Run it

```bash
npm install
npm run dev
```

Without an API key the app runs in **demo mode** with three built-in A1 lessons. Demo grading of written answers is crude: it compares with a reference answer, and accepts any free text that is long enough. Add a Claude API key in Réglages to get AI-generated lessons; the key stays in the browser's IndexedDB and is sent only to the Anthropic API.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Typecheck and build to `dist/` (static files, host anywhere) |
| `npm test` | Unit and component tests (Vitest) |
| `npm run e2e` | End-to-end tests in mobile Chromium (Playwright) |
| `npm run screenshots` | Walks through the app and saves every screen to `screenshots/` |
| `npm run check` | All of the above |
| `ANTHROPIC_API_KEY=... npm run live` | Three real, billed calls to the Claude API: a lesson, a correction, a recap |

`http://localhost:5173/#gallery` shows every exercise type in every state on one page.

## Layout

- `src/domain/` — pure logic: types, lesson validation, grading, progress, recap, learner summary
- `src/ai/` — AI providers (Claude, demo), prompts, output schemas
- `src/logic/session.ts` — generate today's lesson, grade an open answer, complete a lesson
- `src/storage/` — IndexedDB key-value store and typed repository
- `src/ui/` — screens and one component per exercise type
- `e2e/` — Playwright tests and the screenshot walkthrough
- `public/sw.js` — service worker for offline use

Adding an exercise type: a type in `domain/types.ts`, a case in `validate.ts` and `grading.ts`, a component in `ui/exercises/`, and an entry in `ai/schemas.ts` and `ai/prompts.ts`.
