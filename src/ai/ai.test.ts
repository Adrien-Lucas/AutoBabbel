import { CLIP_MAP } from '../domain/fixtures';
import { describe, expect, it, vi } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from '../domain/fixtures';
import { buildRecapInput, parseRecap } from '../domain/recap';
import { buildLessonContext } from '../domain/summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY } from '../domain/types';
import { parseLesson } from '../domain/validate';
import { DemoProvider } from './demo';
import { DEMO_LESSONS } from './demo-lessons';
import { parseGrade } from '../domain/grading';
import { gradePrompt, lessonPrompt, recapPrompt } from './prompts';
import { generateValidated } from './retry';

const context = (lessonsCompleted = 0) =>
  buildLessonContext(DEFAULT_SETTINGS, { ...EMPTY_SUMMARY, lessonsCompleted });

describe('generateValidated', () => {
  const validate = (raw: unknown) => {
    if (raw !== 'good') throw new Error('invalid');
    return 'ok';
  };

  it('returns the first valid answer', async () => {
    const call = vi.fn().mockResolvedValue('good');
    expect(await generateValidated(call, validate)).toBe('ok');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('retries once after an invalid answer', async () => {
    const call = vi.fn().mockResolvedValueOnce('bad').mockResolvedValueOnce('good');
    expect(await generateValidated(call, validate)).toBe('ok');
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('gives up after two invalid answers', async () => {
    const call = vi.fn().mockResolvedValue('bad');
    await expect(generateValidated(call, validate)).rejects.toThrow('invalid');
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('does not retry a failed call', async () => {
    const call = vi.fn().mockRejectedValue(new Error('network'));
    await expect(generateValidated(call, validate)).rejects.toThrow('network');
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe('DemoProvider', () => {
  const demo = new DemoProvider();

  it('rotates through the built-in lessons as lessons are completed', async () => {
    const titles: string[] = [];
    for (let i = 0; i < DEMO_LESSONS.length + 1; i++) {
      const raw = await demo.generateLesson(context(i));
      titles.push(parseLesson(raw, { day: 'd', level: 'A1' }).lesson.title);
    }
    expect(new Set(titles).size).toBe(DEMO_LESSONS.length);
    expect(titles.at(-1)).toBe(titles[0]);
  });

  it('returns a copy, never the shared lesson', async () => {
    const raw = (await demo.generateLesson(context())) as { title: string };
    raw.title = 'modifié';
    expect(((await demo.generateLesson(context())) as { title: string }).title).not.toBe('modifié');
  });

  it('writes a valid recap for a perfect lesson', async () => {
    const input = buildRecapInput(finishedRecord(RIGHT));
    const recap = parseRecap(await demo.generateRecap(input), input);
    expect(recap.summary).toContain('Sans faute');
    expect(recap.weakPoints).toEqual([]);
  });

  it('writes a valid recap covering every mistake', async () => {
    const input = buildRecapInput(finishedRecord(WRONG));
    const recap = parseRecap(await demo.generateRecap(input), input);
    expect(recap.mistakes).toHaveLength(4);
    expect(recap.mistakes.filter((m) => m.explanation !== '')).toHaveLength(3);
    expect(recap.weakPoints).toContain('accents å, ä, ö');
    expect(recap.advice.length).toBeGreaterThan(0);
  });
});

describe('demo lessons: every exercise is solvable as written', () => {
  it.each(DEMO_LESSONS.map((l, i) => [i, l] as const))('lesson %i', (_i, raw) => {
    const { lesson } = parseLesson(structuredClone(raw), { day: 'd', level: 'A1' });
    for (const ex of lesson.exercises) {
      if (ex.type === 'word_order') {
        // No distractor may also be a needed word, or the bank would be ambiguous.
        const needed = ex.words.map((w) => w.toLowerCase());
        expect(ex.distractors.filter((d) => needed.includes(d.toLowerCase())), ex.source).toEqual([]);
      }
      if (ex.type === 'fill_blank' && ex.options) {
        const accepted = ex.options.filter((o) => ex.answers.includes(o));
        expect(accepted, ex.sentence).toHaveLength(1);
      }
      if (ex.type !== 'note') expect(ex.explanation ?? ex.type, ex.prompt).toBeTruthy();
    }
  });
});

describe('prompts', () => {
  it('lesson prompt carries the learner context and every exercise type', () => {
    const prompt = lessonPrompt({ ...context(3), interests: 'randonnée', reuseWords: ['en katt (un chat)'] });
    expect(prompt).toContain('"level": "A1"');
    expect(prompt).toContain('randonnée');
    expect(prompt).toContain('en katt (un chat)');
    expect(prompt).toContain('environ 15 minutes');
    for (const type of ['note', 'multiple_choice', 'fill_blank', 'word_order', 'matching']) {
      expect(prompt).toContain(`"${type}"`);
    }
  });

  it('recap prompt carries the mistakes', () => {
    const prompt = recapPrompt(buildRecapInput(finishedRecord(WRONG)));
    expect(prompt).toContain('Leçon test');
    expect(prompt).toContain('"exerciseId": "e3"');
    expect(prompt).toContain('"verdict": "accent"');
  });
});

describe('DemoProvider grading', () => {
  const demo = new DemoProvider();
  const base = { level: 'A1', task: 'Traduire en suédois', source: 'Merci', reference: 'Tack, hej då!' };

  it('accepts the model answer', async () => {
    expect(parseGrade(await demo.gradeAnswer({ ...base, type: 'translation', answer: 'tack hej då' })).verdict).toBe('correct');
  });
  it('treats missing accents as a partial answer', async () => {
    const grade = parseGrade(await demo.gradeAnswer({ ...base, type: 'translation', answer: 'Tack, hej da' }));
    expect(grade).toMatchObject({ verdict: 'partial', corrected: 'Tack, hej då!' });
    expect(grade.comments?.[0]).toContain('accents');
  });
  it('rejects anything else and says it is only a demo', async () => {
    const grade = parseGrade(await demo.gradeAnswer({ ...base, type: 'error_correction', answer: 'Adjö' }));
    expect(grade).toMatchObject({ verdict: 'wrong', corrected: 'Tack, hej då!' });
    expect(grade.comments?.[0]).toContain('Mode démo');
  });
  it('judges free writing on length only, and says so', async () => {
    const input = { level: 'A1', type: 'free_writing' as const, task: 'Écris', minWords: 4 };
    const long = parseGrade(await demo.gradeAnswer({ ...input, answer: 'Hej, jag heter Anna.' }));
    expect(long.verdict).toBe('correct');
    expect(long.comments?.[0]).toContain('Mode démo');
    const short = parseGrade(await demo.gradeAnswer({ ...input, answer: 'Hej' }));
    expect(short.verdict).toBe('partial');
    expect(short.comments?.[0]).toContain('1 mots sur les 4');
  });
});

describe('grading prompt', () => {
  it('carries the exercise and the answer, and the three verdicts', () => {
    const prompt = gradePrompt({ level: 'B1', type: 'free_writing', task: 'Raconte ton week-end.', minWords: 40, answer: 'I helgen åkte jag skidor.' });
    expect(prompt).toContain('Raconte ton week-end.');
    expect(prompt).toContain('I helgen åkte jag skidor.');
    expect(prompt).toContain('niveau B1');
    for (const verdict of ['"correct"', '"partial"', '"wrong"']) expect(prompt).toContain(verdict);
  });

  it('the lesson prompt documents the open exercise types', () => {
    const prompt = lessonPrompt(context());
    for (const type of ['translation', 'error_correction', 'free_writing']) expect(prompt).toContain(`"${type}"`);
  });
});

describe('demo lessons end with open exercises', () => {
  it.each(DEMO_LESSONS.map((l, i) => [i, l] as const))('lesson %i', (_i, raw) => {
    const { lesson, skipped } = parseLesson(structuredClone(raw), { day: 'd', level: 'A1' }, CLIP_MAP);
    expect(skipped).toBe(0);
    expect(lesson.exercises.filter((e) => !e.audio).slice(-3).map((e) => e.type)).toEqual(['translation', 'error_correction', 'free_writing']);
  });
});
