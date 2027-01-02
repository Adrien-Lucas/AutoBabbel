import { note } from '../domain/skills';
import type { LearnerSummary } from '../domain/types';
import type { Deps } from './session';

let last: Promise<unknown> = Promise.resolve();

/**
 * Files an article picked during a review under the rule « gender of nouns »,
 * as a recognition: the reviews are where that rule is practised most.
 * Answers are filed one after the other, so that none overwrites another.
 */
export function noteGender(deps: Deps, ok: boolean, day: string): Promise<LearnerSummary> {
  const done = last.then(async () => {
    const summary = await deps.repo.loadSummary();
    const next = { ...summary, skills: note(summary.skills ?? {}, 'gender', 'recognise', ok, day) };
    await deps.repo.saveSummary(next);
    return next;
  });
  last = done.catch(() => undefined);
  return done;
}
