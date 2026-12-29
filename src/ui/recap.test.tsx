import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishedRecord } from '../domain/fixtures';
import { buildRecapInput, localRecap } from '../domain/recap';
import type { LessonRecord } from '../domain/types';
import { RecapScreen } from './Recap';

afterEach(cleanup);

const played = (): LessonRecord => {
  const record = finishedRecord();
  return { ...record, status: 'completed', recap: localRecap(buildRecapInput(record)) };
};

describe('recap', () => {
  it('invites to a review right after a lesson, when words are waiting', () => {
    const start = vi.fn();
    const onClose = vi.fn();
    render(<RecapScreen record={played()} onClose={onClose} closeLabel="Terminer" streak={1} celebrate review={{ count: 12, start }} />);
    expect(screen.getByTestId('review-invite')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réviser 12 mots' }));
    expect(start).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('makes no such invitation without words to review, or while the reward is wrapped', () => {
    render(<RecapScreen record={played()} onClose={vi.fn()} closeLabel="Terminer" streak={1} celebrate />);
    expect(screen.queryByTestId('review-invite')).toBeNull();
    cleanup();
    render(<RecapScreen record={played()} onClose={vi.fn()} closeLabel="Terminer" streak={3} onGift={vi.fn()} review={{ count: 1, start: vi.fn() }} />);
    expect(screen.queryByTestId('review-invite')).toBeNull();
  });

  it('keeps the reward wrapped behind its own button', () => {
    const onGift = vi.fn();
    const onClose = vi.fn();
    render(<RecapScreen record={played()} onClose={onClose} closeLabel="Terminer" streak={3} onGift={onGift} />);
    fireEvent.click(screen.getByRole('button', { name: 'Récupérer ma récompense de série !' }));
    expect(onGift).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeTruthy();
  });
});
