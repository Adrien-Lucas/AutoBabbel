import type { Session } from '../domain/review';
import { REWARD_FROM_STREAK } from '../domain/reward';
import type { UpdateStep } from '../logic/platform';
import { useBack } from '../logic/back';
import { Markdown } from './Markdown';
import { useEffect, useState } from 'preact/hooks';
import { generationPercent, loadTimes } from '../domain/genprogress';
import { formatDay } from '../domain/day';
import { progress, score } from '../domain/progress';
import type { LearnerSummary, LessonRecord } from '../domain/types';
import { Icon } from './Icon';
import { LanguageBubble } from './LanguagePicker';
import type { Lang } from '../lang/langs';
import type { Reward } from '../domain/reward';
import type { RetestSuggestion } from '../domain/retest';
import type { CalendarDay } from '../domain/streak';
import { StreakCard, type StreakView } from './Streak';

interface Props {
  /** Opens the guide to choose an AI service and get a key. */
  onKeyHelp?: () => void;
  /** A newer Android app to download. */
  update?: { name: string; url: string };
  /** Inside the Android app: downloads and installs the update. */
  onInstall?: (url: string, onProgress: (step: UpdateStep) => void) => Promise<void>;
  /** The language being learned, and the way to choose another. */
  learning: Lang;
  onPickLanguage: () => void;
  /** No AI is plugged in and this pair of languages has no example lessons. */
  noDemo?: boolean;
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
  onClaim: () => void;
  /** The next vocabulary review session. */
  review: Session;
  /** Words in a full session. */
  reviewSize: number;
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
  const { update, day, record, demo, generating, error, onGenerate, onOpen, onRecap, test, onTest, onDismissTest } = props;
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
        <LanguageBubble lang={props.learning} onOpen={props.onPickLanguage} />
      </header>

      {update && <UpdateNotice update={update} install={props.onInstall} />}

      {demo && (
        <section class="card row warn" aria-label="Mode démo">
          <div>
            <b>Aucune IA n’est branchée</b>
            <span class="muted small">{props.noDemo ? 'Il en faut une pour écrire tes leçons dans cette langue.' : 'Mode démo : trois leçons d’exemple.'}</span>
          </div>
          <button type="button" class="btn small" onClick={props.onKeyHelp}>
            Brancher une IA
          </button>
        </section>
      )}

      {error && (
        <p class="banner error" role="alert">
          {error}
        </p>
      )}

      <StreakCard streak={props.streak} weeks={props.weeks.slice(-1)} today={day} />

      {record?.status === 'in_progress' && (
        <section class="card hero" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon du jour · {record.lesson.level}</span>
          <h2>{record.lesson.title}</h2>
          {record.lesson.theme && <p class="muted">{record.lesson.theme}</p>}
          {(record.lesson.teacherNote || record.lesson.objectives.length > 0) && (
            <details class="teacher-note">
              <summary>{record.lesson.teacherNote ? 'Le mot du professeur' : 'Objectifs'}</summary>
              {record.lesson.teacherNote && <Markdown text={record.lesson.teacherNote} />}
              {record.lesson.objectives.length > 0 && (
                <ul class="objectives">
                  {record.lesson.objectives.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
              )}
            </details>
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

      {another && !generating && (
        <section class="card done" aria-label="Leçon du jour">
          <span class="eyebrow">Leçon terminée</span>
          <h2>{record.lesson.title}</h2>
          <p>
            {score(record).correct} bonnes réponses sur {score(record).total}.
          </p>
          <button type="button" class="btn green" onClick={onRecap}>
            Voir le bilan
          </button>
          <button type="button" class="btn ghost" onClick={onGenerate}>
            <Icon name="spark" />
            {error ? 'Réessayer' : 'Nouvelle leçon'}
          </button>
        </section>
      )}

      {(!record || (another && generating)) && (
        <section class="card hero" aria-label={another ? 'Nouvelle leçon' : 'Leçon du jour'}>
          <h2>{generating ? 'Ta leçon se prépare…' : 'Prêt pour ta leçon de suédois ?'}</h2>
          {generating && (
            <p class="muted">
              {props.phase === 'reflecting' ? 'Le professeur relit ton parcours. Cela peut prendre une minute ou deux.' : 'Le professeur écrit les exercices.'}
            </p>
          )}
          {generating && <GenerationProgress phase={props.phase} demo={demo} written={props.written} />}
          <button type="button" class="btn" disabled={generating} onClick={onGenerate}>
            {generating ? <span class="spinner" aria-hidden="true" /> : <Icon name="spark" />}
            {generating ? 'Génération…' : error ? 'Réessayer' : 'Générer la leçon'}
          </button>
        </section>
      )}

      {!props.reward && props.streak.doneToday && props.streak.current >= REWARD_FROM_STREAK && (
        <section class="card row" aria-label="Récompense du jour">
          <div>
            <b>Ta récompense t’attend</b>
          </div>
          <button type="button" class="btn small" onClick={props.onClaim}>
            <Icon name="gift" size={18} />
            Ouvrir
          </button>
        </section>
      )}

      {test && (
        <section class="card slim" aria-label="Test de niveau">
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
            <button type="button" class="link" onClick={onDismissTest}>
              Plus tard
            </button>
          )}
        </section>
      )}

      {(props.review.cards.length > 0 || props.review.doneToday > 0) && <ReviewRow review={props.review} size={props.reviewSize} onReview={props.onReview} />}
    </div>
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
              ? 'Téléchargé. Confirme l’installation dans la fenêtre d’Android, puis rouvre l’app.'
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
      {(!install || failed || step?.state === 'confirm') && (
        <a class={install ? 'link' : 'btn small'} href={update.url} target="_blank" rel="noopener">
          {install ? 'Télécharger à la main' : 'Mettre à jour'}
        </a>
      )}
    </p>
  );
}

/** What the next review holds, said before it starts. */
function ReviewRow({ review, size, onReview }: { review: Session; size: number; onReview: () => void }) {
  const total = review.cards.length;
  const old = total - review.fresh;
  const done = review.doneToday >= size || total === 0;
  const parts = [review.fresh > 0 ? `${review.fresh} ${review.fresh > 1 ? 'nouveaux' : 'nouveau'}` : '', old > 0 ? `${old} à consolider` : ''].filter(Boolean);
  return (
    <section class="card row" aria-label="Révision du vocabulaire">
      <div>
        <b>{done ? 'Révision du jour faite' : `Révision · ${total} ${total > 1 ? 'mots' : 'mot'}`}</b>
        <span class="muted small" data-testid="review-plan">
          {total === 0
            ? `${review.doneToday} ${review.doneToday > 1 ? 'mots revus' : 'mot revu'} aujourd’hui. Rien d’autre à revoir.`
            : done
              ? `${review.doneToday} mots revus aujourd’hui. Encore une séance de ${total} ?`
              : `${parts.join(', ')}${review.waiting > 0 ? ` · ${review.waiting} ${review.waiting > 1 ? 'nouveaux mots' : 'nouveau mot'} en attente` : ''}`}
        </span>
      </div>
      {total > 0 && (
        <button type="button" class={`btn small ${done ? 'ghost' : ''}`} onClick={onReview}>
          {done ? 'Encore' : 'Réviser'}
        </button>
      )}
    </section>
  );
}
