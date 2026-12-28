import type { UpdateStep } from '../logic/platform';
import { useBack } from '../logic/back';
import type { LastLesson } from '../domain/home';
import type { Card } from '../domain/review';
import { Markdown } from './Markdown';
import { useEffect, useState } from 'preact/hooks';
import { generationPercent, loadTimes } from '../domain/genprogress';
import { formatDay } from '../domain/day';
import { progress, score } from '../domain/progress';
import type { LearnerSummary, LessonRecord } from '../domain/types';
import { Icon } from './Icon';
import type { Reward } from '../domain/reward';
import type { RetestSuggestion } from '../domain/retest';
import type { CalendarDay } from '../domain/streak';
import { RewardCard } from './Reward';
import { StreakCard, type StreakView } from './Streak';

interface Props {
  /** Opens the guide to choose an AI service and get a key. */
  onKeyHelp?: () => void;
  /** A newer Android app to download. */
  update?: { name: string; url: string };
  /** Inside the Android app: downloads and installs the update. */
  onInstall?: (url: string, onProgress: (step: UpdateStep) => void) => Promise<void>;
  day: string;
  record?: LessonRecord;
  summary: LearnerSummary;
  demo: boolean;
  generating: boolean;
  error?: string;
  onGenerate: () => void;
  onOpen: () => void;
  onRecap: () => void;
  /** Step of the generation in progress. */
  phase?: 'reflecting' | 'writing';
  /** Share of the lesson already written, 0 to 1, when the AI reports it. */
  written?: number;
  /** Abandons the unfinished lesson. */
  onDrop: () => void;
  /** `invite`: never tested and not declined. `resume`: a test is in progress. `retest`: recent lessons point to another level. */
  test?: 'invite' | 'resume' | 'retest';
  retest?: RetestSuggestion;
  onTest: () => void;
  onDismissTest: () => void;
  streak: StreakView;
  weeks: CalendarDay[][];
  /** Today's reward, once unlocked. */
  reward?: Reward;
  claiming: boolean;
  rewardError?: string;
  onClaim: () => void;
  /** A word from the review deck, the same all day. */
  word?: Card;
  /** The latest finished lesson of a previous day. */
  last?: LastLesson;
  onLast: (record: LessonRecord) => void;
  /** Words due for review today. */
  review: number;
  onReview: () => void;
}

/** Estimated progress of the generation in progress, from the time earlier ones took. */
function GenerationProgress({ phase, demo, written }: { phase?: 'reflecting' | 'writing'; demo: boolean; written?: number }) {
  const [times] = useState(() => loadTimes(demo ? 'demo' : 'ai'));
  const [since, setSince] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setSince(Date.now());
    setNow(Date.now());
  }, [phase]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const percent = generationPercent(phase, now - since, times, !demo, written);
  return (
    <div class="gen-progress">
      <div class="bar" role="progressbar" aria-label="Avancement de la génération" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </div>
      <b data-testid="generation-percent">{percent} %</b>
    </div>
  );
}

export function Home(props: Props) {
  const { update, day, record, summary, demo, generating, error, onGenerate, onOpen, onRecap, test, onTest, onDismissTest } = props;
  const [dropping, setDropping] = useState(false);
  useBack(dropping, () => setDropping(false));
  const another = record?.status === 'completed';
  return (
    <div class="screen">
      <header class="brand">
        <img src="./icon.svg" alt="" />
        <div>
          <h1>AutoBabbel</h1>
          <p class="muted small">{formatDay(day)}</p>
        </div>
      </header>

      {update && <UpdateNotice update={update} install={props.onInstall} />}

      {demo && (
        <section class="card warn" aria-label="Mode démo">
          <h2>Aucune IA n’est branchée</h2>
          <p>
            Tu es en mode démo : trois leçons d’exemple, sans correction de tes textes. Pour de vraies leçons faites pour toi, il faut
            une clé API.
          </p>
          <button type="button" class="btn" onClick={props.onKeyHelp}>
            Brancher une IA
          </button>
        </section>
      )}

      {error && (
        <p class="banner error" role="alert">
          {error}
        </p>
      )}

      <StreakCard streak={props.streak} weeks={props.weeks} />

      {record?.status === 'in_progress' && (
        <section class="card hero" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon du jour · {record.lesson.level}</span>
          <h2>{record.lesson.title}</h2>
          {record.lesson.theme && <p class="muted">{record.lesson.theme}</p>}
          {record.lesson.teacherNote && (
            <div class="teacher-note">
              <b>Le mot du professeur</b>
              <Markdown text={record.lesson.teacherNote} />
            </div>
          )}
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
          {dropping ? (
            <div class="confirm">
              <p class="small">Abandonner cette leçon ? Tes réponses seront effacées.</p>
              <button
                type="button"
                class="btn ghost"
                onClick={() => {
                  setDropping(false);
                  props.onDrop();
                }}
              >
                Oui, abandonner
              </button>
              <button type="button" class="link" onClick={() => setDropping(false)}>
                Annuler
              </button>
            </div>
          ) : (
            <button type="button" class="link" onClick={() => setDropping(true)}>
              Abandonner cette leçon
            </button>
          )}
        </section>
      )}

      {record?.status === 'completed' && (
        <section class="card done" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon terminée</span>
          <h2>{record.lesson.title}</h2>
          <p>
            {score(record).correct} bonnes réponses sur {score(record).total}.
          </p>
          <button type="button" class="btn green" onClick={onRecap}>
            Voir le bilan
          </button>
        </section>
      )}

      {(!record || another) && (
        <section class="card hero" aria-label={another ? 'Nouvelle leçon' : 'Leçon du jour'}>
          <span class="eyebrow">{another ? 'Encore une ?' : 'Leçon du jour'}</span>
          <h2>
            {generating
              ? 'Ta leçon se prépare…'
              : another
                ? 'Envie de continuer ?'
                : 'Prêt pour ta leçon de suédois ?'}
          </h2>
          <p class="muted">
            {generating
              ? props.phase === 'reflecting'
                ? 'Le professeur relit ton parcours et tes dernières erreurs. Cela peut prendre une minute ou deux.'
                : 'Le professeur écrit les exercices.'
              : another
                ? 'Tu peux faire autant de leçons que tu veux dans la journée.'
                : 'Une leçon sur mesure, d’après ton niveau et tes dernières erreurs.'}
          </p>
          {generating && <GenerationProgress phase={props.phase} demo={demo} written={props.written} />}
          <button type="button" class="btn" disabled={generating} onClick={onGenerate}>
            {generating ? <span class="spinner" aria-hidden="true" /> : <Icon name="spark" />}
            {generating ? 'Génération…' : error ? 'Réessayer' : another ? 'Nouvelle leçon' : 'Générer la leçon'}
          </button>
        </section>
      )}

      {props.reward ? (
        <section aria-label="Récompense du jour">
          <RewardCard reward={props.reward} />
        </section>
      ) : (
        props.streak.doneToday && (
          <section class="card" aria-label="Récompense du jour">
            <span class="eyebrow">Récompense du jour</span>
            <p class="muted">Ta leçon d’aujourd’hui t’a débloqué un petit texte sur la Suède.</p>
            {props.rewardError && (
              <p class="banner error" role="alert">
                {props.rewardError}
              </p>
            )}
            <button type="button" class="btn ghost" disabled={props.claiming} onClick={props.onClaim}>
              {props.claiming ? <span class="spinner" /> : <Icon name="gift" />}
              {props.claiming ? 'Un instant…' : 'Découvrir ma récompense'}
            </button>
          </section>
        )
      )}

      {test && (
        <section class="card" aria-label="Test de niveau">
          <span class="eyebrow">Test de niveau</span>
          <h2>
            {test === 'resume'
              ? 'Ton test est en cours'
              : test === 'retest'
                ? props.retest?.direction === 'up'
                  ? 'Prêt pour le niveau suivant ?'
                  : 'Et si on ajustait ton niveau ?'
                : 'Quel est ton niveau ?'}
          </h2>
          <p class="muted" data-testid="test-card-text">
            {test === 'resume'
              ? 'Tes réponses sont enregistrées : reprends où tu t’étais arrêté.'
              : test === 'retest' && props.retest
                ? props.retest.direction === 'up'
                  ? `${props.retest.percent} % de bonnes réponses sur tes ${props.retest.lessons} dernières leçons : elles sont peut-être devenues trop faciles. Refais le test pour vérifier ton niveau.`
                  : `${props.retest.percent} % de bonnes réponses sur tes ${props.retest.lessons} dernières leçons : elles sont peut-être trop difficiles. Refais le test pour retrouver le bon niveau.`
                : 'Une dizaine de minutes pour situer ton suédois de A1 à C2 et adapter les leçons.'}
          </p>
          <button type="button" class="btn" onClick={onTest}>
            {test === 'resume' ? 'Reprendre le test' : test === 'retest' ? 'Refaire le test' : 'Passer le test'}
          </button>
          {(test === 'invite' || test === 'retest') && (
            <button type="button" class="btn ghost" onClick={onDismissTest}>
              Plus tard
            </button>
          )}
        </section>
      )}

      {props.review > 0 && (
        <section class="card" aria-label="Révision du vocabulaire">
          <h2>Révision</h2>
          <p class="muted">
            {props.review} {props.review > 1 ? 'mots à revoir' : 'mot à revoir'} aujourd’hui. Deux minutes, sans connexion.
          </p>
          <button type="button" class="btn ghost" onClick={props.onReview}>
            Réviser
          </button>
        </section>
      )}

      {props.word && <WordOfTheDay key={props.word.sv} card={props.word} />}

      {props.last && (
        <section class="card" aria-label="La dernière fois">
          <h2>La dernière fois</h2>
          <p>
            <b>{props.last.record.lesson.title}</b>
            <span class="muted"> · {formatDay(props.last.record.lesson.day)} · {props.last.score}</span>
          </p>
          {props.last.learned.length > 0 && (
            <ul class="learned">
              {props.last.learned.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          )}
          {props.last.advice && <p class="small muted">Conseil : {props.last.advice}</p>}
          <button type="button" class="text-link" onClick={() => props.onLast(props.last!.record)}>
            Revoir le bilan
          </button>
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

    </div>
  );
}

/** A word to recall: the translation shows on demand, so it is a tiny exercise and not a label. */
function WordOfTheDay({ card }: { card: Card }) {
  const [shown, setShown] = useState(false);
  return (
    <section class="card word-of-day" aria-label="Mot du jour">
      <h2>Mot du jour</h2>
      <p class="word" lang="sv">
        {card.sv}
      </p>
      {shown ? (
        <p class="muted">{card.fr}</p>
      ) : (
        <button type="button" class="text-link" onClick={() => setShown(true)}>
          Tu t’en souviens ? Voir la traduction
        </button>
      )}
    </section>
  );
}

/** Offers the newer Android app: the link opens in the phone's browser, which downloads the file to install. */
type Install = (url: string, onProgress: (step: UpdateStep) => void) => Promise<void>;

/** A newer app exists. Inside the Android app one tap downloads and installs it; elsewhere it is a link. */
export function UpdateNotice({ update, install }: { update: { name: string; url: string }; install?: Install }) {
  const [step, setStep] = useState<UpdateStep | undefined>();
  const busy = step?.state === 'downloading' || step?.state === 'installing';
  const start = () => {
    if (!install) return;
    setStep({ state: 'downloading', percent: 0, message: '' });
    install(update.url, setStep).catch(() => setStep({ state: 'failed', percent: 0, message: '' }));
  };
  const failed = step?.state === 'failed';
  return (
    <p class="banner update" role="status">
      <span>
        {step?.state === 'downloading'
          ? `Téléchargement de la version ${update.name}… ${step.percent} %`
          : step?.state === 'installing'
            ? 'Installation… L’app va se fermer : rouvre-la ensuite.'
            : step?.state === 'confirm'
              ? 'Android te demande de confirmer l’installation.'
              : failed
                ? step.message === 'cancelled'
                  ? 'Mise à jour annulée.'
                  : `La mise à jour n’a pas pu se faire${step.message ? ` (${step.message})` : ''}.`
                : `Nouvelle version ${update.name} disponible.`}
      </span>
      {install && !busy && (
        <button type="button" class="btn small" onClick={start}>
          {failed || step?.state === 'confirm' ? 'Réessayer' : 'Mettre à jour'}
        </button>
      )}
      {(!install || failed) && (
        <a class={install ? 'link' : 'btn small'} href={update.url} target="_blank" rel="noopener">
          {install ? 'Télécharger à la main' : 'Mettre à jour'}
        </a>
      )}
    </p>
  );
}
