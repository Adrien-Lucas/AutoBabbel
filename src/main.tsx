import { githubRemote, repoFromLocation } from './logic/remote';
import { fetchNews, fetchTranscript } from './domain/news';
import { fetchClips, warmClips } from './domain/listening';
import { render } from 'preact';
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
window.addEventListener('error', (event) => showError(event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => showError(event.reason));

if (location.hash === '#gallery') {
  // Development aid: every exercise in every state on one page.
  void import('./ui/Gallery').then(({ Gallery }) => render(<Gallery />, root));
} else {
  const deps: Deps = {
    repo: new Repo(new IdbStore()),
    provider: defaultProvider,
    now: () => new Date(),
    clips: fetchClips,
    warm: warmClips,
    news: fetchNews,
    transcript: fetchTranscript,
    remote: (settings) => {
      const repo = repoFromLocation(location);
      const token = settings.githubToken.trim();
      return repo && token ? githubRemote(token, repo) : undefined;
    },
  };
  render(<App deps={deps} />, root);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js');
  });
}
