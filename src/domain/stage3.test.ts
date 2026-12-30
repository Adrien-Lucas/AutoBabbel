import { describe, expect, it } from 'vitest';
import SV from '../lang/skills/sv';
import { CHECKPOINT, checkpointDue, checkpointPlan, checkpointResult } from './checkpoint';
import { finishedRecord, RIGHT } from './fixtures';
import { lessonEvidence, note } from './skills';
import { buildNotebook, focusOf } from './stats';
import type { Exercise, LessonRecord, Verdict } from './types';

const known = new Set(SV.map((s) => s.id));

function lesson(parts: [Exercise['type'], Verdict, object?][]): LessonRecord {
  const base = finishedRecord(RIGHT, '2026-01-05');
  const exercises = parts.map(([type], i) => ({ id: `x${i}`, type, prompt: 'p' }) as unknown as Exercise);
  const results = Object.fromEntries(parts.map(([, verdict, more], i) => [`x${i}`, { answer: { type: 'skipped' }, evaluation: { verdict, correct: verdict === 'correct', ...more } }]));
  return { ...base, lesson: { ...base.lesson, form: CHECKPOINT, exercises }, results } as LessonRecord;
}

describe('the checkpoint lesson', () => {
  it('comes every seventh lesson', () => {
    expect([0, 5, 6, 7, 12, 13].map(checkpointDue)).toEqual([false, false, true, false, false, true]);
  });

  it('has a fixed plan, on the theme and the rules the tutor chose', () => {
    const plan = checkpointPlan('B1', { theme: 'Le logement', objectives: ['x'], newPoints: ['y'], review: ['r'], skills: ['v2'], difficulty: 'harder', guidance: 'libre' });
    expect(plan).toMatchObject({ theme: 'Le logement', newPoints: [], skills: ['v2'], difficulty: 'same' });
    expect(plan.guidance).toContain('LEÇON BILAN');
    expect(plan.guidance).toContain('au moins 60 mots');
    expect(checkpointPlan('A1').guidance).toContain('au moins 25 mots');
  });

  it('gives three marks out of 100: understanding, rules, writing', () => {
    const record = lesson([
      ['multiple_choice', 'correct'],
      ['multiple_choice', 'wrong'],
      ['dictation', 'partial'],
      ['fill_blank', 'correct'],
      ['transform', 'partial'],
      ['cloze', 'skipped'],
      ['free_writing', 'partial', { scores: { message: 4, grammar: 2, vocabulary: 3 } }],
    ]);
    expect(checkpointResult(record)).toEqual({ day: '2026-01-05', comprehension: 50, accuracy: 75, writing: 60 });
    // A part that was not played has no mark.
    expect(checkpointResult(lesson([['fill_blank', 'wrong']]))).toEqual({ day: '2026-01-05', accuracy: 0 });
  });
});

describe('mistakes the learner fixes alone', () => {
  it('count as the rule used with help, on top of the mistake itself', () => {
    const faults = [{ quote: 'en råd', fix: 'ett råd', rule: 'r', hint: 'h', skill: 'gender' }, { quote: 'jag inte vill', fix: 'jag vill inte', rule: 'r', hint: 'h', skill: 'adverb-place' }];
    const record = lesson([['free_writing', 'partial', { faults, fixed: [true, false] }]]);
    expect(lessonEvidence(record, known)).toEqual([
      { skill: 'gender', rung: 'free', ok: false },
      { skill: 'adverb-place', rung: 'free', ok: false },
      { skill: 'gender', rung: 'guided', ok: true },
    ]);
  });
});

describe('the error notebook', () => {
  it('ties each point to its rule: how far the learner is, and their own words filed under it', () => {
    const faults = [{ quote: 'en råd', fix: 'ett råd', rule: 'Råd est neutre.', skill: 'gender' }];
    const record = { ...lesson([['free_writing', 'partial', { faults }]]), status: 'completed' as const, completedAt: '2026-01-05T10:00:00.000Z', recap: { source: 'ai' as const, summary: '', mistakes: [], advice: [], weakPoints: ['Genre des noms : en ou ett'] } };
    const points = [{ label: 'Genre des noms : en ou ett', count: 3, lastSeen: '2026-01-05' }, { label: 'autre chose', count: 1, lastSeen: '2026-01-01' }];
    const book = note({}, 'gender', 'free', false, '2026-01-05');
    const [gender, other] = buildNotebook(points, [record], { book, list: SV, appLang: 'fr' });
    expect(gender).toMatchObject({ skill: 'gender', status: 'fragile', examples: [{ question: 'Råd est neutre.', given: 'en råd', expected: 'ett råd' }] });
    expect(focusOf(gender!)).toMatchObject({ rule: 'Genre des noms : en ou ett', skill: 'gender' });
    expect(other).not.toHaveProperty('skill');
    // Without the rules, the notebook is what it was.
    expect(buildNotebook(points, [record])[0]).not.toHaveProperty('status');
  });
});
