import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_TIMES, ease, generationPercent, learn, loadTimes, saveTimes } from './genprogress';

const TIMES = { reflecting: 40_000, writing: 60_000 };

describe('generation progress estimate', () => {
  it('starts at zero and reaches 85 % of a step at its expected time', () => {
    expect(ease(0)).toBe(0);
    expect(ease(0.5)).toBeCloseTo(0.425);
    expect(ease(1)).toBeCloseTo(0.85);
  });

  it('keeps moving past the expected time without ever finishing', () => {
    expect(ease(2)).toBeGreaterThan(ease(1.5));
    expect(ease(100)).toBeLessThan(1);
  });

  it('splits the bar between reflection and writing by their expected times', () => {
    expect(generationPercent(undefined, 0, TIMES, true)).toBe(0);
    expect(generationPercent('reflecting', 20_000, TIMES, true)).toBe(17);
    expect(generationPercent('reflecting', 40_000, TIMES, true)).toBe(34);
    // Writing starts where the reflection's share ends.
    expect(generationPercent('writing', 0, TIMES, true)).toBe(40);
    expect(generationPercent('writing', 30_000, TIMES, true)).toBe(65);
    expect(generationPercent('writing', 60_000, TIMES, true)).toBe(91);
  });

  it('never goes back, and never shows 100 before the lesson is there', () => {
    let last = -1;
    for (let t = 0; t <= 40_000; t += 500) {
      const p = generationPercent('reflecting', t, TIMES, true);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
    expect(generationPercent('writing', 0, TIMES, true)).toBeGreaterThanOrEqual(last);
    expect(generationPercent('writing', 3_600_000, TIMES, true)).toBe(99);
  });

  it('uses the whole bar for writing when there is no reflection', () => {
    expect(generationPercent('writing', 500, DEFAULT_TIMES.demo, false)).toBe(42);
    expect(generationPercent(undefined, 500, DEFAULT_TIMES.demo, false)).toBe(42);
  });
});

describe('learned durations', () => {
  beforeEach(() => localStorage.clear());

  it('blends a measured run into the expectation', () => {
    expect(learn(TIMES, { reflecting: 20_000, writing: 120_000 })).toEqual({ reflecting: 28_000, writing: 96_000 });
    expect(learn(TIMES, { writing: 60_000 })).toEqual(TIMES);
  });

  it('remembers them on the device, apart for demo and AI', () => {
    expect(loadTimes('ai')).toEqual(DEFAULT_TIMES.ai);
    saveTimes('ai', TIMES);
    expect(loadTimes('ai')).toEqual(TIMES);
    expect(loadTimes('demo')).toEqual(DEFAULT_TIMES.demo);
  });

  it('falls back to the defaults on unreadable data', () => {
    localStorage.setItem('autobabbel:generation-times', '{broken');
    expect(loadTimes('ai')).toEqual(DEFAULT_TIMES.ai);
  });
});

describe('the share actually written', () => {
  const times = { reflecting: 40_000, writing: 60_000 };
  it('moves the percentage ahead of the clock, never back', () => {
    const byClock = generationPercent('writing', 6_000, times, true);
    expect(generationPercent('writing', 6_000, times, true, 0.5)).toBeGreaterThan(byClock);
    expect(generationPercent('writing', 6_000, times, true, 0.5)).toBe(70);
    expect(generationPercent('writing', 50_000, times, true, 0.1)).toBe(generationPercent('writing', 50_000, times, true));
    expect(generationPercent('writing', 1_000, times, true, 3)).toBe(99);
    expect(generationPercent('reflecting', 1_000, times, true, 0.9)).toBe(generationPercent('reflecting', 1_000, times, true));
  });
});
