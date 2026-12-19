import { describe, expect, it } from 'vitest';
import { dayKey, formatDay } from './day';
import { shuffle, shuffledIndices } from './shuffle';

describe('dayKey', () => {
  it('uses the local calendar day', () => {
    expect(dayKey(new Date(2026, 0, 5, 0, 0, 1))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 0, 5, 23, 59, 59))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 31, 12))).toBe('2026-12-31');
  });

  it('formats a day in French', () => {
    expect(formatDay('2026-01-05')).toBe('lundi 5 janvier');
    expect(formatDay('pas-une-date')).toBe('pas-une-date');
  });
});

describe('shuffle', () => {
  const words = ['Jag', 'heter', 'Anna', 'och', 'du'];

  it('is deterministic for a given seed', () => {
    expect(shuffle(words, 'e4')).toEqual(shuffle(words, 'e4'));
  });

  it('keeps every item exactly once', () => {
    expect([...shuffle(words, 'seed')].sort()).toEqual([...words].sort());
  });

  it('never returns the original order when another exists', () => {
    for (let i = 0; i < 200; i++) {
      for (const n of [2, 3, 5]) {
        const order = shuffledIndices(n, `seed-${i}`);
        expect(order.some((v, k) => v !== k)).toBe(true);
      }
    }
  });

  it('handles empty and single lists', () => {
    expect(shuffledIndices(0, 'x')).toEqual([]);
    expect(shuffledIndices(1, 'x')).toEqual([0]);
  });

  it('varies with the seed', () => {
    const orders = new Set(Array.from({ length: 20 }, (_, i) => shuffle(words, `s${i}`).join(' ')));
    expect(orders.size).toBeGreaterThan(5);
  });
});
