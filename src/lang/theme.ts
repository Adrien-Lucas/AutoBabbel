import type { Lang } from './langs';

/** The colour of the browser's bars for each language learned: the dark shade of its theme (see styles.css). */
const BAR: Record<Lang, string> = { sv: '#1456b8', en: '#141f57', fr: '#182e8a' };

/** Dresses the app in the colours of the language being learned. */
export function applyTheme(learning: Lang): void {
  document.documentElement.dataset.learning = learning;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[learning]);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', logoUrl(learning));
  // The picture an iPhone takes when the app is added to its Home Screen.
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', logoUrl(learning));
}

/** The logo in a language's colours; `all` is the one for several languages. */
export const logoUrl = (name: Lang | 'all'): string => `./icons/${name}.png`;

/**
 * The logo the phone shows for the app: that of the language learned, or the
 * one for several languages once more than one has been started.
 */
export function launcherLogo(learning: Lang, started: readonly Lang[]): Lang | 'all' {
  return started.filter((lang) => lang !== learning).length > 0 ? 'all' : learning;
}
