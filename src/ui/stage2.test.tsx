import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeLesson } from '../domain/fixtures';
import { newRecord } from '../domain/progress';
import type { Card } from '../domain/review';
import type { Exercise, Lesson, LessonRecord } from '../domain/types';
import { Player } from './Player';
import { Review } from './Review';

afterEach(cleanup);

function play(exercise: Exercise) {
  let record: LessonRecord = newRecord({ ...makeLesson(), exercises: [exercise] } as Lesson);
  const onGrade = vi.fn().mockResolvedValue({ verdict: 'partial', correct: false, corrected: 'Jag åt.', comments: [] });
  const view = render(<Player record={record} onRecord={(next) => (record = next)} onGrade={onGrade} onFinish={vi.fn()} onExit={vi.fn()} />);
  const refresh = () => view.rerender(<Player record={record} onRecord={(next) => (record = next)} onGrade={onGrade} onFinish={vi.fn()} onExit={vi.fn()} />);
  return { get: () => record, refresh, onGrade };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('a sentence to put in order', () => {
  const order: Exercise = { id: 'w', type: 'word_order', prompt: 'Remets en ordre', source: 'Je ne mange pas.', words: ['Jag', 'äter', 'inte'], distractors: [], alternatives: [] };
  const tap = (...words: string[]) => words.forEach((w) => fireEvent.click(screen.getAllByRole('button', { name: w }).find((b) => !(b as HTMLButtonElement).disabled)!));

  it('gets a second try, with the misplaced words shown until one is moved', async () => {
    const game = play(order);
    tap('Jag', 'inte', 'äter');
    click('Vérifier');
    // Nothing is recorded yet.
    expect(game.get().results.w).toBeUndefined();
    expect((await screen.findByRole('status')).textContent).toContain('encore un essai');
    const line = screen.getByTestId('answer-line');
    expect([...line.querySelectorAll('.misplaced')].map((b) => b.textContent)).toEqual(['inte', 'äter']);

    // Taking a word back clears the marks.
    fireEvent.click(line.querySelectorAll('button')[2]!);
    expect(line.querySelectorAll('.misplaced')).toHaveLength(0);
    fireEvent.click(line.querySelectorAll('button')[1]!);
    tap('äter', 'inte');
    click('Vérifier');
    expect(game.get().results.w).toEqual({ answer: { type: 'word_order', words: ['Jag', 'äter', 'inte'], tries: 2 }, evaluation: { verdict: 'partial', correct: false } });
    game.refresh();
    expect(screen.getByRole('status').textContent).toContain('Réussi au deuxième essai.');
  });

  it('is recorded as wrong after a second failure, and as right at once when right', () => {
    const game = play(order);
    tap('inte', 'Jag', 'äter');
    click('Vérifier');
    click('Vérifier');
    expect(game.get().results.w!.evaluation.verdict).toBe('wrong');
    cleanup();
    const other = play(order);
    tap('Jag', 'äter', 'inte');
    click('Vérifier');
    expect(other.get().results.w!.evaluation).toEqual({ verdict: 'correct', correct: true });
  });
});

describe('the new exercises on screen', () => {
  it('a gapped text is typed gap by gap and corrected in place', async () => {
    const game = play({ id: 'c', type: 'cloze', prompt: 'Complète', text: 'Igår ___ vi och ___ en bok.', answers: [['gick'], ['köpte']], translation: 'Hier…', repair: '4' });
    expect(await screen.findByText('Reprise d’une erreur passée')).toBeTruthy();
    const gaps = await screen.findAllByRole('textbox');
    expect(gaps).toHaveLength(2);
    fireEvent.input(gaps[0]!, { target: { value: 'gick' } });
    expect((screen.getByRole('button', { name: 'Vérifier' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(gaps[1]!, { target: { value: 'köpade' } });
    click('Vérifier');
    expect(game.get().results.c).toEqual({ answer: { type: 'cloze', texts: ['gick', 'köpade'] }, evaluation: { verdict: 'partial', correct: false } });
    game.refresh();
    await waitFor(() => expect(document.querySelector('.gap.bad')).toBeTruthy());
    expect(document.querySelector('.gap-fix')!.textContent).toContain('köpte');
    expect(document.querySelectorAll('.gap.right')).toHaveLength(1);
  });

  it('a gender round takes one tap a noun and submits itself', async () => {
    const game = play({ id: 'g', type: 'gender', prompt: 'en ou ett ?', choices: ['en', 'ett'], items: [{ word: 'bok', native: 'un livre', answer: 0 }, { word: 'hus', native: 'une maison', answer: 1 }] });
    expect(await screen.findByText('bok')).toBeTruthy();
    click('en');
    expect(screen.getByText('hus')).toBeTruthy();
    click('en');
    expect(game.get().results.g).toEqual({ answer: { type: 'gender', picks: [0, 0] }, evaluation: { verdict: 'wrong', correct: false } });
    game.refresh();
    expect(document.querySelectorAll('.gender-done li.ko')).toHaveLength(1);
  });

  it('a sentence to rewrite starts from the sentence and goes to the tutor', async () => {
    const game = play({ id: 't', type: 'transform', prompt: 'Transforme', sentence: 'Jag äter.', instruction: 'Mets au passé.', reference: 'Jag åt.' });
    expect(screen.getByText('Mets au passé.')).toBeTruthy();
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(field.value).toBe('Jag äter.');
    fireEvent.input(field, { target: { value: 'Jag ätte.' } });
    click('Vérifier');
    await waitFor(() => expect(game.onGrade).toHaveBeenCalledWith(expect.objectContaining({ type: 'transform' }), { type: 'transform', text: 'Jag ätte.' }));
  });
});

describe('a noun in a review', () => {
  const card: Card = { target: 'ett förslag', native: 'une proposition', level: 2, lapses: 0, source: 'lesson', last: '2026-01-01', plural: 'förslag' };

  it('is asked with its article first; a wrong article keeps it from being counted as known', () => {
    const onRate = vi.fn();
    render(<Review cards={[card]} onRate={onRate} onExit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Voir la réponse' })).toBeNull();
    click('en');
    expect(screen.getByTestId('review-answer').textContent).toBe('ett förslag');
    expect(screen.getByTestId('review-answer').querySelector('.g1')!.textContent).toBe('ett');
    expect(screen.getByText('pluriel : förslag')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('article');
    expect((screen.getByRole('button', { name: 'Je savais' }) as HTMLButtonElement).disabled).toBe(true);
    click('J’ai hésité');
    expect(onRate).toHaveBeenCalledWith(card, 'unsure');
  });

  it('can be counted as known with the right article', () => {
    render(<Review cards={[card]} onRate={vi.fn()} onExit={vi.fn()} />);
    click('ett');
    expect((screen.getByRole('button', { name: 'Je savais' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
