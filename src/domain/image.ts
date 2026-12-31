import type { ImageHint } from './types';

/** What to look a picture up with, or nothing when the tutor gave nothing usable. */
export function imageHint(v: unknown): ImageHint | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { wiki, picto } = v as Record<string, unknown>;
  // A title or a keyword, never a link or a sentence.
  const clean = (s: unknown, max: number) => (typeof s === 'string' && s.trim().length <= max && !/[\\/<>|#[\]{}]|https?:/i.test(s) ? s.trim() : '');
  const title = clean(wiki, 80);
  const keyword = clean(picto, 40);
  return title || keyword ? { ...(title ? { wiki: title } : {}), ...(keyword ? { picto: keyword } : {}) } : undefined;
}

/**
 * The title an encyclopedia would file a word under: « en axel » → « Axel ».
 * Nothing for a phrase: only a word or a short compound has an article of its own.
 */
export function articleTitle(word: string, particle: RegExp): string {
  const bare = word.trim().replace(particle, '').replace(/\s*\(.*\)$/, '').split(/[,;/]/)[0]!.trim();
  if (!bare || bare.split(/\s+/).length > 2 || /[<>|#[\]{}]/.test(bare)) return '';
  return bare[0]!.toUpperCase() + bare.slice(1);
}
