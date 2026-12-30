import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { DEMO_TEST_BANK } from '../ai/demo-test';
import { gradeLocally } from './grading';
import {
  appendStage,
  buildEvaluationInput,
  buildStageInput,
  localEstimate,
  newTest,
  nextTarget,
  parseEvaluation,
  parseStage,
  QUESTIONS_PER_STAGE,
  shiftLevel,
  TestFormatError,
  testItems,
  testProgress,
  type PlacementTest,
  type TestItem,
} from './placement';
import { CEFR_LEVELS, type Answer, type Cefr, type GradedExercise, type Verdict } from './types';
import { parseExercise } from './validate';

const mc = (prompt: string, answer = 0) => ({
  type: 'multiple_choice',
  prompt,
  options: ['a', 'b', 'c'],
  answer,
  explanation: '',
});
const stageRaw = (prefix: string, level: Cefr = 'A2') => ({
  questions: [1, 2, 3, 4].map((n) => ({ level, skill: n % 2 ? 'grammar' : 'vocabulary', exercise: mc(`${prefix}${n}`) })),
});

/** Answers the questions of the current stage: `right[i]` says whether question i is answered correctly. */
function answerStage(test: PlacementTest, right: boolean[]): PlacementTest {
  const results = { ...test.record.results };
  const stage = test.targets.length;
  const exercises = test.record.lesson.exercises.filter((e) => test.meta[e.id]?.stage === stage) as GradedExercise[];
  exercises.forEach((exercise, i) => {
    let answer: Answer;
    if (exercise.type === 'multiple_choice') {
      answer = { type: 'multiple_choice', choice: right[i] ? exercise.answer : (exercise.answer + 1) % exercise.options.length };
    } else if (exercise.type === 'fill_blank') {
      answer = { type: 'fill_blank', text: right[i] ? exercise.answers[0]! : 'xyz' };
    } else {
      throw new Error(`test helper cannot answer ${exercise.type}`);
    }
    results[exercise.id] = { answer, evaluation: gradeLocally(exercise, answer)! };
  });
  return { ...test, record: { ...test.record, results, position: test.record.lesson.exercises.length - 1 } };
}

function start(level: Cefr = 'A2'): PlacementTest {
  return newTest(parseStage(stageRaw('s1-', level), { stage: 1, target: level, firstIndex: 0 }), level, '2026-01-05T09:00:00.000Z');
}

const item = (level: Cefr, verdict: Verdict, skill: TestItem['skill'] = 'grammar'): TestItem => ({
  level,
  skill,
  stage: 1,
  type: 'multiple_choice',
  question: 'q',
  expected: 'e',
  given: 'g',
  verdict,
});

describe('shiftLevel', () => {
  it('moves within A1..C2', () => {
    expect(shiftLevel('A2', 2)).toBe('B2');
    expect(shiftLevel('A1', -1)).toBe('A1');
    expect(shiftLevel('C1', 2)).toBe('C2');
  });
});

describe('parseStage', () => {
  it('numbers questions after the existing ones and keeps level and skill', () => {
    const stage = parseStage(stageRaw('x', 'B1'), { stage: 2, target: 'B1', firstIndex: 4 });
    expect(stage.exercises.map((e) => e.id)).toEqual(['t5', 't6', 't7', 't8']);
    expect(stage.meta.t5).toEqual({ level: 'B1', skill: 'grammar', stage: 2 });
    expect(stage.meta.t6?.skill).toBe('vocabulary');
  });

  it('skips notes, matching and broken questions', () => {
    const raw = {
      questions: [
        { level: 'A1', skill: 'grammar', exercise: { type: 'note', prompt: 'p', title: 't', body: 'b', examples: [] } },
        { level: 'A1', skill: 'vocabulary', exercise: { type: 'matching', prompt: 'p', pairs: [{ target: 'a', native: 'b' }, { target: 'c', native: 'd' }, { target: 'e', native: 'f' }] } },
        { level: 'A1', skill: 'grammar', exercise: { type: 'multiple_choice', prompt: 'p', options: ['a'], answer: 0 } },
        'nonsense',
        { level: 'A1', skill: 'grammar', exercise: mc('ok1') },
        { level: 'A1', skill: 'grammar', exercise: mc('ok2') },
      ],
    };
    expect(parseStage(raw, { stage: 1, target: 'A1', firstIndex: 0 }).exercises.map((e) => e.prompt)).toEqual(['ok1', 'ok2']);
  });

  it('falls back to the target level and a sensible skill', () => {
    const raw = {
      questions: [
        { level: 'Z9', skill: 'singing', exercise: mc('q1') },
        { exercise: { type: 'free_writing', prompt: 'p', instructions: 'Écris.', guidance: [], minWords: 10 } },
      ],
    };
    const { meta } = parseStage(raw, { stage: 3, target: 'B2', firstIndex: 0 });
    expect(meta.t1).toEqual({ level: 'B2', skill: 'grammar', stage: 3 });
    expect(meta.t2).toEqual({ level: 'B2', skill: 'writing', stage: 3 });
  });

  it('rejects a stage with fewer than two usable questions', () => {
    expect(() => parseStage({ questions: [{ exercise: mc('only') }] }, { stage: 1, target: 'A1', firstIndex: 0 })).toThrow(TestFormatError);
    expect(() => parseStage({}, { stage: 1, target: 'A1', firstIndex: 0 })).toThrow(TestFormatError);
    expect(() => parseStage(null, { stage: 1, target: 'A1', firstIndex: 0 })).toThrow(TestFormatError);
  });
});

describe('nextTarget', () => {
  it.each([
    [[true, true, true, true], 'B2'],
    [[true, true, true, false], 'B1'],
    [[true, true, false, false], 'A2'],
    [[true, false, false, false], 'A1'],
    [[false, false, false, false], 'A1'],
  ] as const)('from A2 with %j goes to %s', (right, expected) => {
    expect(nextTarget(answerStage(start(), [...right]))).toBe(expected);
  });

  it('only looks at the last stage', () => {
    let test = answerStage(start(), [true, true, true, true]);
    test = appendStage(test, parseStage(stageRaw('s2-', 'B2'), { stage: 2, target: 'B2', firstIndex: 4 }), 'B2');
    test = answerStage(test, [false, false, false, false]);
    expect(nextTarget(test)).toBe('B1');
  });

  it('stays put when nothing could be graded', () => {
    expect(nextTarget(start('B1'))).toBe('B1');
  });
});

describe('appendStage', () => {
  it('adds the questions and moves to the first new one', () => {
    const first = answerStage(start(), [true, true, true, true]);
    const next = appendStage(first, parseStage(stageRaw('s2-', 'B2'), { stage: 2, target: 'B2', firstIndex: 4 }), 'B2');
    expect(next.targets).toEqual(['A2', 'B2']);
    expect(next.record.lesson.exercises).toHaveLength(8);
    expect(next.record.position).toBe(4);
    expect(Object.keys(next.record.results)).toHaveLength(4);
    expect(testProgress(next)).toBeCloseTo(4 / 12);
  });
});

describe('localEstimate', () => {
  it('gives the highest level mostly answered right', () => {
    const items = [
      item('A2', 'correct'), item('A2', 'correct'), item('A2', 'wrong'),
      item('B1', 'correct'), item('B1', 'correct'),
      item('B2', 'wrong'), item('B2', 'wrong'), item('B2', 'correct'),
    ];
    const result = localEstimate(items, '2026-01-05T09:00:00.000Z');
    expect(result.level).toBe('B1');
    expect(result.source).toBe('local');
    expect(result.score).toEqual({ correct: 5, total: 8 });
    expect(result.justification).toContain('5 questions sur 8');
  });

  it('goes one below the lowest tested level when nothing is mastered', () => {
    expect(localEstimate([item('B1', 'wrong'), item('B1', 'wrong')], '').level).toBe('A2');
    expect(localEstimate([item('A1', 'wrong')], '').level).toBe('A1');
  });

  it('counts accent slips and partial answers for half, and ignores pending ones', () => {
    expect(localEstimate([item('B1', 'partial'), item('B1', 'correct'), item('B1', 'pending')], '').level).toBe('B1');
    expect(localEstimate([item('B1', 'accent'), item('B1', 'wrong')], '').level).toBe('A2');
    expect(localEstimate([item('B1', 'pending')], '').level).toBe('A1');
  });

  it('estimates a skill only from three answers on, within one level of the overall one', () => {
    const items = [
      item('B1', 'correct', 'grammar'), item('B1', 'correct', 'grammar'), item('B1', 'correct', 'grammar'),
      item('B1', 'wrong', 'vocabulary'), item('A2', 'wrong', 'vocabulary'), item('A1', 'wrong', 'vocabulary'),
      item('C2', 'correct', 'writing'),
      item('B1', 'correct', 'reading'), item('B2', 'correct', 'reading'), item('C2', 'correct', 'reading'),
    ];
    const { level, skills } = localEstimate(items, '');
    expect(level).toBe('C2');
    expect(localEstimate(items.slice(0, 6), '')).toMatchObject({
      level: 'B1',
      skills: { grammar: 'B1', vocabulary: 'A2', reading: 'B1', writing: 'B1' },
    });
    expect(skills.writing).toBe('C2');
    expect(skills.grammar).toBe('C1');
  });
});

describe('parseEvaluation', () => {
  const items = [item('A2', 'correct'), item('B1', 'wrong')];

  it('accepts a complete evaluation', () => {
    const result = parseEvaluation(
      { level: 'A2', justification: ' Bien. ', skills: { grammar: 'A2', vocabulary: 'B1', reading: 'A2', writing: 'A1' } },
      items,
      'd',
    );
    expect(result).toEqual({
      date: 'd',
      level: 'A2',
      justification: 'Bien.',
      skills: { grammar: 'A2', vocabulary: 'B1', reading: 'A2', writing: 'A1' },
      source: 'ai',
      score: { correct: 1, total: 2 },
    });
  });

  it('fills missing or invalid skills with the overall level', () => {
    const result = parseEvaluation({ level: 'B2', justification: 'ok', skills: { grammar: 'X', reading: 'C1' } }, items, 'd');
    expect(result.skills).toEqual({ grammar: 'B2', vocabulary: 'B2', reading: 'C1', writing: 'B2' });
  });

  it.each([null, {}, { level: 'D1', justification: 'x' }, { level: 'A1', justification: '  ' }])('rejects %j', (raw) => {
    expect(() => parseEvaluation(raw, items, 'd')).toThrow(TestFormatError);
  });
});

describe('inputs for the AI', () => {
  it('describes the first stage', () => {
    expect(buildStageInput(undefined, 'A2')).toEqual({
      stage: 1,
      stages: 3,
      targetLevel: 'A2',
      count: QUESTIONS_PER_STAGE,
      withFreeWriting: false,
      previous: [],
    });
  });

  it('lists what was asked and asks for free writing in the last stage', () => {
    let test = answerStage(start(), [true, false, true, true]);
    test = appendStage(test, parseStage(stageRaw('s2-', 'B1'), { stage: 2, target: 'B1', firstIndex: 4 }), 'B1');
    test = answerStage(test, [true, true, true, true]);
    const input = buildStageInput(test, 'B2');
    expect(input.stage).toBe(3);
    expect(input.withFreeWriting).toBe(true);
    expect(input.previous).toHaveLength(8);
    expect(input.previous[1]).toEqual({ level: 'A2', skill: 'vocabulary', question: 's1-2', verdict: 'wrong' });
    expect(buildEvaluationInput(test).targets).toEqual(['A2', 'B1']);
    expect(testItems(test)[1]).toMatchObject({ expected: 'a', given: 'b', type: 'multiple_choice' });
  });
});

describe('demo question bank', () => {
  it('has four valid, distinct questions per level', () => {
    const seen = new Set<string>();
    for (const level of CEFR_LEVELS) {
      expect(DEMO_TEST_BANK[level]).toHaveLength(4);
      for (const { exercise } of DEMO_TEST_BANK[level]) {
        expect(parseExercise(exercise), JSON.stringify(exercise)).not.toBeNull();
        const key = JSON.stringify(exercise);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  it('never repeats a question over a whole test, whatever the path', async () => {
    const demo = new DemoProvider();
    for (const path of [[true, true], [false, false], [true, false], [false, true]]) {
      let test: PlacementTest | undefined;
      let target: Cefr = 'A2';
      for (let stage = 1; stage <= 3; stage++) {
        const firstIndex: number = test ? test.record.lesson.exercises.length : 0;
        const parsed = parseStage(await demo.generateTestStage(buildStageInput(test, target)), { stage, target, firstIndex });
        expect(parsed.exercises).toHaveLength(4);
        test = test ? appendStage(test, parsed, target) : newTest(parsed, target, '2026-01-05T09:00:00.000Z');
        if (stage < 3) {
          test = answerStage(test, Array(4).fill(path[stage - 1]));
          target = nextTarget(test);
        }
      }
      const questions = test!.record.lesson.exercises.map((e) => JSON.stringify({ ...e, id: '' }));
      expect(new Set(questions).size).toBe(12);
      expect(test!.record.lesson.exercises.at(-1)?.type).toBe('free_writing');
    }
  });
});
