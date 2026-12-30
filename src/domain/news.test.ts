import { describe, expect, it } from 'vitest';
import { lessonPrompt, gradePrompt, reflectionPrompt } from '../ai/prompts';
import { LESSON_SCHEMA } from '../ai/schemas';
import { dayKey } from './day';
import { describeQuestion } from './describe';
import { CLIP_MAP } from './fixtures';
import { buildGradeInput } from './grading';
import { lessonClips } from './listening';
import { parseNews } from './news';
import { SR_EPISODES } from './news.fixture';
import { EMPTY_PROFILE } from './placement';
import { buildReflectionInput } from './reflection';
import { buildLessonContext } from './summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, type GradedExercise } from './types';
import { parseExercise, parseLesson } from './validate';

const NOW = new Date(1797623700000 + 40 * 3_600_000); // two days after the latest bulletin
const news = parseNews(SR_EPISODES, NOW);
const map = new Map(news.map((n) => [n.id, n]));
const mc = { type: 'multiple_choice', prompt: 'Quels sujets ?', options: ['a', 'b'], answer: 0, explanation: 'x' };

describe('parseNews', () => {
  it('keeps the two latest bulletins, each once, with audio and summary', () => {
    expect(news).toHaveLength(2);
    expect(news[0]).toEqual({
      id: 'sr-2907963',
      program: 'Klartext',
      title: 'Klartext – nyheter på ett enklare sätt',
      date: dayKey(new Date(1797623700000)),
      summary: 'Årets influensavaccin fungerar sämre än vanligt. Konstnären Henrik Pätzke berättar om sitt skapande. Scott är årets tjänstehund.',
      seconds: 300,
      audioUrl: expect.stringMatching(/^https:\/\/static-cdn\.sr\.se\/.+\.mp3$/),
      pageUrl: 'https://www.sverigesradio.se/avsnitt/2907963',
    });
    // The same bulletin is aired twice: the second airing is not listed again.
    expect(news[1]!.summary).toContain('LSS-stöd');
    expect(new Set(news.map((n) => n.summary)).size).toBe(2);
  });

  it('leaves out bulletins already listened to and offers the next ones', () => {
    const next = parseNews(SR_EPISODES, NOW, ['sr-2907963']);
    expect(next.map((n) => n.id)).not.toContain('sr-2907963');
    expect(next[0]!.summary).toContain('LSS-stöd');
    // Nor its other airing, which has the same content.
    expect(next.every((n) => !n.summary.includes('influensavaccin'))).toBe(true);
  });

  it('ignores bulletins older than six days, or dated in the future', () => {
    expect(parseNews(SR_EPISODES, new Date(NOW.getTime() + 10 * 86_400_000))).toEqual([]);
    expect(parseNews(SR_EPISODES, new Date(1797000000000))).toEqual([]);
  });

  it('skips episodes without audio or without a real summary', () => {
    const raw = {
      episodes: [
        { id: 1, title: 't', description: 'Av Jenny Pejler.', publishdateutc: '/Date(1797623700000)/', listenpodfile: { url: 'https://x/a.mp3', duration: 9 } },
        { id: 2, title: 't', description: 'En lång beskrivning av dagens tre nyheter i programmet.', publishdateutc: '/Date(1797623700000)/' },
        { id: 3, title: 't', description: 'En annan lång beskrivning av dagens nyheter i programmet.', publishdateutc: '/Date(1797623700000)/', listenpodfile: { url: 'http://x/a.mp3' } },
        { id: 4, title: '', description: 'En tredje lång beskrivning av dagens nyheter i programmet.', publishdateutc: 'igår', listenpodfile: { url: 'https://x/a.mp3' } },
        'skräp',
      ],
    };
    expect(parseNews(raw, NOW)).toEqual([]);
  });

  it.each([null, undefined, 'x', {}, { episodes: 'x' }, []])('returns nothing for %j', (raw) => {
    expect(parseNews(raw, NOW)).toEqual([]);
  });
});

describe('exercises on a bulletin', () => {
  it('attaches the bulletin, and drops an exercise on an unknown one', () => {
    expect(parseExercise({ ...mc, clip: '', news: 'sr-2907963' }, CLIP_MAP, map)?.news?.id).toBe('sr-2907963');
    expect(parseExercise({ ...mc, news: 'sr-1' }, CLIP_MAP, map)).toBeNull();
    expect(parseExercise({ ...mc, news: 'sr-2907963' }, CLIP_MAP)).toBeNull();
    expect(parseExercise({ ...mc, news: '' }, CLIP_MAP, map)?.news).toBeUndefined();
  });

  it('gives one sound per exercise, and none to a note', () => {
    const both = parseExercise({ ...mc, clip: '213', news: 'sr-2907963' }, CLIP_MAP, map);
    expect(both?.audio?.id).toBe('213');
    expect(both?.news).toBeUndefined();
    expect(parseExercise({ type: 'note', prompt: 'p', title: 't', body: 'b', examples: [], news: 'sr-2907963' }, CLIP_MAP, map)?.news).toBeUndefined();
  });

  it('counts the bulletin as heard and tells the AI what it was about', () => {
    const raw = { title: 'T', exercises: [{ ...mc, news: 'sr-2907963' }, { ...mc, clip: '213' }] };
    const { lesson } = parseLesson(raw, { day: '2026-12-20', level: 'B1' }, CLIP_MAP, map);
    expect(lessonClips(lesson)).toEqual(['sr-2907963', '213']);
    expect(describeQuestion(lesson.exercises[0] as GradedExercise)).toMatch(/^Quels sujets \? \(à l’écoute du journal Klartext du .+, résumé : « Årets influensavaccin/);
  });

  it('tells the grader that only the summary is known', () => {
    const ex = { ...parseExercise({ type: 'free_writing', prompt: 'Raconte', instructions: 'Raconte une nouvelle.', guidance: [], minWords: 20, news: 'sr-2907963' }, CLIP_MAP, map)!, id: 'e1' } as GradedExercise;
    const input = buildGradeInput(ex, { type: 'free_writing', text: 'Vaccinet fungerar dåligt.' }, 'B1');
    expect(input.newsSummary).toContain('influensavaccin');
    expect(input.heard).toBeUndefined();
    expect(gradePrompt(input)).toContain('ne sanctionne pas un détail que tu ne peux pas vérifier');
    const byEar = { ...parseExercise({ type: 'translation', prompt: 'Traduis', direction: 'to-native', source: 'Ingen var i lägenheten.', reference: 'Personne.', clip: '213' }, CLIP_MAP, map)!, id: 'e2' } as GradedExercise;
    expect(buildGradeInput(byEar, { type: 'translation', text: 'x' }, 'B1').heard).toBe('Ingen var i lägenheten.');
  });
});

describe('what the AI is told about the news', () => {
  it('gets the summaries but neither audio address nor page', () => {
    const prompt = lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY, undefined, [], news));
    expect(prompt).toContain('"id": "sr-2907963"');
    expect(prompt).toContain('Scott är årets tjänstehund.');
    expect(prompt).toContain('Sans transcript, tu ne sais pas ce qui est dit mot pour mot');
    expect(prompt).not.toContain('static-cdn');
    expect(lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY))).not.toContain('Klartext');
  });

  it('offers them to the reflection too', () => {
    const input = buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-12-20', [], news);
    expect(input.news.map((n) => n.id)).toEqual(news.map((n) => n.id));
    expect(reflectionPrompt(input)).toContain('Klartext');
    expect(reflectionPrompt(buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-12-20'))).not.toContain('Klartext');
  });

  it('lets every answerable lesson exercise but dictation point to a bulletin', () => {
    for (const v of LESSON_SCHEMA.properties.exercises.items.anyOf as { properties: Record<string, { enum?: string[] }>; required: string[] }[]) {
      const type = v.properties.type!.enum![0]!;
      expect('news' in v.properties, type).toBe(type !== 'note' && type !== 'dictation');
      expect(Object.keys(v.properties).length - v.required.length, type).toBeLessThanOrEqual(1);
    }
  });
});

describe('the English news, which has two programmes', () => {
  it('names each bulletin’s programme and its maker from its id', async () => {
    const { setLangs, DEFAULT_LANGS } = await import('../lang/langs');
    const { newsSource } = await import('./news');
    setLangs({ native: 'fr', target: 'en' });
    try {
      const listed = [
        { id: 'npr-a8501b1c45', title: '4am ET, December 30', date: '2026-12-30', seconds: 280, audio: 'https://example.org/a.mp3', summary: 'The latest headlines from NPR at the top of this hour.', link: '' },
        { id: 'send7-d1e7ba9494', title: 'Wednesday', date: '2026-12-29', seconds: 613, audio: 'https://example.org/b.mp3', summary: 'Turkiye building. China Dune problems. UK case.', link: '' },
      ];
      const found = parseNews(listed, new Date(2026, 11, 30, 12));
      expect(found.map((b) => b.program)).toEqual(['NPR News Now', 'Simple English News Daily']);
      expect(found.map((b) => newsSource(b.id).name)).toEqual(['NPR', 'SEND7']);
    } finally {
      setLangs(DEFAULT_LANGS);
    }
  });
});
