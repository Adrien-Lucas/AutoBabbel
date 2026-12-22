import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS, SOUND_THEMES, SOUNDS } from './sounds';

describe('answer sounds', () => {
  it('gives every theme a short, audible sound for every result', () => {
    for (const theme of SOUND_THEMES) {
      for (const event of SOUND_EVENTS) {
        const tones = SOUNDS[theme.id][event.id];
        expect(tones.length).toBeGreaterThan(0);
        const end = Math.max(...tones.map((t) => t.at + t.seconds));
        expect(end).toBeLessThanOrEqual(event.id === 'done' ? 2.2 : 1.3);
        for (const t of tones) {
          expect(Number.isFinite(t.hz) && t.hz > 80 && t.hz < 4000).toBe(true);
          expect(t.gain).toBeGreaterThan(0);
          expect(t.gain).toBeLessThanOrEqual(0.3);
        }
      }
    }
  });

  it('makes right and wrong answers sound different in every theme', () => {
    for (const theme of SOUND_THEMES) {
      const first = (event: 'correct' | 'wrong') => SOUNDS[theme.id][event].map((t) => t.to ?? t.hz).at(-1)!;
      expect(first('correct')).toBeGreaterThan(first('wrong'));
    }
  });
});
