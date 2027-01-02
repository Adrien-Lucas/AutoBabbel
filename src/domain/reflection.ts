import { checkpointDue } from './checkpoint';
import type { Assessment, SubLevels } from './levels';
import { newsOffers, type NewsOffer } from './summary';
import { describeGiven, describeQuestion } from './describe';
import { gradedExercises, score } from './progress';
import { latestResult, type Profile } from './placement';
import { buildRecapInput } from './recap';
import { LESSON_MINUTES, isOpen, lessonId, type AudioClip, type NewsBroadcast, type LearnerSummary, type LessonRecord, type Scores, type Settings } from './types';
import { journalLine, memoryOf, parseMemory, type Memory } from './memory';
import { skillRows, type SkillRow } from './skills';
import { hardWords, need, type Card } from './review';
import type { Skill } from '../lang/skills/types';

/** Lessons the tutor rereads in full; older ones are one line each in the journal. */
const RECENT_LESSONS = 3;
const JOURNAL_LINES = 40;
const MAX_MISTAKES = 10;
const MAX_TEXT = 700;

/**
 * The kinds of lesson the tutor chooses from. Naming them lets the app see
 * that two lessons in a row are not built the same way.
 */
export const FORMS = {
  decouverte: 'Découverte : une notion ou un thème neuf, rencontré en contexte (texte, dialogue, écoute) avant d’être expliqué, puis employé une première fois.',
  atelier: 'Atelier d’écriture : peu d’écrans, l’essentiel du temps à produire (texte, traductions exigeantes), préparé par ce qu’il faut et suivi d’une reprise de ce qui a été écrit.',
  ecoute: 'Écoute : un journal ou plusieurs enregistrements, de l’idée générale au détail, puis une réaction écrite à ce qui a été entendu.',
  reparation: 'Réparation : une ou deux règles fragiles, démontées sur les propres phrases de l’élève puis reprises marche par marche jusqu’à les produire.',
  lecture: 'Lecture : un texte long à lire (récit, article, échange de messages), compris puis exploité pour sa langue.',
  conversation: 'Conversation : un ou deux jeux de rôle au centre de la leçon, le reste les prépare ou les prolonge.',
} as const;
export type Form = keyof typeof FORMS;
export const isForm = (v: unknown): v is Form => typeof v === 'string' && v in FORMS;

/** Everything the tutor reads before deciding what the next lesson should be. */
export interface ReflectionInput {
  today: string;
  level: string;
  skillLevels?: Record<string, string>;
  interests: string;
  /** The learner's chosen share of new material, 0 (pure consolidation) to 10 (all new). */
  novelty: number;
  /** The time the lesson should take. */
  minutes: number;
  /** The most screens of the lesson, with what the application adds. */
  screens?: number;
  /** Mistakes brought back twice and failed again: the rule is not understood. */
  stuck?: { skill?: string; expected: string; given?: string; rule?: string; failedTimes: number }[];
  lessonsCompleted: number;
  /** `null` before the first lesson. */
  daysSinceLastLesson: number | null;
  lessonsAlreadyDoneToday: number;
  /** What the tutor wrote down about the learner at its previous reflections. */
  memory: Memory;
  /** The rules already met, the most pressing first, with what the answers show. */
  skills: SkillRow[];
  /** The other rules of the language, never worked on yet: `id : name`. */
  unmetSkills: string[];
  vocabulary: {
    /** Words met so far. */
    known: number;
    /** The latest ones. */
    recent: string[];
    /** Words due for a review, chosen by the app: the lesson must bring them back in context. */
    reuse: string[];
    /** Words the learner keeps forgetting in reviews. */
    hard: string[];
  };
  coveredTopics: string[];
  /** Every earlier lesson, one line each, oldest first. */
  journal: string[];
  /** The forms of the latest lessons, oldest first, and the one this lesson may not take again. */
  recentForms: string[];
  /** The lesson to plan is a checkpoint, whose form is fixed. */
  checkpointDue?: boolean;
  /** The learner's level in four parts, and the tutor's latest verdicts on them. */
  levels?: SubLevels;
  assessments?: Pick<Assessment, 'day' | 'levels' | 'trends' | 'comment'>[];
  forbiddenForm?: string;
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
    form?: string;
    topics: string[];
    /** The lesson's screens in order, by type, so the AI can see and avoid a routine. */
    shape: string[];
    score: string;
    mistakes: { question: string; given: string; expected: string; verdict: string; explanation: string }[];
    writing: { task: string; text: string; verdict: string; scores?: Scores; corrected?: string; comments?: string[] }[];
    recap: string;
  }[];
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
      text: describeGiven(exercise, result.answer).slice(0, MAX_TEXT),
      verdict: result.evaluation.verdict,
      ...(result.evaluation.scores ? { scores: result.evaluation.scores } : {}),
      corrected: result.evaluation.corrected?.slice(0, MAX_TEXT),
      comments: result.evaluation.comments,
    });
  }
  return {
    day: lesson.day,
    title: lesson.title,
    theme: lesson.theme,
    level: lesson.level,
    ...(lesson.form ? { form: lesson.form } : {}),
    ...(lesson.reused ? { reusedWords: `${lesson.reused.used}/${lesson.reused.asked}` } : {}),
    topics: lesson.topics,
    shape: lesson.exercises.map((e) => e.type),
    score: `${s.points}/${s.total}`,
    mistakes: buildRecapInput(record).mistakes.slice(0, MAX_MISTAKES).map(({ question, given, expected, verdict, explanation }) => ({
      question,
      given,
      expected,
      verdict,
      explanation,
    })),
    writing,
    recap: record.recap?.summary ?? '',
  };
}

/** What the app knows beside the lessons: the word deck and the rules of the language. */
export interface Extra {
  cards?: readonly Card[];
  skills?: readonly Skill[];
}

/** Words in progress that most need to come back, as `target (native)`. */
export function reuseWords(cards: readonly Card[], today: string, limit = 8): string[] {
  return cards
    .filter((c) => c.level > 0 && c.level < 4)
    .map((c) => ({ c, n: need(c, today) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map(({ c }) => `${c.target} (${c.native})`);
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
  extra: Extra = {},
): ReflectionInput {
  const completed = lessons
    .filter((l) => l.status === 'completed')
    .sort((a, b) => a.lesson.createdAt.localeCompare(b.lesson.createdAt) || lessonId(a.lesson).localeCompare(lessonId(b.lesson)));
  const last = completed[completed.length - 1];
  const skills = latestResult(profile)?.skills;
  const cards = extra.cards ?? [];
  const { met, unmet } = skillRows(summary.skills ?? {}, extra.skills ?? [], settings.appLang);
  const forms = completed.map((l) => l.lesson.form).filter((f): f is string => !!f);
  const forbidden = last?.lesson.form;
  return {
    today,
    level: settings.level,
    ...(skills && !summary.levels ? { skillLevels: skills } : {}),
    interests: settings.interests.trim(),
    novelty: clampNovelty(settings.novelty),
    minutes: LESSON_MINUTES[settings.lessonLength],
    lessonsCompleted: summary.lessonsCompleted,
    daysSinceLastLesson: last ? daysBetween(last.lesson.day, today) : null,
    lessonsAlreadyDoneToday: completed.filter((l) => l.lesson.day === today).length,
    memory: memoryOf(summary),
    skills: met,
    unmetSkills: unmet,
    vocabulary: {
      known: summary.vocabulary.length,
      recent: summary.vocabulary.slice(-40).map((p) => p.target),
      reuse: reuseWords(cards, today),
      hard: hardWords(cards, 12),
    },
    coveredTopics: summary.topics.slice(-40),
    journal: completed.slice(0, -RECENT_LESSONS).slice(-JOURNAL_LINES).map(journalLine),
    recentForms: forms.slice(-5),
    ...(checkpointDue(summary.lessonsCompleted) ? { checkpointDue: true } : {}),
    ...(summary.levels ? { levels: summary.levels } : {}),
    ...(summary.assessments?.length ? { assessments: summary.assessments.slice(-2).map(({ day, levels, trends, comment }) => ({ day, levels, trends, comment })) } : {}),
    ...(forbidden ? { forbiddenForm: forbidden } : {}),
    audioClips,
    news: newsOffers(news),
    placementTests: profile.tests.slice(-1).map(({ date, level, justification, skills: s }) => ({
      date: date.slice(0, 10),
      level,
      justification,
      skills: s,
    })),
    recentLessons: completed.slice(-RECENT_LESSONS).map(describeLesson),
  };
}

/** What the tutor decided after reading the learner's file. */
export interface LessonPlan {
  /** A few sentences to the learner: where they stand and why this lesson. */
  assessment: string;
  /** What the tutor now remembers of the learner, carried to the next reflection. */
  memory: Memory;
  theme: string;
  /** The kind of lesson (see `FORMS`). Absent when the tutor named none that exists. */
  form?: Form;
  objectives: string[];
  /** New grammar points or notions to teach. */
  newPoints: string[];
  /** Earlier material to bring back, with the reason. */
  review: string[];
  /** Ids of the rules the lesson works on. */
  skills: string[];
  /** Words the recordings of the lesson should contain, for the app to look them up. */
  listen: string[];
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

export function parsePlan(raw: unknown, previous?: Memory): LessonPlan {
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
    memory: parseMemory(r.memory, previous),
    theme,
    ...(isForm(r.form) ? { form: r.form } : {}),
    objectives: strings(r.objectives).slice(0, 5),
    newPoints: strings(r.newPoints).slice(0, 5),
    review: strings(r.review).slice(0, 8),
    skills: strings(r.skills).slice(0, 6),
    listen: strings(r.listen).slice(0, 12),
    difficulty,
    guidance: str(r.guidance),
  };
}

/** The part of the plan the lesson writer needs. The memory stays with the tutor. */
export function planForWriter(plan: LessonPlan): Omit<LessonPlan, 'memory' | 'assessment' | 'listen'> {
  const { theme, form, objectives, newPoints, review, skills, difficulty, guidance } = plan;
  return { theme, ...(form ? { form } : {}), objectives, newPoints, review, skills, difficulty, guidance };
}

export function clampNovelty(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 5;
  return Math.max(0, Math.min(10, n));
}
