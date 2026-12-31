import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAssessment, sameLevels, type Assessment } from '../domain/levels';
import { ROLL_SECONDS, SHOW } from './showSounds';
import { Verdict } from './Verdict';

const played = vi.hoisted(() => [] as string[]);
vi.mock('./sounds', async (original) => ({ ...(await original<typeof import('./sounds')>()), playSound: (event: string) => played.push(event) }));
vi.mock('./showSounds', async (original) => ({ ...(await original<typeof import('./showSounds')>()), playShow: (event: string) => played.push(event) }));

const B1 = sameLevels('B1');
const verdict = (levels: object, trends: object, before: typeof B1 | null = B1): Assessment =>
  parseAssessment({ levels, trends, comment: 'Ton oreille progresse.' }, '2026-01-05', 'B1', before ?? undefined);

function show(assessment: Assessment, sound = true) {
  const onContinue = vi.fn();
  render(<Verdict assessment={assessment} sound={sound} onContinue={onContinue} />);
  return onContinue;
}
const reveal = () => {
  act(() => void vi.advanceTimersByTime(ROLL_SECONDS * 1000));
  // The sound of the verdict comes once the crash of the drum roll has rung.
  act(() => void vi.advanceTimersByTime(400));
};

beforeEach(() => {
  vi.useFakeTimers();
  played.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the verdict at the end of a checkpoint', () => {
  it('opens on a drum roll and says nothing before it ends', () => {
    show(verdict(B1, {}));
    expect(played).toEqual(['drumroll']);
    expect(screen.getByText('Roulement de tambour…')).toBeTruthy();
    expect(screen.queryByTestId('verdict-title')).toBeNull();
    reveal();
    expect(screen.getByTestId('verdict-title')).toBeTruthy();
  });

  it('announces trends when no level moved', () => {
    const onContinue = show(verdict(B1, { reading: 'strong_up', listening: 'up', rules: 'flat', writing: 'down' }));
    reveal();
    expect(screen.getByRole('dialog').dataset.mood).toBe('steady');
    expect(screen.getByTestId('verdict-title').textContent).toBe('Tes niveaux se confirment');
    expect(screen.getByTestId('verdict-reading').textContent).toContain('forte hausse');
    expect(screen.getByTestId('verdict-listening').textContent).toContain('légère hausse');
    expect(screen.getByTestId('verdict-rules').textContent).toContain('stable');
    expect(screen.getByTestId('verdict-writing').textContent).toContain('en baisse');
    expect(screen.getByText('Ton oreille progresse.')).toBeTruthy();
    expect(screen.queryByTestId('confetti')).toBeNull();
    expect(played).toEqual(['drumroll', 'steady']);
    fireEvent.click(screen.getByRole('button', { name: 'Voir mon bilan' }));
    expect(onContinue).toHaveBeenCalled();
  });

  it('celebrates a sub-level gained, showing the step', () => {
    show(verdict({ ...B1, listening: 'B2' }, {}));
    reveal();
    expect(screen.getByRole('dialog').dataset.mood).toBe('up');
    expect(screen.getByTestId('verdict-title').textContent).toBe('Tu gagnes un niveau !');
    const row = screen.getByTestId('verdict-listening');
    expect(row.className).toContain('moved up');
    expect(row.textContent).toContain('B1');
    expect(row.textContent).toContain('B2');
    expect(screen.getByTestId('verdict-global').textContent).toContain('B1');
    expect(screen.getAllByTestId('confetti')).toHaveLength(1);
    expect(played).toEqual(['drumroll', 'levelup']);
  });

  it('throws a bigger party when the overall level goes up', () => {
    const before = { reading: 'B2' as const, listening: 'B2' as const, rules: 'B1' as const, writing: 'B1' as const };
    show(verdict({ ...before, writing: 'B2' }, {}, before));
    reveal();
    expect(screen.getByRole('dialog').dataset.mood).toBe('big');
    expect(screen.getByTestId('verdict-title').textContent).toBe('Niveau B2 !');
    expect(screen.getByTestId('verdict-global').textContent).toContain('B1');
    expect(document.querySelectorAll('.firework').length).toBe(5);
    expect(document.querySelector('.rays')).toBeTruthy();
    expect(played).toEqual(['drumroll', 'fanfare']);
    // More confetti keeps coming.
    act(() => void vi.advanceTimersByTime(1500));
    expect(screen.getAllByTestId('confetti').length).toBeGreaterThan(1);
    // The fanfare is the longest sound of the app.
    const length = (name: keyof typeof SHOW) => Math.max(...SHOW[name].map((tone) => tone.at + tone.seconds));
    for (const tones of Object.values(SHOW)) for (const tone of tones) expect(tone.gain).toBeLessThanOrEqual(0.3);
    expect(length('fanfare')).toBeGreaterThan(length('levelup'));
    expect(length('drumroll')).toBeGreaterThan(ROLL_SECONDS);
  });

  it('gives the sub-levels for the first time, and stays sober about a level lost', () => {
    show(verdict({ ...B1, reading: 'B2' }, {}, null), false);
    reveal();
    expect(screen.getByRole('dialog').dataset.mood).toBe('first');
    expect(screen.getByTestId('verdict-title').textContent).toBe('Voici tes niveaux');
    expect(screen.getByTestId('verdict-reading').textContent).toContain('B2');
    expect(played).toEqual([]);
    cleanup();

    show(verdict({ ...B1, writing: 'A2' }, {}));
    reveal();
    expect(screen.getByRole('dialog').dataset.mood).toBe('down');
    expect(screen.queryByTestId('confetti')).toBeNull();
    expect(played).toEqual(['drumroll', 'leveldown']);
  });

  it('can be revealed early with a tap', () => {
    show(verdict(B1, {}));
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.getByTestId('verdict-title')).toBeTruthy();
  });
});
