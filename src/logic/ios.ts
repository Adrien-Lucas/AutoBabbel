/**
 * What differs on an iPhone or an iPad, where the app is the web page added to
 * the Home Screen from Safari.
 */

/** An iPhone, an iPod or an iPad (which calls itself a Mac, but has a touch screen). */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** Opened from its own icon, not in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

const LATER = 'autobabbel:ios-later';

/**
 * On an iPhone, in a browser tab: what is saved there is kept apart from the
 * app on the Home Screen, and Safari erases it after a week without a visit.
 */
export function shouldInstall(): boolean {
  return isIos() && !isStandalone() && localStorage.getItem(LATER) === null;
}

export function installLater(): void {
  localStorage.setItem(LATER, '1');
}

/**
 * Whether the recorded sentences can be played: they are Opus in an Ogg file,
 * which iPhones read from iOS 18.4. A browser that cannot say is trusted.
 */
export function playsOpus(): boolean {
  if (typeof document === 'undefined') return true;
  const audio = document.createElement('audio');
  if (typeof audio.canPlayType !== 'function' || !isIos()) return true;
  return audio.canPlayType('audio/ogg; codecs="opus"') !== '';
}
