import { newsOffers, type NewsOffer } from './summary';
import { describeGiven, describeQuestion } from './describe';
import { gradedExercises, score } from './progress';
import { latestResult, type Profile } from './placement';
import { buildRecapInput } from './recap';
import { EXERCISE_COUNT, isOpen, lessonId, type AudioClip, type NewsBroadcast, type LearnerSummary, type LessonRecord, type Settings } from './types';

const RECENT_LESSONS = 6;
const MAX_NOTEBOOK = 2500;

/** Everything the tutor reads before deciding what the next lesson should be. */
export interface ReflectionInput {
  today: string;
  level: string;
  skillLevels?: Record<string, string>;
  interests: string;
  /** The learner's chosen share of new material, 0 (pure consolidation) to 10 (all new). */
  novelty: number;
  exerciseCount: number;
  lessonsCompleted: number;
  /** `null` before the first lesson. */
  daysSinceLastLesson: number | null;
  lessonsAlreadyDoneToday: number;
  coveredTopics: string[];
  knownVocabulary: string[];
  /** Words the learner keeps forgetting in vocabulary reviews. */
  hardWords?: string[];
  weakPoints: { label: string; count: number; lastSeen: string }[];
  /** Recordings available for listening exercises in the next lesson. */
  audioClips: AudioClip[];
  /** News bulletins available for a listening comprehension. Only their summary is known. */
  news: NewsOffer[];
  placementTests: { date: string; level: string; justification: string; skills: Record<string, string> }[];
  /** Most recent last. Full detail: every mistake and every text the learner wrote. */
  recentLessons: {
    day: string;
    title: string;
    theme: string;
    level: string;
    topics: string[];
    /** The lesson's screens in order, by type, so the AI can see and avoid a routine. */
    shape: string[];
    score: string;
    mistakes: { question: string; given: string; expected: string; verdict: string; explanation: string }[];
    writing: { task: string; text: string; verdict: string; corrected?: string; comments?: string[] }[];
    recap: string;
    advice: string[];
  }[];
  /** The tutor's own notes from previous reflections. */
  notebook: string;
}

function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

function describeLesson(record: LessonRecord): ReflectionInput['recentLessons'][number] {
  const { lesson } = record;
  const s = score(record);
  const writing: ReflectionInput['recentLessons'][number]['writing'] = [];
  for (const exercise of gradedExercises(lesson)) {
    const result = record.results[exercise.id];
    if (!result || !isOpen(exercise) || result.evaluation.verdict === 'skipped') continue;
    writing.push({
      task: describeQuestion(exercise),
      text: describeGiven(exercise, result.answer),
      verdict: result.evaluation.verdict,
      corrected: result.evaluation.corrected,
      comments: result.evaluation.comments,
    });
  }
  return {
    day: lesson.day,
    title: lesson.title,
    theme: lesson.theme,
    level: lesson.level,
    topics: lesson.topics,
    shape: lesson.exercises.map((e) => e.type),
    score: `${s.correct}/${s.total}`,
    mistakes: buildRecapInput(record).mistakes.map(({ question, given, expected, verdict, explanation }) => ({
      question,
      given,
      expected,
      verdict,
      explanation,
    })),
    writing,
    recap: record.recap?.summary ?? '',
    advice: record.recap?.advice ?? [],
  };
}

/** `lessons` in any order; only completed ones are read. */
export function buildReflectionInput(
  settings: Settings,
  summary: LearnerSummary,
  profile: Profile,
  lessons: LessonRecord[],
  today: string,
  audioClips: AudioClip[] = [],
  news: readonly NewsBroadcast[] = [],
): ReflectionInput {
  const completed = lessons
    .filter((l) => l.status === 'completed')
    .sort((a, b) => a.lesson.createdAt.localeCompare(b.lesson.createdAt) || lessonId(a.lesson).localeCompare(lessonId(b.lesson)));
  const last = completed[completed.length - 1];
  const skills = latestResult(profile)?.skills;
  return {
    today,
    level: settings.level,
    ...(skills ? { skillLevels: skills } : {}),
    interests: settings.interests.trim(),
    novelty: clampNovelty(settings.novelty),
    exerciseCount: EXERCISE_COUNT[settings.lessonLength],
    lessonsCompleted: summary.lessonsCompleted,
    daysSinceLastLesson: last ? daysBetween(last.lesson.day, today) : null,
    lessonsAlreadyDoneToday: completed.filter((l) => l.lesson.day === today).length,
    coveredTopics: summary.topics.slice(-40),
    knownVocabulary: summary.vocabulary.slice(-200).map((p) => p.target),
    weakPoints: summary.weakPoints.slice(0, 12),
    audioClips,
    news: newsOffers(news),
    placementTests: profile.tests.slice(-2).map(({ date, level, justification, skills: s }) => ({
      date: date.slice(0, 10),
      level,
      justification,
      skills: s,
    })),
    recentLessons: completed.slice(-RECENT_LESSONS).map(describeLesson),
    notebook: summary.notebook ?? '',
  };
}

/** What the tutor decided after reading the learner's file. */
export interface LessonPlan {
  /** A few sentences to the learner: where they stand and why this lesson. */
  assessment: string;
  /** The tutor's updated private notes, carried to the next reflection. */
  notebook: string;
  theme: string;
  objectives: string[];
  /** New grammar points or notions to teach. */
  newPoints: string[];
  /** Earlier material to bring back, with the reason. */
  review: string[];
  difficulty: 'easier' | 'same' | 'harder';
  /** Free instructions for writing the lesson: exercise mix, traps to set, tone. */
  guidance: string;
}

export class PlanFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanFormatError';
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((s) => s !== '') : []);

export function parsePlan(raw: unknown): LessonPlan {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new PlanFormatError('Le plan n’est pas un objet.');
  }
  const r = raw as Record<string, unknown>;
  const assessment = str(r.assessment);
  const theme = str(r.theme);
  if (!assessment || !theme) throw new PlanFormatError('Le plan n’a pas de bilan ou de thème.');
  const difficulty = r.difficulty === 'easier' || r.difficulty === 'harder' ? r.difficulty : 'same';
  return {
    assessment,
    notebook: str(r.notebook).slice(0, MAX_NOTEBOOK),
    theme,
    objectives: strings(r.objectives).slice(0, 5),
    newPoints: strings(r.newPoints).slice(0, 5),
    review: strings(r.review).slice(0, 8),
    difficulty,
    guidance: str(r.guidance),
  };
}

/** The part of the plan the lesson writer needs. The notebook stays with the tutor. */
export function planForWriter(plan: LessonPlan): Omit<LessonPlan, 'notebook' | 'assessment'> {
  const { theme, objectives, newPoints, review, difficulty, guidance } = plan;
  return { theme, objectives, newPoints, review, difficulty, guidance };
}

export function clampNovelty(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 5;
  return Math.max(0, Math.min(10, n));
}
