import { generateValidated } from '../ai/retry';
import { dayKey } from '../domain/day';
import { parseReward, REWARD_FROM_STREAK, type Reward, type RewardInput } from '../domain/reward';
import { currentStreak, isMilestone, NO_STREAK, streakFromHistory, type StreakState } from '../domain/streak';
import type { LearnerSummary, LessonRecord, Settings } from '../domain/types';
import type { Deps } from './session';

/** Days with at least one completed lesson. */
export function completedDays(lessons: LessonRecord[]): string[] {
  return [...new Set(lessons.filter((l) => l.status === 'completed').map((l) => l.lesson.day))].sort();
}

/** The stored streak, or one rebuilt from the history for data that predates it. */
export function streakState(summary: LearnerSummary, lessons: LessonRecord[], settings: Settings): StreakState {
  return summary.streak ?? (lessons.length > 0 ? streakFromHistory(completedDays(lessons), settings) : NO_STREAK);
}

/**
 * The reward of today, unlocked by a completed lesson: the stored one, or a new
 * one from the AI. Returns nothing when no lesson was completed today.
 */
export async function claimReward(deps: Deps): Promise<Reward | undefined> {
  const today = dayKey(deps.now());
  const existing = await deps.repo.loadReward(today);
  if (existing) return existing;
  const lessons = await deps.repo.listLessons();
  if (!lessons.some((l) => l.status === 'completed' && l.lesson.day === today)) return undefined;

  const [settings, summary, rewards] = await Promise.all([
    deps.repo.loadSettings(),
    deps.repo.loadSummary(),
    deps.repo.listRewards(),
  ]);
  const state = streakState(summary, lessons, settings);
  // A bonus lesson on a break day is rewarded too, outside the streak.
  const streak = state.lastDay === today ? currentStreak(state, today, settings) : 0;
  // Rewards are what a streak earns: none on its first day, nor without a streak running.
  if (currentStreak(state, today, settings) < REWARD_FROM_STREAK) return undefined;
  const input: RewardInput = {
    level: settings.level,
    streak,
    milestone: isMilestone(streak),
    interests: settings.interests,
    previous: rewards.map((r) => r.title).slice(0, 200),
  };
  const provider = deps.provider(settings);
  const reward = await generateValidated(
    () => provider.generateReward(input),
    (raw) => parseReward(raw, input, { day: today, createdAt: deps.now().toISOString() }),
  );
  await deps.repo.saveReward(reward);
  return reward;
}
