import { useEffect, useRef } from 'preact/hooks';

/** Without a touch for this long, the learner is taken to be away. Listening counts as being there. */
export const IDLE_MS = 90_000;

/** One second of the clock: counted when the screen is shown and the learner is there. */
export function counts(visible: boolean, sinceTouch: number, listening: boolean): boolean {
  return visible && (listening || sinceTouch < IDLE_MS);
}

/**
 * Time actively spent on the screen that uses it: the clock stops when the app
 * is in the background, when the phone is locked, and after a while without a
 * touch. Returns a function that gives the time counted since it was last asked.
 */
export function useActiveTime(): () => number {
  const state = useRef({ counted: 0, touched: Date.now(), last: Date.now() });
  useEffect(() => {
    const s = state.current;
    const touch = () => (s.touched = Date.now());
    const tick = () => {
      const now = Date.now();
      // A late tick (throttled timer, sleeping phone) never counts for more than one beat.
      const step = Math.min(now - s.last, 1500);
      s.last = now;
      const listening = [...document.querySelectorAll('audio')].some((a) => !a.paused);
      if (counts(document.visibilityState === 'visible', now - s.touched, listening)) s.counted += step;
    };
    const timer = setInterval(tick, 1000);
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, touch, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      for (const e of events) window.removeEventListener(e, touch, { capture: true });
    };
  }, []);
  return () => {
    const taken = state.current.counted;
    state.current.counted = 0;
    return taken;
  };
}
