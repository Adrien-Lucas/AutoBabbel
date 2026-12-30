import { learned, OWN_NAME } from '../i18n';
import { LANGS } from '../lang/langs';
import { SESSION_SIZES } from '../domain/review';
import { AI_SERVICES, serviceOf, switchService, type AiService } from '../domain/types';
import type { SyncStatus } from '../logic/sync';
import { NEWS_CREDIT } from '../domain/news';
import { AUDIO_CREDIT } from '../domain/listening';
import { formatDay } from '../domain/day';
import type { Profile } from '../domain/placement';
import { useEffect, useState } from 'preact/hooks';
import { cleanBreaks } from '../domain/streak';
import { backupContents, BackupError, parseBackup, type Backup } from '../storage/backup';
import { CEFR_LEVELS, type Cefr, type LessonLength, type Settings } from '../domain/types';

const LENGTHS: [LessonLength, string][] = [
  ['short', 'Courte'],
  ['normal', 'Normale'],
  ['long', 'Longue'],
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

const OUTCOMES: Record<string, string> = {
  shown: 'affiché',
  done: 'non affiché, la leçon du jour était déjà faite',
  break: 'non affiché, jour de pause',
  off: 'non affiché, rappel désactivé',
  refused: 'reçu, mais le téléphone a refusé de l’afficher',
};

/** « Dernier rappel reçu : 23/12 à 07:24, affiché. » */
export function lastPushLine(log: { at: string; outcome: string; test?: boolean }[]): string {
  const last = log.find((entry) => !entry.test);
  if (!last) return 'Aucun rappel reçu sur ce téléphone pour l’instant.';
  const at = new Date(last.at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Dernier rappel reçu : ${pad(at.getDate())}/${pad(at.getMonth() + 1)} à ${pad(at.getHours())}:${pad(at.getMinutes())}, ${OUTCOMES[last.outcome] ?? last.outcome}.`;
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
      setNote({ text: e instanceof Error && e.name === 'ReminderError' ? e.message : 'Cela n’a pas fonctionné. Réessaie.', error: true });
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
        setNote({ text: 'Configuration copiée. Colle-la dans le secret REMINDER_CONFIG du dépôt GitHub.' });
      } catch {
        setShown(text);
        setNote({ text: 'Copie impossible : sélectionne le texte ci-dessous et copie-le.' });
      }
    });

  return (
    <div class="field">
      <span id="reminder-label">Rappel quotidien</span>
      {!reminder.supported ? (
        <span class="hint">Ce navigateur ne sait pas recevoir de notifications pour cette app.</span>
      ) : !on ? (
        <>
          <span class="hint">
            Une notification à l’heure de ton choix si la leçon du jour n’est pas faite. Pas de rappel les jours de pause.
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
            Activer le rappel
          </button>
        </>
      ) : (
        <>
          {reminder.stale && (
            <p class="banner error" role="alert">
              Ce téléphone ne reçoit plus les rappels. Désactive puis réactive le rappel, et recopie la configuration.
            </p>
          )}
          <label class="inline">
            <span>Heure du rappel</span>
            <select
              aria-label="Heure du rappel"
              value={settings.reminder.hour}
              onChange={(e) => onChange({ ...settings, reminder: { ...settings.reminder, hour: Number(e.currentTarget.value) } })}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{h} h</option>
              ))}
            </select>
          </label>
          {reminder.native ? (
            <>
              <span class="hint">
                À cette heure, le téléphone écrit la leçon du jour, app fermée, puis te prévient qu’elle est prête. Sans connexion, il te
                rappelle seulement la leçon. Rien si elle est déjà faite, ni les jours de pause.
              </span>
              <button type="button" class="btn ghost" onClick={reminder.setup}>
                Vérifier les autorisations
              </button>
              {reminder.prepareNow && (
                <button
                  type="button"
                  class="btn ghost"
                  disabled={busy}
                  onClick={() => void run(reminder.prepareNow!, 'Préparation lancée : tu peux quitter l’app, une notification arrive quand la leçon est prête.')}
                >
                  Essayer la préparation maintenant
                </button>
              )}
            </>
          ) : (
            <>
              <ol class="steps">
                <li>Copie la configuration ci-dessous.</li>
                <li>
                  Dans le dépôt GitHub de l’app : Settings, Secrets and variables, Actions, New repository secret. Nom :{' '}
                  <code>REMINDER_CONFIG</code>, valeur : le texte copié.
                </li>
                <li>À refaire après avoir changé l’heure ou les jours de pause, ou réactivé le rappel.</li>
              </ol>
              <button type="button" class="btn ghost" disabled={busy} onClick={() => void copy()}>
                Copier la configuration
              </button>
              {shown && <textarea class="diagnostic" readOnly aria-label="Configuration du rappel" value={shown} onFocus={(e) => e.currentTarget.select()} />}
            </>
          )}
          <button type="button" class="btn ghost" disabled={busy} onClick={() => void run(reminder.test, reminder.native ? 'Le rappel d’essai arrive dans cinq secondes.' : 'Notification envoyée : regarde en haut de l’écran.')}>
            Tester l’affichage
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
            Désactiver le rappel
          </button>
          <span class="hint">
            La configuration contient une clé secrète propre à ce téléphone : ne la colle nulle part ailleurs. Le rappel part
            dans l’heure choisie, parfois avec du retard.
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
const count = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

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
  if (value <= 0) return 'Consolidation pure : uniquement ce que tu as déjà vu et tes erreurs.';
  if (value >= 10) return 'Nouveauté totale : que des thèmes et des notions jamais vus.';
  if (value === 5) return 'Équilibré : moitié nouveautés, moitié consolidation.';
  return value < 5
    ? `Surtout de la consolidation : environ ${value * 10} % de nouveautés.`
    : `Surtout des nouveautés : environ ${value * 10} % de nouveautés.`;
}

const WEEK: [number, string, string][] = [
  [1, 'L', 'Lundi'],
  [2, 'M', 'Mardi'],
  [3, 'M', 'Mercredi'],
  [4, 'J', 'Jeudi'],
  [5, 'V', 'Vendredi'],
  [6, 'S', 'Samedi'],
  [0, 'D', 'Dimanche'],
];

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
      else download(`autobabbel-${today}.json`, JSON.stringify(backup));
      rememberBackup(today);
      setLastBackup(today);
      const { lessons, rewards } = backupContents(backup);
      setBackupNote({ text: `Sauvegarde téléchargée : ${count(lessons, 'leçon')}, ${count(rewards, 'récompense')}. Garde ce fichier en lieu sûr.` });
    } catch {
      setBackupNote({ text: 'La sauvegarde a échoué.', error: true });
    }
  };
  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setBackupNote(undefined);
    try {
      setPending(parseBackup(await file.text()));
    } catch (e) {
      setBackupNote({ text: e instanceof BackupError ? e.message : 'Ce fichier est illisible.', error: true });
    }
  };
  const confirmImport = async () => {
    if (!pending) return;
    try {
      await onImport(pending);
      setBackupNote({ text: 'Sauvegarde restaurée.' });
    } catch {
      setBackupNote({ text: 'La restauration a échoué. Tes données peuvent être incomplètes : réimporte le fichier.', error: true });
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
      <h1 class="screen-title">Réglages</h1>

      <fieldset class="field">
        <legend>Langue de l’application</legend>
        <div class="segmented" role="group" aria-label="Langue de l’application">
          {LANGS.map((lang) => (
            <button key={lang} type="button" aria-pressed={settings.appLang === lang} onClick={() => set({ appLang: lang })}>
              {OWN_NAME[lang]}
            </button>
          ))}
        </div>
        <span class="hint">
          Les écrans et les explications du professeur sont dans cette langue. La langue apprise se choisit sur l’écran d’accueil ; ce ne peut pas être la même.
        </span>
      </fieldset>

      <fieldset class="field">
        <legend>Service IA</legend>
        <div class="segmented" role="group" aria-label="Service IA">
          {AI_SERVICES.map((choice) => (
            <button key={choice} type="button" aria-pressed={serviceOf(settings.provider) === choice} onClick={() => onChange(switchService(settings, choice))}>
              {SERVICE_LABELS[choice]}
            </button>
          ))}
        </div>
      </fieldset>

      <label class="field">
        <span>Clé API {SERVICE_LABELS[serviceOf(settings.provider)]}</span>
        <input
          type="password"
          autocomplete="off"
          placeholder={serviceOf(settings.provider) === 'claude' ? 'sk-ant-…' : 'sk-…'}
          value={settings.apiKey}
          onInput={(e) => set({ apiKey: e.currentTarget.value.trim() })}
        />
        <span class="hint">
          Elle reste sur cet appareil et n’est envoyée qu’à ce service. Sans clé, l’app fonctionne en mode démo avec des leçons
          intégrées.
        </span>
        {onKeyHelp && (
          <button type="button" class="link" onClick={onKeyHelp}>
            Comment obtenir une clé ?
          </button>
        )}
      </label>

      <label class="field">
        <span>Mon niveau en {learned()}</span>
        <select value={settings.level} onChange={(e) => set({ level: e.currentTarget.value as Cefr })}>
          {CEFR_LEVELS.map((level) => (
            <option key={level} value={level}>{level}</option>
          ))}
        </select>
        <span class="hint">Choisis-le toi-même, ou laisse le test de niveau le déterminer.</span>
      </label>

      <button type="button" class="btn ghost" onClick={onTest}>
        {testInProgress ? 'Reprendre le test de niveau' : 'Passer le test de niveau'}
      </button>
      {profile.tests.length > 0 && (
        <section class="history" aria-label="Historique de niveau">
          {[...profile.tests].reverse().map((t) => (
            <div class="history-item" key={t.date}>
              <div class="grow">
                <b>Niveau {t.level}</b>
                <span class="muted small">Test du {formatDay(t.date.slice(0, 10))}</span>
              </div>
              <span class="pill">{t.score.correct}/{t.score.total}</span>
            </div>
          ))}
        </section>
      )}

      <div class="field">
        <span id="length-label">Durée des leçons</span>
        <div class="segmented" role="group" aria-labelledby="length-label">
          {LENGTHS.map(([value, label]) => (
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
        <span id="review-size-label">Mots par séance de révision</span>
        <div class="segmented" role="group" aria-labelledby="review-size-label">
          {SESSION_SIZES.map((size) => (
            <button key={size} type="button" aria-pressed={settings.reviewSize === size} onClick={() => set({ reviewSize: size })}>
              {size}
            </button>
          ))}
        </div>
        <span class="hint">Environ un tiers de mots nouveaux, le reste parmi les mots en cours.</span>
      </div>

      <div class="field">
        <span id="break-label">Jours de pause</span>
        <div class="segmented" role="group" aria-labelledby="break-label">
          {WEEK.map(([d, short, full]) => (
            <button key={d} type="button" aria-label={full} aria-pressed={settings.breakDays.includes(d)} onClick={() => toggleDay(d)}>
              {short}
            </button>
          ))}
        </div>
        <span class="hint">
          Ces jours-là, pas de leçon attendue : ta série ne se casse pas et n’avance pas. Une leçon faite quand même est un bonus.
        </span>
      </div>

      <div class="field">
        <span>Pauses ponctuelles</span>
        {breaks.map((b) => (
          <div class="history-item" key={b.from + b.to}>
            <span class="grow">
              {b.from === b.to ? `Le ${formatDay(b.from)}` : `Du ${formatDay(b.from)} au ${formatDay(b.to)}`}
            </span>
            <button
              type="button"
              class="link"
              aria-label={`Supprimer la pause du ${formatDay(b.from)}`}
              onClick={() => onChange({ ...settings, breaks: breaks.filter((x) => x !== b) })}
            >
              Supprimer
            </button>
          </div>
        ))}
        <div class="dates">
          <label>
            <span class="small muted">Du</span>
            <input type="date" aria-label="Début de la pause" min={today} value={from} onInput={(e) => { setFrom(e.currentTarget.value); if (!to || to < e.currentTarget.value) setTo(e.currentTarget.value); }} />
          </label>
          <label>
            <span class="small muted">Au</span>
            <input type="date" aria-label="Fin de la pause" min={from || today} value={to} onInput={(e) => setTo(e.currentTarget.value)} />
          </label>
        </div>
        <button type="button" class="btn ghost" disabled={!validBreak} onClick={addBreak}>
          Ajouter cette pause
        </button>
        <span class="hint">Vacances, déplacement… Une pause se déclare à l’avance, à partir d’aujourd’hui.</span>
      </div>

      <div class="field">
        <span id="novelty-label">Contenu des leçons</span>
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
          <span>Consolidation</span>
          <span>Nouveauté</span>
        </div>
        <span class="hint" data-testid="novelty-text">{noveltyLabel(settings.novelty)}</span>
      </div>

      <label class="check">
        <input type="checkbox" checked={settings.sound} onChange={(e) => set({ sound: e.currentTarget.checked })} />
        <span>Sons : une note à chaque correction et à la fin de la leçon</span>
      </label>

      <ReminderSection settings={settings} onChange={onChange} reminder={reminder} />

      {prepared && (
      <div class="field">
        <label for="github-token">Leçon préparée le matin</label>
        <input
          id="github-token"
          type="password"
          autocomplete="off"
          placeholder="github_pat_…"
          value={settings.githubToken}
          onInput={(e) => set({ githubToken: e.currentTarget.value.trim() })}
        />
        <span class="hint">
          Avec un jeton GitHub, ton dossier d’élève est déposé dans ton dépôt privé après chaque leçon, et la leçon du jour y est écrite à
          l’heure du rappel : elle t’attend à l’ouverture de l’app. Le jeton reste sur cet appareil et n’est envoyé qu’à GitHub.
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
              {syncing ? 'Envoi…' : 'Envoyer mon dossier maintenant'}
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
              Une sauvegarde complète part aussi dans ton dépôt, une fois par jour.
              {prepared.lastBackup ? ` Dernière : ${formatDay(prepared.lastBackup)}.` : ''}
            </span>
          </>
        )}
        {prepared && !prepared.available && settings.githubToken && (
          <span class="hint">Cette fonction ne marche que dans l’app ouverte depuis son adresse github.io.</span>
        )}
      </div>
      )}

      <label class="field">
        <span>Centres d’intérêt</span>
        <textarea
          placeholder="Cuisine, randonnée, histoire viking…"
          value={settings.interests}
          onInput={(e) => set({ interests: e.currentTarget.value })}
        />
        <span class="hint">L’IA s’en sert pour choisir les thèmes des leçons.</span>
      </label>

      <div class="field">
        <span>Sauvegarde</span>
        <span class="hint">
          Tes leçons, ta série et tes récompenses ne sont enregistrées que sur cet appareil. Exporte-les dans un fichier pour
          les mettre à l’abri ou les reprendre sur un autre appareil. La clé API n’est pas dans le fichier.
          {lastBackup ? ` Dernière sauvegarde : ${formatDay(lastBackup)}.` : ''}
        </span>
        <button type="button" class="btn ghost" onClick={() => void exportData()}>
          Exporter mes données
        </button>
        {pending ? (
          <div class="card">
            <b>Remplacer les données de cet appareil ?</b>
            <span class="muted small" data-testid="backup-summary">
              Sauvegarde{pending.exportedAt ? ` du ${formatDay(pending.exportedAt.slice(0, 10))}` : ''} :{' '}
              {count(backupContents(pending).lessons, 'leçon')}, {count(backupContents(pending).rewards, 'récompense')}. Tout ce qui
              est sur cet appareil sera remplacé, sauf la clé API.
            </span>
            <button type="button" class="btn" onClick={() => void confirmImport()}>
              Oui, restaurer
            </button>
            <button type="button" class="btn ghost" onClick={() => setPending(undefined)}>
              Annuler
            </button>
          </div>
        ) : (
          <>
          <label class="btn ghost file">
            Importer une sauvegarde
            <input
              type="file"
              accept="application/json,.json"
              aria-label="Fichier de sauvegarde"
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
                  setBackupNote({ text: e instanceof BackupError ? e.message : 'La sauvegarde n’a pas pu être lue.', error: true });
                }
              }}
            >
              Restaurer depuis GitHub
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
          <span>Application</span>
          <span class="hint">Version {version}.{update ? '' : ' C’est la plus récente connue.'}</span>
          {update && (
            <a class="btn ghost" href={update.url} target="_blank" rel="noopener">
              Télécharger la version {update.name}
            </a>
          )}
        </div>
      )}

      <button type="button" class="btn ghost" onClick={() => void copyDiagnostic()}>
        Copier le diagnostic
      </button>
      {report && (
        <>
          <p class="banner" role="status">
            {report.copied
              ? 'Diagnostic copié. Colle-le dans la conversation.'
              : 'Copie impossible : sélectionne le texte ci-dessous et copie-le.'}
          </p>
          <textarea class="diagnostic" readOnly aria-label="Diagnostic" value={report.text} onFocus={(e) => e.currentTarget.select()} />
        </>
      )}

      <p class="muted small">
        {AUDIO_CREDIT} {NEWS_CREDIT}
      </p>

      {confirming ? (
        <div class="card">
          <b>Effacer toutes les leçons et la progression ?</b>
          <span class="muted small">Les réglages sont conservés. Cette action est définitive.</span>
          <button
            type="button"
            class="btn red"
            onClick={() => {
              setConfirming(false);
              onReset();
            }}
          >
            Oui, tout effacer
          </button>
          <button type="button" class="btn ghost" onClick={() => setConfirming(false)}>
            Annuler
          </button>
        </div>
      ) : (
        <button type="button" class="btn danger" onClick={() => setConfirming(true)}>
          Réinitialiser la progression
        </button>
      )}
    </div>
  );
}
