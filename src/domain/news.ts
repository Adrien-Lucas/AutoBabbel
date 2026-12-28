import { dayKey } from './day';
import type { NewsBroadcast, TranscriptSegment } from './types';

/**
 * Klartext: Sveriges Radio's daily five-minute news bulletin in simple
 * Swedish. Its open API gives the audio and a short summary of the stories,
 * but no transcript.
 */
const PROGRAM_ID = 493;
export const NEWS_API = `https://api.sr.se/api/v2/episodes/index?programid=${PROGRAM_ID}&format=json&size=10`;
export const NEWS_CREDIT =
  'Journaux : Klartext, Sveriges Radio, écoutés depuis sverigesradio.se. Transcription automatique par le modèle KB-Whisper de KBLab.';

const MAX_AGE_DAYS = 6;
export const NEWS_CANDIDATES = 2;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The API writes dates as `/Date(1797606660000)/`. */
function apiDate(v: unknown): Date | undefined {
  const ms = /\d{10,}/.exec(str(v))?.[0];
  return ms ? new Date(Number(ms)) : undefined;
}

/**
 * Turns the API answer into the broadcasts a lesson may use: recent, with
 * audio and a real summary, each bulletin once (it is aired twice a day), most
 * recent first, without those already listened to.
 */
export function parseNews(raw: unknown, now: Date, heard: readonly string[] = [], count = NEWS_CANDIDATES): NewsBroadcast[] {
  if (!isObj(raw) || !Array.isArray(raw.episodes)) return [];
  const oldest = new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000);
  const seen = new Set<string>();
  const out: NewsBroadcast[] = [];
  for (const e of raw.episodes) {
    if (!isObj(e) || !isObj(e.listenpodfile)) continue;
    const audioUrl = str(e.listenpodfile.url);
    const summary = str(e.description);
    const published = apiDate(e.publishdateutc);
    const id = `sr-${String(e.id)}`;
    if (!audioUrl.startsWith('https://') || summary.length < 30 || !published) continue;
    if (published < oldest || published > now || seen.has(summary)) continue;
    seen.add(summary);
    if (heard.includes(id)) continue;
    out.push({
      id,
      program: 'Klartext',
      title: str(e.title) || 'Klartext',
      date: dayKey(published),
      summary,
      seconds: typeof e.listenpodfile.duration === 'number' ? e.listenpodfile.duration : 300,
      audioUrl,
      pageUrl: str(e.url),
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, count);
}

/** Where the automatic transcript of a bulletin is published next to the app, when one exists. */
export const transcriptUrl = (id: string, site = ''): string => `${site || './'}news/${id}.json`;

/** Reads a published transcript file. Anything unusable means no transcript. */
export function parseTranscript(raw: unknown): TranscriptSegment[] | undefined {
  if (!isObj(raw) || !Array.isArray(raw.segments)) return undefined;
  const out: TranscriptSegment[] = [];
  for (const s of raw.segments) {
    if (!isObj(s) || typeof s.start !== 'number' || !Number.isFinite(s.start)) continue;
    const text = str(s.text);
    if (text) out.push({ start: Math.max(0, Math.round(s.start)), text });
  }
  return out.length >= 3 ? out : undefined;
}

/** `1:05`, the way a player shows a position. */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The transcript as text, one line per stretch with its time, for the AI. */
export const transcriptText = (segments: readonly TranscriptSegment[]): string =>
  segments.map((s) => `[${clock(s.start)}] ${s.text}`).join('\n');

/** Fetches the transcript of one bulletin. Any failure means none. */
export async function fetchTranscript(id: string, site = ''): Promise<unknown> {
  if (!/^sr-\d+$/.test(id)) return null;
  try {
    const response = await fetch(transcriptUrl(id, site), { cache: 'no-cache' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Asks Sveriges Radio for its latest bulletins. Any failure means lessons without news. */
export async function fetchNews(): Promise<unknown> {
  try {
    const response = await fetch(NEWS_API);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
