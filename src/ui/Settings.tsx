import './settings.css';
import { learned, OWN_NAME, t } from '../i18n';
import { LANGS } from '../lang/langs';
import { SESSION_SIZES } from '../domain/review';
import { AI_SERVICES, serviceOf, switchService, type AiService } from '../domain/types';
import type { SyncStatus } from '../logic/sync';
import { newsCredit } from '../domain/news';
import { audioCredit } from '../domain/credits';
import { playsOpus } from '../logic/ios';
import { shareFile } from '../logic/ios-share';
import { formatDay } from '../domain/day';
import type { Profile } from '../domain/placement';
import { useEffect, useState } from 'preact/hooks';
import { cleanBreaks } from '../domain/streak';
import { backupContents, BackupError, parseBackup, type Backup } from '../storage/backup';
import { CEFR_LEVELS, type Cefr, type LessonLength, type Settings } from '../domain/types';

const lengths = (): [LessonLength, string][] => [
  ['short', t('Courte')],
  ['normal', t('Normale')],
  ['long', t('Longue')],
];

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onReset: () => void;
  /** Text describing today's lesson and this device, for troubleshooting. Never contains the API key. */
  diagnostic: () => Promise<string>;
  profile: Profile;
  testInProgress: boolean;
  onTest: () => void;
  /** Today as `YYYY-MM-DD`. */
  today: string;
  onExport: () => Promise<Backup>;
  /** Inside the Android app: hands the backup file to another app, since a page cannot download there. */
  onShare?: (name: string, text: string) => Promise<void>;
  /** Replaces the data of this device. */
  onImport: (backup: Backup) => Promise<void>;
  reminder: ReminderControls;
  /** The lesson prepared ahead on GitHub. Absent inside the Android app, which prepares it itself. */
  prepared?: PreparedControls;
  /** Opens the guide to choose an AI service and get a key. */
  onKeyHelp?: () => void;
  /** Inside the Android app: its version, and a newer one when there is. */
  version?: string;
  update?: { name: string; url: string };
}

export interface PreparedControls {
  /** False when the app is not served from a GitHub Pages address. */
  available: boolean;
  status?: SyncStatus;
  /** Sends the learner's file and a full backup now, and reports the result. */
  send: () => Promise<SyncStatus>;
  /** Day of the last backup stored on GitHub. */
  lastBackup?: string;
  /** The backup stored on GitHub. Rejects with a message for the learner. */
  restore: () => Promise<Backup>;
}

export interface ReminderControls {
  /** Inside the Android app the phone itself rings: nothing to copy anywhere. */
  native?: boolean;
  /** Opens the permissions guide of the Android app. */
  setup?: () => void;
  /** Inside the Android app: prepares the lesson now, as at the reminder hour. */
  prepareNow?: () => Promise<void>;
  supported: boolean;
  /** The subscription the sender knows no longer works on this device. */
  stale: boolean;
  /** Asks for permission and subscribes. Rejects with a message in French. */
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  /** The text to paste into the repository secret. */
  config: () => Promise<string>;
  test: () => Promise<void>;
  /** The last pushes received on this device, newest first. */
  log?: () => Promise<{ at: string; outcome: string; test?: boolean }[]>;
}

const outcomes = (): Record<string, string> => ({
  shown: t('affiché'),
  done: t('non affiché, la leçon du jour était déjà faite'),
  break: t('non affiché, jour de pause'),
  off: t('non affiché, rappel désactivé'),
  refused: t('reçu, mais le téléphone a refusé de l’afficher'),
});

/** « Dernier rappel reçu : 23/12 à 07:24, affiché. » */
export function lastPushLine(log: { at: string; outcome: string; test?: boolean }[]): string {
  const last = log.find((entry) => !entry.test);
  if (!last) return t('Aucun rappel reçu sur ce téléphone pour l’instant.');
  const at = new Date(last.at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return t('Dernier rappel reçu : {date} à {heure}, {issue}.', {
    date: `${pad(at.getDate())}/${pad(at.getMonth() + 1)}`,
    heure: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
    issue: outcomes()[last.outcome] ?? last.outcome,
  });
}

function ReminderSection({ settings, onChange, reminder }: { settings: Settings; onChange: (s: Settings) => void; reminder: ReminderControls }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | undefined>();
  const [shown, setShown] = useState<string | undefined>();
  const on = settings.reminder.enabled;
  const [received, setReceived] = useState<string>();
  useEffect(() => {
    void reminder.log?.().then((log) => setReceived(lastPushLine(log)));
  }, []);

  const run = async (action: () => Promise<void>, done?: string) => {
    setBusy(true);
    setNote(undefined);
    try {
      await action();
      if (done) setNote({ text: done });
    } catch (e) {
      setNote({ text: e instanceof Error && e.name === 'ReminderError' ? e.message : t('Cela n’a pas fonctionné. Réessaie.'), error: true });
    } finally {
      setBusy(false);
    }
  };
  const copy = () =>
    run(async () => {
      const text = await reminder.config();
      try {
        await navigator.clipboard.writeText(text);
        setShown(undefined);
        setNote({ text: t('Configuration copiée. Colle-la dans le secret REMINDER_CONFIG du dépôt GitHub.') });
      } catch {
        setShown(text);
        setNote({ text: t('Copie impossible : sélectionne le texte ci-dessous et copie-le.') });
      }
    });

  return (
    <div class="field">
      <span id="reminder-label">{t('Rappel quotidien')}</span>
      {!reminder.supported ? (
        <span class="hint">{t('Ce navigateur ne sait pas recevoir de notifications pour cette app.')}</span>
      ) : !on ? (
        <>
          <span class="hint">
            {t('Une notification à l’heure de ton choix si la leçon du jour n’est pas faite. Pas de rappel les jours de pause.')}
          </span>
          <button
            type="button"
            class="btn ghost"
            disabled={busy}
            onClick={() => void run(async () => {
              await reminder.enable();
              onChange({ ...settings, reminder: { ...settings.reminder, enabled: true } });
            })}
          >
            {t('Activer le rappel')}
          </button>
        </>
      ) : (
        <>
          {reminder.stale && (
            <p class="banner error" role="alert">
              {t('Ce téléphone ne reçoit plus les rappels. Désactive puis réactive le rappel, et recopie la configuration.')}
            </p>
          )}
          <label class="inline">
            <span>{t('Heure du rappel')}</span>
            <select
              aria-label={t('Heure du rappel')}
              value={settings.reminder.hour}
              onChange={(e) => onChange({ ...settings, reminder: { ...settings.reminder, hour: Number(e.currentTarget.value) } })}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{t('{h} h', { h })}</option>
              ))}
            </select>
          </label>
          {reminder.native ? (
            <>
              <span class="hint">
                {t('À cette heure, le téléphone écrit la leçon du jour, app fermée, puis te prévient qu’elle est prête. Sans connexion, il te rappelle seulement la leçon. Rien si elle est déjà faite, ni les jours de pause.')}
              </span>
              <button type="button" class="btn ghost" onClick={reminder.setup}>
                {t('Vérifier les autorisations')}
              </button>
              {reminder.prepareNow && (
                <button
                  type="button"
                  class="btn ghost"
                  disabled={busy}
                  onClick={() => void run(reminder.prepareNow!, t('Préparation lancée : tu peux quitter l’app, une notification arrive quand la leçon est prête.'))}
                >
                  {t('Essayer la préparation maintenant')}
                </button>
              )}
            </>
          ) : (
            <>
              <ol class="steps">
                <li>{t('Copie la configuration ci-dessous.')}</li>
                <li>
                  {t('Dans le dépôt GitHub de l’app : Settings, Secrets and variables, Actions, New repository secret. Nom :')}{' '}
                  <code>REMINDER_CONFIG</code>
                  {t(', valeur : le texte copié.')}
                </li>
                <li>{t('À refaire après avoir changé l’heure ou les jours de pause, ou réactivé le rappel.')}</li>
              </ol>
              <button type="button" class="btn ghost" disabled={busy} onClick={() => void copy()}>
                {t('Copier la configuration')}
              </button>
              {shown && <textarea class="diagnostic" readOnly aria-label={t('Configuration du rappel')} value={shown} onFocus={(e) => e.currentTarget.select()} />}
            </>
          )}
          <button type="button" class="btn ghost" disabled={busy} onClick={() => void run(reminder.test, reminder.native ? t('Le rappel d’essai arrive dans cinq secondes.') : t('Notification envoyée : regarde en haut de l’écran.'))}>
            {t('Tester l’affichage')}
          </button>
          {received !== undefined && !reminder.native && <span class="hint">{received}</span>}
          <button
            type="button"
            class="link"
            disabled={busy}
            onClick={() => void run(async () => {
              await reminder.disable();
              setShown(undefined);
              onChange({ ...settings, reminder: { ...settings.reminder, enabled: false } });
            })}
          >
            {t('Désactiver le rappel')}
          </button>
          <span class="hint">
            {t('La configuration contient une clé secrète propre à ce téléphone : ne la colle nulle part ailleurs. Le rappel part dans l’heure choisie, parfois avec du retard.')}
          </span>
        </>
      )}
      {note && (
        <p class={`banner ${note.error ? 'error' : ''}`} role={note.error ? 'alert' : 'status'}>
          {note.text}
        </p>
      )}
    </div>
  );
}

const LAST_BACKUP = 'autobabbel:last-backup';
function readLastBackup(): string {
  try {
    return localStorage.getItem(LAST_BACKUP) ?? '';
  } catch {
    return '';
  }
}
function rememberBackup(day: string) {
  try {
    localStorage.setItem(LAST_BACKUP, day);
  } catch {
    // Only a reminder.
  }
}
const SERVICE_LABELS: Record<AiService, string> = { claude: 'Claude', openai: 'ChatGPT', deepseek: 'DeepSeek' };
const lessonCount = (n: number) => (n > 1 ? t('{n} leçons', { n }) : t('{n} leçon', { n }));
const rewardCount = (n: number) => (n > 1 ? t('{n} récompenses', { n }) : t('{n} récompense', { n }));

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What the lesson-content slider means at each of its eleven positions. */
export function noveltyLabel(value: number): string {
  if (value <= 0) return t('Consolidation pure : uniquement ce que tu as déjà vu et tes erreurs.');
  if (value >= 10) return t('Nouveauté totale : que des thèmes et des notions jamais vus.');
  if (value === 5) return t('Équilibré : moitié nouveautés, moitié consolidation.');
  return value < 5
    ? t('Surtout de la consolidation : environ {n} % de nouveautés.', { n: value * 10 })
    : t('Surtout des nouveautés : environ {n} % de nouveautés.', { n: value * 10 });
}

/** The days of the week from Monday: number, initial, full name. The initial is the first letter of the name. */
const week = (): [number, string, string][] =>
  (
    [
      [1, t('Lundi')],
      [2, t('Mardi')],
      [3, t('Mercredi')],
      [4, t('Jeudi')],
      [5, t('Vendredi')],
      [6, t('Samedi')],
      [0, t('Dimanche')],
    ] as [number, string][]
  ).map(([d, full]) => [d, full.charAt(0).toUpperCase(), full]);

export function SettingsScreen({ settings, onChange, onReset, diagnostic, profile, testInProgress, onTest, today, onExport, onShare, onImport, reminder, prepared, version, update, onKeyHelp }: Props) {
  const [pending, setPending] = useState<Backup | undefined>();
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<SyncStatus | undefined>();
  const [backupNote, setBackupNote] = useState<{ text: string; error?: boolean } | undefined>();
  const [lastBackup, setLastBackup] = useState(() => readLastBackup());

  const exportData = async () => {
    try {
      const backup = await onExport();
      if (onShare) await onShare(`autobabbel-${today}.json`, JSON.stringify(backup));
      else {
        // On an iPhone the file goes through the share sheet: an app on the Home Screen cannot download.
        const shared = await shareFile(`autobabbel-${today}.json`, JSON.stringify(backup), 'application/json');
        if (shared === 'cancelled') return;
        if (!shared) download(`autobabbel-${today}.json`, JSON.stringify(backup));
      }
      rememberBackup(today);
      setLastBackup(today);
      const { lessons, rewards } = backupContents(backup);
      setBackupNote({ text: t('Sauvegarde téléchargée : {lecons}, {recompenses}. Garde ce fichier en lieu sûr.', { lecons: lessonCount(lessons), recompenses: rewardCount(rewards) }) });
    } catch {
      setBackupNote({ text: t('La sauvegarde a échoué.'), error: true });
    }
  };
  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setBackupNote(undefined);
    try {
      setPending(parseBackup(await file.text()));
    } catch (e) {
      setBackupNote({ text: e instanceof BackupError ? e.message : t('Ce fichier est illisible.'), error: true });
    }
  };
  const confirmImport = async () => {
    if (!pending) return;
    try {
      await onImport(pending);
      setBackupNote({ text: t('Sauvegarde restaurée.') });
    } catch {
      setBackupNote({ text: t('La restauration a échoué. Tes données peuvent être incomplètes : réimporte le fichier.'), error: true });
    }
    setPending(undefined);
  };
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const breaks = cleanBreaks(settings.breaks, today);
  const toggleDay = (d: number) => {
    const next = settings.breakDays.includes(d) ? settings.breakDays.filter((x) => x !== d) : [...settings.breakDays, d];
    // At least one day of the week stays a lesson day.
    if (next.length < 7) onChange({ ...settings, breakDays: next });
  };
  const validBreak = from >= today && to >= from;
  const addBreak = () => {
    if (!validBreak) return;
    onChange({ ...settings, breaks: cleanBreaks([...breaks, { from, to }], today) });
    setFrom('');
    setTo('');
  };
  const [confirming, setConfirming] = useState(false);
  const [report, setReport] = useState<{ text: string; copied: boolean } | null>(null);
  const copyDiagnostic = async () => {
    const text = await diagnostic();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // No clipboard access: the text is shown below to be copied by hand.
    }
    setReport({ text, copied });
  };
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });

  return (
    <div class="screen">
      <h1 class="screen-title">{t('Réglages')}</h1>

      <fieldset class="field">
        <legend>{t('Langue de l’application')}</legend>
        <div class="segmented" role="group" aria-label={t('Langue de l’application')}>
          {LANGS.map((lang) => (
            <button key={lang} type="button" aria-pressed={settings.appLang === lang} onClick={() => set({ appLang: lang })}>
              {OWN_NAME[lang]}
            </button>
          ))}
        </div>
        <span class="hint">
          {t('Les écrans et les explications du professeur sont dans cette langue. La langue apprise se choisit sur l’écran d’accueil ; ce ne peut pas être la même.')}
        </span>
      </fieldset>

      <fieldset class="field">
        <legend>{t('Service IA')}</legend>
        <div class="segmented" role="group" aria-label={t('Service IA')}>
          {AI_SERVICES.map((choice) => (
            <button key={choice} type="button" aria-pressed={serviceOf(settings.provider) === choice} onClick={() => onChange(switchService(settings, choice))}>
              {SERVICE_LABELS[choice]}
            </button>
          ))}
        </div>
      </fieldset>

      <label class="field">
        <span>{t('Clé API {service}', { service: SERVICE_LABELS[serviceOf(settings.provider)] })}</span>
        <input
          type="password"
          autocomplete="off"
          placeholder={serviceOf(settings.provider) === 'claude' ? 'sk-ant-…' : 'sk-…'}
          value={settings.apiKey}
          onInput={(e) => set({ apiKey: e.currentTarget.value.trim() })}
        />
        <span class="hint">
          {t('Elle reste sur cet appareil et n’est envoyée qu’à ce service. Sans clé, l’app fonctionne en mode démo avec des leçons intégrées.')}
        </span>
        {onKeyHelp && (
          <button type="button" class="link" onClick={onKeyHelp}>
            {t('Comment obtenir une clé ?')}
          </button>
        )}
      </label>

      <label class="field">
        <span>{t('Mon niveau en {langue}', { langue: learned() })}</span>
        <select value={settings.level} onChange={(e) => set({ level: e.currentTarget.value as Cefr })}>
          {CEFR_LEVELS.map((level) => (
            <option key={level} value={level}>{level}</option>
          ))}
        </select>
        <span class="hint">{t('Choisis-le toi-même, ou laisse le test de niveau le déterminer.')}</span>
      </label>

      <button type="button" class="btn ghost" onClick={onTest}>
        {testInProgress ? t('Reprendre le test de niveau') : t('Passer le test de niveau')}
      </button>
      {profile.tests.length > 0 && (
        <section class="history" aria-label={t('Historique de niveau')}>
          {[...profile.tests].reverse().map((test) => (
            <div class="history-item" key={test.date}>
              <div class="grow">
                <b>{t('Niveau {niveau}', { niveau: test.level })}</b>
                <span class="muted small">{t('Test du {date}', { date: formatDay(test.date.slice(0, 10)) })}</span>
              </div>
              <span class="pill">{test.score.correct}/{test.score.total}</span>
            </div>
          ))}
        </section>
      )}

      <div class="field">
        <span id="length-label">{t('Durée des leçons')}</span>
        <div class="segmented" role="group" aria-labelledby="length-label">
          {lengths().map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={settings.lessonLength === value}
              onClick={() => set({ lessonLength: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div class="field">
        <span id="review-size-label">{t('Mots par séance de révision')}</span>
        <div class="segmented" role="group" aria-labelledby="review-size-label">
          {SESSION_SIZES.map((size) => (
            <button key={size} type="button" aria-pressed={settings.reviewSize === size} onClick={() => set({ reviewSize: size })}>
              {size}
            </button>
          ))}
        </div>
        <span class="hint">{t('Environ un tiers de mots nouveaux, le reste parmi les mots en cours.')}</span>
      </div>

      <div class="field">
        <span id="break-label">{t('Jours de pause')}</span>
        <div class="segmented" role="group" aria-labelledby="break-label">
          {week().map(([d, short, full]) => (
            <button key={d} type="button" aria-label={full} aria-pressed={settings.breakDays.includes(d)} onClick={() => toggleDay(d)}>
              {short}
            </button>
          ))}
        </div>
        <span class="hint">
          {t('Ces jours-là, pas de leçon attendue : ta série ne se casse pas et n’avance pas. Une leçon faite quand même est un bonus.')}
        </span>
      </div>

      <div class="field">
        <span>{t('Pauses ponctuelles')}</span>
        {breaks.map((b) => (
          <div class="history-item" key={b.from + b.to}>
            <span class="grow">
              {b.from === b.to ? t('Le {date}', { date: formatDay(b.from) }) : t('Du {debut} au {fin}', { debut: formatDay(b.from), fin: formatDay(b.to) })}
            </span>
            <button
              type="button"
              class="link"
              aria-label={t('Supprimer la pause du {date}', { date: formatDay(b.from) })}
              onClick={() => onChange({ ...settings, breaks: breaks.filter((x) => x !== b) })}
            >
              {t('Supprimer')}
            </button>
          </div>
        ))}
        <div class="dates">
          <label>
            <span class="small muted">{t('Du')}</span>
            <input type="date" aria-label={t('Début de la pause')} min={today} value={from} onInput={(e) => { setFrom(e.currentTarget.value); if (!to || to < e.currentTarget.value) setTo(e.currentTarget.value); }} />
          </label>
          <label>
            <span class="small muted">{t('Au')}</span>
            <input type="date" aria-label={t('Fin de la pause')} min={from || today} value={to} onInput={(e) => setTo(e.currentTarget.value)} />
          </label>
        </div>
        <button type="button" class="btn ghost" disabled={!validBreak} onClick={addBreak}>
          {t('Ajouter cette pause')}
        </button>
        <span class="hint">{t('Vacances, déplacement… Une pause se déclare à l’avance, à partir d’aujourd’hui.')}</span>
      </div>

      <div class="field">
        <span id="novelty-label">{t('Contenu des leçons')}</span>
        <input
          type="range"
          class="slider"
          min={0}
          max={10}
          step={1}
          aria-labelledby="novelty-label"
          aria-valuetext={noveltyLabel(settings.novelty)}
          value={settings.novelty}
          onInput={(e) => set({ novelty: Number(e.currentTarget.value) })}
        />
        <div class="slider-ends">
          <span>{t('Consolidation')}</span>
          <span>{t('Nouveauté')}</span>
        </div>
        <span class="hint" data-testid="novelty-text">{noveltyLabel(settings.novelty)}</span>
      </div>

      <label class="check">
        <input type="checkbox" checked={settings.sound} onChange={(e) => set({ sound: e.currentTarget.checked })} />
        <span>{t('Sons : une note à chaque correction et à la fin de la leçon')}</span>
      </label>

      <label class="check">
        <input type="checkbox" checked={settings.images !== false} onChange={(e) => set({ images: e.currentTarget.checked })} />
        <span>{t('Images : une photo ou un pictogramme pour les mots qui se montrent')}</span>
      </label>
      <span class="hint">{t('Les images viennent de Wikimedia et d’ARASAAC : le mot cherché leur est envoyé, rien d’autre.')}</span>

      <ReminderSection settings={settings} onChange={onChange} reminder={reminder} />

      {prepared && (
      <div class="field">
        <label for="github-token">{t('Leçon préparée le matin')}</label>
        <input
          id="github-token"
          type="password"
          autocomplete="off"
          placeholder="github_pat_…"
          value={settings.githubToken}
          onInput={(e) => set({ githubToken: e.currentTarget.value.trim() })}
        />
        <span class="hint">
          {t('Avec un jeton GitHub, ton dossier d’élève est déposé dans ton dépôt privé après chaque leçon, et la leçon du jour y est écrite à l’heure du rappel : elle t’attend à l’ouverture de l’app. Le jeton reste sur cet appareil et n’est envoyé qu’à GitHub.')}
        </span>
        {prepared && settings.githubToken && (
          <>
            <button
              type="button"
              class="btn ghost"
              disabled={syncing}
              aria-busy={syncing}
              onClick={async () => {
                setSyncing(true);
                try {
                  setSyncNote(await prepared.send());
                } finally {
                  setSyncing(false);
                }
              }}
            >
              {syncing ? t('Envoi…') : t('Envoyer mon dossier maintenant')}
            </button>
            {(syncNote ?? prepared.status) && (
              <p class={`banner ${(syncNote ?? prepared.status)!.ok ? '' : 'error'}`} role="status" data-testid="sync-status">
                {(syncNote ?? prepared.status)!.message}
              </p>
            )}
          </>
        )}
        {prepared && prepared.available && settings.githubToken && (
          <>
            <span class="hint">
              {t('Une sauvegarde complète part aussi dans ton dépôt, une fois par jour.')}
              {prepared.lastBackup ? ` ${t('Dernière : {date}.', { date: formatDay(prepared.lastBackup) })}` : ''}
            </span>
          </>
        )}
        {prepared && !prepared.available && settings.githubToken && (
          <span class="hint">{t('Cette fonction ne marche que dans l’app ouverte depuis son adresse github.io.')}</span>
        )}
      </div>
      )}

      <label class="field">
        <span>{t('Centres d’intérêt')}</span>
        <textarea
          placeholder={t('Cuisine, randonnée, histoire viking…')}
          value={settings.interests}
          onInput={(e) => set({ interests: e.currentTarget.value })}
        />
        <span class="hint">{t('L’IA s’en sert pour choisir les thèmes des leçons.')}</span>
      </label>

      <div class="field">
        <span>{t('Sauvegarde')}</span>
        <span class="hint">
          {t('Tes leçons, ta série et tes récompenses ne sont enregistrées que sur cet appareil. Exporte-les dans un fichier pour les mettre à l’abri ou les reprendre sur un autre appareil. La clé API n’est pas dans le fichier.')}
          {lastBackup ? ` ${t('Dernière sauvegarde : {date}.', { date: formatDay(lastBackup) })}` : ''}
        </span>
        <button type="button" class="btn ghost" onClick={() => void exportData()}>
          {t('Exporter mes données')}
        </button>
        {pending ? (
          <div class="card">
            <b>{t('Remplacer les données de cet appareil ?')}</b>
            <span class="muted small" data-testid="backup-summary">
              {pending.exportedAt
                ? t('Sauvegarde du {date} : {lecons}, {recompenses}. Tout ce qui est sur cet appareil sera remplacé, sauf la clé API.', {
                    date: formatDay(pending.exportedAt.slice(0, 10)),
                    lecons: lessonCount(backupContents(pending).lessons),
                    recompenses: rewardCount(backupContents(pending).rewards),
                  })
                : t('Sauvegarde : {lecons}, {recompenses}. Tout ce qui est sur cet appareil sera remplacé, sauf la clé API.', {
                    lecons: lessonCount(backupContents(pending).lessons),
                    recompenses: rewardCount(backupContents(pending).rewards),
                  })}
            </span>
            <button type="button" class="btn" onClick={() => void confirmImport()}>
              {t('Oui, restaurer')}
            </button>
            <button type="button" class="btn ghost" onClick={() => setPending(undefined)}>
              {t('Annuler')}
            </button>
          </div>
        ) : (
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
            {prepared && prepared.available && settings.githubToken && (
              <button
              type="button"
              class="btn ghost"
              onClick={async () => {
                setBackupNote(undefined);
                try {
                  setPending(await prepared.restore());
                } catch (e) {
                  setBackupNote({ text: e instanceof BackupError ? e.message : t('La sauvegarde n’a pas pu être lue.'), error: true });
                }
              }}
            >
              {t('Restaurer depuis GitHub')}
              </button>
            )}
          </>
        )}
        {backupNote && (
          <p class={`banner ${backupNote.error ? 'error' : ''}`} role={backupNote.error ? 'alert' : 'status'}>
            {backupNote.text}
          </p>
        )}
      </div>

      <div class="spacer" />

      {version && (
        <div class="field">
          <span>{t('Application')}</span>
          <span class="hint">{update ? t('Version {version}.', { version }) : t('Version {version}. C’est la plus récente connue.', { version })}</span>
          {update && (
            <a class="btn ghost" href={update.url} target="_blank" rel="noopener">
              {t('Télécharger la version {version}', { version: update.name })}
            </a>
          )}
        </div>
      )}

      <button type="button" class="btn ghost" onClick={() => void copyDiagnostic()}>
        {t('Copier le diagnostic')}
      </button>
      {report && (
        <>
          <p class="banner" role="status">
            {report.copied
              ? t('Diagnostic copié. Colle-le dans la conversation.')
              : t('Copie impossible : sélectionne le texte ci-dessous et copie-le.')}
          </p>
          <textarea class="diagnostic" readOnly aria-label={t('Diagnostic')} value={report.text} onFocus={(e) => e.currentTarget.select()} />
        </>
      )}

      {!playsOpus() && <p class="banner">{t('Cet iPhone ne lit pas les phrases enregistrées : il faut iOS 18.4 ou plus récent. En attendant, les leçons n’en contiennent pas ; les journaux fonctionnent.')}</p>}
      <p class="muted small">
        {audioCredit()} {newsCredit()}
      </p>

      {confirming ? (
        <div class="card">
          <b>{t('Effacer toutes les leçons et la progression ?')}</b>
          <span class="muted small">{t('Les réglages sont conservés. Cette action est définitive.')}</span>
          <button
            type="button"
            class="btn red"
            onClick={() => {
              setConfirming(false);
              onReset();
            }}
          >
            {t('Oui, tout effacer')}
          </button>
          <button type="button" class="btn ghost" onClick={() => setConfirming(false)}>
            {t('Annuler')}
          </button>
        </div>
      ) : (
        <button type="button" class="btn danger" onClick={() => setConfirming(true)}>
          {t('Réinitialiser la progression')}
        </button>
      )}
    </div>
  );
}
