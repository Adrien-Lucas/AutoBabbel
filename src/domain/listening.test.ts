import { describe, expect, it } from 'vitest';
import { lessonPrompt, reflectionPrompt } from '../ai/prompts';
import { LESSON_SCHEMA, TEST_STAGE_SCHEMA } from '../ai/schemas';
import { describeExpected, describeGiven, describeQuestion } from './describe';
import { CLIP_MAP, CLIPS } from './fixtures';
import { grade, gradeDictation } from './grading';
import { clipUrl, lessonClips, pickClips, searchClips } from './listening';
import { EMPTY_PROFILE } from './placement';
import { buildReflectionInput } from './reflection';
import { buildLessonContext, updateSummary } from './summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, type Cefr, type DictationExercise, type GradedExercise, type LessonRecord } from './types';
import { parseExercise, parseLesson } from './validate';

const meta = { day: '2026-01-05', level: 'A1' as const };
const mc = { type: 'multiple_choice', prompt: 'De quoi parle-t-on ?', options: ['a', 'b'], answer: 0, explanation: 'x' };

describe('gradeDictation', () => {
  const said = 'Ingen var i lägenheten.';
  it.each([
    ['Ingen var i lägenheten.', 'correct'],
    ['  ingen VAR i lägenheten ', 'correct'],
    ['Ingen var i lagenheten', 'accent'],
    ['Ingen var lägenheten', 'partial'],
    ['Ingen var i lägenhet', 'partial'],
    ['Ingen är här', 'wrong'],
    ['lägenheten i var ingen', 'wrong'],
    ['', 'wrong'],
    ['...', 'wrong'],
  ])('%j is %s', (given, verdict) => {
    expect(gradeDictation(given, said)).toBe(verdict);
  });

  it('ignores hyphens and dashes', () => {
    expect(gradeDictation('Iraks Abu Ghraib fängelse brinner', 'Iraks Abu Ghraib-fängelse brinner.')).toBe('correct');
  });

  it('does not let a much longer answer pass', () => {
    expect(gradeDictation(`${said} och sedan gick han hem igen med hunden`, said)).toBe('wrong');
  });
});

describe('exercises on a recording', () => {
  it('attaches the recording to any answerable exercise', () => {
    const ex = parseExercise({ ...mc, clip: '213' }, CLIP_MAP);
    expect(ex?.audio).toEqual({ id: '213', text: 'Ingen var i lägenheten.', seconds: 3 });
  });

  it('treats an empty clip as no recording', () => {
    expect(parseExercise({ ...mc, clip: '' }, CLIP_MAP)?.audio).toBeUndefined();
    expect(parseExercise({ ...mc, clip: '  ' }, CLIP_MAP)?.audio).toBeUndefined();
    expect(parseExercise(mc)?.audio).toBeUndefined();
  });

  it('drops an exercise built on a recording that does not exist', () => {
    expect(parseExercise({ ...mc, clip: 'nope' }, CLIP_MAP)).toBeNull();
    expect(parseExercise({ ...mc, clip: '213' })).toBeNull();
  });

  it('never attaches a recording to a note', () => {
    const note = parseExercise({ type: 'note', prompt: 'p', title: 't', body: 'b', examples: [], clip: '213' }, CLIP_MAP);
    expect(note).toMatchObject({ type: 'note' });
    expect(note?.audio).toBeUndefined();
  });

  it('takes the dictation answer from the recording, not from the AI', () => {
    const ex = parseExercise({ type: 'dictation', prompt: 'Écris', clip: '213', translation: 'Personne.', explanation: 'e', reference: 'faux' }, CLIP_MAP);
    expect(ex).toEqual({ type: 'dictation', prompt: 'Écris', audio: CLIP_MAP.get('213'), translation: 'Personne.', explanation: 'e' });
  });

  it.each([
    [{ type: 'dictation', prompt: 'Écris', clip: '' }],
    [{ type: 'dictation', prompt: 'Écris' }],
    [{ type: 'dictation', prompt: '', clip: '213' }],
    [{ type: 'dictation', prompt: 'Écris', clip: 'nope' }],
  ])('rejects dictation %j', (raw) => {
    expect(parseExercise(raw, CLIP_MAP)).toBeNull();
  });

  it('keeps the rest of a lesson when a recording is unknown', () => {
    const raw = { title: 'T', exercises: [{ ...mc, clip: 'nope' }, { type: 'dictation', prompt: 'Écris', clip: '308' }, mc] };
    const { lesson, skipped } = parseLesson(raw, meta, CLIP_MAP);
    expect(skipped).toBe(1);
    expect(lesson.exercises.map((e) => [e.id, e.type, e.audio?.id])).toEqual([['e1', 'dictation', '308'], ['e2', 'multiple_choice', undefined]]);
    expect(lessonClips(lesson)).toEqual(['308']);
  });

  it('grades and describes a dictation', () => {
    const ex = { ...parseExercise({ type: 'dictation', prompt: 'Écris', clip: '213' }, CLIP_MAP)!, id: 'e1' } as DictationExercise;
    expect(grade(ex, { type: 'dictation', text: 'ingen var i lägenheten' })).toEqual({ verdict: 'correct', correct: true });
    expect(grade(ex, { type: 'dictation', text: 'Ingen var i lagenheten' })).toEqual({ verdict: 'accent', correct: false });
    expect(grade(ex, { type: 'dictation', text: 'Ingen var lägenheten' })).toEqual({ verdict: 'partial', correct: false });
    expect(describeQuestion(ex)).toBe('Dictée : Écris');
    expect(describeExpected(ex)).toBe('Ingen var i lägenheten.');
    expect(describeGiven(ex, { type: 'dictation', text: ' Ingen var ' })).toBe('Ingen var');
  });

  it('tells the AI what was heard when describing another exercise', () => {
    const ex = { ...parseExercise({ ...mc, clip: '213' }, CLIP_MAP)!, id: 'e1' } as GradedExercise;
    expect(describeQuestion(ex)).toBe('De quoi parle-t-on ? (à l’écoute de : « Ingen var i lägenheten. »)');
  });
});

describe('pickClips', () => {
  const index = Array.from({ length: 60 }, (_, i) => ({ id: String(i), text: `t${i}`, words: 4 + (i % 20), seconds: 5 }));

  it('offers only sentences short enough for the level', () => {
    expect(pickClips(index, 'A1', [], 16).every((c) => index[Number(c.id)]!.words <= 9)).toBe(true);
    expect(pickClips(index, 'C1', [], 60)).toHaveLength(57);
  });

  it('leaves out recordings already heard while enough fresh ones remain', () => {
    const heard = ['0', '1', '20', '21'];
    const picked = pickClips(index, 'A1', heard, 10).map((c) => c.id);
    expect(picked).toHaveLength(10);
    expect(picked.filter((id) => heard.includes(id))).toEqual([]);
  });

  it('brings heard recordings back when too few fresh ones are left', () => {
    const pool = index.filter((c) => c.words <= 9).map((c) => c.id);
    expect(pickClips(index, 'A1', pool.slice(1), 10)).toHaveLength(10);
  });

  it('draws differently each time, shortest first, without the word count', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const a = pickClips(index, 'B2', [], 8, random);
    const b = pickClips(index, 'B2', [], 8, random);
    expect(a.map((c) => c.id)).not.toEqual(b.map((c) => c.id));
    expect(Object.keys(a[0]!)).toEqual(['id', 'text', 'seconds']);
    const words = a.map((c) => index[Number(c.id)]!.words);
    expect(words).toEqual([...words].sort((x, y) => x - y));
  });

  describe('with sentences rated by difficulty', () => {
    const LEVELS = ['A2', 'B1', 'B2', 'C1'] as const;
    // 80 sentences, 20 of each level; the easy ones are not the short ones.
    const rated = Array.from({ length: 80 }, (_, i) => ({ id: String(i), text: `t${i}`, words: 20 - (i % 4) * 4, seconds: 5, level: LEVELS[i % 4]! }));
    const levelOf = (id: string) => rated[Number(id)]!.level;

    it('offers mostly sentences within reach and a few one level above, never harder while those remain', () => {
      const picked = pickClips(rated, 'B1', [], 16);
      expect(picked).toHaveLength(16);
      expect(picked.filter((c) => ['A2', 'B1'].includes(levelOf(c.id)))).toHaveLength(12);
      expect(picked.filter((c) => levelOf(c.id) === 'B2')).toHaveLength(4);
      // The level goes with the recording, for the AI, and the easiest come first.
      expect(picked.every((c) => c.level === levelOf(c.id))).toBe(true);
      expect(picked[0]!.level).toBe('A2');
    });

    it('goes to harder sentences only when the easier ones run out', () => {
      const picked = pickClips(rated, 'A1', [], 30);
      // Nothing is rated A1: the 20 A2 sentences, then the next level up.
      expect(picked.filter((c) => c.level === 'A2')).toHaveLength(20);
      expect(picked.filter((c) => c.level === 'B1')).toHaveLength(10);
    });

    it('skips what was heard, and what was found inaudible', () => {
      const heard = rated.filter((c) => c.level === 'A2').map((c) => c.id);
      const picked = pickClips(rated, 'A2', heard, 16, Math.random, ['1']);
      expect(picked.some((c) => heard.includes(c.id) || c.id === '1')).toBe(false);
      expect(picked.every((c) => c.level === 'B1')).toBe(true);
    });
  });

  it('returns nothing without an index', () => {
    expect(pickClips([], 'A1', [])).toEqual([]);
  });

  it('builds the address of a recording', () => {
    expect(clipUrl('213')).toBe('./audio/sv/213.ogg');
  });
});

describe('what the AI is told about listening', () => {
  const clips = pickClips(CLIPS, 'A1', []);

  it('lists the recordings and explains them only when there are some', () => {
    const withAudio = lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY, undefined, clips));
    expect(withAudio).toContain('"audioClips"');
    expect(withAudio).toContain('Ingen var i lägenheten.');
    expect(withAudio).toContain('"dictation"');
    expect(withAudio).toContain('rien n\'est obligatoire');
    const without = lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY));
    expect(without).not.toContain('audioClips');
    expect(without).not.toContain('"dictation"');
  });

  it('gives the reflection the same recordings', () => {
    const input = buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05', clips);
    expect(input.audioClips).toEqual(clips);
    expect(reflectionPrompt(input)).toContain('dictée corrigée mot à mot');
    expect(reflectionPrompt(buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05'))).not.toContain('dictée');
  });

  it('lets lessons, but not the placement test, use recordings', () => {
    const lesson = JSON.stringify(LESSON_SCHEMA);
    expect(lesson).toContain('"dictation"');
    expect(lesson.match(/"clip"/g)!.length).toBeGreaterThan(8);
    expect(JSON.stringify(TEST_STAGE_SCHEMA)).not.toContain('clip');
  });

  it('keeps the lesson schema within the optional-field limit of structured outputs', () => {
    const optional = LESSON_SCHEMA.properties.exercises.items.anyOf
      .map((v: { properties: object; required: readonly string[] }) => Object.keys(v.properties).length - v.required.length)
      .reduce((a: number, b: number) => a + b, 0);
    expect(optional).toBeLessThanOrEqual(8);
  });
});

describe('heard recordings', () => {
  it('are remembered once the lesson is finished, each once', () => {
    const raw = { title: 'T', topics: [], vocabulary: [], exercises: [{ ...mc, clip: '213' }, { type: 'dictation', prompt: 'Écris', clip: '213' }, { ...mc, clip: '308' }] };
    const { lesson } = parseLesson(raw, meta, CLIP_MAP);
    const record: LessonRecord = { lesson, position: 0, results: {}, status: 'completed' };
    const recap = { source: 'local' as const, summary: 's', mistakes: [], advice: [], weakPoints: [] };
    const once = updateSummary({ ...EMPTY_SUMMARY, heardClips: ['115'] }, record, recap);
    expect(once.heardClips).toEqual(['115', '213', '308']);
    expect(updateSummary(once, record, recap).heardClips).toEqual(['115', '213', '308']);
  });
});

describe('searchClips', () => {
  const clip = (id: string, text: string, level: Cefr) => ({ id, text, seconds: 3, words: text.split(' ').length, level });
  const index = [
    clip('a', 'Biblioteket stängs på grund av brist på pengar.', 'B1'),
    clip('b', 'Skatten höjs och biblioteket stängs.', 'B1'),
    clip('c', 'Skatten höjs av riksdagen efter en lång debatt om finanserna.', 'C2'),
    clip('d', 'Katten sover.', 'A1'),
  ];

  it('finds the recordings that hold the words asked for, most hits first, never far above the level', () => {
    expect(searchClips(index, ['höjs', 'stängs', 'Biblioteket'], 'B1').map((c) => c.id)).toEqual(['b', 'a']);
    expect(searchClips(index, ['höjs'], 'C1').map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('matches whole words, leaves out recordings found inaudible, and puts those not heard first', () => {
    expect(searchClips(index, ['katt'], 'B1')).toEqual([]);
    expect(searchClips(index, ['stängs'], 'B1', ['a'], ['b']).map((c) => c.id)).toEqual(['a']);
    expect(searchClips(index, ['stängs'], 'B1', ['a']).map((c) => c.id)).toEqual(['b', 'a']);
    expect(searchClips(index, [], 'B1')).toEqual([]);
  });
});
