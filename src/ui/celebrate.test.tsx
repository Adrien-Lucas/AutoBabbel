import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiError } from '../ai/provider';
import type { Reward } from '../domain/reward';
import { StreakIntro, Unbox } from './Celebrate';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const reward = { day: '2027-01-04', kind: 'fact', title: 'Fika', target: 'Fika är en paus.', native: 'Le fika est une pause.', streak: 3, milestone: false, createdAt: '' } as unknown as Reward;

describe('streak celebration', () => {
  it('counts up from yesterday’s streak to today’s, then leads to the recap', () => {
    vi.useFakeTimers();
    const onContinue = vi.fn();
    render(<StreakIntro streak={4} onContinue={onContinue} />);
    expect(screen.getByTestId('streak-intro-count').textContent).toContain('3');
    expect(document.querySelector('.big-flame.lit')).toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('streak-intro-count').textContent).toBe('4jours de suite');
    expect(document.querySelector('.big-flame.lit')).not.toBeNull();
    expect(screen.getByText('Ta série continue. Bien joué !')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir mon bilan' }));
    expect(onContinue).toHaveBeenCalled();
  });

  it('marks a milestone and a first day', () => {
    vi.useFakeTimers();
    render(<StreakIntro streak={7} onContinue={vi.fn()} />);
    expect(screen.getByText('Palier atteint : 7 jours !')).toBeTruthy();
    cleanup();
    render(<StreakIntro streak={1} onContinue={vi.fn()} />);
    expect(screen.getByText('Ta série commence aujourd’hui.')).toBeTruthy();
  });
});

describe('reward unboxing', () => {
  it('writes the reward only when the present is opened, then shows it', async () => {
    const load = vi.fn(async () => reward);
    const onDone = vi.fn();
    render(<Unbox streak={3} load={load} sound={false} onDone={onDone} />);
    expect(screen.getByText('Série de 3 jours : voici ton cadeau.')).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText('Fika')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le cadeau' }));
    expect(await screen.findByText('Ça s’ouvre…')).toBeTruthy();
    expect(await screen.findByText('Fika', undefined, { timeout: 3000 })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter à ma collection' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('says the reward is being written when it takes a while', async () => {
    let arrive: (r: Reward) => void = () => undefined;
    render(<Unbox streak={3} load={() => new Promise<Reward>((resolve) => (arrive = resolve))} sound={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le cadeau' }));
    expect(await screen.findByText(/Ton professeur écrit ta récompense/, undefined, { timeout: 3000 })).toBeTruthy();
    arrive(reward);
    expect(await screen.findByText('Fika')).toBeTruthy();
  });

  it('offers to go on with a review once the reward is open', async () => {
    const start = vi.fn();
    render(<Unbox streak={3} load={async () => reward} sound={false} onDone={vi.fn()} review={{ count: 1, start }} />);
    expect(screen.queryByTestId('review-invite')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le cadeau' }));
    expect(await screen.findByText('Fika', undefined, { timeout: 3000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter, puis réviser 1 mot' }));
    expect(start).toHaveBeenCalled();
  });

  it('says why when the reward cannot be written, and lets retry or leave', async () => {
    const load = vi.fn<() => Promise<Reward | undefined>>().mockRejectedValueOnce(new AiError('Connexion impossible. Vérifie ton réseau.')).mockResolvedValue(reward);
    const onDone = vi.fn();
    render(<Unbox streak={0} load={load} sound={false} onDone={onDone} />);
    expect(screen.getByText('Leçon bonus : voici ton cadeau.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le cadeau' }));
    expect((await screen.findByRole('alert', undefined, { timeout: 3000 })).textContent).toContain('Connexion impossible');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(screen.getByText('Fika')).toBeTruthy(), { timeout: 3000 });
  });

  it('opens quickly, and shows a milestone as a dossier with search links', async () => {
    const milestone = { ...reward, milestone: true, streak: 7, article: '### Ett skepp\n\nVasa sjönk 1628.', articleNative: 'Le Vasa a coulé.', more: [{ label: 'Le musée Vasa', site: 'youtube', query: 'Vasamuseet' }] } as Reward;
    const started = Date.now();
    render(<Unbox streak={7} load={async () => milestone} sound={false} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le cadeau' }));
    await screen.findByRole('heading', { name: 'Fika' });
    expect(Date.now() - started).toBeLessThan(1200);
    expect(screen.getByText('Lire le dossier')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ett skepp' })).toBeTruthy();
    expect(screen.getByText('Le Vasa a coulé.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Le musée Vasa' });
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/results?search_query=Vasamuseet');
  });
});
