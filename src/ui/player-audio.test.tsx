import { fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RAW_LESSON, CLIP_MAP, CLIPS } from '../domain/fixtures';
import { pickClips } from '../domain/listening';
import { score } from '../domain/progress';
import type { LessonRecord } from '../domain/types';
import { parseLesson } from '../domain/validate';
import { ListenPlayer } from './exercises/ListenPlayer';
import { Player } from './Player';
import { loadPlayers } from './exercises/ExerciseView';
import { beforeAll } from 'vitest';
beforeAll(async () => void (await loadPlayers()));


let play: ReturnType<typeof vi.fn>;
beforeEach(() => {
  play = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as () => Promise<void>);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    fireEvent.pause(this);
  });
});
afterEach(() => vi.restoreAllMocks());

const passages = [{ from: 56, to: 200, label: '0:56 – 3:20' }];
const segments = [
  { from: 0, to: 60, label: '1' },
  { from: 60, to: 130, label: '2' },
  { from: 130, to: 300, label: '3' },
];
function mount(onSkip?: () => void) {
  const { container } = render(<ListenPlayer id="sr-1" src="a.mp3" seconds={300} long passages={passages} segments={segments} onSkip={onSkip} />);
  const audio = container.querySelector('audio')!;
  const at = (seconds: number) => {
    audio.currentTime = seconds;
    fireEvent.timeUpdate(audio);
  };
  return { audio, at, container };
}

describe('listening player', () => {
  it('plays a passage of the exercise alone, from its start, and stops at its end', () => {
    const { audio, at } = mount();
    fireEvent.click(screen.getByRole('button', { name: '0:56 – 3:20' }));
    expect(audio.currentTime).toBe(56);
    expect(play).toHaveBeenCalledTimes(1);
    at(120);
    expect(audio.currentTime).toBe(120);
    at(200.2);
    expect(audio.currentTime).toBe(200);
    // Play again restarts the passage.
    fireEvent.click(screen.getByRole('button', { name: 'Écouter' }));
    expect(audio.currentTime).toBe(56);
  });

  it('loops on the passage when asked to', () => {
    const { audio, at } = mount();
    fireEvent.click(screen.getByRole('button', { name: /En boucle/ }));
    fireEvent.click(screen.getByRole('button', { name: '0:56 – 3:20' }));
    at(200.2);
    expect(audio.currentTime).toBe(56);
  });

  it('plays one sentence alone, and steps to the next', () => {
    const { audio, at } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Phrase 2, à 1:00' }));
    expect(audio.currentTime).toBe(60);
    expect(screen.getByText('Phrase 2 seule')).toBeTruthy();
    at(130.1);
    expect(audio.currentTime).toBe(130);
    fireEvent.click(screen.getByRole('button', { name: 'Phrase suivante' }));
    expect(audio.currentTime).toBe(130);
    expect(screen.getByText('Phrase 3 seule')).toBeTruthy();
    // « Tout » gives the whole recording back.
    fireEvent.click(screen.getByRole('button', { name: 'Tout' }));
    at(250);
    expect(audio.currentTime).toBe(250);
  });

  it('moves with the position slider and the jump buttons', () => {
    const { audio } = mount();
    fireEvent.input(screen.getByRole('slider'), { target: { value: '90' } });
    expect(audio.currentTime).toBe(90);
    fireEvent.click(screen.getByRole('button', { name: 'Reculer de 5 secondes' }));
    expect(audio.currentTime).toBe(85);
  });

  it('lets the exercise be given up only after a warning and two listens', () => {
    const onSkip = vi.fn();
    mount(onSkip);
    fireEvent.click(screen.getByRole('button', { name: 'Audio inaudible ?' }));
    expect(screen.getByRole('alertdialog').textContent).toContain('dernier recours');
    const give = screen.getByRole('button', { name: 'L’audio est inaudible, passer' }) as HTMLButtonElement;
    expect(give.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Je réessaie' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Écouter' }));
    fireEvent.click(screen.getByRole('button', { name: '0:56 – 3:20' }));
    fireEvent.click(screen.getByRole('button', { name: 'Audio inaudible ?' }));
    fireEvent.click(screen.getByRole('button', { name: 'L’audio est inaudible, passer' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('offers giving up at once when the recording cannot be loaded', () => {
    const { audio } = mount(vi.fn());
    fireEvent.error(audio);
    fireEvent.click(screen.getByRole('button', { name: 'Audio inaudible ?' }));
    expect((screen.getByRole('button', { name: 'L’audio est inaudible, passer' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('an exercise skipped for its recording', () => {
  const RAW = {
    ...RAW_LESSON,
    exercises: [
      { type: 'dictation', prompt: 'Écris ce que tu entends', clip: '213', translation: 'x', explanation: 'x' },
      { type: 'multiple_choice', prompt: 'Choisis', options: ['a', 'b'], answer: 0, explanation: 'x' },
    ],
  };
  const lesson = parseLesson(structuredClone(RAW), { day: '2026-01-05', level: 'A1' }, CLIP_MAP).lesson;

  it('is recorded as skipped, counts for nothing, and has no skip link without a recording', () => {
    let record: LessonRecord = { lesson, status: 'in_progress', position: 0, results: {} } as unknown as LessonRecord;
    const onRecord = vi.fn((next: LessonRecord) => (record = next));
    const { rerender } = render(<Player record={record} onRecord={onRecord} onGrade={vi.fn()} onFinish={vi.fn()} onExit={vi.fn()} />);
    fireEvent.error(document.querySelector('audio')!);
    fireEvent.click(screen.getByRole('button', { name: 'Audio inaudible ?' }));
    fireEvent.click(screen.getByRole('button', { name: 'L’audio est inaudible, passer' }));
    const id = lesson.exercises[0]!.id;
    expect(record.results[id]).toEqual({ answer: { type: 'skipped' }, evaluation: { verdict: 'skipped', correct: false } });
    expect(score(record)).toEqual({ correct: 0, total: 1 });

    rerender(<Player record={record} onRecord={onRecord} onGrade={vi.fn()} onFinish={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('Exercice passé');
    expect(screen.getByRole('status').textContent).not.toContain('lägenheten');
    expect(screen.queryByRole('button', { name: 'Audio inaudible ?' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    rerender(<Player record={record} onRecord={onRecord} onGrade={vi.fn()} onFinish={vi.fn()} onExit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Audio inaudible ?' })).toBeNull();
  });

  it('keeps its recording out of later lessons', () => {
    const all = pickClips(CLIPS, 'C2', [], 500, () => 0.5).map((c) => c.id);
    expect(all).toContain('213');
    expect(pickClips(CLIPS, 'C2', [], 500, () => 0.5, ['213']).map((c) => c.id)).not.toContain('213');
  });
});
