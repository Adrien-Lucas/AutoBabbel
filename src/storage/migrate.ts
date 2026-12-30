import { isLang, LANGS } from '../lang/langs';
import type { Store } from './store';

/**
 * Version of the stored data, written in the store and in every backup.
 *
 * 1: one language, Swedish learned from French, with fields named `sv` and `fr`.
 * 2: one space per language learned, under `<language>/`, with fields named
 *    `target` and `native`; the level belongs to the language.
 */
export const DATA_VERSION = 2;

export const META = 'meta';
export const SETTINGS = 'settings';
export const PREFS = 'prefs';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Documents that belong to one language learned. */
const OWN = ['summary', 'profile', 'test', 'review', 'pending-plan', PREFS];
const OWN_PREFIX = ['lesson:', 'reward:'];
export const isOwn = (key: string): boolean => OWN.includes(key) || OWN_PREFIX.some((p) => key.startsWith(p));

/** Splits `sv/lesson:2026-01-05` into its language and its document. */
export function splitKey(key: string): { lang: string; doc: string } | undefined {
  const at = key.indexOf('/');
  if (at < 0) return undefined;
  const lang = key.slice(0, at);
  const doc = key.slice(at + 1);
  return isLang(lang) && isOwn(doc) ? { lang, doc } : undefined;
}

const RENAMED: Record<string, string> = { sv: 'target', fr: 'native', articleFr: 'articleNative' };
const DIRECTIONS: Record<string, string> = { 'fr-sv': 'to-target', 'sv-fr': 'to-native' };

/** Version 1 named its fields after Swedish and French: renames them, at any depth. */
function rename(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(rename);
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [key, inner] of Object.entries(value)) {
    const to = RENAMED[key] ?? key;
    // A document already converted keeps what it has.
    if (to !== key && to in value) continue;
    out[to] = key === 'direction' && typeof inner === 'string' ? (DIRECTIONS[inner] ?? inner) : rename(inner);
  }
  return out;
}

/** Turns version 1 data into version 2: everything it holds was Swedish learned from French. */
export function upgradeData(data: Obj): Obj {
  const out: Obj = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === META) continue;
    if (key === SETTINGS) {
      const { level, ...rest } = isObj(value) ? value : {};
      out[SETTINGS] = { ...rest, appLang: 'fr', learning: 'sv' };
      if (typeof level === 'string') out[`sv/${PREFS}`] = { level };
    } else if (isOwn(key)) {
      out[`sv/${key}`] = rename(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Brings the stored data to the current version. Safe to run again after an interruption. */
export async function migrateStore(store: Store): Promise<void> {
  const meta = await store.get<{ version?: number }>(META);
  if (meta?.version === DATA_VERSION) return;
  const keys = await store.keys();
  const old = keys.filter((k) => k === SETTINGS || isOwn(k));
  const settings = await store.get<Obj>(SETTINGS);
  // Version 1 had no marker: it is recognised by documents outside any language space.
  const isV1 = old.some((k) => k !== SETTINGS) || (settings !== undefined && !('learning' in settings));
  if (isV1) {
    const data: Obj = {};
    for (const key of old) data[key] = await store.get<unknown>(key);
    const upgraded = upgradeData(data);
    for (const [key, value] of Object.entries(upgraded)) await store.set(key, value);
    for (const key of old) if (!(key in upgraded)) await store.delete(key);
  }
  await store.set(META, { version: DATA_VERSION });
}

export const ALL_LANGS = LANGS;
