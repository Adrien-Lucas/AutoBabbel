import type { Assessment, SubLevels } from './levels';
import type { Recall, Repair } from './repairs';
import type { Line } from './conversation';
import type { BreakRange, StreakState } from './streak';
import type { Lang } from '../lang/langs';
import type { Memory } from './memory';
import type { SkillBook } from './skills';
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

export type LessonLength = 'short' | 'normal' | 'long';

export const EXERCISE_COUNT: Record<LessonLength, number> = { short: 6, normal: 10, long: 14 };

/** The time a lesson of each length should take, in minutes: what the tutor is given as a budget. */
export const LESSON_MINUTES: Record<LessonLength, number> = { short: 8, normal: 15, long: 25 };
/** The most screens a lesson has, whatever is added to what the tutor writes. */
export const LESSON_SCREENS: Record<LessonLength, number> = { short: 7, normal: 12, long: 18 };

/**
 * What the tutor gives to find a picture of a word: the title of the English
 * Wikipedia article about the thing, in the sense meant, and a keyword or two
 * in English for a pictogram. Either can be missing.
 */
export interface ImageHint {
  wiki?: string;
  picto?: string;
}

export interface WordPair {
  target: string;
  native: string;
  /** Present when the word can be shown: see `logic/images`. */
  image?: ImageHint;
  /** A noun's plural, when it is worth learning with the word. */
  plural?: string;
}

/** A recording attached to an exercise. The transcript stays hidden until the exercise is answered. */
export interface AudioClip {
  id: string;
  text: string;
  seconds: number;
  /** How hard the sentence itself is, judged on its text: the level from which it can be followed by ear. */
  level?: Cefr;
}

/** One stretch of a bulletin as a speech-recognition model heard it. */
export interface TranscriptSegment {
  /** Seconds from the start of the bulletin. */
  start: number;
  text: string;
}

/** A news bulletin from Sveriges Radio, streamed from its site, with its official summary and, when one was made, an automatic transcript. */
export interface NewsBroadcast {
  /** `sr-` followed by the episode id for Sveriges Radio; a podcast's short name and a hash otherwise. */
  id: string;
  program: string;
  title: string;
  /** Day it was aired, `YYYY-MM-DD`. */
  date: string;
  summary: string;
  seconds: number;
  audioUrl: string;
  pageUrl: string;
  /** Automatic transcript: close to what is said, but names and numbers may be wrong. */
  transcript?: TranscriptSegment[];
}

interface ExerciseBase {
  /** When present, the exercise is about this news bulletin, to be listened to first. */
  news?: NewsBroadcast;
  /** When present, the exercise is done by ear: a player is shown above it. */
  audio?: AudioClip;
  /** Assigned by the app when the lesson is validated. */
  id: string;
  /** Instruction shown above the exercise, in French. */
  prompt: string;
  /** A picture shown above the instruction, without a caption: something to name, to describe, or the setting. */
  image?: ImageHint;
  /** Rule or reminder shown with the correction, in French. */
  explanation?: string;
  /** The rules of the language this exercise was written to work on, by id (see `lang/skills`). */
  skills?: string[];
  /** When the exercise brings back a past mistake: the id of that repair (see `repairs`). */
  repair?: string;
  /** For a repair: what is recalled before it is answered. Set by the app, never by the tutor. */
  recall?: Recall;
}

/** A short lesson on a grammar point or vocabulary set. Nothing to answer. */
export interface NoteExercise extends ExerciseBase {
  type: 'note';
  title: string;
  body: string;
  examples: WordPair[];
}

export interface MultipleChoiceExercise extends ExerciseBase {
  type: 'multiple_choice';
  /** Optional sentence or word the question is about. */
  question?: string;
  options: string[];
  /** One picture per option: the options are then shown as pictures, their text only once answered. */
  pictures?: ImageHint[];
  /** Index of the correct option. */
  answer: number;
}

export interface FillBlankExercise extends ExerciseBase {
  type: 'fill_blank';
  /** Sentence containing exactly one `___`. */
  sentence: string;
  /** Accepted answers. The first one is shown as the correction. */
  answers: string[];
  /** When present, the user picks among these instead of typing. */
  options?: string[];
  translation?: string;
}

export interface WordOrderExercise extends ExerciseBase {
  type: 'word_order';
  /** Sentence to rebuild, shown in French. */
  source: string;
  /** Words in the correct order. */
  words: string[];
  /** Extra wrong words mixed into the bank. */
  distractors: string[];
  /** Other accepted full sentences. */
  alternatives: string[];
}

export interface MatchingExercise extends ExerciseBase {
  type: 'matching';
  pairs: WordPair[];
}

/** Write down what the recording says. Graded on the device, word by word. */
export interface DictationExercise extends ExerciseBase {
  type: 'dictation';
  audio: AudioClip;
  /** French translation of the recording, shown with the correction. */
  translation?: string;
}

/** Translate a sentence, free text. Graded by the AI. */
export interface TranslationExercise extends ExerciseBase {
  type: 'translation';
  /** `to-target`: the learner writes Swedish. `to-native`: the learner writes French. */
  direction: 'to-target' | 'to-native';
  source: string;
  /** A model answer. Other correct translations are accepted by the AI. */
  reference: string;
}

/** Find and fix the mistake in a Swedish sentence. Graded by the AI. */
export interface ErrorCorrectionExercise extends ExerciseBase {
  type: 'error_correction';
  /** Swedish sentence containing a mistake. */
  sentence: string;
  reference: string;
}

/** Write a short text following instructions. Graded by the AI. */
export interface FreeWritingExercise extends ExerciseBase {
  type: 'free_writing';
  /** What to write about, in French. */
  instructions: string;
  /** Words or structures to use. */
  guidance: string[];
  minWords: number;
}

/** A written role play with the tutor, a few replies long. Graded by the AI as a whole. */
export interface ConversationExercise extends ExerciseBase {
  type: 'conversation';
  /** The situation and the learner's role, in French. */
  scenario: string;
  /** Who the tutor plays, in French. */
  partner: string;
  /** What the learner should manage to do, in French. */
  goals: string[];
  /** The tutor's first line, in Swedish. */
  opening: string;
  /** Replies the learner writes. */
  turns: number;
}

/** Rewrite a sentence as asked: in the past, in the negative, starting with another word… Graded by the AI. */
export interface TransformExercise extends ExerciseBase {
  type: 'transform';
  /** The sentence to start from, in the language learned. */
  sentence: string;
  /** What to do with it, in the learner's language. */
  instruction: string;
  /** A model answer. */
  reference: string;
}
/** A short text with several gaps to fill by typing. Graded on the device, gap by gap. */
export interface ClozeExercise extends ExerciseBase {
  type: 'cloze';
  /** The text, each gap written `___`. */
  text: string;
  /** For each gap, in order, the accepted answers; the first is shown as the correction. */
  answers: string[][];
  translation?: string;
}
/** A quick round on the gender of nouns, put together by the app from the learner's own words. */
export interface GenderExercise extends ExerciseBase {
  type: 'gender';
  /** The articles to choose between: « en », « ett ». */
  choices: string[];
  items: { word: string; native: string; answer: number }[];
}
export type OpenExercise = TranslationExercise | ErrorCorrectionExercise | TransformExercise | FreeWritingExercise | ConversationExercise;
export type LocalExercise =
  | MultipleChoiceExercise
  | FillBlankExercise
  | WordOrderExercise
  | MatchingExercise
  | DictationExercise
  | ClozeExercise
  | GenderExercise;

export type Exercise = NoteExercise | LocalExercise | OpenExercise;

export type ExerciseType = Exercise['type'];
export type GradedExercise = LocalExercise | OpenExercise;

export const OPEN_TYPES = ['translation', 'error_correction', 'transform', 'free_writing', 'conversation'] as const;

export function lessonId(lesson: Lesson): string {
  return lesson.id ?? lesson.day;
}

export function isOpen(exercise: Exercise): exercise is OpenExercise {
  return (OPEN_TYPES as readonly string[]).includes(exercise.type);
}

export interface Lesson {
  /** Storage id. Absent on the first lesson of a day, whose id is the day itself. */
  id?: string;
  /** Local day key, `YYYY-MM-DD`. A day can hold several lessons. */
  day: string;
  /** The tutor's word to the learner on why this lesson, from the reflection before writing it. */
  teacherNote?: string;
  /** The kind of lesson the tutor chose (see `FORMS`), and what it set out to teach that was new. */
  form?: string;
  newPoints?: string[];
  /** Of the words the app asked to bring back, how many the lesson used. */
  reused?: { asked: number; used: number };
  createdAt: string;
  level: Cefr;
  title: string;
  theme: string;
  objectives: string[];
  topics: string[];
  vocabulary: WordPair[];
  exercises: Exercise[];
}

export type Answer =
  | { type: 'multiple_choice'; choice: number }
  | { type: 'fill_blank'; text: string }
  /** `tries`: 2 when the sentence was rebuilt at the second attempt. */
  | { type: 'word_order'; words: string[]; tries?: number }
  | { type: 'cloze'; texts: string[] }
  /** The article picked for each word, as an index in `choices`. */
  | { type: 'gender'; picks: number[] }
  /** Wrong pairings attempted before all pairs were matched: [svIndex, frIndex]. */
  | { type: 'matching'; mistakes: [number, number][] }
  | { type: 'dictation'; text: string }
  | { type: Exclude<OpenExercise['type'], 'conversation'>; text: string }
  | { type: 'conversation'; lines: Line[] }
  /** No answer: the recording was too bad to be heard. */
  | { type: 'skipped' };

/**
 * `accent`: only Swedish diacritics (å, ä, ö) are missing or wrong.
 * `partial`: an open answer that is understandable but has real mistakes.
 * `pending`: an open answer saved without correction because the AI was unreachable.
 * `skipped`: a listening exercise given up because its recording was inaudible.
 */
export type Verdict = 'correct' | 'accent' | 'partial' | 'wrong' | 'pending' | 'skipped';

/** False for answers that count neither for nor against: not corrected yet, or skipped. */
export const counts = (verdict: Verdict | undefined): boolean => verdict !== 'pending' && verdict !== 'skipped';

export interface Evaluation {
  verdict: Verdict;
  correct: boolean;
  /** AI grading only: the learner's text, corrected. */
  corrected?: string;
  /** For each mistake of `faults`, whether the learner then fixed it without seeing the answer. */
  fixed?: boolean[];
  /** AI grading only: one short explanation per mistake, in French. */
  comments?: string[];
  /** AI grading only: each mistake on its own, filed under a rule. */
  faults?: Fault[];
  /** AI grading of a text or a conversation: marks out of 5. */
  scores?: Scores;
  /** AI grading: how much of the answer is right, out of 100. */
  quality?: number;
}

/** One mistake in a written answer. */
export interface Fault {
  /** The learner's words, as written. */
  quote: string;
  /** The same words, corrected. */
  fix: string;
  /** The rule, in the learner's language. */
  rule: string;
  /** A clue that points at the mistake without giving the correction. */
  hint?: string;
  /** Id of the rule broken (see `lang/skills`), when the mistake falls under one. */
  skill?: string;
}

/** How a text did, each mark from 0 to 5. */
export interface Scores {
  /** Is the message understood, and the task done? */
  message: number;
  grammar: number;
  vocabulary: number;
}

export interface ExerciseResult {
  answer: Answer;
  evaluation: Evaluation;
}

export interface RecapMistake {
  exerciseId: string;
  question: string;
  given: string;
  expected: string;
  verdict: Verdict;
  explanation: string;
}

export interface Recap {
  /** `local` when the AI recap failed and the app built a plain one. */
  source: 'ai' | 'local';
  summary: string;
  mistakes: RecapMistake[];
  advice: string[];
  weakPoints: string[];
  /** Ids of the rules this lesson's answers broke. Absent on lessons older than the skill book. */
  skills?: string[];
  /** Labels of the error notebook that say the same thing, to fold into one. */
  merges?: { keep: string; drop: string[] }[];
}

export interface LessonRecord {
  lesson: Lesson;
  /** Index of the exercise currently shown. */
  position: number;
  results: Record<string, ExerciseResult>;
  status: 'in_progress' | 'completed';
  /** When the learner first acted in the lesson. Absent on lessons older than this field. */
  startedAt?: string;
  completedAt?: string;
  /** Time actively spent on the lesson screen, pauses left out. */
  activeMs?: number;
  recap?: Recap;
  /** A checkpoint lesson: what the tutor then said of the learner's levels. */
  assessment?: Assessment;
}

export interface Settings {
  /** Empty: the app runs in demo mode with built-in lessons. */
  apiKey: string;
  /** Level in the language being learned: each language has its own. */
  level: Cefr;
  lessonLength: LessonLength;
  interests: string;
  /** Weekdays off, 0 = Sunday … 6 = Saturday. */
  breakDays: number[];
  /** One-off breaks declared in advance. */
  breaks: BreakRange[];
  /** Daily reminder, sent as a push during that hour (0-23, local time). */
  reminder: { enabled: boolean; hour: number };
  /** Share of new material in lessons, 0 (pure consolidation) to 10 (all new). */
  novelty: number;
  /** Words in a vocabulary review session. */
  reviewSize: number;
  /** A short sound when an answer is corrected and when a lesson ends. */
  sound: boolean;
  /** Pictures of words, looked up on Wikimedia and ARASAAC. Absent means on. */
  images?: boolean;
  /** GitHub token for the lesson prepared ahead. Like the API key, it never leaves this device except to reach GitHub. */
  githubToken: string;
  /** The language of the app itself, in which the tutor explains. */
  appLang: Lang;
  /** The language being learned. Never the app's own. */
  learning: Lang;
  /** The AI service the key above belongs to. */
  provider: AiService;
  /** Keys entered for the other services, so that switching back does not lose them. Never part of a backup. */
  keys: Partial<Record<AiService, string>>;
}

export type AiService = 'claude' | 'openai' | 'deepseek';
export const AI_SERVICES: AiService[] = ['claude', 'openai', 'deepseek'];
export const serviceOf = (value: unknown): AiService => (AI_SERVICES.includes(value as AiService) ? (value as AiService) : 'claude');

/** Changes the service, putting the current key aside and bringing back the one entered for the new service. */
export function switchService(settings: Settings, to: AiService): Settings {
  const from = serviceOf(settings.provider);
  if (from === to) return settings;
  const keys = { ...(settings.keys ?? {}), [from]: settings.apiKey };
  return { ...settings, provider: to, apiKey: keys[to] ?? '', keys };
}

export type ModelChoice = 'sonnet' | 'opus';

/** The API model behind each choice. */
export const MODEL_IDS: Record<ModelChoice, string> = { sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-5' };

export const modelId = (choice: unknown): string => MODEL_IDS[choice === 'opus' ? 'opus' : 'sonnet'];

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  level: 'A1',
  lessonLength: 'normal',
  interests: '',
  breakDays: [],
  breaks: [],
  reminder: { enabled: false, hour: 19 },
  novelty: 5,
  reviewSize: 15,
  sound: true,
  githubToken: '',
  appLang: 'fr',
  learning: 'sv',
  provider: 'claude',
  keys: {},
};

export interface WeakPoint {
  label: string;
  count: number;
  lastSeen: string;
}

/** Compact memory of the learner, sent to the AI instead of the raw history. */
export interface LearnerSummary {
  lessonsCompleted: number;
  topics: string[];
  vocabulary: WordPair[];
  weakPoints: WeakPoint[];
  recentRecaps: { day: string; title: string; score: string; summary: string }[];
  /** The tutor's single free-form notebook of earlier versions: read once, to start the memory. */
  notebook?: string;
  /** What the tutor remembers of the learner, rewritten at each reflection. */
  memory?: Memory;
  /** What the answers show, rule by rule. Absent until the first lesson planned with the skill book. */
  skills?: SkillBook;
  /** Mistakes waiting to be brought back (see `repairs`). */
  repairs?: Repair[];
  /** The learner's level in four parts, once the tutor or a test has given them (see `levels`). */
  levels?: SubLevels;
  /** The tutor's verdict at each checkpoint lesson, oldest first. */
  assessments?: Assessment[];
  /** Recordings already played in finished lessons, oldest first. */
  heardClips?: string[];
  /** Recordings the learner found inaudible: never offered again. */
  badClips?: string[];
  /** Absent on data older than the streak: rebuilt from the lesson history. */
  streak?: StreakState;
}

export const EMPTY_SUMMARY: LearnerSummary = {
  lessonsCompleted: 0,
  topics: [],
  vocabulary: [],
  weakPoints: [],
  recentRecaps: [],
};
