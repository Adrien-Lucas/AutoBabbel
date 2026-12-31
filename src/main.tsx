import { playsOpus } from './logic/ios';
import { SITE_URL, backgroundHost, isNative, nativeBridge } from './logic/platform';
import { githubRemote, repoFromLocation } from './logic/remote';
import { fetchNews, fetchTranscript } from './domain/news';
import { fetchClips, setAudioBase, warmClips } from './domain/listening';
import { render } from 'preact';
import { listenToBack } from './logic/back';
import { App } from './app';
import { defaultProvider, type Deps } from './logic/session';
import { Repo } from './storage/repo';
import { IdbStore } from './storage/store';
import './styles.css';

const root = document.getElementById('app')!;

/** Makes an internal error visible instead of leaving a screen that silently stops responding. */
function showError(detail: unknown) {
  const text = detail instanceof Error ? `${detail.name}: ${detail.message}` : String(detail);
  let box = document.getElementById('app-error');
  if (!box) {
    box = document.createElement('div');
    box.id = 'app-error';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  box.textContent = `Erreur interne — ${text}`;
}
// Unseen, an error has nobody to read it: the phone is told the lesson is not ready.
window.addEventListener('error', (event) => (backgroundHost() ? backgroundHost()!.done('waiting') : showError(event.error ?? event.message)));
/**
 * A screen's code could not be loaded: most often a new version was put online and this one's files are gone.
 * The app starts again on the new version, once; what was being done is saved as it goes.
 */
function restart(): boolean {
  const key = 'autobabbel:reloaded';
  if (!navigator.onLine || isNative() || Date.now() - Number(sessionStorage[key] ?? 0) < 60_000) return false;
  sessionStorage[key] = Date.now();
  location.reload();
  return true;
}
window.addEventListener('vite:preloadError', (event) => void (restart() && event.preventDefault()));
window.addEventListener('unhandledrejection', (event) => {
  if (!(/module script|dynamically imported/i.test(String(event.reason)) && restart())) showError(event.reason);
});

/** Inside the Android app, ChatGPT and DeepSeek are reached by the phone itself. */
const provider: Deps['provider'] = (settings) =>
  defaultProvider(settings, isNative() ? async (...request) => (await nativeBridge()!).http(...request) : undefined);

// At the reminder hour the Android app loads this page unseen: it writes the lesson and reports, nothing else.
const host = backgroundHost();
// The Android app does not carry the recordings: it takes them from the site.
if (isNative() || host) setAudioBase(SITE_URL);

if (host) {
  const deps: Deps = {
    repo: new Repo(new IdbStore()),
    provider,
    now: () => new Date(),
    // An iPhone too old to read the recordings gets lessons without them.
    clips: playsOpus() ? fetchClips : async () => [],
    warm: warmClips,
    news: () => fetchNews(isNative() || host ? SITE_URL : ''),
    transcript: (id) => fetchTranscript(id, SITE_URL),
  };
  void import('./logic/background')
    .then((m) => m.prepareInBackground(deps))
    .then(
      (result) => host.done(result),
      () => host.done('waiting'),
    );
} else if (location.hash.startsWith('#verdict')) {
  // A preview of the screen that ends a checkpoint lesson: #verdict=steady, up, big, first or down.
  void import('./ui/VerdictPreview').then(({ preview }) => preview(root, location.hash.split('=')[1] ?? 'big'));
} else if (location.hash === '#gallery') {
  // Development aid: every exercise in every state on one page.
  void import('./ui/Gallery').then(({ Gallery }) => render(<Gallery />, root));
} else {
  const deps: Deps = {
    repo: new Repo(new IdbStore()),
    // Automated tests skip the first-launch questions with this mark.
    onboarding: localStorage.getItem('autobabbel:skip-onboarding') === null,
    provider,
    now: () => new Date(),
    // An iPhone too old to read the recordings gets lessons without them.
    clips: playsOpus() ? fetchClips : async () => [],
    warm: warmClips,
    news: () => fetchNews(isNative() || host ? SITE_URL : ''),
    // Transcripts are published daily on the site: the copies packed in the Android app would be stale.
    transcript: (id) => fetchTranscript(id, isNative() ? SITE_URL : ''),
    remote: (settings) => {
      // The Android app prepares its lessons itself and keeps nothing on GitHub.
      const repo = isNative() ? undefined : repoFromLocation(location);
      const token = settings.githubToken.trim();
      return repo && token ? githubRemote(token, repo) : undefined;
    },
    native: nativeBridge,
  };
  listenToBack();
  render(<App deps={deps} />, root);
}

// The Android app carries its own files: no service worker there.
if (import.meta.env.PROD && !isNative() && !host && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js');
    // Once the app has started, the rest of this version's code is fetched and kept, quietly.
    setTimeout(() => void import('./logic/offline').then((m) => m.keepVersion(import.meta.url)).catch(() => undefined), 4000);
  });
}
