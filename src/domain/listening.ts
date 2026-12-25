import type { AudioClip, Cefr, Lesson } from './types';

/** One recording of the bundled corpus, as listed in `public/audio/index.json`. */
export interface Clip {
  id: string;
  /** What is said, word for word. */
  text: string;
  words: number;
  seconds: number;
}

/** Recordings come from FLEURS (Google), licensed CC BY 4.0. */
export const AUDIO_CREDIT = 'Enregistrements : corpus FLEURS (Google), licence CC BY 4.0.';

export const clipUrl = (id: string) => `./audio/fleurs/${id}.ogg`;

/** Longest sentence offered at each level. The recordings are real-life Swedish, so even the short ones are demanding. */
const MAX_WORDS: Record<Cefr, number> = { A1: 9, A2: 11, B1: 14, B2: 18, C1: 22, C2: 22 };

export const CLIP_CANDIDATES = 16;

/**
 * Draws the recordings the AI may use in the next lesson: suited to the level
 * and not heard yet. When too few unheard ones remain, heard ones come back.
 */
export function pickClips(
  index: readonly Clip[],
  level: Cefr,
  heard: readonly string[],
  count = CLIP_CANDIDATES,
  random: () => number = Math.random,
  /** Recordings the learner found inaudible. */
  bad: readonly string[] = [],
): AudioClip[] {
  const pool = index.filter((c) => c.words <= MAX_WORDS[level] && !bad.includes(c.id));
  const seen = new Set(heard);
  const fresh = pool.filter((c) => !seen.has(c.id));
  const from = fresh.length >= count ? fresh : pool;
  const drawn = [...from];
  for (let i = drawn.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [drawn[i], drawn[j]] = [drawn[j]!, drawn[i]!];
  }
  return drawn
    .slice(0, count)
    .sort((a, b) => a.words - b.words)
    .map(({ id, text, seconds }) => ({ id, text, seconds }));
}

export function clipMap(index: readonly Clip[]): Map<string, AudioClip> {
  return new Map(index.map(({ id, text, seconds }) => [id, { id, text, seconds }]));
}

/** Ids of the recordings and news bulletins a lesson plays, each once. */
export function lessonClips(lesson: Lesson): string[] {
  return [...new Set(lesson.exercises.flatMap((e) => (e.audio ? [e.audio.id] : e.news ? [e.news.id] : [])))];
}

/** Reads the index served with the app. No index means lessons without listening. */
export async function fetchClips(): Promise<Clip[]> {
  try {
    const response = await fetch('./audio/index.json');
    if (!response.ok) return [];
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as Clip[]) : [];
  } catch {
    return [];
  }
}

/** Downloads a lesson's recordings ahead, so the service worker can serve them offline. */
export function warmClips(ids: readonly string[]): void {
  // News bulletins are streamed from Sveriges Radio, not stored.
  for (const id of ids.filter((i) => !i.startsWith('sr-'))) void fetch(clipUrl(id)).catch(() => undefined);
}
