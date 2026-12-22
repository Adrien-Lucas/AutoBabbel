import { describe, expect, it } from 'vitest';
import { buildGradeInput } from './grading';
import { clock, parseTranscript, transcriptText } from './news';
import { newsOffers } from './summary';
import type { GradedExercise, NewsBroadcast } from './types';
import { gradePrompt, lessonPrompt } from '../ai/prompts';
import { MemoryStore } from '../storage/store';
import { Repo } from '../storage/repo';
import { generateToday } from '../logic/session';
import { SR_EPISODES } from './news.fixture';
import type { AiProvider } from '../ai/provider';

const FILE = {
  id: 'sr-1',
  segments: [
    { start: 0.4, text: ' Det här är Klartext. ' },
    { start: 5.2, text: 'Årets vaccin fungerar sämre.' },
    { start: 71.9, text: 'Scott är årets tjänstehund.' },
    { start: 'x', text: 'ignored' },
    { start: 80, text: '' },
  ],
};

const bulletin: NewsBroadcast = {
  id: 'sr-1',
  program: 'Klartext',
  title: 'Klartext',
  date: '2026-12-18',
  summary: 'Årets influensavaccin fungerar sämre än vanligt.',
  seconds: 300,
  audioUrl: 'https://example.test/a.mp3',
  pageUrl: '',
};

describe('news transcript', () => {
  it('reads a published file and drops what is unusable', () => {
    expect(parseTranscript(FILE)).toEqual([
      { start: 0, text: 'Det här är Klartext.' },
      { start: 5, text: 'Årets vaccin fungerar sämre.' },
      { start: 72, text: 'Scott är årets tjänstehund.' },
    ]);
    expect(parseTranscript(null)).toBeUndefined();
    expect(parseTranscript({ segments: [{ start: 1, text: 'för kort' }] })).toBeUndefined();
  });

  it('is given to the AI as timed lines', () => {
    expect(clock(72)).toBe('1:12');
    const transcript = parseTranscript(FILE)!;
    expect(transcriptText(transcript)).toBe('[0:00] Det här är Klartext.\n[0:05] Årets vaccin fungerar sämre.\n[1:12] Scott är årets tjänstehund.');
    expect(newsOffers([{ ...bulletin, transcript }])[0]!.transcript).toContain('[1:12] Scott');
    expect(newsOffers([bulletin])[0]).not.toHaveProperty('transcript');
  });

  it('reaches the grader with the summary', () => {
    const exercise = { type: 'free_writing', id: 'e1', prompt: 'Raconte', task: 'Raconte une nouvelle', minWords: 5, news: { ...bulletin, transcript: parseTranscript(FILE) } } as unknown as GradedExercise;
    const input = buildGradeInput(exercise, { type: 'free_writing', text: 'Vaccinet fungerar sämre i år.' }, 'A2');
    expect(input.newsSummary).toBe(bulletin.summary);
    expect(input.newsTranscript).toContain('[0:05] Årets vaccin');
    expect(gradePrompt(input)).toContain('newsTranscript');
  });

  it('is explained to the lesson writer', () => {
    const prompt = lessonPrompt({ level: 'A2', news: newsOffers([{ ...bulletin, transcript: parseTranscript(FILE) }]) } as never);
    expect(prompt).toContain('transcription automatique');
    expect(prompt).toContain('[1:12] Scott');
  });

  it('is fetched for the bulletins offered to a lesson', async () => {
    const repo = new Repo(new MemoryStore());
    const asked: string[] = [];
    let offered: unknown;
    const provider = {
      name: 'ai',
      planLesson: async () => {
        throw new Error('no plan');
      },
      generateLesson: async (context: { news?: unknown }) => {
        offered = context.news;
        throw new Error('stop here');
      },
    } as unknown as AiProvider;
    const first = (SR_EPISODES as { episodes: { publishdateutc: string }[] }).episodes[0]!;
    const now = new Date(Number(/\d{10,}/.exec(first.publishdateutc)![0]) + 3_600_000);
    await generateToday({
      repo,
      provider: () => provider,
      now: () => now,
      news: async () => SR_EPISODES,
      transcript: async (id: string) => {
        asked.push(id);
        return asked.length === 1 ? FILE : null;
      },
    } as never).catch(() => undefined);
    expect(asked.length).toBeGreaterThan(0);
    const list = offered as { transcript?: string }[];
    expect(list.filter((n) => n.transcript).length).toBe(1);
  });
});
