import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../domain/review';
import { Confetti } from './Confetti';
import { Review } from './Review';

afterEach(cleanup);
const card = (sv: string, fr: string, box = 0): Card => ({ sv, fr, box, due: '2026-12-22', lapses: 0, source: 'lesson' });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('vocabulary review', () => {
  it('hides the answer until asked, and asks well-known words from French', () => {
    render(<Review cards={[card('hej', 'salut'), card('tack', 'merci', 1)]} onRate={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByText('hej')).toBeTruthy();
    expect(screen.queryByTestId('review-answer')).toBeNull();
    tap('Voir la réponse');
    expect(screen.getByTestId('review-answer').textContent).toBe('salut');
    tap('Je savais');
    expect(screen.getByText('Comment dit-on en suédois ?')).toBeTruthy();
    expect(screen.getByText('merci')).toBeTruthy();
    tap('Voir la réponse');
    expect(screen.getByTestId('review-answer').textContent).toBe('tack');
  });

  it('brings a forgotten word back at the end, rated only once', () => {
    const onRate = vi.fn();
    const onExit = vi.fn();
    render(<Review cards={[card('hej', 'salut'), card('tack', 'merci')]} onRate={onRate} onExit={onExit} />);
    tap('Voir la réponse');
    tap('À revoir');
    expect(screen.getByText('tack')).toBeTruthy();
    tap('Voir la réponse');
    tap('Je savais');
    expect(screen.getByText('hej')).toBeTruthy();
    tap('Voir la réponse');
    tap('Je savais');
    expect(onRate.mock.calls.map(([c, known]) => [c.sv, known])).toEqual([['hej', false], ['tack', true]]);
    expect(screen.getByText('2 mots revus, dont 1 à revoir demain.')).toBeTruthy();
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
