import { useEffect, useRef } from 'preact/hooks';
import { isNative } from './platform';

/**
 * The phone's back button. Whatever is open registers a way to close itself;
 * a press closes the most recent one. With nothing registered the press is
 * not ours: the app closes, or the browser leaves the page.
 *
 * In the Android app the activity asks `window.autobabbelBack()`. In a browser
 * there is no such hook, so one extra history entry is kept while something is
 * open, and the press shows up as a `popstate`.
 */
const stack: (() => void)[] = [];
let armed = false;
let leaving = false;

/** Shown on the page for tests: `armed` when a press would be ours, `leaving` while the extra entry is being removed. */
function mark() {
  if (typeof document !== 'undefined') document.documentElement.dataset.back = leaving ? 'leaving' : armed ? 'armed' : '';
}

const web = () => typeof window !== 'undefined' && !isNative();

/** One press of the back button. Says whether the app used it. */
export function pressBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top();
  return true;
}

function arm() {
  // While the extra entry is on its way out, a new one would be the one removed: wait for that to finish.
  if (!web() || armed || leaving) return;
  history.pushState({ autobabbel: 'back' }, '');
  armed = true;
  mark();
}

/** Registers something that back should close. Returns how to withdraw it. */
export function onBack(close: () => void): () => void {
  stack.push(close);
  arm();
  return () => {
    const at = stack.lastIndexOf(close);
    if (at >= 0) stack.splice(at, 1);
    // Closed by a tap, not by back: the extra history entry has no use left.
    if (stack.length === 0 && armed && web()) {
      armed = false;
      leaving = true;
      mark();
      history.back();
    }
  };
}

/** Keeps `close` registered for as long as `active` holds. */
export function useBack(active: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => (active ? onBack(() => latest.current()) : undefined), [active]);
}

export function listenToBack() {
  (window as unknown as { autobabbelBack: () => boolean }).autobabbelBack = pressBack;
  window.addEventListener('popstate', () => {
    if (leaving) {
      leaving = false;
      mark();
      if (stack.length > 0) arm();
      return;
    }
    if (!armed) return;
    armed = false;
    mark();
    // Re-armed at once, so a quick second press is ours too. If this press
    // emptied the stack, withdrawing the last entry takes the extra one away.
    const used = pressBack();
    if (used) arm();
  });
}

/** For tests. */
export function resetBack() {
  stack.length = 0;
  armed = false;
  leaving = false;
}
