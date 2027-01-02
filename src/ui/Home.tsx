import { ofLearned, learned, t, locale } from '../i18n';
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
import { shouldInstall } from '../logic/ios';
import type { IosInstall } from './IosInstall';
import { LanguageBubble } from './LanguagePicker';
import { logoUrl } from '../lang/theme';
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
      <div class="bar" role="progressbar" aria-label={t('Avancement de la génération')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </div>
      <b data-testid="generation-percent">{t('{n} %', { n: percent })}</b>
    </div>
  );
}

export function Home(props: Props) {
  const { update, day, record, demo, generating, error, onGenerate, onOpen, onRecap, test, onTest, onDismissTest } = props;
  const [dropping, setDropping] = useState(false);
  // On an iPhone, in a browser tab: the guide to put the app on the Home Screen, fetched only there.
  const [Install, setInstall] = useState<typeof IosInstall | undefined>();
  useEffect(() => {
    if (shouldInstall()) void import('./IosInstall').then((m) => setInstall(() => m.IosInstall));
  }, []);
  useBack(dropping, () => setDropping(false));
  const another = record?.status === 'completed';
  return (
    <div class="screen">
      <header class="brand">
        <img src={logoUrl(props.learning)} alt="" />
        <div>
          <h1>AutoBabbel</h1>
          <p class="muted small">{formatDay(day)}</p>
        </div>
        <LanguageBubble lang={props.learning} onOpen={props.onPickLanguage} />
      </header>

      {update && <UpdateNotice update={update} install={props.onInstall} />}

      {demo && (
        <section class="card row warn" aria-label={t('Mode démo')}>
          <div>
            <b>{t('Aucune IA n’est branchée')}</b>
            <span class="muted small">{props.noDemo ? t('Il en faut une pour écrire tes leçons dans cette langue.') : t('Mode démo : trois leçons d’exemple.')}</span>
          </div>
          <button type="button" class="btn small" onClick={props.onKeyHelp}>
            {t('Brancher une IA')}
          </button>
        </section>
      )}

      {Install && <Install />}

      {error && (
        <p class="banner error" role="alert">
          {error}
        </p>
      )}

      <StreakCard streak={props.streak} weeks={props.weeks.slice(-1)} today={day} />

      {record?.status === 'in_progress' && (
        <section class="card hero" aria-label={t('Leçon du jour')}>
          <span class="eyebrow">{t('Leçon du jour · {niveau}', { niveau: record.lesson.level })}</span>
          <h2>{record.lesson.title}</h2>
          {record.lesson.theme && <p class="muted">{record.lesson.theme}</p>}
          {(record.lesson.teacherNote || record.lesson.objectives.length > 0) && (
            <details class="teacher-note">
              <summary>{record.lesson.teacherNote ? t('Le mot du professeur') : t('Objectifs')}</summary>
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
            {progress(record) > 0 || record.position > 0 ? t('Continuer') : t('Commencer')}
            <Icon name="arrow" />
          </button>
          {dropping ? (
            <div class="confirm">
              <p class="small">{t('Abandonner cette leçon ? Tes réponses seront effacées.')}</p>
              <button
                type="button"
                class="btn ghost"
                onClick={() => {
                  setDropping(false);
                  props.onDrop();
                }}
              >
                {t('Oui, abandonner')}
              </button>
              <button type="button" class="link" onClick={() => setDropping(false)}>
                {t('Annuler')}
              </button>
            </div>
          ) : (
            <button type="button" class="link" onClick={() => setDropping(true)}>
              {t('Abandonner cette leçon')}
            </button>
          )}
        </section>
      )}

      {another && !generating && (
        <section class="card done" aria-label={t('Leçon du jour')}>
          <span class="eyebrow">{t('Leçon terminée')}</span>
          <h2>{record.lesson.title}</h2>
          <p>
            {t('{n} points sur {total}.', { n: score(record).points.toLocaleString(locale()), total: score(record).total })}
          </p>
          <button type="button" class="btn green" onClick={onRecap}>
            {t('Voir le bilan')}
          </button>
          <button type="button" class="btn ghost" onClick={onGenerate}>
            <Icon name="spark" />
            {error ? t('Réessayer') : t('Nouvelle leçon')}
          </button>
        </section>
      )}

      {(!record || (another && generating)) && (
        <section class="card hero" aria-label={another ? t('Nouvelle leçon') : t('Leçon du jour')}>
          <h2>{generating ? t('Ta leçon se prépare…') : t('Prêt pour ta leçon {deLangue} ?', { deLangue: ofLearned() })}</h2>
          {generating && (
            <p class="muted">
              {props.phase === 'reflecting' ? t('Le professeur relit ton parcours. Cela peut prendre une minute ou deux.') : t('Le professeur écrit les exercices.')}
            </p>
          )}
          {generating && <GenerationProgress phase={props.phase} demo={demo} written={props.written} />}
          <button type="button" class="btn" disabled={generating} onClick={onGenerate}>
            {generating ? <span class="spinner" aria-hidden="true" /> : <Icon name="spark" />}
            {generating ? t('Génération…') : error ? t('Réessayer') : t('Générer la leçon')}
          </button>
        </section>
      )}

      {!props.reward && props.streak.doneToday && props.streak.current >= REWARD_FROM_STREAK && (
        <section class="card row" aria-label={t('Récompense du jour')}>
          <div>
            <b>{t('Ta récompense t’attend')}</b>
          </div>
          <button type="button" class="btn small" onClick={props.onClaim}>
            <Icon name="gift" size={18} />
            {t('Ouvrir')}
          </button>
        </section>
      )}

      {test && (
        <section class="card slim" aria-label={t('Test de niveau')}>
          <h2>
            {test === 'resume'
              ? t('Ton test est en cours')
              : test === 'retest'
                ? props.retest?.direction === 'up'
                  ? t('Prêt pour le niveau suivant ?')
                  : t('Et si on ajustait ton niveau ?')
                : t('Quel est ton niveau ?')}
          </h2>
          <p class="muted" data-testid="test-card-text">
            {test === 'resume'
              ? t('Tes réponses sont enregistrées : reprends où tu t’étais arrêté.')
              : test === 'retest' && props.retest
                ? props.retest.direction === 'up'
                  ? t('{pourcent} % de bonnes réponses sur tes {n} dernières leçons : elles sont peut-être devenues trop faciles. Refais le test pour vérifier ton niveau.', { pourcent: props.retest.percent, n: props.retest.lessons })
                  : t('{pourcent} % de bonnes réponses sur tes {n} dernières leçons : elles sont peut-être trop difficiles. Refais le test pour retrouver le bon niveau.', { pourcent: props.retest.percent, n: props.retest.lessons })
                : t('Une dizaine de minutes pour situer ton {langue} de A1 à C2 et adapter les leçons.', { langue: learned() })}
          </p>
          <button type="button" class="btn" onClick={onTest}>
            {test === 'resume' ? t('Reprendre le test') : test === 'retest' ? t('Refaire le test') : t('Passer le test')}
          </button>
          {(test === 'invite' || test === 'retest') && (
            <button type="button" class="link" onClick={onDismissTest}>
              {t('Plus tard')}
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
          ? t('Téléchargement de la version {version}… {pourcent} %', { version: update.name, pourcent: step.percent })
          : step?.state === 'installing'
            ? t('Installation… L’app va se fermer : rouvre-la ensuite.')
            : step?.state === 'confirm'
              ? t('Téléchargé. Confirme l’installation dans la fenêtre d’Android, puis rouvre l’app.')
              : failed
                ? step.message === 'cancelled'
                  ? t('Mise à jour annulée.')
                  : step.message
                    ? t('La mise à jour n’a pas pu se faire ({raison}).', { raison: step.message })
                    : t('La mise à jour n’a pas pu se faire.')
                : t('Nouvelle version {version} disponible.', { version: update.name })}
      </span>
      {install && !busy && (
        <button type="button" class="btn small" onClick={start}>
          {failed || step?.state === 'confirm' ? t('Réessayer') : t('Mettre à jour')}
        </button>
      )}
      {(!install || failed || step?.state === 'confirm') && (
        <a class={install ? 'link' : 'btn small'} href={update.url} target="_blank" rel="noopener">
          {install ? t('Télécharger à la main') : t('Mettre à jour')}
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
  const parts = [
    review.fresh > 1 ? t('{n} nouveaux', { n: review.fresh }) : review.fresh > 0 ? t('{n} nouveau', { n: review.fresh }) : '',
    old > 0 ? t('{n} à consolider', { n: old }) : '',
  ].filter(Boolean);
  const waiting = review.waiting > 1 ? t('{n} nouveaux mots en attente', { n: review.waiting }) : t('{n} nouveau mot en attente', { n: review.waiting });
  return (
    <section class="card row" aria-label={t('Révision du vocabulaire')}>
      <div>
        <b>{done ? t('Révision du jour faite') : total > 1 ? t('Révision · {n} mots', { n: total }) : t('Révision · {n} mot', { n: total })}</b>
        <span class="muted small" data-testid="review-plan">
          {total === 0
            ? review.doneToday > 1
              ? t('{n} mots revus aujourd’hui. Rien d’autre à revoir.', { n: review.doneToday })
              : t('{n} mot revu aujourd’hui. Rien d’autre à revoir.', { n: review.doneToday })
            : done
              ? t('{n} mots revus aujourd’hui. Encore une séance de {total} ?', { n: review.doneToday, total })
              : `${parts.join(', ')}${review.waiting > 0 ? ` · ${waiting}` : ''}`}
        </span>
      </div>
      {total > 0 && (
        <button type="button" class={`btn small ${done ? 'ghost' : ''}`} onClick={onReview}>
          {done ? t('Encore') : t('Réviser')}
        </button>
      )}
    </section>
  );
}
