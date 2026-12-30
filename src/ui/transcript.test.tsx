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
  it('replaces the summary, with times and a warning that a machine wrote it', () => {
    const { container } = render(<Feedback exercise={exercise} result={result('correct')} />);
    const shown = container.querySelector('.transcript')!;
    expect(shown.textContent).toContain('Transcription automatique du passage');
    // No passage is named in the question: everything that was said.
    expect(shown.textContent).toContain('0:00 Det här är Klartext.');
    expect(shown.textContent).toContain('1:12 Scott är årets tjänstehund.');
    expect(container.textContent).not.toContain('Årets influensavaccin');
  });

  it('shows only the passage the question was about', () => {
    const long = {
      ...news,
      transcript: [
        { start: 0, text: 'Det här är Klartext.' },
        { start: 60, text: 'Vaccinet fungerar sämre i år.' },
        { start: 72, text: 'Scott är årets tjänstehund.' },
        { start: 80, text: 'Han är fem år.' },
        { start: 95, text: 'Nu till vädret.' },
      ],
    };
    const asked = { ...exercise, prompt: 'Écoute de 1:12 à 1:30. Qui est Scott ?', news: long } as unknown as GradedExercise;
    const text = render(<Feedback exercise={asked} result={result('correct')} />).container.querySelector('.transcript')!.textContent!;
    expect(text).toContain('1:12 Scott är årets tjänstehund.');
    expect(text).toContain('1:20 Han är fem år.');
    expect(text).not.toContain('Vaccinet');
    expect(text).not.toContain('vädret');
  });

  it('is absent without a transcript: the summary is shown instead', () => {
    const plain = { ...exercise, news: { ...news, transcript: undefined } } as unknown as GradedExercise;
    const { container } = render(<Feedback exercise={plain} result={result('correct')} />);
    expect(container.querySelector('.transcript')).toBeNull();
    expect(container.textContent).toContain('Årets influensavaccin');
  });

  it('is not shown before the answer is corrected', () => {
    expect(render(<Feedback exercise={exercise} result={result('pending')} />).container.querySelector('.transcript')).toBeNull();
  });
});
