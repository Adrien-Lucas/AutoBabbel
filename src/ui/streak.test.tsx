import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { App } from '../app';
import { finishedRecord, RAW_LESSON, RIGHT } from '../domain/fixtures';
import { claimReward } from '../logic/rewards';
import { completeLesson, generateToday, type Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';

function setup(overrides: Partial<AiProvider> = {}) {
  const demo = new DemoProvider();
  const provider: AiProvider = {
    name: 'demo',
    planLesson: vi.fn().mockResolvedValue(null),
    generateLesson: vi.fn().mockImplementation(async () => structuredClone(RAW_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({ summary: 'Bilan', mistakes: [], advice: [], weakPoints: [] }),
    gradeAnswer: vi.fn(),
    generateTestStage: (i) => demo.generateTestStage(i),
    evaluateTest: (i) => demo.evaluateTest(i),
    generateReward: (i) => demo.generateReward(i),
    explainWord: () => Promise.reject(new Error('none')),
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
    converse: () => Promise.reject(new Error('none')),
    ...overrides,
  };
  const repo = new Repo(new MemoryStore());
  const clock = { date: new Date(2026, 0, 5, 9) };
  const deps: Deps = { repo, provider: () => provider, now: () => clock.date };
  const lesson = async () => {
    const record = await generateToday(deps);
    return completeLesson(deps, { ...finishedRecord(RIGHT, record.lesson.day), lesson: record.lesson });
  };
  const nextDay = (n = 1) => {
    clock.date = new Date(2026, 0, clock.date.getDate() + n, 9);
  };
  const mount = () => {
    cleanup();
    render(<App deps={deps} />);
  };
  return { deps, repo, lesson, nextDay, mount };
}

const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));

describe('streak on the home screen', () => {
  it('starts at zero and invites to a first lesson', async () => {
    const { mount } = setup();
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('0 jour');
    expect(screen.getByText('Fais une leçon pour lancer ta série.')).toBeTruthy();
  });

  it('shows the streak, the record and the day’s reward after lessons', async () => {
    const { deps, lesson, nextDay, mount } = setup();
    await lesson();
    nextDay();
    await lesson();
    await claimReward(deps);
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('2 jours');
    expect(screen.getByText('Record 2')).toBeTruthy();
    // An opened reward leaves the home screen: it is in the collection.
    expect(screen.queryByLabelText('Récompense du jour')).toBeNull();
    expect(screen.getByTitle(/lundi 5 janvier : leçon faite/)).toBeTruthy();
  });

  it('warns that the streak is at stake, then shows it broken', async () => {
    const { lesson, nextDay, mount } = setup();
    await lesson();
    nextDay();
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('1 jour');
    expect(screen.getByText('Fais ta leçon aujourd’hui pour garder ta série.')).toBeTruthy();
    nextDay();
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('0 jour');
    expect(screen.getByText('Record 1')).toBeTruthy();
    expect(screen.getByTitle(/mardi 6 janvier : manqué/)).toBeTruthy();
  });

  it('lets a failed reward be claimed from the home screen', async () => {
    const generateReward = vi.fn().mockRejectedValueOnce(new Error('offline'));
    const { deps, lesson, nextDay, mount } = setup({ generateReward });
    await lesson();
    nextDay();
    await lesson();
    await expect(claimReward(deps)).rejects.toThrow();
    generateReward.mockImplementation((i) => new DemoProvider().generateReward(i));
    mount();
    await click('Ouvrir');
    await click('Ouvrir le cadeau');
    expect(await screen.findByRole('heading', { name: 'Fika' }, { timeout: 4000 })).toBeTruthy();
    await click('Ajouter à ma collection');
    await screen.findByTestId('streak-count');
    expect(screen.queryByLabelText('Récompense du jour')).toBeNull();
  });
});

describe('collection', () => {
  it('is empty at first, then lists rewards with their translation', async () => {
    const { deps, lesson, nextDay, mount } = setup();
    mount();
    await click('Collection');
    expect(await screen.findByText('Aucune récompense pour l’instant')).toBeTruthy();
    await lesson();
    nextDay();
    await lesson();
    await claimReward(deps);
    mount();
    await click('Collection');
    expect(await screen.findByText('1 récompense débloquée')).toBeTruthy();
    expect(screen.getByText(/Fika är en paus/)).toBeTruthy();
    expect(screen.getByText(/La fika est une pause/)).toBeTruthy();
    expect(screen.getByText(/série de 2 jours/)).toBeTruthy();
  });
});

describe('break settings', () => {
  it('saves break weekdays and keeps one lesson day', async () => {
    const { repo, mount } = setup();
    mount();
    await click('Réglages');
    await click('Dimanche');
    await click('Samedi');
    await waitFor(async () => expect((await repo.loadSettings()).breakDays).toEqual([0, 6]));
    expect(screen.getByRole('button', { name: 'Samedi' }).getAttribute('aria-pressed')).toBe('true');
    for (const d of ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi']) await click(d);
    await waitFor(async () => expect((await repo.loadSettings()).breakDays).toHaveLength(6));
  });

  it('adds and removes a one-off break, refusing past dates', async () => {
    const { repo, mount } = setup();
    mount();
    await click('Réglages');
    const add = (await screen.findByRole('button', { name: 'Ajouter cette pause' })) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText('Début de la pause'), { target: { value: '2026-01-02' } });
    expect(add.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText('Début de la pause'), { target: { value: '2026-01-10' } });
    fireEvent.input(screen.getByLabelText('Fin de la pause'), { target: { value: '2026-01-12' } });
    fireEvent.click(add);
    await waitFor(async () => expect((await repo.loadSettings()).breaks).toEqual([{ from: '2026-01-10', to: '2026-01-12' }]));
    expect(screen.getByText('Du samedi 10 janvier au lundi 12 janvier')).toBeTruthy();
    await click(/Supprimer la pause/);
    await waitFor(async () => expect((await repo.loadSettings()).breaks).toEqual([]));
  });

  it('shows a break day on the home screen and protects the streak', async () => {
    const { repo, lesson, nextDay, mount } = setup();
    await lesson();
    await repo.saveSettings({ ...(await repo.loadSettings()), breaks: [{ from: '2026-01-06', to: '2026-01-07' }] });
    nextDay(2);
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('1 jour');
    expect(screen.getByText('Jour de pause : ta série est à l’abri.')).toBeTruthy();
    nextDay();
    mount();
    expect((await screen.findByTestId('streak-count')).textContent).toBe('1 jour');
  });
});

describe('recap after a lesson', () => {
  it('celebrates the streak, then the recap, then lets the reward be unwrapped', async () => {
    const { deps, lesson, nextDay, mount } = setup();
    await lesson();
    nextDay();
    const record = await generateToday(deps);
    const played = finishedRecord(RIGHT, record.lesson.day);
    await deps.repo.saveLesson({ ...played, lesson: record.lesson, position: record.lesson.exercises.length - 1 });
    mount();
    await click('Continuer');
    await click('Terminer la leçon');
    // First the streak, on its own.
    expect((await screen.findByTestId('streak-intro-count', undefined, { timeout: 3000 })).textContent).toContain('de suite');
    await click('Voir mon bilan');
    // The recap no longer has a reward section.
    await screen.findByRole('button', { name: 'Récupérer ma récompense de série !' });
    expect(screen.queryByText('Ta récompense')).toBeNull();
    // The reward stays wrapped until it is asked for.
    expect(screen.queryByRole('heading', { name: 'Fika' })).toBeNull();
    expect(await deps.repo.listRewards()).toHaveLength(0);
    await click('Récupérer ma récompense de série !');
    await click('Ouvrir le cadeau');
    expect(await screen.findByRole('heading', { name: 'Fika' }, { timeout: 4000 })).toBeTruthy();
    expect(await deps.repo.listRewards()).toHaveLength(1);
    await click('Ajouter à ma collection');
    expect(await screen.findByText('Leçon terminée')).toBeTruthy();
  });
});

describe('first day of a streak', () => {
  it('has no reward, and says when they start', async () => {
    const { deps, mount } = setup();
    const record = await generateToday(deps);
    await deps.repo.saveLesson({ ...finishedRecord(RIGHT, record.lesson.day), lesson: record.lesson, position: record.lesson.exercises.length - 1 });
    mount();
    await click('Continuer');
    await click('Terminer la leçon');
    await click('Voir mon bilan');
    expect((await screen.findByTestId('recap-hint')).textContent).toContain('dès le 2ᵉ jour');
    expect(screen.queryByRole('button', { name: /Récupérer ma récompense/ })).toBeNull();
    await click('Terminer');
    await screen.findByTestId('streak-count');
    expect(screen.queryByText('Ta récompense t’attend')).toBeNull();
    expect(await deps.repo.listRewards()).toHaveLength(0);
  });
});

describe('next milestone on the home screen', () => {
  it('shows the way to it and marks its day in the week', async () => {
    const { repo, lesson, nextDay, mount } = setup();
    // Six days in a row up to Saturday: the milestone of 7 falls on Sunday the 11th.
    await repo.saveSummary({ ...(await repo.loadSummary()), streak: { count: 5, lastDay: '2026-01-09', best: 5 } });
    nextDay(5);
    await lesson();
    mount();
    const goal = await screen.findByTestId('streak-goal');
    expect(goal.textContent).toContain('Palier 7 jours');
    expect(goal.textContent).toContain('encore 1 jour');
    expect(screen.getByRole('progressbar', { name: 'Vers le prochain palier' }).getAttribute('aria-valuenow')).toBe('6');
    expect(document.querySelector('.cal-day.goal')?.textContent).toBe('11');
  });
});

describe('retest suggestion on the home screen', () => {
  it('appears after four perfect lessons, can be declined, and comes back later', async () => {
    const { repo, lesson, nextDay, mount } = setup();
    await repo.saveProfile({ tests: [], promptDismissed: true });
    for (let i = 0; i < 3; i++) {
      await lesson();
      nextDay();
    }
    mount();
    await screen.findByTestId('streak-count');
    expect(screen.queryByLabelText('Test de niveau')).toBeNull();

    await lesson();
    mount();
    expect((await screen.findByTestId('test-card-text')).textContent).toContain('100 % de bonnes réponses sur tes 4 dernières leçons');
    expect(screen.getByRole('heading', { name: 'Prêt pour le niveau suivant ?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refaire le test' })).toBeTruthy();

    await click('Plus tard');
    await waitFor(() => expect(screen.queryByLabelText('Test de niveau')).toBeNull());
    expect((await repo.loadProfile()).retestDismissedAt).toBeTruthy();

    for (let i = 0; i < 4; i++) {
      nextDay();
      await lesson();
    }
    mount();
    expect(await screen.findByRole('button', { name: 'Refaire le test' })).toBeTruthy();
  });
});
