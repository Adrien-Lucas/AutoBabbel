import { t } from '../i18n';
import { langs } from '../lang/langs';
import { target } from '../lang/packs';
import { dayKey } from './day';
import type { NewsBroadcast, TranscriptSegment } from './types';

/**
 * Klartext: Sveriges Radio's daily five-minute news bulletin in simple
 * Swedish. Its open API gives the audio and a short summary of the stories,
 * but no transcript.
 */
const PROGRAM_ID = 493;
export const NEWS_API = `https://api.sr.se/api/v2/episodes/index?programid=${PROGRAM_ID}&format=json&size=10`;
/** Who makes a bulletin, from its id: shown next to it, with the site it is streamed from. */
export function newsSource(id: string): { name: string; site: string } {
  if (id.startsWith('rfi-')) return { name: 'RFI', site: 'rfi.fr' };
  if (id.startsWith('npr-')) return { name: 'NPR', site: 'npr.org' };
  if (id.startsWith('send7-')) return { name: 'SEND7', site: 'send7.org' };
  return { name: 'Sveriges Radio', site: 'sverigesradio.se' };
}

/** The credit of the news of the language being learned, in the app's language. */
export function newsCredit(): string {
  switch (langs().target) {
    case 'sv':
      return t('Journaux : Klartext, Sveriges Radio, écoutés depuis sverigesradio.se. Transcription automatique par le modèle KB-Whisper de KBLab.');
    case 'fr':
      return t('Journaux : Journal en français facile, RFI, écoutés depuis rfi.fr. Transcription automatique par le modèle Whisper.');
    case 'en':
      return t('Journaux : NPR News Now, écoutés depuis npr.org, avec transcription automatique par le modèle Whisper ; Simple English News Daily, écoutés depuis send7.org.');
  }
}

/** `sr-` and Sveriges Radio's episode number, or a podcast's short name and ten hexadecimal digits. */
const BULLETIN_ID = /^(sr-\d+|[a-z0-9]+-[0-9a-f]{10})$/;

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
  if (Array.isArray(raw)) return parseListed(raw, now, heard, count);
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

/**
 * The same for a language whose news is a podcast: the list comes from the
 * file a scheduled job publishes next to the app (`news/<language>/index.json`).
 */
function parseListed(raw: unknown[], now: Date, heard: readonly string[], count: number): NewsBroadcast[] {
  const program = target().news?.program;
  if (!program) return [];
  const oldest = dayKey(new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000));
  const out: NewsBroadcast[] = [];
  for (const b of raw) {
    if (!isObj(b)) continue;
    const id = str(b.id);
    const audioUrl = str(b.audio);
    const summary = str(b.summary);
    const date = str(b.date);
    if (!BULLETIN_ID.test(id) || !audioUrl.startsWith('https://') || summary.length < 30 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (date < oldest || date > dayKey(new Date(now.getTime() + 86_400_000)) || heard.includes(id)) continue;
    const link = str(b.link);
    out.push({
      id,
      // A language can have a second programme, told apart by the bulletin's id.
      program: id.startsWith('npr-') ? 'NPR News Now' : program,
      title: str(b.title) || program,
      date,
      summary,
      seconds: typeof b.seconds === 'number' && b.seconds > 0 ? b.seconds : 480,
      audioUrl,
      pageUrl: link.startsWith('https://') ? link : '',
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
  if (!BULLETIN_ID.test(id)) return null;
  try {
    const response = await fetch(transcriptUrl(id, site), { cache: 'no-cache' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/**
 * Asks for the latest bulletins in the language being learned: Sveriges Radio's
 * own API for Swedish, the list published next to the app for the others.
 * Any failure means lessons without news.
 */
export async function fetchNews(site = ''): Promise<unknown> {
  const lang = langs().target;
  if (!target().news) return null;
  try {
    const response = await fetch(lang === 'sv' ? NEWS_API : `${site || './'}news/${lang}/index.json`, lang === 'sv' ? undefined : { cache: 'no-cache' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
