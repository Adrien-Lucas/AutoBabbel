import { DEFAULT_LANGS, setLangs } from '../lang/langs';
import { DemoProvider } from '../ai/demo';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { AiProvider } from '../ai/provider';
import { App } from '../app';
import { RAW_LESSON } from '../domain/fixtures';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { loadPlayers } from './exercises/ExerciseView';
import { beforeAll } from 'vitest';
beforeAll(async () => void (await loadPlayers()));


function setup(overrides: Partial<AiProvider> = {}) {
  const provider: AiProvider = {
    name: 'demo',
    planLesson: vi.fn().mockResolvedValue(null),
    generateLesson: vi.fn().mockResolvedValue(structuredClone(RAW_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({
      summary: 'Bilan du professeur.',
      mistakes: [{ exerciseId: 'e3', explanation: 'Le å compte.' }],
      advice: ['Révise les accents.'],
      weakPoints: ['accents'],
    }),
    generateTestStage: (input) => new DemoProvider().generateTestStage(input),
    generateReward: (input) => new DemoProvider().generateReward(input),
    explainWord: () => Promise.reject(new Error('none')),
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
    converse: () => Promise.reject(new Error('none')),
    evaluateTest: (input) => new DemoProvider().evaluateTest(input),
    gradeAnswer: vi.fn().mockResolvedValue({ verdict: 'correct', corrected: '', comments: [] }),
    ...overrides,
  };
  const repo = new Repo(new MemoryStore());
  const clock = { date: new Date(2026, 0, 5, 9) };
  const deps: Deps = { repo, provider: () => provider, now: () => clock.date };
  const mount = () => render(<App deps={deps} />);
  mount();
  return { provider, repo, clock, mount };
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const click = async (name: string | RegExp) => fireEvent.click(await button(name));

/** Plays the five-exercise test lesson. `accentSlip` types « fran » instead of « från ». */
async function playLesson({ accentSlip = false } = {}) {
  await click('Commencer');
  await click('Continuer'); // note
  fireEvent.click(await screen.findByRole('radio', { name: 'Tack' }));
  await click('Vérifier');
  await click('Continuer');
  fireEvent.input(await screen.findByRole('textbox'), { target: { value: accentSlip ? 'fran' : 'från' } });
  await click('Vérifier');
  await click('Continuer');
  const bank = within(await screen.findByTestId('bank'));
  for (const word of ['Jag', 'heter', 'Anna']) fireEvent.click(bank.getByRole('button', { name: word }));
  await click('Vérifier');
  await click('Continuer');
  for (const [target, native] of [['ja', 'oui'], ['nej', 'non'], ['hej', 'salut']]) {
    fireEvent.click(await button(target!));
    fireEvent.click(await button(native!));
  }
  await click('Terminer la leçon');
  await screen.findByTestId('recap-summary');
}

describe('home', () => {
  it('offers to generate when there is no lesson today', async () => {
    setup();
    expect(await button('Générer la leçon')).toBeTruthy();
    expect(screen.getByText('lundi 5 janvier')).toBeTruthy();
    expect(screen.getByText(/Aucune IA n’est branchée/)).toBeTruthy();
  });

  it('generates the lesson and shows it ready to start', async () => {
    const { provider } = setup();
    await click('Générer la leçon');
    expect(await button('Commencer')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Leçon test' })).toBeTruthy();
    expect(screen.getByText('Objectif')).toBeTruthy();
    expect(provider.generateLesson).toHaveBeenCalledTimes(1);
  });

  it('shows a busy state while generating', async () => {
    let resolve!: (v: unknown) => void;
    setup({ generateLesson: vi.fn(() => new Promise((r) => (resolve = r))) });
    await click('Générer la leçon');
    const busy = (await button('Génération…')) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    const bar = screen.getByRole('progressbar', { name: 'Avancement de la génération' });
    expect(screen.getByTestId('generation-percent').textContent).toBe(`${bar.getAttribute('aria-valuenow')} %`);
    await waitFor(() => expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0), { timeout: 3000 });
    await waitFor(() => expect(resolve).toBeTypeOf('function'));
    resolve(structuredClone(RAW_LESSON));
    expect(await button('Commencer')).toBeTruthy();
    expect(screen.queryByTestId('generation-percent')).toBeNull();
  });

  it('shows the error and lets the user retry', async () => {
    const error = Object.assign(new Error('Clé API refusée. Vérifie-la dans les réglages.'), { name: 'AiError' });
    const generateLesson = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(structuredClone(RAW_LESSON));
    setup({ generateLesson });
    await click('Générer la leçon');
    expect((await screen.findByRole('alert')).textContent).toContain('Clé API refusée');
    await click('Réessayer');
    expect(await button('Commencer')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains an unusable AI answer without technical detail', async () => {
    setup({ generateLesson: vi.fn().mockResolvedValue({ foo: 1 }) });
    await click('Générer la leçon');
    expect((await screen.findByRole('alert')).textContent).toBe('L’IA a renvoyé une leçon inutilisable. Réessaie.');
  });
});

describe('lesson player', () => {
  it('keeps Check disabled until there is an answer, then shows feedback', async () => {
    setup();
    await click('Générer la leçon');
    await click('Commencer');
    await click('Continuer');
    expect(((await button('Vérifier')) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Hej' }));
    await click('Vérifier');
    const feedback = await screen.findByRole('status');
    expect(feedback.dataset.verdict).toBe('wrong');
    expect(feedback.textContent).toContain('Pas tout à fait');
    expect(feedback.textContent).toContain('Bonne réponse : Tack');
    expect(feedback.textContent).toContain('Tack = merci.');
    expect(screen.queryByRole('button', { name: 'Vérifier' })).toBeNull();
  });

  it('flags an accent slip as “almost”', async () => {
    setup();
    await click('Générer la leçon');
    await click('Commencer');
    await click('Continuer');
    fireEvent.click(await screen.findByRole('radio', { name: 'Tack' }));
    await click('Vérifier');
    expect((await screen.findByRole('status')).dataset.verdict).toBe('correct');
    await click('Continuer');
    fireEvent.input(await screen.findByRole('textbox'), { target: { value: 'fran' } });
    await click('Vérifier');
    const feedback = await screen.findByRole('status');
    expect(feedback.dataset.verdict).toBe('accent');
    expect(feedback.textContent).toContain('Presque');
    expect(feedback.textContent).toContain('Jag kommer från Frankrike.');
  });

  it('advances the progress bar', async () => {
    setup();
    await click('Générer la leçon');
    await click('Commencer');
    const bar = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
    expect(bar()).toBe(0);
    await click('Continuer');
    await waitFor(() => expect(bar()).toBe(20));
    fireEvent.click(screen.getByRole('radio', { name: 'Tack' }));
    await click('Vérifier');
    await waitFor(() => expect(bar()).toBe(40));
  });

  it('saves every step: leaving and reopening the app resumes at the same place', async () => {
    const { mount } = setup();
    await click('Générer la leçon');
    await click('Commencer');
    await click('Continuer');
    fireEvent.click(await screen.findByRole('radio', { name: 'Hej' }));
    await click('Vérifier');
    await screen.findByRole('status');

    cleanup();
    mount();
    await click('Continuer'); // home card now says "Continuer"
    // Back on the answered question, with its feedback, not re-answerable.
    expect((await screen.findByRole('status')).dataset.verdict).toBe('wrong');
    expect((screen.getByRole('radio', { name: 'Hej' }) as HTMLButtonElement).disabled).toBe(true);
    await click('Continuer');
    expect(await screen.findByRole('textbox')).toBeTruthy();
  });

  it('can be left with the close button and resumed', async () => {
    setup();
    await click('Générer la leçon');
    await click('Commencer');
    await click('Continuer');
    await click('Quitter la leçon');
    await click('Continuer');
    expect(await screen.findByRole('radio', { name: 'Tack' })).toBeTruthy();
  });
});

describe('recap', () => {
  it('shows score, summary, mistakes with corrections, advice and weak points', async () => {
    const { provider } = setup();
    await click('Générer la leçon');
    await playLesson({ accentSlip: true });
    // An accent slip is nearly right: it counts 0.9, and is named for what it is.
    expect(screen.getByLabelText('Score : 3,9 sur 4')).toBeTruthy();
    expect(screen.getByTestId('grades').textContent).toBe('3 Bravo1 Presque');
    expect(screen.getByTestId('recap-summary').textContent).toBe('Bilan du professeur.');
    const mistake = document.querySelector('.mistake')!;
    expect(mistake.textContent).toContain('Jag kommer fran Frankrike.');
    expect(mistake.textContent).toContain('Jag kommer från Frankrike.');
    expect(mistake.textContent).toContain('Le å compte.');
    expect(screen.getByText('Révise les accents.')).toBeTruthy();
    expect(screen.getByText('accents')).toBeTruthy();
    expect(provider.generateRecap).toHaveBeenCalledTimes(1);
  });

  it('has no mistake section after a perfect lesson', async () => {
    setup({ generateRecap: vi.fn().mockResolvedValue({ summary: 'Parfait.', mistakes: [], advice: [], weakPoints: [] }) });
    await click('Générer la leçon');
    await playLesson();
    expect(screen.getByLabelText('Score : 4 sur 4')).toBeTruthy();
    expect(screen.queryByText('Tes erreurs')).toBeNull();
    expect(document.querySelector('.score.perfect')).toBeTruthy();
  });

  it('still ends the lesson when the AI recap fails', async () => {
    setup({ generateRecap: vi.fn().mockRejectedValue(new Error('offline')) });
    await click('Générer la leçon');
    await playLesson({ accentSlip: true });
    expect(screen.getByTestId('recap-summary').textContent).toBe('3 bonnes réponses sur 4.');
    expect(screen.getByText(/n’a pas pu être généré/)).toBeTruthy();
    expect(document.querySelectorAll('.mistake')).toHaveLength(1);
  });

  it('returns home with the lesson marked done and stats updated', async () => {
    setup();
    await click('Générer la leçon');
    await playLesson();
    await click('Terminer');
    expect(await screen.findByText('Leçon terminée')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Générer la leçon' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Nouvelle leçon' })).toBeTruthy();
    await click('Voir le bilan');
    expect(await screen.findByTestId('recap-summary')).toBeTruthy();
  });
});

describe('several lessons a day', () => {
  it('offers another lesson once today’s is finished, with the teacher’s note', async () => {
    const planLesson = vi.fn().mockResolvedValue({ assessment: 'Tu progresses bien sur les salutations.', theme: 'Suite', notebook: 'ok' });
    const { provider } = setup({ name: 'claude', planLesson });
    await click('Générer la leçon');
    expect(await screen.findByText('Tu progresses bien sur les salutations.')).toBeTruthy();
    expect(screen.getByText('Le mot du professeur')).toBeTruthy();
    await playLesson();
    await click('Terminer');
    expect(await screen.findByText('Leçon terminée')).toBeTruthy();
    await click('Nouvelle leçon');
    await button('Commencer');
    expect(provider.generateLesson).toHaveBeenCalledTimes(2);
    expect(planLesson).toHaveBeenLastCalledWith(expect.objectContaining({ lessonsAlreadyDoneToday: 1 }));
    await click('Historique');
    expect(await screen.findAllByText('Leçon test')).toHaveLength(2);
  });

  it('drops the current lesson only after confirmation', async () => {
    const { repo, provider } = setup();
    await click('Générer la leçon');
    await click('Abandonner cette leçon');
    await click('Annuler');
    expect(await repo.listLessons()).toHaveLength(1);
    await click('Abandonner cette leçon');
    await click('Oui, abandonner');
    await button('Générer la leçon');
    expect(await repo.listLessons()).toHaveLength(0);
    await click('Générer la leçon');
    await button('Commencer');
    expect(provider.generateLesson).toHaveBeenCalledTimes(2);
  });

  it('says what the teacher is doing while generating', async () => {
    let plan!: (v: unknown) => void;
    let write!: (v: unknown) => void;
    setup({
      name: 'claude',
      planLesson: vi.fn(() => new Promise((r) => (plan = r))),
      generateLesson: vi.fn(() => new Promise((r) => (write = r))),
    });
    await click('Générer la leçon');
    expect(await screen.findByText(/relit ton parcours/)).toBeTruthy();
    await waitFor(() => expect(plan).toBeTypeOf('function'));
    plan({ assessment: 'Bien.', theme: 'x' });
    expect(await screen.findByText('Le professeur écrit les exercices.')).toBeTruthy();
    await waitFor(() => expect(write).toBeTypeOf('function'));
    write(structuredClone(RAW_LESSON));
    await button('Commencer');
  });
});

describe('the next day', () => {
  it('offers a new lesson the next day and passes on what was learned', async () => {
    const { clock, mount, provider } = setup();
    await click('Générer la leçon');
    await playLesson({ accentSlip: true });
    cleanup();
    clock.date = new Date(2026, 0, 6, 8);
    mount();
    expect(await screen.findByText('mardi 6 janvier')).toBeTruthy();
    await click('Générer la leçon');
    await button('Commencer');
    expect(provider.generateLesson).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lessonsCompleted: 1,
        coveredTopics: ['salutations', 'articles'],
        knownVocabulary: ['hej', 'tack'],
      }),
      undefined,
      expect.any(Function),
    );
  });
});

describe('history', () => {
  it('is empty at first', async () => {
    setup();
    await click('Historique');
    expect(await screen.findByText('Aucune leçon pour l’instant')).toBeTruthy();
  });

  it('lists lessons and reopens a completed one read-only', async () => {
    const { clock, mount } = setup();
    await click('Générer la leçon');
    await playLesson();
    cleanup();
    clock.date = new Date(2026, 0, 6, 8);
    mount();
    await click('Générer la leçon');
    await button('Commencer');
    await click('Historique');
    const items = await screen.findAllByRole('button', { name: /Leçon test/ });
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('mardi 6 janvier');
    expect(items[0]!.textContent).toContain('En cours');
    expect((items[0] as HTMLButtonElement).disabled).toBe(true);
    expect(items[1]!.textContent).toContain('4 / 4');
    fireEvent.click(items[1]!);
    expect(await screen.findByText('lundi 5 janvier')).toBeTruthy();
    await click('Retour');
    expect(await screen.findByRole('heading', { name: 'Historique' })).toBeTruthy();
  });
});

describe('settings', () => {
  it('saves changes as they are made', async () => {
    const { repo } = setup();
    await click('Réglages');
    fireEvent.change(await screen.findByLabelText(/Mon niveau/), { target: { value: 'B1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Courte' }));
    fireEvent.input(screen.getByLabelText(/Centres d’intérêt/), { target: { value: 'ski' } });
    fireEvent.input(screen.getByLabelText(/Clé API/), { target: { value: ' sk-ant-x ' } });
    await waitFor(async () =>
      expect(await repo.loadSettings()).toEqual({ apiKey: 'sk-ant-x', level: 'B1', lessonLength: 'short', interests: 'ski', breakDays: [], breaks: [], reminder: { enabled: false, hour: 19 }, novelty: 5, reviewSize: 15, sound: true, githubToken: '', appLang: 'fr', learning: 'sv', provider: 'claude', keys: {} }),
    );
    await click('Leçon');
    expect(screen.queryByText(/Aucune IA n’est branchée/)).toBeNull();
  });

  it('shows a diagnostic with today’s lesson and without the API key', async () => {
    setup();
    await click('Générer la leçon');
    await button('Commencer');
    await click('Réglages');
    fireEvent.input(await screen.findByLabelText(/Clé API/), { target: { value: 'sk-ant-secret' } });
    await click('Copier le diagnostic');
    const text = ((await screen.findByLabelText('Diagnostic')) as HTMLTextAreaElement).value;
    const report = JSON.parse(text);
    expect(report.today.lesson.exercises.length).toBeGreaterThan(0);
    expect(report.hasKey).toBe(true);
    expect(text).not.toContain('sk-ant-secret');
  });

  it('resets progress only after confirmation', async () => {
    const { repo } = setup();
    await click('Générer la leçon');
    await playLesson();
    await click('Terminer');
    await click('Réglages');
    await click('Réinitialiser la progression');
    await click('Annuler');
    expect(await repo.listLessons()).toHaveLength(1);
    await click('Réinitialiser la progression');
    await click('Oui, tout effacer');
    expect(await button('Générer la leçon')).toBeTruthy();
    expect(await repo.listLessons()).toEqual([]);
    expect((await repo.loadSummary()).lessonsCompleted).toBe(0);
  });
});

describe('several languages', () => {
  afterEach(() => setLangs(DEFAULT_LANGS));

  it('keeps each language’s lessons and level apart, and shows where each one stands', async () => {
    const { repo } = setup();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'sk-ant-x', level: 'B1' });
    await repo.saveSummary({ ...(await repo.loadSummary()), lessonsCompleted: 4, streak: { count: 3, lastDay: '2026-01-04', best: 3 } });
    cleanup();
    render(<App deps={{ repo, provider: () => new DemoProvider(), now: () => new Date(2026, 0, 5, 9) }} />);

    // The bubble in the corner says which language is being learned.
    await click('Langue apprise : suédois. Changer');
    const picker = within(await screen.findByRole('dialog', { name: 'Langue apprise' }));
    expect(picker.getByTestId('lang-progress-sv').textContent).toBe('Niveau B1 · 4 leçons · 0 mots');
    expect(picker.getByTestId('lang-streak-sv').textContent).toBe('3');
    expect(picker.getByTestId('lang-progress-en').textContent).toBe('Pas encore commencé');
    // French is the app's own language: it is not on offer.
    expect(picker.queryByRole('button', { name: /Français/ })).toBeNull();

    fireEvent.click(picker.getByRole('button', { name: /Anglais/ }));
    expect(await button('Langue apprise : anglais. Changer')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Langue apprise' })).toBeNull();
    await waitFor(async () => expect(await repo.loadSettings()).toMatchObject({ learning: 'en', level: 'A1', apiKey: 'sk-ant-x' }));
    expect(screen.getByTestId('streak-count').textContent).toContain('0');

    // Back to Swedish: everything is as it was left.
    await click('Langue apprise : anglais. Changer');
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Langue apprise' })).getByRole('button', { name: /Suédois/ }));
    expect(await button('Langue apprise : suédois. Changer')).toBeTruthy();
    await waitFor(async () => expect(await repo.loadSettings()).toMatchObject({ learning: 'sv', level: 'B1' }));
    await waitFor(() => expect(screen.getByTestId('streak-count').textContent).toContain('3'));
  });

  it('has example lessons only for Swedish explained in French', async () => {
    const { repo, provider } = setup();
    await click('Langue apprise : suédois. Changer');
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Langue apprise' })).getByRole('button', { name: /Anglais/ }));
    expect(await screen.findByText('Il en faut une pour écrire tes leçons dans cette langue.')).toBeTruthy();
    await click('Générer la leçon');
    // No lesson is written: the guide to plug in an AI opens instead.
    expect(provider.generateLesson).not.toHaveBeenCalled();
    expect(await repo.listLessons()).toEqual([]);
  });

  it('changes the app’s language in the settings, and with it the languages on offer', async () => {
    const { repo } = setup();
    await click('Réglages');
    fireEvent.click(await button('Svenska'));
    // Swedish cannot be learned in Swedish: the language learned gives way.
    await waitFor(async () => expect(await repo.loadSettings()).toMatchObject({ appLang: 'sv', learning: 'en' }));
    await waitFor(() => expect(document.documentElement.lang).toBe('sv'));
    expect((await repo.overview()).map((o) => o.lang)).toEqual(['en', 'fr']);
  });
});

describe('a setting changed while the app reads its data again', () => {
  it('is kept, on screen and on the device', async () => {
    const { repo, clock } = setup();
    await button('Générer la leçon');
    await repo.saveSettings({ ...(await repo.loadSettings()), novelty: 8 });

    // The app comes back to the front on a new day and reads everything again; the reading is slow.
    let release = () => {};
    const slow = new Promise<void>((resolve) => (release = resolve));
    const listLessons = repo.listLessons.bind(repo);
    vi.spyOn(repo, 'listLessons').mockImplementation(async () => {
      await slow;
      return listLessons();
    });
    clock.date = new Date(2026, 0, 6, 9);
    document.dispatchEvent(new Event('visibilitychange'));

    // Meanwhile the learner moves the slider and switches the sounds off.
    await click('Réglages');
    const slider = await screen.findByRole('slider');
    for (const value of ['7', '6']) fireEvent.input(slider, { target: { value } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Sons/ }));
    await waitFor(async () => expect((await repo.loadSettings()).novelty).toBe(6));

    release();
    await waitFor(() => expect(vi.mocked(repo.listLessons).mock.results.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    await click('Réglages');
    expect(((await screen.findByRole('slider')) as HTMLInputElement).value).toBe('6');
    expect((screen.getByRole('checkbox', { name: /Sons/ }) as HTMLInputElement).checked).toBe(false);
    // The next change does not bring the old values back.
    fireEvent.input(screen.getByRole('slider'), { target: { value: '5' } });
    await waitFor(async () => expect(await repo.loadSettings()).toMatchObject({ novelty: 5, sound: false }));
  });
});

