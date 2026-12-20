import { formatDay } from '../domain/day';
import { progress, score } from '../domain/progress';
import type { LearnerSummary, LessonRecord } from '../domain/types';
import { Icon } from './Icon';

interface Props {
  day: string;
  record?: LessonRecord;
  summary: LearnerSummary;
  demo: boolean;
  generating: boolean;
  error?: string;
  onGenerate: () => void;
  onOpen: () => void;
  onRecap: () => void;
  /** `invite`: never tested and not declined. `resume`: a test is in progress. */
  test?: 'invite' | 'resume';
  onTest: () => void;
  onDismissTest: () => void;
}

export function Home(props: Props) {
  const { day, record, summary, demo, generating, error, onGenerate, onOpen, onRecap, test, onTest, onDismissTest } = props;
  return (
    <div class="screen">
      <header class="brand">
        <img src="./icon.svg" alt="" />
        <div>
          <h1>AutoBabbel</h1>
          <p class="muted small">{formatDay(day)}</p>
        </div>
      </header>

      {!record && (
        <section class="card hero" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon du jour</span>
          <h2>{generating ? 'Ta leçon se prépare…' : 'Prêt pour ta leçon de suédois ?'}</h2>
          <p class="muted">
            {generating
              ? 'Le professeur choisit le thème et écrit les exercices.'
              : 'Une leçon sur mesure, d’après ton niveau et tes dernières erreurs.'}
          </p>
          <button type="button" class="btn" disabled={generating} onClick={onGenerate}>
            {generating ? <span class="spinner" role="progressbar" aria-label="Génération en cours" /> : <Icon name="spark" />}
            {generating ? 'Génération…' : error ? 'Réessayer' : 'Générer la leçon'}
          </button>
        </section>
      )}

      {error && (
        <p class="banner error" role="alert">
          {error}
        </p>
      )}

      {record?.status === 'in_progress' && (
        <section class="card hero" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon du jour · {record.lesson.level}</span>
          <h2>{record.lesson.title}</h2>
          {record.lesson.theme && <p class="muted">{record.lesson.theme}</p>}
          {record.lesson.objectives.length > 0 && (
            <ul class="objectives">
              {record.lesson.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          )}
          <div class="bar" aria-hidden="true">
            <i style={{ width: `${progress(record) * 100}%` }} />
          </div>
          <button type="button" class="btn" onClick={onOpen}>
            {progress(record) > 0 || record.position > 0 ? 'Continuer' : 'Commencer'}
            <Icon name="arrow" />
          </button>
        </section>
      )}

      {record?.status === 'completed' && (
        <section class="card done" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon terminée</span>
          <h2>{record.lesson.title}</h2>
          <p>
            {score(record).correct} bonnes réponses sur {score(record).total}. À demain pour la suite !
          </p>
          <button type="button" class="btn green" onClick={onRecap}>
            Voir le bilan
          </button>
        </section>
      )}

      {test && (
        <section class="card" aria-label="Test de niveau">
          <span class="eyebrow">Test de niveau</span>
          <h2>{test === 'resume' ? 'Ton test est en cours' : 'Quel est ton niveau ?'}</h2>
          <p class="muted">
            {test === 'resume'
              ? 'Tes réponses sont enregistrées : reprends où tu t’étais arrêté.'
              : 'Une dizaine de minutes pour situer ton suédois de A1 à C2 et adapter les leçons.'}
          </p>
          <button type="button" class="btn" onClick={onTest}>
            {test === 'resume' ? 'Reprendre le test' : 'Passer le test'}
          </button>
          {test === 'invite' && (
            <button type="button" class="btn ghost" onClick={onDismissTest}>
              Plus tard
            </button>
          )}
        </section>
      )}

      <section class="stats" aria-label="Progression">
        <div class="stat">
          <b>{summary.lessonsCompleted}</b>
          <span>{summary.lessonsCompleted > 1 ? 'leçons terminées' : 'leçon terminée'}</span>
        </div>
        <div class="stat">
          <b>{summary.vocabulary.length}</b>
          <span>{summary.vocabulary.length > 1 ? 'mots rencontrés' : 'mot rencontré'}</span>
        </div>
      </section>

      {demo && (
        <p class="banner">
          Mode démo : les leçons sont des exemples intégrés. Ajoute ta clé API dans les réglages pour
          des leçons générées par l’IA.
        </p>
      )}
    </div>
  );
}
