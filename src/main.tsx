import { render } from 'preact';
import { App } from './app';
import { defaultProvider, type Deps } from './logic/session';
import { Repo } from './storage/repo';
import { IdbStore } from './storage/store';
import './styles.css';

const root = document.getElementById('app')!;

if (location.hash === '#gallery') {
  // Development aid: every exercise in every state on one page.
  void import('./ui/Gallery').then(({ Gallery }) => render(<Gallery />, root));
} else {
  const deps: Deps = {
    repo: new Repo(new IdbStore()),
    provider: defaultProvider,
    now: () => new Date(),
  };
  render(<App deps={deps} />, root);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js');
  });
}
