# AutoBabbel

A personal, installable web app (PWA) for learning Swedish from French: AI-written lessons, one a day or more. See [SPEC.md](SPEC.md) for the full specification.

**Status: milestones 1 to 4 and listening.** The core loop (generate today's lesson, play it, get a recap, everything stored on the device), AI grading of translation, error correction and free writing, and the placement test. Before each lesson the AI first reviews the learner's record (recent lessons with every mistake and written text, test results, its own running notes) and plans the lesson; several lessons can be done in a day and an unfinished one can be dropped. Lessons can include listening on real recordings: the AI is offered recordings suited to the level, any exercise can be done by ear, and dictations are corrected on the device. A lesson can also be built on the day's news: the latest Klartext bulletin of Sveriges Radio is streamed in the lesson and questioned from its official summary (there is no transcript). Streaks: the streak counts consecutive scheduled days with a completed lesson, with recurring break weekdays and one-off breaks set in the settings, a record and a five-week calendar on the home screen. The first lesson completed each day unlocks a reward written by the AI (a short Swedish text about Sweden with its French translation, longer on milestone days, never repeated), kept in the Collection tab. Retest suggestion: when the last four or five lessons at the current level score 90 % or more, or 50 % or less, the home screen suggests retaking the placement test. Reminder: a daily push notification at a chosen hour when the day's lesson is not done. The phone subscribes to web push with keys it generates itself; the hourly workflow `.github/workflows/reminder.yml` sends the push during the chosen hour, using the `REMINDER_CONFIG` repository secret copied from the app's settings; the service worker shows it only if reminders are on, no lesson is finished today and it is not a break day. Backup: the settings screen exports all data (never the API key) to a JSON file and restores it, replacing the device's data.

**Languages.** The app teaches Swedish, English or French, with its screens and the teacher's explanations in any other of the three. Each language learned has its own lessons, level, words, rewards and streak (`<language>/…` keys in the store; `src/storage/migrate.ts` converts older data, and backups carry the data version). The language learned is chosen from the bubble at the top right of the home screen, the app's language in the settings. What depends on a language is described in `src/lang/packs.ts`; interface texts are French in the code and translated in `src/i18n/en/` and `src/i18n/sv/`. Without an API key, example lessons exist only for Swedish explained in French.

The recordings in `public/audio/<language>/` are sentences from the [FLEURS](https://huggingface.co/datasets/google/fleurs) corpus (Google), licensed CC BY 4.0, re-encoded to Opus (949 Swedish, 950 English, 863 French); each folder's `index.json` lists the transcripts. `scripts/fetch_clips.py` builds a language's folder. The Android app does not carry them: it fetches them from the site.

News for listening: Klartext (Sveriges Radio) for Swedish, « Journal en français facile » (RFI) for French, « Simple English News Daily » for English. `.github/workflows/news.yml` publishes automatic transcripts for the Swedish and French bulletins and, for the two podcasts, the list of recent bulletins (`public/news/<language>/index.json`, written by `scripts/podcast_news.py`). The English podcast is not transcribed, as its makers sell their transcripts.

The placement test has three stages of four questions. Each stage aims at a level chosen from the answers to the previous one, the last question is a short free text, and the AI then rates the level from A1 to C2 with a justification and an estimate per skill. If the AI cannot rate, the app estimates the level itself and says so. The result sets the level used for lessons and is kept in a level history. Listening is not tested yet.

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
| `ANTHROPIC_API_KEY=... npm run live` | Six real, billed calls to the Claude API: a reflection, a lesson, a correction, a recap, a test stage and a test rating |

`http://localhost:5173/#gallery` shows every exercise type in every state on one page.

## Layout

- `src/domain/` — pure logic: types, lesson validation, grading, progress, recap, learner summary
- `src/ai/` — AI providers (Claude, demo), prompts, output schemas
- `src/logic/session.ts` — reflect then generate a lesson, drop one, grade an open answer, complete a lesson (the reflection's input and plan are in `src/domain/reflection.ts`)
- `src/logic/placement.ts` — start, continue and rate the placement test (rules in `src/domain/placement.ts`)
- `src/storage/` — IndexedDB key-value store and typed repository
- `src/ui/` — screens and one component per exercise type
- `e2e/` — Playwright tests and the screenshot walkthrough
- `public/sw.js` — service worker for offline use

Adding an exercise type: a type in `domain/types.ts`, a case in `validate.ts` and `grading.ts`, a component in `ui/exercises/`, and an entry in `ai/schemas.ts` and `ai/prompts.ts`.

## News transcripts

`.github/workflows/news.yml` runs `scripts/transcribe_news.py` a few times a day: it transcribes the latest Klartext bulletins with the KB-Whisper speech model and commits one file per bulletin to `public/news/`. The app reads them when it prepares a lesson; without a file, the lesson works from the official summary alone.

## Lesson prepared ahead

With a GitHub token entered in Réglages, the phone leaves a copy of the learner's file in `data/dossier.json` of this (private) repository. During the reminder hour, `.github/workflows/reminder.yml` builds `scripts/prepare-lesson.ts` (the app's own generation code, run in Node), writes the lesson to `data/prepared.json` with the `ANTHROPIC_KEY` secret, then sends the reminder. The app picks the lesson up when it opens. `data/` is never published on the site. The workflow's `dry_run` input writes a lesson from `scripts/sample-dossier.json` and stores nothing.

## Android app

The same web app is wrapped with Capacitor into an APK (`android/`, `capacitor.config.json`).

- **Build:** `.github/workflows/android.yml` is run by hand, when a new version is asked for; it builds the APK and attaches `autobabbel.apk` to the `android` release of the repository. There is no Android SDK in the cloud session, so the build runs on GitHub only.
- **Locally:** Node 24, Java 21 and the Android SDK, then `npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)`.
- **What differs inside the app** (`src/logic/platform.ts`, `src/native/bridge.ts`): reminders are planned on the phone (`src/domain/schedule.ts`) instead of pushed from GitHub; a guide at opening asks for the permissions they need (`src/ui/Setup.tsx`, `AppSetupPlugin.java`); a backup is exported through the share sheet; news transcripts are read from the published site.
- **Morning lesson:** an alarm at the reminder hour (`Prepare.java`, `PrepareReceiver.java`) starts `PrepareService.java`, which loads the app's page unseen at `https://localhost/index.html#prepare`. That page shares the app's stored data, runs `src/logic/background.ts`, and reports `ready`, `waiting` or `none`; the service then shows the reminder. The Android app uses no GitHub token.
- **Updates:** the build uploads `autobabbel.apk` and `version.json` to the release, and the Pages deploy copies both to `android/` on the site. The app compares its build number with `android/version.json` (`src/logic/update.ts`).
- **Signing:** every build is signed with the debug key in `android/app/signing/`, whose password is the standard `android`. It is not a secret: it only keeps the signature the same from one build to the next, which Android requires to install an update over the app.

## Pictures of words

The app shows a photo or a pictogram for words that can be shown, so that a word is tied to the thing and not to its translation: in the sheet of a touched word, in reviews (a well-known word is asked from its picture alone), as the options of a choice, above an instruction, on a note's vocabulary board and on the recap's board of the lesson's words.

`src/logic/images.ts` looks a word up in this order: the article bearing its name in the Wikipedia of the language learned (through Wikidata; a name with several meanings gives nothing rather than a wrong picture), then the English Wikipedia article the tutor named for it, then an ARASAAC pictogram by the tutor's keyword. What is found is remembered on the device; the service worker keeps the image files. Only the word looked up is sent. Tests and automated browsers never call the real services. Photos are credited to their author and licence; pictograms are by Sergio Palao for ARASAAC (CC BY-NC-SA, non-commercial use). Pictures can be turned off in the settings.

A word the tutor gave no picture for is also looked up as an ARASAAC pictogram named exactly after its translation. The tutor is asked for a concrete scene that evokes an abstract word. Picture files are kept in the Cache API (600 at most), so that they are downloaded once, also in the Android app. A source that does not answer is passed over for the next one.

## AI services

The learner brings their own key, entered in Réglages or through the "Brancher une IA" guide on the home screen: Claude (`src/ai/claude.ts`), or ChatGPT or DeepSeek through one OpenAI-compatible client (`src/ai/compat.ts`). Each service uses a main model for lessons and corrections and a small one for the recap, a touched word and conversation replies. For ChatGPT and DeepSeek the model is picked at run time from the service's own list, in the order of preference written in `compat.ts`.
