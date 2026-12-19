import { describe, expect, it, vi } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from '../domain/fixtures';
import { buildRecapInput, parseRecap } from '../domain/recap';
import { buildLessonContext } from '../domain/summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY } from '../domain/types';
import { parseLesson } from '../domain/validate';
import { DemoProvider } from './demo';
import { DEMO_LESSONS } from './demo-lessons';
import { lessonPrompt, recapPrompt } from './prompts';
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
    const prompt = lessonPrompt({ ...context(3), interests: 'randonnée', weakPoints: ['articles en / ett'] });
    expect(prompt).toContain('"level": "A1"');
    expect(prompt).toContain('randonnée');
    expect(prompt).toContain('articles en / ett');
    expect(prompt).toContain('Environ 10 exercices');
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
