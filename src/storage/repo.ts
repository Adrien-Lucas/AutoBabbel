import { buildDossier } from './dossier';
import { addDays, addWords, parseCards, type Card } from '../domain/review';
import {
  DEFAULT_SETTINGS,
  EMPTY_SUMMARY,
  lessonId,
  type LearnerSummary,
  type LessonRecord,
  type Settings,
} from '../domain/types';
import { EMPTY_PROFILE, type PlacementTest, type Profile } from '../domain/placement';
import type { Reward } from '../domain/reward';
import type { Store } from './store';
import type { PushState } from '../logic/reminders';
import { exportBackup, importBackup, type Backup } from './backup';

const SETTINGS = 'settings';
const SUMMARY = 'summary';
const LESSON = 'lesson:';
const PROFILE = 'profile';
const TEST = 'test';
const REWARD = 'reward:';
const PUSH = 'push';
const REVIEW = 'review';

/** Typed access to everything the app persists. */
const PENDING_PLAN = 'pending-plan';

export interface PendingPlan {
  day: string;
  at: string;
  plan: unknown;
}

export class Repo {
  constructor(private readonly store: Store) {}

  exportBackup(now: Date): Promise<Backup> {
    return exportBackup(this.store, now);
  }
  /** The reflection of a generation whose writing has not finished yet. */
  async loadPendingPlan(): Promise<PendingPlan | undefined> {
    const raw = await this.store.get<PendingPlan>(PENDING_PLAN);
    return raw && typeof raw.day === 'string' && typeof raw.at === 'string' ? raw : undefined;
  }
  savePendingPlan(pending: PendingPlan): Promise<void> {
    return this.store.set(PENDING_PLAN, pending);
  }
  clearPendingPlan(): Promise<void> {
    return this.store.delete(PENDING_PLAN);
  }
  /** The copy of the learner's file sent away for lessons prepared ahead. */
  buildDossier(now: Date): Promise<Backup> {
    return buildDossier(this.store, now);
  }
  importBackup(backup: Backup): Promise<void> {
    return importBackup(this.store, backup);
  }

  async loadSettings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...(await this.store.get<Partial<Settings>>(SETTINGS)) };
  }
  saveSettings(settings: Settings): Promise<void> {
    return this.store.set(SETTINGS, settings);
  }

  async loadSummary(): Promise<LearnerSummary> {
    return { ...EMPTY_SUMMARY, ...(await this.store.get<Partial<LearnerSummary>>(SUMMARY)) };
  }
  saveSummary(summary: LearnerSummary): Promise<void> {
    return this.store.set(SUMMARY, summary);
  }

  /** Lessons of one day, oldest first. */
  async lessonsOf(day: string): Promise<LessonRecord[]> {
    const keys = (await this.store.keys(LESSON + day)).filter((k) => k === LESSON + day || k.startsWith(`${LESSON}${day}#`));
    const records = await Promise.all(keys.map((k) => this.store.get<LessonRecord>(k)));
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
    const taken = (await this.store.keys(LESSON + day)).map((k) => k.slice(LESSON.length));
    if (!taken.includes(day)) return day;
    const numbers = taken.map((id) => Number(id.split('#')[1] ?? 1)).filter((n) => Number.isFinite(n));
    return `${day}#${Math.max(1, ...numbers) + 1}`;
  }
  saveLesson(record: LessonRecord): Promise<void> {
    return this.store.set(LESSON + lessonId(record.lesson), record);
  }
  deleteLesson(record: LessonRecord): Promise<void> {
    return this.store.delete(LESSON + lessonId(record.lesson));
  }

  async loadProfile(): Promise<Profile> {
    return { ...EMPTY_PROFILE, ...(await this.store.get<Partial<Profile>>(PROFILE)) };
  }
  saveProfile(profile: Profile): Promise<void> {
    return this.store.set(PROFILE, profile);
  }

  /** The placement test in progress, if any. */
  loadTest(): Promise<PlacementTest | undefined> {
    return this.store.get<PlacementTest>(TEST);
  }
  saveTest(test: PlacementTest): Promise<void> {
    return this.store.set(TEST, test);
  }
  clearTest(): Promise<void> {
    return this.store.delete(TEST);
  }

  /** The last pushes the service worker received, newest first. */
  async loadPushLog(): Promise<PushLogEntry[]> {
    const log = await this.store.get<PushLogEntry[]>('push-log');
    return Array.isArray(log) ? log : [];
  }
  loadPush(): Promise<PushState | undefined> {
    return this.store.get<PushState>(PUSH);
  }
  savePush(state: PushState): Promise<void> {
    return this.store.set(PUSH, state);
  }
  clearPush(): Promise<void> {
    return this.store.delete(PUSH);
  }

  loadReward(day: string): Promise<Reward | undefined> {
    return this.store.get<Reward>(REWARD + day);
  }
  saveReward(reward: Reward): Promise<void> {
    return this.store.set(REWARD + reward.day, reward);
  }
  /** Every unlocked reward, most recent first. */
  async listRewards(): Promise<Reward[]> {
    const keys = await this.store.keys(REWARD);
    const rewards = await Promise.all(keys.map((k) => this.store.get<Reward>(k)));
    return rewards.filter((r): r is Reward => r !== undefined).sort((a, b) => b.day.localeCompare(a.day));
  }

  /** Every stored lesson, most recent first. */
  async listLessons(): Promise<LessonRecord[]> {
    const keys = await this.store.keys(LESSON);
    const records = await Promise.all(keys.map((k) => this.store.get<LessonRecord>(k)));
    return records
      .filter((r): r is LessonRecord => r !== undefined)
      .sort((a, b) => b.lesson.day.localeCompare(a.lesson.day) || rank(b) - rank(a));
  }

  /** Erases lessons, learner summary, streak, rewards, tests and level history. Settings are kept. */
  /**
   * The vocabulary deck. On data older than the deck, it starts with the words
   * of past lessons, all due.
   */
  async loadCards(today: string): Promise<Card[]> {
    const stored = await this.store.get<unknown>(REVIEW);
    if (stored !== undefined) return parseCards(stored);
    const summary = await this.loadSummary();
    return addWords([], summary.vocabulary, addDays(today, -1), 'lesson');
  }
  saveCards(cards: Card[]): Promise<void> {
    return this.store.set(REVIEW, { cards });
  }

  async resetProgress(): Promise<void> {
    await this.store.delete(REVIEW);
    await this.store.delete(PENDING_PLAN);
    for (const key of await this.store.keys(LESSON)) await this.store.delete(key);
    for (const key of await this.store.keys(REWARD)) await this.store.delete(key);
    await this.store.delete(SUMMARY);
    await this.store.delete(PROFILE);
    await this.store.delete(TEST);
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
