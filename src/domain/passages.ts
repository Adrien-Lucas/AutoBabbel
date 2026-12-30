import { t } from '../i18n';
import type { Exercise, TranscriptSegment } from './types';

/** A stretch of a recording that can be played on its own, in seconds. */
export interface Passage {
  from: number;
  to: number;
  label: string;
}

/** `1:05` for 65 seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const TIME = String.raw`(\d{1,2}):([0-5]\d)`;
const RANGE = new RegExp(String.raw`${TIME}\s*(?:à|et|jusqu['’]à|to|and|until|till|och|-|–|—|→)\s*${TIME}`, 'g');
const SINGLE = new RegExp(TIME, 'g');

/** The text the learner reads before answering: the only place passages are looked for. */
export function instructionsOf(exercise: Exercise): string {
  const e = exercise as unknown as Record<string, unknown>;
  return ['prompt', 'question', 'instructions', 'scenario', 'body'].map((k) => (typeof e[k] === 'string' ? e[k] : '')).join('\n');
}

/**
 * The passages an instruction points to: « de 0:56 à 3:20 » (or « from 0:56 to 3:20 », « från 0:56 till 3:20 ») is that range,
 * « vers 2:36 » the sentence said at that moment (or a few seconds around it
 * when the recording has no sentence times).
 */
export function passagesIn(text: string, total: number, sentences: readonly Passage[] = []): Passage[] {
  const found: Passage[] = [];
  const add = (from: number, to: number, label: string) => {
    const a = Math.max(0, Math.min(from, total));
    const b = Math.max(0, Math.min(to, total));
    if (b - a >= 1 && !found.some((p) => p.from === a && p.to === b)) found.push({ from: a, to: b, label });
  };
  const rest = text.replace(RANGE, (_, m1: string, s1: string, m2: string, s2: string) => {
    const from = Number(m1) * 60 + Number(s1);
    const to = Number(m2) * 60 + Number(s2);
    if (to > from) add(from, to, `${clock(from)} – ${clock(to)}`);
    return ' ';
  });
  for (const match of rest.matchAll(SINGLE)) {
    const at = Number(match[1]) * 60 + Number(match[2]);
    if (at > total) continue;
    const i = sentences.findIndex((s) => at >= s.from && at < s.to);
    if (i < 0) add(at - 4, at + 12, t('Vers {heure}', { heure: clock(at) }));
    else {
      // The time given is approximate: take the sentence and enough of what follows to make eight seconds.
      let j = i;
      while (sentences[j]!.to - sentences[i]!.from < 8 && j + 1 < sentences.length) j++;
      add(Math.max(sentences[i]!.from, at - 6), sentences[j]!.to, t('Vers {heure}', { heure: clock(at) }));
    }
  }
  return found.sort((a, b) => a.from - b.from || a.to - b.to);
}

/** The sentences of a bulletin, from its transcript: each ends where the next begins. */
export function sentencesOf(transcript: readonly TranscriptSegment[] | undefined, total: number): Passage[] {
  const starts = [...new Set((transcript ?? []).map((s) => s.start).filter((s) => s >= 0 && s < total))].sort((a, b) => a - b);
  return starts.map((from, i) => ({ from, to: starts[i + 1] ?? total, label: `${i + 1}` }));
}

/** A short recording has no sentence times: it is cut into equal parts of about four seconds. */
export function partsOf(total: number): Passage[] {
  const count = Math.min(4, Math.round(total / 4));
  if (count < 2) return [];
  const size = total / count;
  // Parts overlap a little so no word is cut at a border.
  return Array.from({ length: count }, (_, i) => ({ from: Math.max(0, i * size - 0.3), to: Math.min(total, (i + 1) * size + 0.3), label: `${i + 1}` }));
}
