import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { ExerciseResult, GradedExercise } from '../domain/types';
import { Feedback } from './Feedback';
import { loadPlayers } from './exercises/ExerciseView';
import { beforeAll } from 'vitest';
beforeAll(async () => void (await loadPlayers()));


const news = {
  id: 'sr-1',
  program: 'Klartext',
  title: 'Klartext',
  date: '2026-12-18',
  summary: 'Årets influensavaccin fungerar sämre än vanligt.',
  seconds: 300,
  audioUrl: 'https://static-cdn.sr.se/a.mp3',
  pageUrl: '',
  transcript: [
    { start: 0, text: 'Det här är Klartext.' },
    { start: 72, text: 'Scott är årets tjänstehund.' },
  ],
};
const exercise = { type: 'multiple_choice', id: 'n1', prompt: 'De quoi parle le journal ?', options: ['Vaccin', 'Fotboll'], answer: 0, news } as unknown as GradedExercise;
const result = (verdict: 'correct' | 'pending'): ExerciseResult =>
  ({ exerciseId: 'n1', answer: { type: 'multiple_choice', choice: 0 }, evaluation: { verdict } }) as unknown as ExerciseResult;

describe('transcript after an answer', () => {
  it('is offered folded, with times and a warning that a machine wrote it', () => {
    const { container } = render(<Feedback exercise={exercise} result={result('correct')} />);
    const details = container.querySelector('details.transcript') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toBe('Transcription automatique');
    expect(details.textContent).toContain('Écrite par une machine');
    expect(details.textContent).toContain('1:12 Scott är årets tjänstehund.');
  });

  it('is absent without a transcript', () => {
    const plain = { ...exercise, news: { ...news, transcript: undefined } } as unknown as GradedExercise;
    expect(render(<Feedback exercise={plain} result={result('correct')} />).container.querySelector('.transcript')).toBeNull();
  });
});
