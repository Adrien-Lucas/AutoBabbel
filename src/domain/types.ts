export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Cefr = (typeof CEFR_LEVELS)[number];

export type LessonLength = 'short' | 'normal' | 'long';

export const EXERCISE_COUNT: Record<LessonLength, number> = { short: 6, normal: 10, long: 14 };

export interface WordPair {
  sv: string;
  fr: string;
}

interface ExerciseBase {
  /** Assigned by the app when the lesson is validated. */
  id: string;
  /** Instruction shown above the exercise, in French. */
  prompt: string;
  /** Rule or reminder shown with the correction, in French. */
  explanation?: string;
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

export type Exercise =
  | NoteExercise
  | MultipleChoiceExercise
  | FillBlankExercise
  | WordOrderExercise
  | MatchingExercise;

export type ExerciseType = Exercise['type'];
export type GradedExercise = Exclude<Exercise, NoteExercise>;

export interface Lesson {
  /** Local day key, `YYYY-MM-DD`. One lesson per day. */
  day: string;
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
  | { type: 'word_order'; words: string[] }
  /** Wrong pairings attempted before all pairs were matched: [svIndex, frIndex]. */
  | { type: 'matching'; mistakes: [number, number][] };

/** `accent`: only Swedish diacritics (å, ä, ö) are missing or wrong. */
export type Verdict = 'correct' | 'accent' | 'wrong';

export interface Evaluation {
  verdict: Verdict;
  correct: boolean;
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
}

export interface LessonRecord {
  lesson: Lesson;
  /** Index of the exercise currently shown. */
  position: number;
  results: Record<string, ExerciseResult>;
  status: 'in_progress' | 'completed';
  completedAt?: string;
  recap?: Recap;
}

export interface Settings {
  /** Empty: the app runs in demo mode with built-in lessons. */
  apiKey: string;
  level: Cefr;
  lessonLength: LessonLength;
  interests: string;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  level: 'A1',
  lessonLength: 'normal',
  interests: '',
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
}

export const EMPTY_SUMMARY: LearnerSummary = {
  lessonsCompleted: 0,
  topics: [],
  vocabulary: [],
  weakPoints: [],
  recentRecaps: [],
};
