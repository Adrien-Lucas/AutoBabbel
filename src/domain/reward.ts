import { t } from '../i18n';
import { target } from '../lang/packs';
import type { Cefr } from './types';

export const REWARD_KINDS = ['fact', 'history', 'idiom', 'culture', 'proverb', 'word'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

/** What a reward of each kind is headed with, in the app's language. */
export function kindLabel(kind: RewardKind): string {
  switch (kind) {
    case 'fact':
      return t('Le savais-tu ?');
    case 'history':
      return t('Un peu d’histoire');
    case 'idiom':
      return t('Expression');
    case 'culture':
      return t('Culture');
    case 'proverb':
      return t('Proverbe');
    case 'word':
      return t('Un mot, une histoire');
  }
}

/** The piece unlocked by the first lesson completed on a day. */
export interface Reward {
  day: string;
  /** Streak on that day. Zero for a bonus lesson on a break day. */
  streak: number;
  milestone: boolean;
  kind: RewardKind;
  title: string;
  /** Swedish text at the learner's level. */
  target: string;
  /** French translation. */
  native: string;
  /** Milestone days: a long piece to read, in Swedish, as Markdown. */
  article?: string;
  /** What the article says, in French, in a few sentences. */
  articleNative?: string;
  /** Milestone days: where to go further, in Swedish. Each one is a search, so the link always works. */
  more?: MoreLink[];
  createdAt: string;
}

/** Sites every language has; each language adds its own (see its pack). */
export const COMMON_SITES = ['youtube', 'wikipedia', 'web'];
/** A site of the language learned, a common one, or `web`. */
export type MoreSite = string;
export const moreSites = (): string[] => [...COMMON_SITES, ...target().sites.map((s) => s.id)];

export interface MoreLink {
  label: string;
  site: MoreSite;
  query: string;
}

/** From this many days in a row, each day's lesson unlocks a reward. */
export const REWARD_FROM_STREAK = 2;

export interface RewardInput {
  level: Cefr;
  streak: number;
  milestone: boolean;
  interests: string;
  /** Titles already unlocked: never to be repeated. */
  previous: string[];
}

export class RewardFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RewardFormatError';
  }
}

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

export function parseReward(raw: unknown, input: RewardInput, meta: { day: string; createdAt: string }): Reward {
  if (typeof raw !== 'object' || raw === null) throw new RewardFormatError('not an object');
  const r = raw as Record<string, unknown>;
  const text = (key: string) => (typeof r[key] === 'string' ? (r[key] as string).trim() : '');
  const title = text('title');
  const target = text('target');
  const native = text('native');
  if (!title || !target || !native) throw new RewardFormatError('missing text');
  if (input.previous.some((p) => norm(p) === norm(title))) throw new RewardFormatError('already unlocked');
  const kind = (REWARD_KINDS as readonly string[]).includes(text('kind')) ? (text('kind') as RewardKind) : 'fact';
  const reward: Reward = { ...meta, streak: input.streak, milestone: input.milestone, kind, title, target, native };
  if (input.milestone) {
    const article = text('article');
    if (article.length < 400) throw new RewardFormatError('milestone without its article');
    reward.article = article;
    if (text('articleNative')) reward.articleNative = text('articleNative');
    const more = (Array.isArray(r.more) ? r.more : [])
      .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
      .map((m) => ({
        label: typeof m.label === 'string' ? m.label.trim() : '',
        site: moreSites().includes(String(m.site)) ? String(m.site) : 'web',
        query: typeof m.query === 'string' ? m.query.trim() : '',
      }))
      .filter((m) => m.label && m.query && !/^https?:/i.test(m.query))
      .slice(0, 5);
    if (more.length > 0) reward.more = more;
  }
  return reward;
}
