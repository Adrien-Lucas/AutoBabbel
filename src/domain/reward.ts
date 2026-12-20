import type { Cefr } from './types';

export const REWARD_KINDS = ['fact', 'history', 'idiom', 'culture', 'proverb', 'word'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export const KIND_LABEL: Record<RewardKind, string> = {
  fact: 'Le savais-tu ?',
  history: 'Un peu d’histoire',
  idiom: 'Expression',
  culture: 'Culture',
  proverb: 'Proverbe',
  word: 'Un mot, une histoire',
};

/** The piece unlocked by the first lesson completed on a day. */
export interface Reward {
  day: string;
  /** Streak on that day. Zero for a bonus lesson on a break day. */
  streak: number;
  milestone: boolean;
  kind: RewardKind;
  title: string;
  /** Swedish text at the learner's level. */
  sv: string;
  /** French translation. */
  fr: string;
  createdAt: string;
}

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
  const sv = text('sv');
  const fr = text('fr');
  if (!title || !sv || !fr) throw new RewardFormatError('missing text');
  if (input.previous.some((p) => norm(p) === norm(title))) throw new RewardFormatError('already unlocked');
  const kind = (REWARD_KINDS as readonly string[]).includes(text('kind')) ? (text('kind') as RewardKind) : 'fact';
  return { ...meta, streak: input.streak, milestone: input.milestone, kind, title, sv, fr };
}
