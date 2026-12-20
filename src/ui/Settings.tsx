import { NEWS_CREDIT } from '../domain/news';
import { AUDIO_CREDIT } from '../domain/listening';
import { formatDay } from '../domain/day';
import type { Profile } from '../domain/placement';
import { useState } from 'preact/hooks';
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
  /** Replaces the data of this device. */
  onImport: (backup: Backup) => Promise<void>;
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

const WEEK: [number, string, string][] = [
  [1, 'L', 'Lundi'],
  [2, 'M', 'Mardi'],
  [3, 'M', 'Mercredi'],
  [4, 'J', 'Jeudi'],
  [5, 'V', 'Vendredi'],
  [6, 'S', 'Samedi'],
  [0, 'D', 'Dimanche'],
];

export function SettingsScreen({ settings, onChange, onReset, diagnostic, profile, testInProgress, onTest, today, onExport, onImport }: Props) {
  const [pending, setPending] = useState<Backup | undefined>();
  const [backupNote, setBackupNote] = useState<{ text: string; error?: boolean } | undefined>();
  const [lastBackup, setLastBackup] = useState(() => readLastBackup());

  const exportData = async () => {
    try {
      const backup = await onExport();
      download(`autobabbel-${today}.json`, JSON.stringify(backup));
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

      <label class="field">
        <span>Clé API Claude</span>
        <input
          type="password"
          autocomplete="off"
          placeholder="sk-ant-…"
          value={settings.apiKey}
          onInput={(e) => set({ apiKey: e.currentTarget.value.trim() })}
        />
        <span class="hint">
          Elle reste sur cet appareil et n’est envoyée qu’à l’API d’Anthropic. Sans clé, l’app
          fonctionne en mode démo avec des leçons intégrées.
        </span>
      </label>

      <label class="field">
        <span>Mon niveau</span>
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
        )}
        {backupNote && (
          <p class={`banner ${backupNote.error ? 'error' : ''}`} role={backupNote.error ? 'alert' : 'status'}>
            {backupNote.text}
          </p>
        )}
      </div>

      <div class="spacer" />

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
