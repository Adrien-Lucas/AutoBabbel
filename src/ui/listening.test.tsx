import { fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { App } from '../app';
import { CLIPS, CLIP_MAP, RAW_LESSON } from '../domain/fixtures';
import { grade } from '../domain/grading';
import type { Answer, Exercise, ExerciseResult, GradedExercise } from '../domain/types';
import { parseLesson } from '../domain/validate';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { ExerciseView } from './exercises/ExerciseView';
import { Feedback } from './Feedback';
import { loadPlayers } from './exercises/ExerciseView';
import { beforeAll } from 'vitest';
beforeAll(async () => void (await loadPlayers()));


const RAW = {
  ...RAW_LESSON,
  exercises: [
    { type: 'multiple_choice', prompt: 'De quoi parle-t-on ?', options: ['Un appartement', 'Un train'], answer: 0, explanation: 'lägenhet = appartement.', clip: '213' },
    { type: 'dictation', prompt: 'Écris ce que tu entends', clip: '213', translation: 'Personne n’était dans l’appartement.', explanation: 'Le ä est long.' },
    { type: 'translation', prompt: 'Traduis ce que tu entends', direction: 'to-native', source: 'Han dog i Osaka på tisdagen.', reference: 'Il est mort à Osaka mardi.', explanation: 'x', clip: '308' },
    { type: 'translation', prompt: 'Traduis', direction: 'to-native', source: 'Hej då!', reference: 'Au revoir !', explanation: 'x', clip: '' },
  ],
};
const lesson = parseLesson(structuredClone(RAW), { day: '2026-01-05', level: 'A1' }, CLIP_MAP).lesson;
const [heard, dictation, byEar, silent] = lesson.exercises as [Exercise, Exercise, Exercise, Exercise];

let play: ReturnType<typeof vi.fn>;
beforeEach(() => {
  play = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as () => Promise<void>);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

function view(exercise: Exercise, answer?: Answer) {
  const onDraft = vi.fn();
  const result: ExerciseResult | undefined = answer ? { answer, evaluation: grade(exercise as GradedExercise, answer) } : undefined;
  const utils = render(
    <>
      <ExerciseView exercise={exercise} result={result} onDraft={onDraft} onSubmit={vi.fn()} />
      {result && <Feedback exercise={exercise as GradedExercise} result={result} />}
    </>,
  );
  return { onDraft, audio: utils.container.querySelector('audio'), ...utils };
}

describe('audio player', () => {
  it('plays the recording of the exercise, at normal or slow speed', () => {
    const { audio } = view(heard);
    expect(audio?.getAttribute('src')).toBe('./audio/sv/213.ogg');
    fireEvent.click(screen.getByRole('button', { name: 'Écouter' }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(audio!.playbackRate).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Lentement' }));
    expect(audio!.playbackRate).toBe(0.7);
    expect(screen.getByRole('button', { name: 'Lentement' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Lentement' }));
    expect(audio!.playbackRate).toBe(1);
  });

  it('says so when the recording cannot be loaded', () => {
    const { audio } = view(heard);
    fireEvent.error(audio!);
    expect(screen.getByRole('alert').textContent).toContain('ne se charge pas');
  });

  it('is absent from an exercise without recording', () => {
    expect(view(silent).audio).toBeNull();
  });

  it('never shows what is said before the answer', () => {
    const { container } = view(heard);
    expect(container.textContent).not.toContain('lägenheten');
  });
});

describe('dictation', () => {
  it('reports the typed text and offers the Swedish letters', () => {
    const { onDraft, container } = view(dictation);
    expect(container.textContent).not.toContain('lägenheten');
    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Ingen var' } });
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'dictation', text: 'Ingen var' });
    fireEvent.input(screen.getByRole('textbox'), { target: { value: '  ' } });
    expect(onDraft).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole('button', { name: 'Insérer ä' })).toBeTruthy();
  });

  it('shows what was said and its translation once answered', () => {
    view(dictation, { type: 'dictation', text: 'Ingen var lägenheten' });
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-verdict')).toBe('partial');
    expect(status.textContent).toContain('Tu as entendu : Ingen var i lägenheten.');
    expect(status.textContent).toContain('Personne n’était dans l’appartement.');
    expect(status.textContent).not.toContain('Bonne réponse');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('shows the transcript after a right answer too', () => {
    view(dictation, { type: 'dictation', text: 'ingen var i lägenheten' });
    expect(screen.getByRole('status').getAttribute('data-verdict')).toBe('correct');
    expect(screen.getByRole('status').textContent).toContain('Tu as entendu');
  });
});

describe('other exercises by ear', () => {
  it('reveals the transcript with the feedback of a question', () => {
    view(heard, { type: 'multiple_choice', choice: 1 });
    expect(screen.getByRole('status').textContent).toContain('Tu as entendu : Ingen var i lägenheten.');
  });

  it('hides the sentence to translate until the answer is in', () => {
    const { container, unmount } = view(byEar);
    expect(container.querySelector('.source')).toBeNull();
    expect(container.textContent).not.toContain('Osaka');
    unmount();
    const answered = render(
      <ExerciseView exercise={byEar} result={{ answer: { type: 'translation', text: 'Il est mort' }, evaluation: { verdict: 'partial', correct: false } }} onDraft={vi.fn()} onSubmit={vi.fn()} />,
    );
    expect(answered.container.querySelector('.source')?.textContent).toBe('Han dog i Osaka på tisdagen.');
  });

  it('still shows the sentence of a translation without recording', () => {
    expect(view(silent).container.querySelector('.source')?.textContent).toBe('Hej då!');
  });
});

describe('news bulletin', () => {
  const bulletin = {
    id: 'sr-1',
    program: 'Klartext',
    title: 'Klartext',
    date: '2026-12-18',
    summary: 'Årets influensavaccin fungerar sämre än vanligt.',
    seconds: 300,
    audioUrl: 'https://static-cdn.sr.se/a.mp3',
    pageUrl: 'https://www.sverigesradio.se/avsnitt/1',
  };
  const onNews = { ...silent, audio: undefined, news: bulletin, id: 'n1' } as Exercise;
  const question = { ...heard, audio: undefined, news: bulletin, id: 'n2' } as Exercise;

  it('streams the bulletin from Sveriges Radio in the player of the app, without its summary', () => {
    const { container } = view(onNews);
    const audio = container.querySelector('[data-listen] audio') as HTMLAudioElement;
    expect(audio.getAttribute('src')).toBe('https://static-cdn.sr.se/a.mp3');
    expect(audio.controls).toBe(false);
    expect(screen.getByRole('slider', { name: 'Position dans l’enregistrement' })).toBeTruthy();
    expect(audio.getAttribute('preload')).toBe('none');
    expect(container.textContent).toContain('Klartext · Sveriges Radio');
    expect(container.textContent).toContain('18 décembre');
    expect(container.textContent).toContain('5 min');
    expect(container.textContent).not.toContain('influensavaccin');
    expect(screen.getByRole('link', { name: 'sverigesradio.se' }).getAttribute('href')).toBe(bulletin.pageUrl);
    expect(container.querySelector('.audio')).toBeNull();
  });

  it('resumes where the previous exercise on the same bulletin stopped', () => {
    const first = view(question);
    const audio = first.container.querySelector('[data-listen] audio') as HTMLAudioElement;
    audio.currentTime = 42;
    fireEvent.timeUpdate(audio);
    first.unmount();
    const next = view(onNews);
    expect((next.container.querySelector('[data-listen] audio') as HTMLAudioElement).currentTime).toBe(42);
  });

  it('shows the official summary once the question is answered', () => {
    view(question, { type: 'multiple_choice', choice: 0 });
    expect(screen.getByRole('status').textContent).toContain('Résumé de Sveriges Radio : Årets influensavaccin fungerar sämre än vanligt.');
  });
});

describe('a lesson with listening in the app', () => {
  it('plays through a listening question and a dictation, and credits the recordings', async () => {
    const demo = new DemoProvider();
    const provider: AiProvider = {
      name: 'claude',
      planLesson: vi.fn().mockResolvedValue({ assessment: 'On écoute.', theme: 't' }),
      generateLesson: vi.fn().mockResolvedValue({ ...RAW, exercises: RAW.exercises.slice(0, 2) }),
      generateRecap: vi.fn().mockRejectedValue(new Error('no')),
      gradeAnswer: vi.fn(),
      generateTestStage: (i) => demo.generateTestStage(i),
      generateReward: (i) => demo.generateReward(i),
      explainWord: () => Promise.reject(new Error('none')),
      assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
      converse: () => Promise.reject(new Error('none')),
      evaluateTest: (i) => demo.evaluateTest(i),
    };
    const warm = vi.fn();
    const deps: Deps = { repo: new Repo(new MemoryStore()), provider: () => provider, now: () => new Date(2026, 0, 5, 9), clips: async () => CLIPS, warm };
    render(<App deps={deps} />);
    const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));

    await click('Générer la leçon');
    await click('Commencer');
    expect(warm).toHaveBeenCalledWith(['213']);
    await click('Écouter');
    fireEvent.click(await screen.findByRole('radio', { name: 'Un appartement' }));
    await click('Vérifier');
    await click('Continuer');
    fireEvent.input(await screen.findByRole('textbox'), { target: { value: 'Ingen var i lagenheten' } });
    await click('Vérifier');
    expect((await screen.findByRole('status')).getAttribute('data-verdict')).toBe('accent');
    await click('Terminer la leçon');
    expect((await screen.findByTestId('recap-summary')).textContent).toContain('1 bonnes réponses sur 2');
    expect(gradeUnused(provider)).toBe(true);
    await click('Terminer');
    await click('Réglages');
    expect(await screen.findByText(/FLEURS.*CC BY 4\.0/)).toBeTruthy();
  });
});

const gradeUnused = (provider: AiProvider) => vi.mocked(provider.gradeAnswer).mock.calls.length === 0;
