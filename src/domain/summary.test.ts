import { describe, expect, it } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from './fixtures';
import { buildRecapInput, localRecap } from './recap';
import { buildLessonContext, mergePoints, renamePoints, updateSummary } from './summary';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, type LearnerSummary, type Recap } from './types';

function complete(summary: LearnerSummary, day: string, weakPoints: string[] = []): LearnerSummary {
  const record = finishedRecord(weakPoints.length ? WRONG : RIGHT, day);
  const recap: Recap = { ...localRecap(buildRecapInput(record)), weakPoints };
  return updateSummary(summary, { ...record, status: 'completed' }, recap);
}

describe('updateSummary', () => {
  it('records topics, vocabulary and the recap of a first lesson', () => {
    const summary = complete(EMPTY_SUMMARY, '2026-01-05');
    expect(summary.lessonsCompleted).toBe(1);
    expect(summary.topics).toEqual(['salutations', 'articles']);
    expect(summary.vocabulary.map((p) => p.target)).toEqual(['hej', 'tack']);
    expect(summary.recentRecaps).toEqual([
      { day: '2026-01-05', title: 'Leçon test', score: '4/4', summary: 'Sans faute : 4 sur 4. Bravo !' },
    ]);
  });

  it('does not duplicate known topics or words', () => {
    const summary = complete(complete(EMPTY_SUMMARY, '2026-01-05'), '2026-01-06');
    expect(summary.lessonsCompleted).toBe(2);
    expect(summary.topics).toHaveLength(2);
    expect(summary.vocabulary).toHaveLength(2);
  });

  it('counts recurring weak points and ranks them', () => {
    let summary = complete(EMPTY_SUMMARY, '2026-01-05', ['Accents']);
    summary = complete(summary, '2026-01-06', ['ordre des mots', 'accents']);
    expect(summary.weakPoints).toEqual([
      { label: 'Accents', count: 2, lastSeen: '2026-01-06' },
      { label: 'ordre des mots', count: 1, lastSeen: '2026-01-06' },
    ]);
  });

  it('keeps only the last five recaps', () => {
    let summary = EMPTY_SUMMARY;
    for (let d = 1; d <= 8; d++) summary = complete(summary, `2026-01-0${d}`);
    expect(summary.recentRecaps.map((r) => r.day)).toEqual([
      '2026-01-04',
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
    ]);
  });

  it('does not mutate its input', () => {
    const before = complete(EMPTY_SUMMARY, '2026-01-05', ['accents']);
    const snapshot = structuredClone(before);
    complete(before, '2026-01-06', ['accents']);
    expect(before).toEqual(snapshot);
    expect(EMPTY_SUMMARY.lessonsCompleted).toBe(0);
  });
});

describe('buildLessonContext', () => {
  it('reflects settings for a new learner', () => {
    expect(buildLessonContext({ ...DEFAULT_SETTINGS, interests: ' cuisine ' }, EMPTY_SUMMARY)).toEqual({
      level: 'A1',
      exerciseCount: 10,
      interests: 'cuisine',
      lessonsCompleted: 0,
      coveredTopics: [],
      knownVocabulary: [],
      weakPoints: [],
      recentRecaps: [],
    });
  });

  it('follows lesson length', () => {
    expect(buildLessonContext({ ...DEFAULT_SETTINGS, lessonLength: 'short' }, EMPTY_SUMMARY).exerciseCount).toBe(6);
    expect(buildLessonContext({ ...DEFAULT_SETTINGS, lessonLength: 'long' }, EMPTY_SUMMARY).exerciseCount).toBe(14);
  });

  it('stays bounded however long the history', () => {
    const big: LearnerSummary = {
      lessonsCompleted: 500,
      topics: Array.from({ length: 60 }, (_, i) => `topic ${i}`),
      vocabulary: Array.from({ length: 400 }, (_, i) => ({ target: `ord${i}`, native: `mot${i}` })),
      weakPoints: Array.from({ length: 30 }, (_, i) => ({ label: `w${i}`, count: 30 - i, lastSeen: '2026-01-01' })),
      recentRecaps: Array.from({ length: 5 }, (_, i) => ({ day: `d${i}`, title: 't', score: '1/1', summary: 's' })),
    };
    const context = buildLessonContext(DEFAULT_SETTINGS, big);
    expect(context.coveredTopics).toHaveLength(30);
    expect(context.coveredTopics.at(-1)).toBe('topic 59');
    expect(context.knownVocabulary).toHaveLength(150);
    expect(context.weakPoints).toEqual(['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']);
    expect(context.recentRecaps).toHaveLength(3);
    expect(JSON.stringify(context).length).toBeLessThan(6000);
  });
});

describe('tidying the error notebook', () => {
  const points = [
    { label: 'place de inte', count: 1, lastSeen: '2026-01-02' },
    { label: 'ordre des mots V2', count: 2, lastSeen: '2026-01-03' },
    { label: 'place de inte (principale / subordonnée)', count: 2, lastSeen: '2026-01-06' },
  ];
  const merges = [{ keep: 'place de inte', drop: ['place de inte (principale / subordonnée)', 'inconnue'] }];

  it('folds duplicates into the label kept: counts add up, the latest date wins', () => {
    expect(mergePoints(points, merges)).toEqual([
      { label: 'place de inte', count: 3, lastSeen: '2026-01-06' },
      { label: 'ordre des mots V2', count: 2, lastSeen: '2026-01-03' },
    ]);
    expect(points).toHaveLength(3);
  });

  it('applies the merges before counting the new lesson', () => {
    const recap: Recap = { source: 'ai', summary: 's', mistakes: [], advice: [], weakPoints: ['place de inte'], merges };
    const next = updateSummary({ ...EMPTY_SUMMARY, weakPoints: points }, finishedRecord(RIGHT), recap);
    expect(next.weakPoints[0]).toMatchObject({ label: 'place de inte', count: 4 });
    expect(next.weakPoints).toHaveLength(2);
  });

  it('renames the labels of past recaps without doubling them', () => {
    expect(renamePoints(['place de inte (principale / subordonnée)', 'place de inte', 'articles en / ett'], merges)).toEqual(['place de inte', 'articles en / ett']);
  });
});
