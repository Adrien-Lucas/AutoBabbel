import { NEWS_CREDIT } from '../domain/news';
import { AUDIO_CREDIT } from '../domain/listening';
import { formatDay } from '../domain/day';
import type { Profile } from '../domain/placement';
import { useState } from 'preact/hooks';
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
}

export function SettingsScreen({ settings, onChange, onReset, diagnostic, profile, testInProgress, onTest }: Props) {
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

      <label class="field">
        <span>Centres d’intérêt</span>
        <textarea
          placeholder="Cuisine, randonnée, histoire viking…"
          value={settings.interests}
          onInput={(e) => set({ interests: e.currentTarget.value })}
        />
        <span class="hint">L’IA s’en sert pour choisir les thèmes des leçons.</span>
      </label>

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
