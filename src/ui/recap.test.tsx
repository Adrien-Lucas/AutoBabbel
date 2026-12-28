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
  it('keeps the reward wrapped behind its own button', () => {
    const onGift = vi.fn();
    const onClose = vi.fn();
    render(<RecapScreen record={played()} onClose={onClose} closeLabel="Terminer" streak={3} onGift={onGift} />);
    fireEvent.click(screen.getByRole('button', { name: 'Récupérer ma récompense de série !' }));
    expect(onGift).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeTruthy();
  });
});
