import { langs } from '../lang/langs';
import { normalize } from './grading';
import { CEFR_LEVELS, type AudioClip, type Cefr, type Lesson } from './types';

/** One recording of a language's corpus, as listed in `public/audio/<language>/index.json`. */
export interface Clip {
  id: string;
  /** What is said, word for word. */
  text: string;
  words: number;
  seconds: number;
  /** How hard the sentence itself is, judged on its text. Absent in an index made before sentences were rated. */
  level?: Cefr;
  /** For a recording from Tatoeba: who made it, and under which licence. */
  by?: string;
  licence?: string;
}

/**
 * Where the recordings are fetched from. A web page takes them next to itself;
 * the Android app, which does not carry them, takes them from the site.
 */
let audioBase = './';
export function setAudioBase(base: string): void {
  audioBase = base.endsWith('/') ? base : `${base}/`;
}

/** The recording of a sentence, in the language being learned. */
export const clipUrl = (id: string) => `${audioBase}audio/${langs().target}/${id}.ogg`;

/** Longest sentence offered at each level. The recordings are spoken at a natural pace, so even the short ones are demanding. */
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
  const usable = index.filter((c) => !bad.includes(c.id));
  const seen = new Set(heard);
  const shuffled = (list: readonly Clip[]) => {
    const drawn = [...list];
    for (let i = drawn.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [drawn[i], drawn[j]] = [drawn[j]!, drawn[i]!];
    }
    return drawn;
  };
  const offer = (list: readonly Clip[]) =>
    list.map(({ id, text, seconds, level: rated }) => (rated ? { id, text, seconds, level: rated } : { id, text, seconds }));

  if (!usable.some((c) => c.level)) {
    // An index without ratings: the length of the sentence is the only clue.
    const pool = usable.filter((c) => c.words <= MAX_WORDS[level]);
    const fresh = pool.filter((c) => !seen.has(c.id));
    return offer(shuffled(fresh.length >= count ? fresh : pool).slice(0, count).sort((a, b) => a.words - b.words));
  }

  // Rated sentences: mostly ones within the learner's reach, a few one level above to stretch the ear,
  // and harder ones only when there is nothing else, as few sentences of a news corpus are easy.
  const rank = (c: Clip) => (c.level ? CEFR_LEVELS.indexOf(c.level) : CEFR_LEVELS.length - 1);
  const mine = CEFR_LEVELS.indexOf(level);
  const picked: Clip[] = [];
  const take = (list: readonly Clip[], most: number) => {
    const fresh = list.filter((c) => !seen.has(c.id) && !picked.includes(c));
    picked.push(...shuffled(fresh).slice(0, Math.max(0, Math.min(most, count - picked.length))));
  };
  take(usable.filter((c) => rank(c) <= mine), Math.ceil(count * 0.75));
  take(usable.filter((c) => rank(c) === mine + 1), count);
  take(usable.filter((c) => rank(c) <= mine), count);
  for (let harder = mine + 2; harder < CEFR_LEVELS.length && picked.length < count; harder++) take(usable.filter((c) => rank(c) === harder), count);
  // Everything within reach was heard already: heard ones come back.
  if (picked.length < count) {
    const again = usable.filter((c) => rank(c) <= mine + 1 && !picked.includes(c));
    picked.push(...shuffled(again).slice(0, count - picked.length));
  }
  return offer(picked.sort((a, b) => rank(a) - rank(b) || a.words - b.words));
}

export function clipMap(index: readonly Clip[]): Map<string, AudioClip> {
  return new Map(index.map(({ id, text, seconds, level }) => [id, level ? { id, text, seconds, level } : { id, text, seconds }]));
}

/** Ids of the recordings and news bulletins a lesson plays, each once. */
export function lessonClips(lesson: Lesson): string[] {
  return [...new Set(lesson.exercises.flatMap((e) => (e.audio ? [e.audio.id] : e.news ? [e.news.id] : [])))];
}

/**
 * Recordings that contain words the tutor asked for, the ones with most of
 * them first. Never above one level past the learner's, never one found
 * inaudible, and those not heard yet before the others.
 */
export function searchClips(index: readonly Clip[], words: readonly string[], level: Cefr, heard: readonly string[] = [], bad: readonly string[] = [], limit = 8): AudioClip[] {
  const wanted = [...new Set(words.map(normalize).filter((w) => w.length > 1))];
  if (wanted.length === 0) return [];
  const top = CEFR_LEVELS.indexOf(level) + 1;
  const seen = new Set(heard);
  const banned = new Set(bad);
  return index
    .filter((c) => !banned.has(c.id) && (c.level === undefined || CEFR_LEVELS.indexOf(c.level) <= top))
    .map((c) => {
      const text = ` ${normalize(c.text)} `;
      return { c, hits: wanted.filter((w) => text.includes(` ${w} `)).length };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || Number(seen.has(a.c.id)) - Number(seen.has(b.c.id)) || a.c.words - b.c.words)
    .slice(0, limit)
    .map(({ c }) => ({ id: c.id, text: c.text, seconds: c.seconds, ...(c.level ? { level: c.level } : {}) }));
}

/** Reads the index of the language being learned. No index means lessons without listening. */
export async function fetchClips(): Promise<Clip[]> {
  try {
    const response = await fetch(`${audioBase}audio/${langs().target}/index.json`);
    if (!response.ok) return [];
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as Clip[]) : [];
  } catch {
    return [];
  }
}

/** Downloads a lesson's recordings ahead, so the service worker can serve them offline. */
export function warmClips(ids: readonly string[]): void {
  // News bulletins are streamed from their broadcaster, not stored: only sentence recordings, whose ids are
  // a number, after a letter for the corpora other than the first.
  for (const id of ids.filter((i) => /^[a-z]?\d+$/.test(i))) void fetch(clipUrl(id)).catch(() => undefined);
}
