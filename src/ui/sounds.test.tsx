import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeLesson, makeOpenLesson } from '../domain/fixtures';
import { advance, newRecord } from '../domain/progress';
import { DEFAULT_SETTINGS, type LessonRecord } from '../domain/types';
import { Player } from './Player';
import * as sounds from './sounds';
import { SOUNDS, soundFor } from './sounds';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function play(record: LessonRecord, sound: boolean, onGrade = vi.fn()) {
  const played = vi.spyOn(sounds, 'playSound').mockImplementation(() => undefined);
  vi.spyOn(sounds, 'unlockSound').mockImplementation(() => undefined);
  render(<Player record={record} onRecord={vi.fn()} onGrade={onGrade} onFinish={vi.fn()} onExit={vi.fn()} sound={sound} />);
  return played;
}
/** The fixture lesson, on its multiple-choice question (« merci » = Tack). */
const onChoice = () => advance(newRecord(makeLesson()));
const answer = (option: string) => {
  fireEvent.click(screen.getByRole('radio', { name: option }));
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
};

describe('answer sounds', () => {
  it('are short and quiet, and rise for a right answer but fall for a wrong one', () => {
    for (const [event, tones] of Object.entries(SOUNDS)) {
      expect(Math.max(...tones.map((t) => t.at + t.seconds))).toBeLessThanOrEqual(event === 'done' ? 1.5 : 0.6);
      for (const t of tones) expect(t.gain).toBeLessThanOrEqual(0.3);
    }
    const last = (event: 'correct' | 'wrong') => SOUNDS[event].filter((t) => t.gain >= 0.2).at(-1)!.hz;
    expect(last('correct')).toBeGreaterThan(last('wrong'));
  });

  it('depend on the result', () => {
    expect(soundFor('correct')).toBe('correct');
    expect(soundFor('accent')).toBe('almost');
    expect(soundFor('partial')).toBe('almost');
    expect(soundFor('wrong')).toBe('wrong');
    expect(soundFor('pending')).toBeUndefined();
    expect(DEFAULT_SETTINGS.sound).toBe(true);
  });

  it('play when an answer is checked', () => {
    const played = play(onChoice(), true);
    answer('Tack');
    expect(played).toHaveBeenCalledExactlyOnceWith('correct');
  });

  it('play the wrong-answer sound for a wrong answer', () => {
    const played = play(onChoice(), true);
    answer('Hej');
    expect(played).toHaveBeenCalledExactlyOnceWith('wrong');
  });

  it('stay silent when turned off', () => {
    const played = play(onChoice(), false);
    answer('Tack');
    expect(played).not.toHaveBeenCalled();
  });

  it('play once the AI has corrected a written answer', async () => {
    const onGrade = vi.fn().mockResolvedValue({ verdict: 'partial', corrected: 'Tack, hej då!', comments: [] });
    const played = play(newRecord(makeOpenLesson()), true, onGrade);
    fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Tack, hej' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
    await waitFor(() => expect(played).toHaveBeenCalledExactlyOnceWith('almost'));
  });
});
