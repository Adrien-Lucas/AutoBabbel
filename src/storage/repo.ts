import {
  DEFAULT_SETTINGS,
  EMPTY_SUMMARY,
  type LearnerSummary,
  type LessonRecord,
  type Settings,
} from '../domain/types';
import { EMPTY_PROFILE, type PlacementTest, type Profile } from '../domain/placement';
import type { Store } from './store';

const SETTINGS = 'settings';
const SUMMARY = 'summary';
const LESSON = 'lesson:';
const PROFILE = 'profile';
const TEST = 'test';

/** Typed access to everything the app persists. */
export class Repo {
  constructor(private readonly store: Store) {}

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

  loadLesson(day: string): Promise<LessonRecord | undefined> {
    return this.store.get<LessonRecord>(LESSON + day);
  }
  saveLesson(record: LessonRecord): Promise<void> {
    return this.store.set(LESSON + record.lesson.day, record);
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

  /** Every stored lesson, most recent first. */
  async listLessons(): Promise<LessonRecord[]> {
    const keys = (await this.store.keys(LESSON)).sort().reverse();
    const records = await Promise.all(keys.map((k) => this.store.get<LessonRecord>(k)));
    return records.filter((r): r is LessonRecord => r !== undefined);
  }

  /** Erases lessons, learner summary, tests and level history. Settings are kept. */
  async resetProgress(): Promise<void> {
    for (const key of await this.store.keys(LESSON)) await this.store.delete(key);
    await this.store.delete(SUMMARY);
    await this.store.delete(PROFILE);
    await this.store.delete(TEST);
  }
}
