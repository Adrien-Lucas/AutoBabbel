import { IosInstall } from './IosInstall';
import { useState } from 'preact/hooks';
import { CEFR_LEVELS, DEFAULT_SETTINGS, LESSON_MINUTES, type Cefr, type LessonLength, type Settings } from '../domain/types';
import { langName, loadTexts, locale, OWN_NAME, t } from '../i18n';
import { firstOther, LANGS, learnable, setLangs, type Lang } from '../lang/langs';
import { applyTheme, logoUrl } from '../lang/theme';
import { useBack } from '../logic/back';
import { BackupError, parseBackup, type Backup } from '../storage/backup';
import { FLAGS } from './LanguagePicker';
import './onboarding.css';

/** The language of the phone, when the app speaks it. */
export function guessLang(tags: readonly string[]): Lang {
  for (const tag of tags) {
    const code = tag.slice(0, 2).toLowerCase();
    if ((LANGS as readonly string[]).includes(code)) return code as Lang;
  }
  return 'en';
}

export interface Answers {
  settings: Settings;
  /** True when the learner chose to take the placement test right away. */
  test: boolean;
}

interface Props {
  /** True inside the Android app, which can ring by itself. */
  canRemind: boolean;
  onDone: (answers: Answers) => void;
  /** Restores a backup file instead of answering: the questions are skipped. */
  onRestore: (backup: Backup) => Promise<void>;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STEPS = ['language', 'learning', 'length', 'days', 'level'] as const;

/** First launch: a few questions that set the app up, then the offer of a placement test. */
export function Onboarding({ canRemind, onDone, onRestore }: Props) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Settings>(() => {
    const appLang = guessLang(typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]));
    return { ...DEFAULT_SETTINGS, appLang, learning: appLang === 'sv' ? firstOther(appLang) : 'sv' };
  });
  const [ready, setReady] = useState(false);
  const [fileError, setFileError] = useState<string | undefined>();
  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(undefined);
    try {
      await onRestore(parseBackup(await file.text()));
    } catch (e) {
      setFileError(e instanceof BackupError ? e.message : t('Ce fichier est illisible.'));
    }
  };
  const set = (patch: Partial<Settings>) => setDraft((d) => ({ ...d, ...patch }));
  /** The texts and colours follow the answers as they are given. */
  const speak = async (appLang: Lang, learning: Lang) => {
    await loadTexts(appLang).catch(() => undefined);
    setLangs({ native: appLang, target: learning });
    document.documentElement.lang = appLang;
    applyTheme(learning);
  };
  if (!ready) {
    void speak(draft.appLang, draft.learning).then(() => setReady(true));
    return <div class="shell" aria-busy="true" />;
  }
  const pickApp = async (appLang: Lang) => {
    const learning = draft.learning === appLang ? firstOther(appLang) : draft.learning;
    await speak(appLang, learning);
    set({ appLang, learning });
  };
  const pickLearning = async (learning: Lang) => {
    await speak(draft.appLang, learning);
    set({ learning });
  };
  const toggleDay = (d: number) => {
    const next = draft.breakDays.includes(d) ? draft.breakDays.filter((x) => x !== d) : [...draft.breakDays, d];
    // At least one day of the week stays a lesson day.
    if (next.length < 7) set({ breakDays: next });
  };
  const lengths: [LessonLength, string][] = [
    ['short', t('Courte')],
    ['normal', t('Normale')],
    ['long', t('Longue')],
  ];
  const levels: [Cefr, string][] = [
    ['A1', t('Je débute')],
    ['A2', t('J’ai quelques bases')],
    ['B1', t('Je me débrouille')],
    ['B2', t('Je suis à l’aise')],
  ];
  const name = STEPS[step]!;
  const last = step === STEPS.length - 1;
  // Monday first, as on the home screen.
  const days = [1, 2, 3, 4, 5, 6, 0];

  return (
    <OnboardingShell step={step} onBack={step > 0 ? () => setStep(step - 1) : undefined}>
      {name === 'language' && (
        <>
          <IosInstall />
          <img class="onb-logo" src={logoUrl('all')} alt="" />
          <h1>{t('Bienvenue dans AutoBabbel')}</h1>
          <p class="muted">{t('Quelques questions pour préparer tes leçons. Tout se change ensuite dans les réglages.')}</p>
          <h2>{t('Dans quelle langue veux-tu l’application ?')}</h2>
          <div class="onb-list" role="group" aria-label={t('Langue de l’application')}>
            {LANGS.map((lang) => (
              <button key={lang} type="button" class="onb-row" aria-pressed={draft.appLang === lang} onClick={() => void pickApp(lang)}>
                <span class="flag" aria-hidden="true">{FLAGS[lang]}</span>
                <b>{OWN_NAME[lang]}</b>
              </button>
            ))}
          </div>
          <p class="small muted">{t('Les explications du professeur seront aussi dans cette langue.')}</p>
        </>
      )}

      {name === 'learning' && (
        <>
          <h1>{t('Quelle langue veux-tu apprendre ?')}</h1>
          <div class="onb-list" role="group" aria-label={t('Langue apprise')}>
            {learnable(draft.appLang).map((lang) => (
              <button key={lang} type="button" class="onb-row" aria-pressed={draft.learning === lang} onClick={() => void pickLearning(lang)}>
                <span class="flag" aria-hidden="true">{FLAGS[lang]}</span>
                <b>{capital(langName(lang))}</b>
              </button>
            ))}
          </div>
          <p class="small muted">{t('Tu pourras en ajouter une autre plus tard, depuis l’écran d’accueil. Chaque langue garde ses leçons et sa série.')}</p>
        </>
      )}

      {name === 'length' && (
        <>
          <h1>{t('Combien de temps par leçon ?')}</h1>
          <div class="onb-list" role="group" aria-label={t('Durée des leçons')}>
            {lengths.map(([value, label]) => (
              <button key={value} type="button" class="onb-row" aria-pressed={draft.lessonLength === value} onClick={() => set({ lessonLength: value })}>
                <b>{label}</b>
                <span class="muted small">{t('environ {n} minutes', { n: LESSON_MINUTES[value] })}</span>
              </button>
            ))}
          </div>
          <label class="field">
            <span>{t('Tes centres d’intérêt (facultatif)')}</span>
            <input type="text" value={draft.interests} placeholder={t('Cuisine, randonnée, cinéma…')} onInput={(e) => set({ interests: e.currentTarget.value })} />
            <span class="hint">{t('Les leçons y puiseront leurs thèmes.')}</span>
          </label>
        </>
      )}

      {name === 'days' && (
        <>
          <h1>{t('Quels jours fais-tu une pause ?')}</h1>
          <p class="muted">{t('Une leçon par jour entretient ta série. Les jours de pause ne la cassent pas.')}</p>
          <div class="onb-days" role="group" aria-label={t('Jours de pause')}>
            {days.map((d) => (
              <button key={d} type="button" aria-pressed={draft.breakDays.includes(d)} onClick={() => toggleDay(d)}>
                {new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'short' })}
              </button>
            ))}
          </div>
          <p class="small muted" data-testid="onb-days-note">
            {draft.breakDays.length === 0
              ? t('Aucune pause : une leçon tous les jours.')
              : draft.breakDays.length === 1
                ? t('1 jour de pause par semaine.')
                : t('{n} jours de pause par semaine.', { n: draft.breakDays.length })}
          </p>
          {canRemind && (
            <>
              <label class="check">
                <input type="checkbox" checked={draft.reminder.enabled} onChange={(e) => set({ reminder: { ...draft.reminder, enabled: e.currentTarget.checked } })} />
                <span>{t('Me rappeler ma leçon chaque jour')}</span>
              </label>
              {draft.reminder.enabled && (
                <label class="field">
                  <span>{t('Heure du rappel')}</span>
                  <select value={draft.reminder.hour} onChange={(e) => set({ reminder: { ...draft.reminder, hour: Number(e.currentTarget.value) } })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
                    ))}
                  </select>
                  <span class="hint">{t('La leçon du jour est préparée à cette heure-là.')}</span>
                </label>
              )}
            </>
          )}
        </>
      )}

      {name === 'level' && (
        <>
          <h1>{t('Où en es-tu en {langue} ?', { langue: langName(draft.learning) })}</h1>
          <button type="button" class="btn" onClick={() => onDone({ settings: draft, test: true })}>
            {t('Passer le test de niveau')}
          </button>
          <p class="small muted">{t('Une dizaine de minutes, pour un niveau de A1 à C2. Tu pourras aussi le passer plus tard.')}</p>
          <h2>{t('Ou choisis toi-même')}</h2>
          <div class="onb-list" role="group" aria-label={t('Mon niveau')}>
            {levels.map(([value, label]) => (
              <button key={value} type="button" class="onb-row" aria-pressed={draft.level === value} onClick={() => set({ level: value })}>
                <b>{label}</b>
                <span class="muted small">{value}</span>
              </button>
            ))}
          </div>
          <label class="field">
            <span class="small muted">{t('Autre niveau')}</span>
            <select value={draft.level} onChange={(e) => set({ level: e.currentTarget.value as Cefr })}>
              {CEFR_LEVELS.map((level) => (
                <option key={level} value={level}>{level}</option>
              ))}
            </select>
          </label>
        </>
      )}

      <div class="onb-foot">
        {last ? (
          <button type="button" class="btn ghost" onClick={() => onDone({ settings: draft, test: false })}>
            {t('Commencer au niveau {niveau}', { niveau: draft.level })}
          </button>
        ) : (
          <button type="button" class="btn" onClick={() => setStep(step + 1)}>
            {t('Continuer')}
          </button>
        )}
        {step === 0 && (
          <>
            <label class="btn ghost file">
              {t('Importer une sauvegarde')}
              <input
                type="file"
                accept="application/json,.json"
                aria-label={t('Fichier de sauvegarde')}
                onChange={(e) => {
                  const input = e.currentTarget;
                  void pickFile(input.files?.[0]);
                  input.value = '';
                }}
              />
            </label>
            <p class="small muted">{t('Tu as déjà utilisé AutoBabbel ? Ton fichier de sauvegarde remet tes leçons, ta série et tes réglages, sans passer par les questions.')}</p>
            {fileError && (
              <p class="banner error" role="alert">
                {fileError}
              </p>
            )}
          </>
        )}
      </div>
    </OnboardingShell>
  );
}

function OnboardingShell({ step, onBack, children }: { step: number; onBack?: () => void; children: preact.ComponentChildren }) {
  useBack(onBack !== undefined, () => onBack?.());
  return (
    <div class="shell">
      <div class="screen onb" data-testid="onboarding">
        <div class="onb-top">
          {onBack ? (
            <button type="button" class="link" onClick={onBack}>
              {t('Retour')}
            </button>
          ) : (
            <span />
          )}
          <div class="onb-dots" role="progressbar" aria-label={t('Étape {n} sur {total}', { n: step + 1, total: STEPS.length })} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
            {STEPS.map((s, i) => (
              <i key={s} class={i <= step ? 'on' : ''} />
            ))}
          </div>
          <span />
        </div>
        {children}
      </div>
    </div>
  );
}
