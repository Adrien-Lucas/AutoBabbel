import { lessonClips } from './listening';
import { transcriptText } from './news';
import type { AudioClip, NewsBroadcast, WeakPoint } from './types';
import { normalize } from './grading';
import { score } from './progress';
import {
  LESSON_MINUTES,
  type LearnerSummary,
  type LessonRecord,
  type Recap,
  type Settings,
  type WordPair,
} from './types';

const MAX_TOPICS = 60;
const MAX_VOCABULARY = 400;
const MAX_WEAK_POINTS = 30;
const MAX_RECAPS = 5;

function mergeStrings(known: string[], added: string[], max: number): string[] {
  const seen = new Set(known.map(normalize));
  const out = [...known];
  for (const item of added) {
    const key = normalize(item);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.slice(-max);
}

function mergeVocabulary(known: WordPair[], added: WordPair[]): WordPair[] {
  const seen = new Set(known.map((p) => normalize(p.target)));
  const out = [...known];
  for (const pair of added) {
    const key = normalize(pair.target);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pair);
  }
  return out.slice(-MAX_VOCABULARY);
}

const MAX_HEARD = 600;

/** Folds labels that say the same thing into the one to keep: counts add up, the latest date wins. */
export function mergePoints(points: readonly WeakPoint[], merges: readonly { keep: string; drop: string[] }[]): WeakPoint[] {
  const result = points.map((w) => ({ ...w }));
  for (const { keep, drop } of merges) {
    const target = result.find((w) => w.label === keep);
    if (!target) continue;
    for (const label of drop) {
      const at = result.findIndex((w) => w.label === label);
      if (at < 0) continue;
      target.count += result[at]!.count;
      if (result[at]!.lastSeen > target.lastSeen) target.lastSeen = result[at]!.lastSeen;
      result.splice(at, 1);
    }
  }
  return result;
}

/** The same renaming in a past recap, so its mistakes stay filed under the label that was kept. */
export function renamePoints(labels: readonly string[], merges: readonly { keep: string; drop: string[] }[]): string[] {
  const to = new Map(merges.flatMap((m) => m.drop.map((d) => [d, m.keep] as const)));
  return [...new Set(labels.map((l) => to.get(l) ?? l))];
}

/** Folds a completed lesson into the learner summary. Size stays bounded. */
export function updateSummary(
  summary: LearnerSummary,
  record: LessonRecord,
  recap: Recap,
): LearnerSummary {
  const { lesson } = record;
  const weakPoints = mergePoints(summary.weakPoints, recap.merges ?? []);
  for (const label of recap.weakPoints) {
    const existing = weakPoints.find((w) => normalize(w.label) === normalize(label));
    if (existing) {
      existing.count++;
      existing.lastSeen = lesson.day;
    } else {
      weakPoints.push({ label, count: 1, lastSeen: lesson.day });
    }
  }
  weakPoints.sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen));

  const s = score(record);
  return {
    ...summary,
    lessonsCompleted: summary.lessonsCompleted + 1,
    heardClips: [...new Set([...(summary.heardClips ?? []), ...lessonClips(lesson)])].slice(-MAX_HEARD),
    badClips: [...new Set([...(summary.badClips ?? []), ...lesson.exercises.flatMap((e) => (e.audio && record.results[e.id]?.evaluation.verdict === 'skipped' ? [e.audio.id] : []))])],
    topics: mergeStrings(summary.topics, lesson.topics, MAX_TOPICS),
    vocabulary: mergeVocabulary(summary.vocabulary, lesson.vocabulary),
    weakPoints: weakPoints.slice(0, MAX_WEAK_POINTS),
    recentRecaps: [
      ...summary.recentRecaps,
      { day: lesson.day, title: lesson.title, score: `${s.correct}/${s.total}`, summary: recap.summary },
    ].slice(-MAX_RECAPS),
  };
}

/** What the AI receives to write the next lesson. */
export interface LessonContext {
  level: string;
  /** The time the lesson should take. */
  minutes: number;
  interests: string;
  lessonsCompleted: number;
  coveredTopics: string[];
  knownVocabulary: string[];
  /** Words due for a review, to bring back in the lesson's sentences. */
  reuseWords?: string[];
  /** The rules of the language, `id : name`, to tag each exercise with. */
  skills?: string[];
  /** The most screens the tutor may write. */
  screens?: number;
  /** Past mistakes to bring back in a new sentence. */
  repairs?: { id: string; type: string; expected: string; given?: string; skill?: string }[];
  recentRecaps: LearnerSummary['recentRecaps'];
  /** Per-skill levels from the last placement test, when one was taken. */
  skillLevels?: Record<string, string>;
  /** Recordings the lesson may use for listening exercises. */
  audioClips?: AudioClip[];
  /** News bulletins the lesson may be built on. Only their summary is known. */
  news?: NewsOffer[];
}
/** What the AI is told about a bulletin. */
export type NewsOffer = Pick<NewsBroadcast, 'id' | 'program' | 'date' | 'summary' | 'seconds'> & {
  /** Automatic transcript with times, when one exists. */
  transcript?: string;
};

export const newsOffers = (list: readonly NewsBroadcast[]): NewsOffer[] =>
  list.map(({ id, program, date, summary, seconds, transcript }) => ({
    id,
    program,
    date,
    summary,
    seconds,
    ...(transcript ? { transcript: transcriptText(transcript) } : {}),
  }));

export function buildLessonContext(
  settings: Settings,
  summary: LearnerSummary,
  skillLevels?: Record<string, string>,
  audioClips: AudioClip[] = [],
  news: readonly NewsBroadcast[] = [],
  more: Pick<LessonContext, 'reuseWords' | 'skills' | 'repairs'> = {},
): LessonContext {
  return {
    ...(news.length > 0 ? { news: newsOffers(news) } : {}),
    ...(audioClips.length > 0 ? { audioClips } : {}),
    ...(skillLevels ? { skillLevels } : {}),
    level: settings.level,
    minutes: LESSON_MINUTES[settings.lessonLength],
    interests: settings.interests.trim(),
    lessonsCompleted: summary.lessonsCompleted,
    coveredTopics: summary.topics.slice(-30),
    knownVocabulary: summary.vocabulary.slice(-60).map((p) => p.target),
    ...(more.reuseWords?.length ? { reuseWords: more.reuseWords } : {}),
    ...(more.skills?.length ? { skills: more.skills } : {}),
    ...(more.repairs?.length ? { repairs: more.repairs } : {}),
    recentRecaps: summary.recentRecaps.slice(-2),
  };
}
