import { articleTitle } from '../domain/image';
import type { ImageHint } from '../domain/types';

/**
 * Pictures of words. A word is looked up, in this order:
 * 1. the article that bears its name in the Wikipedia of the language learned,
 *    which has a picture or, when the name has several meanings, nothing;
 * 2. the English Wikipedia article the tutor named for it;
 * 3. an ARASAAC pictogram, by the tutor's keyword.
 * What is found, and what is not, is remembered on the device.
 */
export interface Picture {
  url: string;
  source: 'wikimedia' | 'arasaac';
  /** Author and licence, as the source asks to be credited. */
  credit: string;
}

export interface Reply {
  status: number;
  body: unknown;
}
export type Fetcher = (url: string) => Promise<Reply>;

const WIKIDATA = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims';
const COMMONS = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=330&titles=';
const ARASAAC = 'https://api.arasaac.org/v1/pictograms';
const DISAMBIGUATION = 'Q4167410';
/** What a word found by its name alone must not be: a person, a work, a band, a company, a place. */
const NOT_A_THING = new Set(['Q5', 'Q101352', 'Q202444', 'Q11424', 'Q482994', 'Q134556', 'Q7366', 'Q215380', 'Q5398426', 'Q4830453', 'Q43229', 'Q486972', 'Q515', 'Q7725634', 'Q571']);
const SHOWN = /\.(jpe?g|png|svg|webp|gif|tiff?)$/i;

const live: Fetcher = async (url) => {
  const response = await fetch(url);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return { status: response.status, body };
};

let fetcher: Fetcher | undefined;
/** Tests give their own; automated browsers and unit tests never call the real services. */
export function setFetcher(f: Fetcher | undefined): void {
  fetcher = f;
  memory.clear();
}
function current(): Fetcher | undefined {
  if (fetcher) return fetcher;
  if (import.meta.env.MODE === 'test') return undefined;
  if (typeof navigator !== 'undefined' && navigator.webdriver && !flag()) return undefined;
  return live;
}
function flag(): boolean {
  try {
    return localStorage.getItem('autobabbel-pictures-live') === '1';
  } catch {
    return false;
  }
}

/** A service that did not answer: nothing is concluded, and the word is tried again later. */
class Unreachable extends Error {}

async function ask(url: string): Promise<unknown> {
  const f = current();
  if (!f) throw new Unreachable();
  let reply: Reply;
  try {
    reply = await f(url);
  } catch {
    throw new Unreachable();
  }
  if (reply.status === 404) return undefined;
  if (reply.status !== 200) throw new Unreachable();
  return reply.body;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});
const text = (html: unknown): string =>
  String(typeof html === 'string' ? html : '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

/** The picture of the article `title` of a Wikipedia. `blind`: the title is a bare word, not the tutor's choice. */
async function wikimedia(site: string, title: string, blind: boolean): Promise<Picture | null> {
  const found = obj(obj(await ask(`${WIKIDATA}&sites=${site}&titles=${encodeURIComponent(title)}`)).entities);
  const claims = obj(obj(Object.values(found)[0]).claims);
  const values = (property: string): unknown[] => (Array.isArray(claims[property]) ? (claims[property] as unknown[]) : []).map((c) => obj(obj(obj(c).mainsnak).datavalue).value);
  const kinds = values('P31').map((v) => obj(v).id);
  if (kinds.includes(DISAMBIGUATION) || (blind && kinds.some((k) => typeof k === 'string' && NOT_A_THING.has(k)))) return null;
  const file = values('P18')[0];
  if (typeof file !== 'string' || !SHOWN.test(file)) return null;
  const pages = obj(obj(obj(await ask(`${COMMONS}${encodeURIComponent(`File:${file}`)}`)).query).pages);
  const info = obj((obj(Object.values(pages)[0]).imageinfo as unknown[] | undefined)?.[0]);
  const url = info.thumburl ?? info.url;
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  const meta = obj(info.extmetadata);
  const credit = [text(obj(meta.Artist).value), text(obj(meta.LicenseShortName).value), 'Wikimedia Commons'].filter(Boolean).join(' · ');
  return { url, source: 'wikimedia', credit };
}

async function arasaac(keyword: string): Promise<Picture | null> {
  const found = await ask(`${ARASAAC}/en/search/${encodeURIComponent(keyword)}`);
  const id = Array.isArray(found) ? obj(found[0])._id : undefined;
  if (typeof id !== 'number') return null;
  return { url: `https://static.arasaac.org/pictograms/${id}/${id}_300.png`, source: 'arasaac', credit: 'Sergio Palao · ARASAAC · CC BY-NC-SA' };
}

const STORE = 'autobabbel-pictures';
const RETRY_DAYS = 14;
const KEPT = 3000;
const today = () => Math.floor(Date.now() / 86_400_000);
/** A picture, or the day nothing was found. */
type Kept = Record<string, Picture | number>;

function kept(): Kept {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}') as unknown;
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Kept) : {};
  } catch {
    return {};
  }
}
function keep(key: string, value: Picture | number): void {
  try {
    const all = kept();
    delete all[key];
    all[key] = value;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - KEPT))) delete all[old];
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // Storage full or unavailable: the picture is simply looked up again next time.
  }
}

const memory = new Map<string, Promise<Picture | null>>();
/** At most two words are looked up at a time. */
const lanes: Promise<unknown>[] = [Promise.resolve(), Promise.resolve()];
let turn = 0;

export interface Wanted {
  /** The word in the language learned, as stored: « en axel ». Absent for a picture that only illustrates. */
  word?: string;
  hint?: ImageHint;
  /** Code of the language learned, and what a stored word may start with. */
  lang: string;
  particle: RegExp;
}

async function look({ word, hint, lang, particle }: Wanted): Promise<Picture | null> {
  const title = word ? articleTitle(word, particle) : '';
  if (title) {
    const picture = await wikimedia(`${lang}wiki`, title, true);
    if (picture) return picture;
  }
  if (hint?.wiki && !(lang === 'en' && hint.wiki.toLowerCase() === title.toLowerCase())) {
    const picture = await wikimedia('enwiki', hint.wiki, false);
    if (picture) return picture;
  }
  return hint?.picto ? arasaac(hint.picto) : null;
}

/** The picture of a word, or nothing. Never throws: a picture is a bonus. */
export function findPicture(wanted: Wanted): Promise<Picture | null> {
  const key = `${wanted.lang}|${(wanted.word ?? '').trim().toLowerCase()}|${wanted.hint?.wiki ?? ''}|${wanted.hint?.picto ?? ''}`;
  if (!wanted.word && !wanted.hint) return Promise.resolve(null);
  const known = memory.get(key);
  if (known) return known;
  const stored = kept()[key];
  if (typeof stored === 'object') return Promise.resolve(stored);
  if (typeof stored === 'number' && today() - stored < RETRY_DAYS) return Promise.resolve(null);
  if (!current()) return Promise.resolve(null);
  const lane = turn++ % lanes.length;
  const job = lanes[lane]!.then(() => look(wanted)).then(
    (picture) => {
      keep(key, picture ?? today());
      return picture;
    },
    () => {
      // Not reachable now: asked again the next time the word is shown.
      memory.delete(key);
      return null;
    },
  );
  lanes[lane] = job;
  memory.set(key, job);
  return job;
}
