import { buildDossier } from './dossier';
import { addWords, parseCards, type Card } from '../domain/review';
import { DEFAULT_LANGS, firstOther, isLang, learnable, setLangs, type Lang } from '../lang/langs';
import { migrateStore, PREFS, SETTINGS } from './migrate';
import {
  CEFR_LEVELS,
  DEFAULT_SETTINGS,
  EMPTY_SUMMARY,
  lessonId,
  type Cefr,
  type LearnerSummary,
  type LessonRecord,
  type Settings,
} from '../domain/types';
import { EMPTY_PROFILE, type PlacementTest, type Profile } from '../domain/placement';
import type { Reward } from '../domain/reward';
import type { Store } from './store';
import type { PushState } from '../logic/reminders';
import { exportBackup, importBackup, type Backup } from './backup';

const SUMMARY = 'summary';
const LESSON = 'lesson:';
const PROFILE = 'profile';
const TEST = 'test';
const REWARD = 'reward:';
const PUSH = 'push';
const REVIEW = 'review';
const PENDING_PLAN = 'pending-plan';

export interface PendingPlan {
  day: string;
  at: string;
  plan: unknown;
}

/** What the language picker shows for one language. */
export interface LanguageOverview {
  lang: Lang;
  /** False when nothing was ever done in this language. */
  started: boolean;
  level: Cefr;
  summary: LearnerSummary;
  words: number;
}

/** The app's own language and the one learned must differ: the second gives way. */
export function coherent(settings: Settings): Settings {
  const appLang = isLang(settings.appLang) ? settings.appLang : 'fr';
  const learning = isLang(settings.learning) && settings.learning !== appLang ? settings.learning : firstOther(appLang);
  return { ...settings, appLang, learning };
}

/**
 * Typed access to everything the app persists. Settings are shared; lessons,
 * level, streak, rewards and vocabulary belong to the language being learned,
 * each language in its own space.
 */
export class Repo {
  private lang: Lang = DEFAULT_LANGS.target;
  private boot: Promise<void> | undefined;

  constructor(private readonly store: Store) {}

  /** The store, once its data is at the current version and the language learned is known. */
  private async ready(): Promise<Store> {
    await (this.boot ??= (async () => {
      await migrateStore(this.store);
      // The space of the language being learned is open before anything is read from it.
      this.open(coherent({ ...DEFAULT_SETTINGS, ...(await this.store.get<Partial<Settings>>(SETTINGS)) }));
    })());
    return this.store;
  }
  /** The key of a document of the language being learned. */
  private own(key: string): string {
    return `${this.lang}/${key}`;
  }
  /** The language whose space is open. Follows the settings each time they are read or saved. */
  get language(): Lang {
    return this.lang;
  }

  async exportBackup(now: Date): Promise<Backup> {
    return exportBackup(await this.ready(), now);
  }
  /** The reflection of a generation whose writing has not finished yet. */
  async loadPendingPlan(): Promise<PendingPlan | undefined> {
    const raw = await (await this.ready()).get<PendingPlan>(this.own(PENDING_PLAN));
    return raw && typeof raw.day === 'string' && typeof raw.at === 'string' ? raw : undefined;
  }
  async savePendingPlan(pending: PendingPlan): Promise<void> {
    return (await this.ready()).set(this.own(PENDING_PLAN), pending);
  }
  async clearPendingPlan(): Promise<void> {
    return (await this.ready()).delete(this.own(PENDING_PLAN));
  }
  /** The copy of the learner's file sent away for lessons prepared ahead. */
  async buildDossier(now: Date): Promise<Backup> {
    return buildDossier(await this.ready(), now);
  }
  async importBackup(backup: Backup): Promise<void> {
    return importBackup(await this.ready(), backup);
  }

  /**
   * The settings, with the level of the language being learned. Reading them
   * opens that language's space and tells the rest of the app which pair of
   * languages is in use.
   */
  async loadSettings(): Promise<Settings> {
    const store = await this.ready();
    const shared = coherent({ ...DEFAULT_SETTINGS, ...(await store.get<Partial<Settings>>(SETTINGS)) });
    this.open(shared);
    const prefs = await store.get<{ level?: Cefr }>(this.own(PREFS));
    return { ...shared, level: CEFR_LEVELS.includes(prefs?.level as Cefr) ? (prefs!.level as Cefr) : DEFAULT_SETTINGS.level };
  }
  /** True on a device where nothing was ever saved: the app has not been set up yet. */
  async isNew(): Promise<boolean> {
    const store = await this.ready();
    return (await store.get(SETTINGS)) === undefined;
  }
  /**
   * Saves the settings. The level goes to the language that was open, so after
   * a change of language the settings must be read again.
   */
  async saveSettings(settings: Settings): Promise<void> {
    const store = await this.ready();
    const { level, ...shared } = coherent(settings);
    await store.set(this.own(PREFS), { level });
    await store.set(SETTINGS, shared);
    this.open(coherent(settings));
  }
  private open(settings: Settings): void {
    this.lang = settings.learning;
    setLangs({ target: settings.learning, native: settings.appLang });
  }

  /** Where the learner stands in each language that can be learned from the app's language. */
  async overview(): Promise<LanguageOverview[]> {
    const store = await this.ready();
    const shared = coherent({ ...DEFAULT_SETTINGS, ...(await store.get<Partial<Settings>>(SETTINGS)) });
    const out: LanguageOverview[] = [];
    for (const lang of learnable(shared.appLang)) {
      const prefs = await store.get<{ level?: Cefr }>(`${lang}/${PREFS}`);
      const summary = await store.get<Partial<LearnerSummary>>(`${lang}/${SUMMARY}`);
      const review = await store.get<unknown>(`${lang}/${REVIEW}`);
      const lessons = await store.keys(`${lang}/${LESSON}`);
      out.push({
        lang,
        started: summary !== undefined || lessons.length > 0,
        level: CEFR_LEVELS.includes(prefs?.level as Cefr) ? (prefs!.level as Cefr) : DEFAULT_SETTINGS.level,
        summary: { ...EMPTY_SUMMARY, ...summary },
        words: review === undefined ? (summary?.vocabulary?.length ?? 0) : parseCards(review).length,
      });
    }
    return out;
  }

  async loadSummary(): Promise<LearnerSummary> {
    return { ...EMPTY_SUMMARY, ...(await (await this.ready()).get<Partial<LearnerSummary>>(this.own(SUMMARY))) };
  }
  async saveSummary(summary: LearnerSummary): Promise<void> {
    return (await this.ready()).set(this.own(SUMMARY), summary);
  }

  /** Lessons of one day, oldest first. */
  async lessonsOf(day: string): Promise<LessonRecord[]> {
    const store = await this.ready();
    const base = this.own(LESSON + day);
    const keys = (await store.keys(base)).filter((k) => k === base || k.startsWith(`${base}#`));
    const records = await Promise.all(keys.map((k) => store.get<LessonRecord>(k)));
    return records
      .filter((r): r is LessonRecord => r !== undefined)
      .sort((a, b) => rank(a) - rank(b));
  }
  /** The most recent lesson of a day. */
  async loadLesson(day: string): Promise<LessonRecord | undefined> {
    return (await this.lessonsOf(day)).pop();
  }
  /** An id no lesson of that day uses: the day itself, then `day#2`, `day#3`… */
  async nextLessonId(day: string): Promise<string> {
    const prefix = this.own(LESSON);
    const taken = (await (await this.ready()).keys(prefix + day)).map((k) => k.slice(prefix.length));
    if (!taken.includes(day)) return day;
    const numbers = taken.map((id) => Number(id.split('#')[1] ?? 1)).filter((n) => Number.isFinite(n));
    return `${day}#${Math.max(1, ...numbers) + 1}`;
  }
  async saveLesson(record: LessonRecord): Promise<void> {
    return (await this.ready()).set(this.own(LESSON + lessonId(record.lesson)), record);
  }
  async deleteLesson(record: LessonRecord): Promise<void> {
    return (await this.ready()).delete(this.own(LESSON + lessonId(record.lesson)));
  }

  async loadProfile(): Promise<Profile> {
    return { ...EMPTY_PROFILE, ...(await (await this.ready()).get<Partial<Profile>>(this.own(PROFILE))) };
  }
  async saveProfile(profile: Profile): Promise<void> {
    return (await this.ready()).set(this.own(PROFILE), profile);
  }

  /** The placement test in progress, if any. */
  async loadTest(): Promise<PlacementTest | undefined> {
    return (await this.ready()).get<PlacementTest>(this.own(TEST));
  }
  async saveTest(test: PlacementTest): Promise<void> {
    return (await this.ready()).set(this.own(TEST), test);
  }
  async clearTest(): Promise<void> {
    return (await this.ready()).delete(this.own(TEST));
  }

  /** The last pushes the service worker received, newest first. */
  async loadPushLog(): Promise<PushLogEntry[]> {
    const log = await (await this.ready()).get<PushLogEntry[]>('push-log');
    return Array.isArray(log) ? log : [];
  }
  async loadPush(): Promise<PushState | undefined> {
    return (await this.ready()).get<PushState>(PUSH);
  }
  async savePush(state: PushState): Promise<void> {
    return (await this.ready()).set(PUSH, state);
  }
  async clearPush(): Promise<void> {
    return (await this.ready()).delete(PUSH);
  }

  async loadReward(day: string): Promise<Reward | undefined> {
    return (await this.ready()).get<Reward>(this.own(REWARD + day));
  }
  async saveReward(reward: Reward): Promise<void> {
    return (await this.ready()).set(this.own(REWARD + reward.day), reward);
  }
  /** Every unlocked reward, most recent first. */
  async listRewards(): Promise<Reward[]> {
    const store = await this.ready();
    const keys = await store.keys(this.own(REWARD));
    const rewards = await Promise.all(keys.map((k) => store.get<Reward>(k)));
    return rewards.filter((r): r is Reward => r !== undefined).sort((a, b) => b.day.localeCompare(a.day));
  }

  /** Every stored lesson, most recent first. */
  async listLessons(): Promise<LessonRecord[]> {
    const store = await this.ready();
    const keys = await store.keys(this.own(LESSON));
    const records = await Promise.all(keys.map((k) => store.get<LessonRecord>(k)));
    return records
      .filter((r): r is LessonRecord => r !== undefined)
      .sort((a, b) => b.lesson.day.localeCompare(a.lesson.day) || rank(b) - rank(a));
  }

  /**
   * The vocabulary deck. On data older than the deck, it starts with the words
   * of past lessons.
   */
  async loadCards(): Promise<Card[]> {
    const stored = await (await this.ready()).get<unknown>(this.own(REVIEW));
    if (stored !== undefined) return parseCards(stored);
    const summary = await this.loadSummary();
    return addWords([], summary.vocabulary, 'lesson');
  }
  async saveCards(cards: Card[]): Promise<void> {
    return (await this.ready()).set(this.own(REVIEW), { cards });
  }

  /** Erases the lessons, learner summary, streak, rewards, tests and level history of the language being learned. Settings and other languages are kept. */
  async resetProgress(): Promise<void> {
    const store = await this.ready();
    for (const key of await store.keys(`${this.lang}/`)) {
      if (key !== this.own(PREFS)) await store.delete(key);
    }
  }
}

/** Position of a lesson within its day: 1 for `2026-01-05`, 2 for `2026-01-05#2`. */
function rank(record: LessonRecord): number {
  return Number(lessonId(record.lesson).split('#')[1] ?? 1);
}

export interface PushLogEntry {
  at: string;
  outcome: 'shown' | 'off' | 'break' | 'done' | 'refused';
  test?: boolean;
  prepared?: boolean;
}
