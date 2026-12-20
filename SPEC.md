# AutoBabbel — Product Specification

Version 0.1 (draft)

## 1. Overview

AutoBabbel is a personal, single-user mobile app for learning Swedish from French. Each day the user generates one AI-written lesson, tailored to their level and their full learning history. The app is essentially a structured visual wrapper around an LLM tutor: the AI writes the lesson script, grades the answers, and explains the mistakes; the app renders it with a Babbel/Duolingo-style interface and keeps the state.

### Goals

- One short, personalised lesson per day, with more on demand.
- Lessons adapt to the user's CEFR level, past lessons and past mistakes.
- More varied exercise types than Babbel/Duolingo, including open-ended writing.
- Listening practice from real Swedish audio with transcripts.
- A streak system with daily rewards that keeps the user coming back.

### Non-goals

- Multiple users, accounts, sign-up, social features, leaderboards.
- Store distribution, monetisation, analytics.
- Other language pairs (Swedish from French only).
- Speech recognition / pronunciation scoring.
- AI-generated images, audio or video. All generated content is text.

## 2. Constraints

| ID | Constraint |
|----|------------|
| C1 | Single user, personal use only. No authentication. |
| C2 | Extremely lightweight: fast start, minimal dependencies, no backend to maintain beyond what the LLM call strictly requires. |
| C3 | Mobile first (portrait phone). Desktop is not a target. |
| C4 | Interface and explanations are in French; learning content is in Swedish. |
| C5 | All AI-generated content is text. Audio comes only from existing recordings (§7). |
| C6 | Running cost is limited to LLM API usage: a reflection and a lesson generation per lesson, plus grading calls. |

## 3. Core concepts

- **Learner profile** — current CEFR level (A1–C2), per-skill estimates (reading, writing, listening, grammar, vocabulary), known weak points, settings.
- **Lesson** — an ordered script of exercises generated on demand (usually once a day), with a theme and learning objectives.
- **Exercise** — one step of a lesson: a prompt, an expected answer or grading rubric, and the user's answer with its evaluation.
- **Recap** — the end-of-lesson summary of mistakes and advice.
- **History** — every past lesson, answer, evaluation and recap. It is the input for future generation.
- **Streak** — the count of consecutive scheduled days with a completed lesson.

## 4. Functional requirements

### 4.1 Daily lesson

| ID | Requirement |
|----|-------------|
| L1 | The home screen shows today's state: no lesson yet, lesson in progress, or lesson completed. |
| L2 | When no lesson is in progress, a **Generate** button asks the AI to build a lesson script. |
| L3 | Generation takes into account: current level, per-skill estimates, topics and vocabulary already covered, recurring mistakes, and the previous recaps. |
| L4 | A lesson includes a mix of new material and review of past mistakes. |
| L5 | A lesson targets roughly 10–15 minutes (about 8–12 exercises), and may include listening exercises on real recordings (§7), when the AI judges they serve the lesson. |
| L6 | The whole script is generated up front, so the lesson can then be played without waiting between exercises (except for AI-graded answers). |
| L7 | One lesson a day is the habit, but once it is finished the user can generate another, as many times as wanted. Only one lesson is in progress at a time; it can be resumed after closing the app. |
| L8 | Past lessons can be reopened read-only, with answers, corrections and recap. |
| L9 | If generation fails, the user sees a clear error and can retry. Nothing is lost. |
| L10 | An unfinished lesson can be dropped after confirmation: it and its answers are erased and leave no trace in the history or the learner's record. A new one can then be generated. |
| L11 | Generation has two steps. First the AI reviews the learner's record (level and per-skill estimates, recent lessons with every mistake and every written text and its correction, recurring weak points, test results, time since the last lesson, lessons already done today, and its own notebook) and produces a plan: an assessment, a theme, objectives, new points, points to review, a difficulty adjustment. Then it writes the lesson from that plan. The assessment is shown to the learner on the lesson card. If the first step fails, the lesson is written without a plan. |
| L12 | The AI keeps a short notebook about the learner, rewritten at each reflection and stored on the device, so that observations carry over beyond the recent lessons. |

### 4.2 Exercise types

The lesson script is a list of typed exercises. The app renders each type with a dedicated component. Minimum set:

| Type | Description | Grading |
|------|-------------|---------|
| Multiple choice | Pick the correct answer among options. | Local |
| Fill in the blank | Complete a sentence, by typing or choosing. | Local |
| Word ordering | Arrange shuffled words into a sentence. | Local |
| Matching | Pair Swedish and French items. | Local |
| Translation | Translate a sentence, either direction, free text. | AI |
| Error correction | Find and fix the mistake in a Swedish sentence. | AI |
| Reading comprehension | Read a short text, answer questions. | Local or AI |
| Listening comprehension | Listen to a clip, answer questions (§7). | Local or AI |
| Dictation | Listen to a clip, type what is heard. | Local (against transcript) |
| Free writing | Write a text following instructions (topic, length, structures to use). | AI |
| Lesson note | A short explanation of a grammar point or vocabulary set. No answer. | — |

| ID | Requirement |
|----|-------------|
| E1 | Locally graded exercises give instant feedback (correct / incorrect, with the right answer). |
| E2 | AI-graded exercises return: a verdict, a corrected version, and a short explanation in French of each mistake. |
| E3 | Grading of typed answers tolerates trivial differences (case, punctuation, spacing). Missing Swedish diacritics (å, ä, ö) are flagged as a mistake but distinguished from a wrong word. |
| E4 | The exercise schema is extensible: adding a new type requires a new schema entry and a new renderer, nothing else. |
| E5 | An exercise type unknown to the app is skipped rather than breaking the lesson. |

### 4.3 Recap

| ID | Requirement |
|----|-------------|
| R1 | Every completed lesson ends with an AI-written recap in French. |
| R2 | The recap lists each mistake made, the correction, and the rule or pattern behind it. |
| R3 | The recap gives concrete advice on what to improve, and highlights recurring mistakes across lessons. |
| R4 | The recap produces a structured summary (topics covered, new vocabulary, weak points) stored in history and reused for future generation. |

### 4.4 Level assessment

| ID | Requirement |
|----|-------------|
| A1 | The user can take a short placement test (about 10 minutes) at any time from the profile screen. It is proposed on first launch. |
| A2 | The test is adaptive: difficulty moves up or down with the answers, covering grammar, vocabulary, reading, writing, and listening. |
| A3 | The result is a CEFR rating from A1 to C2, with a short justification and per-skill estimates. |
| A4 | The result updates the learner profile and drives subsequent lessons. |
| A5 | Between tests, the AI may adjust per-skill estimates from lesson results, but the headline CEFR level only changes through a test. The app suggests a retest when lesson results consistently point to a different level. |
| A6 | The level history is kept and shown on the profile. |

### 4.5 Streaks and break days

| ID | Requirement |
|----|-------------|
| S1 | The streak is the number of consecutive scheduled days with a completed lesson. |
| S2 | In settings, the user picks recurring break days (weekdays). Break days neither break nor increase the streak. A lesson may still be done on a break day and counts as a bonus. |
| S3 | The user can also declare one-off breaks in advance (for example holidays) as a date range. |
| S4 | Missing a scheduled day resets the streak to zero. The longest streak is kept as a record. |
| S5 | The home screen shows the current streak and a calendar view of the last weeks. |
| S6 | A day runs on local device time, midnight to midnight. |

### 4.6 Rewards

| ID | Requirement |
|----|-------------|
| W1 | Completing a lesson that maintains or extends the streak unlocks a daily reward. |
| W2 | A reward is a short AI-generated piece: a fun fact about Sweden, a historical anecdote, an idiom, a cultural note, a proverb, a word with an interesting origin. |
| W3 | Rewards are written in Swedish at the user's level with a French translation, so they double as reading practice. |
| W4 | Rewards scale with the streak: milestone days (7, 30, 100, …) get a longer or more special reward. |
| W5 | Rewards never repeat. Unlocked rewards are kept in a browsable collection. |
| W6 | Rewards must be factual. The prompt instructs the AI to only use well-established facts. |

### 4.7 Settings

- Break days (weekdays) and one-off breaks.
- LLM API key.
- Lesson length preference (short / normal / long).
- Topics of interest, free text, used to theme lessons.
- Export and import of all data as a JSON file.
- Reset progress.

## 5. Screens

1. **Home** — streak, today's lesson state, Generate / Continue button, calendar.
2. **Lesson player** — one exercise per screen, progress bar, answer area, feedback panel, Next button.
3. **Recap** — score, mistakes and corrections, advice, then the reward.
4. **History** — list of past lessons, each reopenable.
5. **Rewards** — collection of unlocked facts.
6. **Profile** — CEFR level, per-skill estimates, level history, Take test button.
7. **Settings**.

Visual style follows the Babbel/Duolingo conventions: large touch targets, one task per screen, a progress bar, bold colour feedback for correct and incorrect, light celebration animations, rounded and friendly look. It must not copy either app's branding, mascot or assets.

## 6. AI integration

| ID | Requirement |
|----|-------------|
| I1 | The AI is called for: lesson generation, grading of open answers, recap, placement test, reward. |
| I2 | A fixed system prompt defines the tutor: a Swedish teacher for a French speaker, explaining in French, following CEFR descriptors. |
| I3 | Every AI output consumed by the app is structured JSON validated against a schema. An invalid response triggers one automatic retry, then an error. |
| I4 | The context sent for generation is a compact learner summary, not the raw history: profile, covered topics, vocabulary list, top recurring mistakes, last few recaps. The summary is updated after each lesson (R4) so context size stays bounded as history grows. |
| I5 | To limit calls, open answers within a lesson may be graded in a single batch at the end, together with the recap, when instant feedback is not needed for the next exercise. |
| I6 | For listening exercises, the app passes the transcript of the selected clip to the AI, which writes the questions. The AI never invents audio content. |

## 7. Listening content

Listening exercises use existing recordings that come with a transcript.

**In use: FLEURS (Google), Swedish part, CC BY 4.0.** 949 read sentences of 4 to 22 words (news and encyclopedia style, several speakers, normal speed) are shipped with the app as compressed audio (25 MB in all, loaded one clip at a time) with an index of their transcripts. For each lesson the app draws 16 recordings short enough for the level and not heard yet, and gives their transcripts to the AI, which decides whether and how to use them. Any exercise except a note can be done on a recording (the transcript stays hidden until the answer), and a dictation exercise is corrected on the device word by word. Because the sentences are demanding, the task is adapted to the level, not the recording. A lesson's recordings are downloaded when it is generated so it can be played offline.

**In use for news: Klartext, Sveriges Radio.** Klartext is a five-minute news bulletin in simple Swedish, aired on weekdays. When a lesson is generated with the AI, the app asks Sveriges Radio's open API for the latest bulletins and offers the AI the two most recent ones not listened to yet (at most six days old), with their official summary of the day's stories. The API provides the audio and that summary, but no transcript, so the AI only asks what the summary lets it know for certain, or asks the learner to retell what was understood; the grader is told the same. The audio is streamed from Sveriges Radio, never stored or republished by the app. The API is documented by Sveriges Radio as no longer maintained: if it stops answering, lessons are written without news.

Other sources, as checked in December 2026:

| Source | Finding |
|--------|---------|
| Tatoeba | Checked: only 206 Swedish sentences have audio, two words long on average, one speaker, no reuse licence. Not usable. |
| Mozilla Common Voice (Swedish) | CC0, short everyday sentences: the best fit for beginners. Not checked: the dataset needs an account to download and could not be fetched. Could be added to the shipped corpus the same way as FLEURS. |
| Wikimedia Commons / Lingua Libre | Single-word pronunciations under free licences. Not checked. Would suit vocabulary and sound discrimination. |
| Sveriges Radio — Radio Sweden på lätt svenska | Checked: ten-minute daily bulletin, audio available through the same API, but its description only names the authors, so there is nothing to build questions on. The website refuses automated access. |
| 8 Sidor, LibriVox | Not checked. |

| ID | Requirement |
|----|-------------|
| A-1 | Each clip is stored as a catalogue entry: audio URL, transcript, duration, estimated level, source and licence. |
| A-2 | The catalogue is a small static index shipped with the app or fetched on demand. Audio is streamed, not bundled. |
| A-3 | Player controls: play/pause, replay, slow speed (0.75×). |
| A-4 | The transcript is hidden during the exercise and revealed with the correction. |
| A-5 | A clip is not reused within a configurable window. |
| A-6 | If no audio source is reachable, the lesson is generated without listening exercises. |
| A-7 | Optional fallback: the device's built-in Swedish text-to-speech reads AI-written text. Used only when no suitable real recording exists for the level. |

## 8. Data and storage

- All data lives on the device. No server-side database.
- Stored entities: profile, settings, lessons (script, answers, evaluations, recap), learner summary, level history, streak state, rewards, used audio clips.
- Full JSON export and import, as the only backup and device-migration mechanism.
- The API key is stored on the device only.

## 9. Technical direction (proposed)

To be confirmed, chosen for minimal weight and maintenance:

- **Installable web app (PWA)**: static site, added to the phone's home screen, no app store. Works on iOS and Android.
- **No backend**: the app calls the LLM API directly from the device with the user's own key. Acceptable because the app is single-user and the key never leaves the user's phone.
- **Local storage** in IndexedDB.
- **Small footprint**: a light UI framework or none, no heavy component library.
- **Offline**: past lessons, rewards and an already-generated lesson are available offline. Generation, AI grading and audio require a connection.

## 10. Open questions

1. PWA, or a native app for one platform? Which phone is targeted?
2. Which LLM provider and model?
3. Is instant AI feedback wanted after each open answer, or is batch grading at the end of the lesson acceptable (cheaper and faster to play)?
4. Should a missed day reset the streak outright, or should there be a limited "streak freeze"?
5. Should vocabulary get a dedicated spaced-repetition review outside the daily lesson, or is in-lesson review enough?
6. Which audio sources are retained after the licence and access check in §7?
7. Is device text-to-speech acceptable as a listening fallback (A-7)?

## 11. Suggested milestones

1. **Core loop** — generate lesson, play locally graded exercises, recap, local storage.
2. **AI grading** — translation, error correction, free writing.
3. **Placement test** and learner profile.
4. **Streaks, break days and rewards.**
5. **Listening** — audio catalogue, listening and dictation exercises.
6. **Polish** — animations, history, export/import, offline.
