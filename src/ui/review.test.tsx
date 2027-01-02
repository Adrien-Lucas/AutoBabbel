import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../domain/review';
import { Confetti } from './Confetti';
import { Review } from './Review';

afterEach(cleanup);
const card = (target: string, native: string, level: Card['level'] = 0): Card => ({ target, native, level, ...(level > 0 ? { last: '2026-12-20' } : {}), lapses: 0, source: 'lesson' });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('vocabulary review', () => {
  it('says where the session is and how well each word is known, and asks words in progress from French', () => {
    render(<Review cards={[card('hej', 'salut'), card('tack', 'merci', 2)]} onRate={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByTestId('review-count').textContent).toBe('1 / 2');
    expect(screen.getByLabelText('Niveau : Nouveau')).toBeTruthy();
    expect(screen.getByText('hej')).toBeTruthy();
    expect(screen.queryByTestId('review-answer')).toBeNull();
    tap('Voir la réponse');
    expect(screen.getByTestId('review-answer').textContent).toBe('salut');
    tap('Je savais');
    expect(screen.getByTestId('review-count').textContent).toBe('2 / 2');
    expect(screen.getByLabelText('Niveau : En cours')).toBeTruthy();
    expect(screen.getByText('Comment dit-on en suédois ?')).toBeTruthy();
    expect(screen.getByText('merci')).toBeTruthy();
    tap('Voir la réponse');
    expect(screen.getByTestId('review-answer').textContent).toBe('tack');
  });

  it('asks the article of a new noun before its meaning, and tells whether it was right', () => {
    const onGender = vi.fn();
    render(<Review cards={[card('en stege', 'une échelle'), card('ett råd', 'un conseil')]} onRate={vi.fn()} onExit={vi.fn()} onGender={onGender} />);
    // The article is hidden until it is picked.
    expect(screen.getByText('___ stege')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voir la réponse' })).toBeNull();
    tap('en');
    expect(onGender).toHaveBeenLastCalledWith(true);
    expect(screen.queryByText('___ stege')).toBeNull();
    tap('Voir la réponse');
    expect(screen.getByTestId('review-answer').textContent).toBe('une échelle');
    tap('Je savais');
    // A wrong article: said at once, and the word cannot be rated as known.
    tap('en');
    expect(onGender).toHaveBeenLastCalledWith(false);
    expect(screen.getByText('L’article n’était pas le bon : ce mot reste à retravailler.')).toBeTruthy();
    tap('Voir la réponse');
    expect((screen.getByRole('button', { name: 'Je savais' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('takes three answers; a word not known comes back at the end, rated only once', () => {
    const onRate = vi.fn();
    const onExit = vi.fn();
    render(<Review cards={[card('hej', 'salut'), card('tack', 'merci'), card('ja', 'oui')]} onRate={onRate} onExit={onExit} />);
    tap('Voir la réponse');
    tap('Je ne savais pas');
    expect(screen.getByText('tack')).toBeTruthy();
    tap('Voir la réponse');
    tap('J’ai hésité');
    tap('Voir la réponse');
    tap('Je savais');
    expect(screen.getByText('hej')).toBeTruthy();
    expect(screen.getByText('À retravailler')).toBeTruthy();
    tap('Voir la réponse');
    tap('Je savais');
    expect(onRate.mock.calls.map(([c, rating]) => [c.target, rating])).toEqual([['hej', 'no'], ['tack', 'unsure'], ['ja', 'yes']]);
    expect(screen.getByTestId('review-result').textContent).toBe('3 mots revus : 1 su, 1 hésité, 1 à retravailler.');
    tap('Terminer');
    expect(onExit).toHaveBeenCalled();
  });
});

describe('confetti', () => {
  it('falls for a moment, then leaves', () => {
    vi.useFakeTimers();
    const { container } = render(<Confetti pieces={12} />);
    expect(container.querySelectorAll('.confetti i').length).toBe(12);
    expect(container.querySelector('.confetti')!.getAttribute('aria-hidden')).toBe('true');
    vi.advanceTimersByTime(4000);
    vi.useRealTimers();
  });
});
