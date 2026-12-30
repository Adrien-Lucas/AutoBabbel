import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { App } from '../app';
import { DEFAULT_LANGS, setLangs } from '../lang/langs';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { guessLang } from './Onboarding';

afterEach(() => {
  cleanup();
  setLangs(DEFAULT_LANGS);
  vi.unstubAllGlobals();
});

const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));

function open(languages: string[]) {
  vi.stubGlobal('navigator', { ...navigator, languages, language: languages[0] });
  const repo = new Repo(new MemoryStore());
  const deps: Deps = { repo, onboarding: true, provider: () => new DemoProvider(), now: () => new Date(2026, 0, 5, 9) };
  render(<App deps={deps} />);
  return repo;
}

describe('the first launch', () => {
  it('guesses the app’s language from the phone', () => {
    expect(guessLang(['sv-SE', 'en'])).toBe('sv');
    expect(guessLang(['de-DE', 'fr-CH'])).toBe('fr');
    expect(guessLang(['de-DE'])).toBe('en');
  });

  it('asks its questions, saves the answers and opens the home screen', async () => {
    const repo = open(['fr-FR']);
    expect(await screen.findByRole('heading', { name: 'Bienvenue dans AutoBabbel' })).toBeTruthy();
    expect((await screen.findByRole('button', { name: /Français/ })).getAttribute('aria-pressed')).toBe('true');
    // Nothing is saved before the end.
    expect(await repo.isNew()).toBe(true);

    await click('Continuer');
    expect(await screen.findByRole('heading', { name: 'Quelle langue veux-tu apprendre ?' })).toBeTruthy();
    // French is the app's own language: only the two others are on offer.
    expect(screen.queryByRole('button', { name: /Français/ })).toBeNull();
    await click(/Anglais/);
    await waitFor(() => expect(document.documentElement.dataset.learning).toBe('en'));

    await click('Continuer');
    await click(/Courte/);
    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'voile' } });

    await click('Continuer');
    await click('sam.');
    await click('dim.');
    expect(screen.getByTestId('onb-days-note').textContent).toBe('2 jours de pause par semaine.');

    await click('Continuer');
    expect(await screen.findByRole('heading', { name: 'Où en es-tu en anglais ?' })).toBeTruthy();
    await click(/Je me débrouille/);
    await click('Commencer au niveau B1');

    expect(await screen.findByRole('button', { name: 'Langue apprise : anglais. Changer' })).toBeTruthy();
    expect(screen.queryByTestId('onboarding')).toBeNull();
    expect(await repo.loadSettings()).toMatchObject({ appLang: 'fr', learning: 'en', level: 'B1', lessonLength: 'short', interests: 'voile', breakDays: [6, 0] });
    expect(await repo.isNew()).toBe(false);
  });

  it('speaks the language chosen at once, and can go straight to the placement test', async () => {
    const repo = open(['fr-FR']);
    await click(/Svenska/);
    expect(await screen.findByRole('heading', { name: 'Välkommen till AutoBabbel' })).toBeTruthy();
    await click('Fortsätt');
    // Swedish cannot be learned in Swedish.
    expect(screen.queryByRole('button', { name: /Svenska/ })).toBeNull();
    await click(/Franska/);
    await click('Fortsätt');
    await click('Fortsätt');
    // Going back keeps the answers.
    await click('Tillbaka');
    await click('Fortsätt');
    await click('Fortsätt');
    await click('Gör nivåtestet');
    await waitFor(() => expect(screen.queryByTestId('onboarding')).toBeNull());
    expect(await repo.loadSettings()).toMatchObject({ appLang: 'sv', learning: 'fr', level: 'A1' });
    // No AI is plugged in and French has no example lessons: the guide to plug one in opens instead of the test.
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('is skipped on a device that already has data', async () => {
    vi.stubGlobal('navigator', { ...navigator, languages: ['fr-FR'], language: 'fr-FR' });
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings(await repo.loadSettings());
    render(<App deps={{ repo, onboarding: true, provider: () => new DemoProvider(), now: () => new Date(2026, 0, 5, 9) }} />);
    expect(await screen.findByRole('button', { name: 'Générer la leçon' })).toBeTruthy();
    expect(screen.queryByTestId('onboarding')).toBeNull();
  });

  it('restores a backup file instead of asking, and says so when the file is not one', async () => {
    const old = new Repo(new MemoryStore());
    await old.saveSettings({ ...(await old.loadSettings()), level: 'B2', interests: 'voile' });
    const backup = JSON.stringify(await old.exportBackup(new Date(2026, 0, 4)));

    const repo = open(['en-GB']);
    const input = await screen.findByLabelText('Backup file');
    fireEvent.change(input, { target: { files: [new File(['not a backup'], 'x.json', { type: 'application/json' })] } });
    expect((await screen.findByRole('alert')).textContent).not.toBe('');
    expect(await repo.isNew()).toBe(true);

    fireEvent.change(await screen.findByLabelText('Backup file'), { target: { files: [new File([backup], 'autobabbel.json', { type: 'application/json' })] } });
    // The backup was made in French: the app comes back in French, on the home screen, with nothing asked.
    expect(await screen.findByRole('button', { name: 'Générer la leçon' })).toBeTruthy();
    expect(screen.queryByTestId('onboarding')).toBeNull();
    expect(await repo.loadSettings()).toMatchObject({ level: 'B2', interests: 'voile', appLang: 'fr', learning: 'sv' });
  });
});
