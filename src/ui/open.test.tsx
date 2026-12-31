import { DemoProvider } from '../ai/demo';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import type { AiProvider } from '../ai/provider';
import { App } from '../app';
import { makeOpenLesson, RAW_OPEN_LESSON } from '../domain/fixtures';
import type { Evaluation, Exercise } from '../domain/types';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { ExerciseView } from './exercises/ExerciseView';

const lesson = makeOpenLesson();
const [translation, correction, writing] = lesson.exercises as [Exercise, Exercise, Exercise];
const field = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const type = (value: string) => fireEvent.input(field(), { target: { value } });

function view(exercise: Exercise, evaluation?: Evaluation, text = '', busy = false) {
  const onDraft = vi.fn();
  const result = evaluation ? { answer: { type: exercise.type as 'translation', text }, evaluation } : undefined;
  render(<ExerciseView exercise={exercise} result={result} busy={busy} onDraft={onDraft} onSubmit={vi.fn()} />);
  return onDraft;
}

describe('translation', () => {
  it('shows the sentence and reports the typed translation', () => {
    const onDraft = view(translation);
    expect(screen.getByText('Merci, au revoir !')).toBeTruthy();
    expect(field().lang).toBe('sv');
    type('Tack, hej då!');
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'translation', text: 'Tack, hej då!' });
    type('  ');
    expect(onDraft).toHaveBeenLastCalledWith(null);
  });

  it('offers Swedish letters only when the answer is in Swedish', () => {
    view(translation);
    expect(screen.getByRole('button', { name: 'Insérer å' })).toBeTruthy();
    cleanup();
    view({ ...translation, direction: 'to-native' } as Exercise);
    expect(screen.queryByRole('button', { name: 'Insérer å' })).toBeNull();
    expect(field().lang).toBe('fr');
  });

  it('inserts a Swedish letter at the cursor', () => {
    const onDraft = view(translation);
    type('Tack, hej d');
    field().setSelectionRange(11, 11);
    fireEvent.click(screen.getByRole('button', { name: 'Insérer å' }));
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'translation', text: 'Tack, hej då' });
  });

  it('is frozen while the AI is grading and once graded', () => {
    const onDraft = view(translation, undefined, '', true);
    expect(field().disabled).toBe(true);
    type('x');
    expect(onDraft).not.toHaveBeenCalled();
    cleanup();
    view(translation, { verdict: 'wrong', correct: false }, 'Hej');
    expect(field().disabled).toBe(true);
    expect(field().value).toBe('Hej');
    expect(screen.queryByRole('button', { name: 'Insérer å' })).toBeNull();
  });
});

describe('error correction', () => {
  it('starts from the faulty sentence so it can be edited', () => {
    const onDraft = view(correction);
    expect(field().value).toBe('Jag heter från Frankrike.');
    type('Jag kommer från Frankrike.');
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'error_correction', text: 'Jag kommer från Frankrike.' });
  });
});

describe('free writing', () => {
  it('shows instructions, guidance and a word counter', () => {
    view(writing);
    expect(screen.getByText('Présente-toi.')).toBeTruthy();
    expect(screen.getByText('Jag heter')).toBeTruthy();
    expect(screen.getByTestId('word-count').textContent).toBe('0 / 4 mots');
  });

  it('only accepts a text of the minimum length', () => {
    const onDraft = view(writing);
    type('Hej, jag heter');
    expect(screen.getByTestId('word-count').textContent).toBe('3 / 4 mots');
    expect(onDraft).toHaveBeenLastCalledWith(null);
    type('Hej, jag heter Anna.');
    expect(screen.getByTestId('word-count').className).toContain('ok');
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'free_writing', text: 'Hej, jag heter Anna.' });
  });
});

// ---- Whole flow in the app ----

function app(gradeAnswer: AiProvider['gradeAnswer']) {
  const provider: AiProvider = {
    name: 'demo',
    planLesson: vi.fn().mockResolvedValue(null),
    generateLesson: vi.fn().mockResolvedValue(structuredClone(RAW_OPEN_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({ summary: 'Bilan.', mistakes: [], advice: [], weakPoints: [] }),
    generateTestStage: (input) => new DemoProvider().generateTestStage(input),
    generateReward: (input) => new DemoProvider().generateReward(input),
    explainWord: () => Promise.reject(new Error('none')),
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
    converse: () => Promise.reject(new Error('none')),
    evaluateTest: (input) => new DemoProvider().evaluateTest(input),
    gradeAnswer,
  };
  const repo = new Repo(new MemoryStore());
  const deps: Deps = { repo, provider: () => provider, now: () => new Date(2026, 0, 5, 9) };
  render(<App deps={deps} />);
  return { provider, repo };
}

const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
const open = async () => {
  await click('Générer la leçon');
  await click('Commencer');
  await screen.findByRole('textbox');
};

describe('AI grading in the player', () => {
  it('grades a translation with the AI and shows the corrected text and comments', async () => {
    let resolve!: (v: unknown) => void;
    const gradeAnswer = vi.fn(() => new Promise<unknown>((r) => (resolve = r)));
    app(gradeAnswer);
    await open();
    type('Tack hej');
    await click('Vérifier');

    const busy = (await screen.findByRole('button', { name: /Correction…/ })) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(field().disabled).toBe(true);
    await waitFor(() => expect(gradeAnswer).toHaveBeenCalledWith(expect.objectContaining({ type: 'translation', answer: 'Tack hej' })));

    resolve({ verdict: 'partial', corrected: 'Tack, hej då!', comments: ['Il manque « då » pour dire au revoir.'] });
    const feedback = await screen.findByRole('status');
    expect(feedback.dataset.verdict).toBe('partial');
    expect(feedback.textContent).toContain('Pas mal !');
    expect(feedback.textContent).toContain('Bonne réponse : Tack, hej då!');
    expect(feedback.textContent).toContain('Il manque « då »');
    expect(await screen.findByRole('button', { name: 'Continuer' })).toBeTruthy();
  });

  it('does not call the AI when the answer is exactly the model answer', async () => {
    const gradeAnswer = vi.fn();
    app(gradeAnswer);
    await open();
    type('tack, hej då');
    await click('Vérifier');
    expect((await screen.findByRole('status')).dataset.verdict).toBe('correct');
    expect(gradeAnswer).not.toHaveBeenCalled();
  });

  it('accepts another correct wording when the AI says so, without showing a correction', async () => {
    app(vi.fn().mockResolvedValue({ verdict: 'correct', corrected: 'Tack, adjö!', comments: [] }));
    await open();
    type('Tack, adjö!');
    await click('Vérifier');
    const feedback = await screen.findByRole('status');
    expect(feedback.dataset.verdict).toBe('correct');
    expect(feedback.textContent).not.toContain('Bonne réponse');
  });

  it('when grading fails: retry works', async () => {
    const gradeAnswer = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ verdict: 'wrong', corrected: 'Tack, hej då!', comments: ['Contresens.'] });
    app(gradeAnswer);
    await open();
    type('God morgon');
    await click('Vérifier');
    expect((await screen.findByRole('alert')).textContent).toContain('La correction n’a pas pu se faire');
    expect(field().value).toBe('God morgon');
    await click('Réessayer');
    expect((await screen.findByRole('status')).dataset.verdict).toBe('wrong');
    expect(gradeAnswer).toHaveBeenCalledTimes(2);
  });

  it('when grading fails: the answer can be saved for later, and is corrected at the end', async () => {
    const gradeAnswer = vi.fn().mockRejectedValue(new Error('offline'));
    const { repo } = app(gradeAnswer);
    await open();
    type('God morgon');
    await click('Vérifier');
    await click('Corriger plus tard');
    const feedback = await screen.findByRole('status');
    expect(feedback.dataset.verdict).toBe('pending');
    expect(feedback.textContent).toContain('Réponse enregistrée');
    await waitFor(async () =>
      expect((await repo.loadLesson('2026-01-05'))?.results.e1?.evaluation.verdict).toBe('pending'),
    );

    // The connection comes back for the rest of the lesson.
    gradeAnswer.mockResolvedValue({ verdict: 'wrong', corrected: 'Corrigé.', comments: ['Explication tardive.'] });
    await click('Continuer');
    type('Jag kommer från Frankrike.');
    await click('Vérifier');
    await click('Continuer');
    type('Hej, jag heter Anna.');
    await click('Vérifier');
    await click('Terminer la leçon');

    await screen.findByTestId('recap-summary');
    expect(screen.getByLabelText('Score : 1 sur 3')).toBeTruthy();
    expect(screen.queryByText(/n’a pas pu être corrigée/)).toBeNull();
    expect(document.querySelectorAll('.mistake')[0]!.textContent).toContain('Explication tardive.');
  });

  it('answers never corrected are left out of the score and flagged in the recap', async () => {
    app(vi.fn().mockRejectedValue(new Error('offline')));
    await open();
    for (const text of ['God morgon', 'Jag är från Frankrike.', 'Hej, jag heter Anna.']) {
      type(text);
      await click('Vérifier');
      await click('Corriger plus tard');
      await click(/Continuer|Terminer la leçon/);
    }
    await screen.findByTestId('recap-summary');
    expect(screen.getByLabelText('Score : 0 sur 0')).toBeTruthy();
    expect(screen.getByText(/3 réponses n’ont pas pu être corrigées/)).toBeTruthy();
  });

  it('free writing: Check stays disabled until the text is long enough', async () => {
    app(vi.fn().mockResolvedValue({ verdict: 'correct', corrected: 'x', comments: ['Un conseil.'] }));
    await open();
    type('Tack, hej då!');
    await click('Vérifier');
    await click('Continuer');
    type('Jag kommer från Frankrike.');
    await click('Vérifier');
    await click('Continuer');
    const check = (await screen.findByRole('button', { name: 'Vérifier' })) as HTMLButtonElement;
    type('Hej');
    expect(check.disabled).toBe(true);
    type('Hej, jag heter Anna.');
    await waitFor(() => expect(check.disabled).toBe(false));
    await click('Vérifier');
    const feedback = await screen.findByRole('status');
    expect(feedback.textContent).toContain('Un conseil.');
    expect(feedback.textContent).toContain('Version corrigée : x');
  });
});
