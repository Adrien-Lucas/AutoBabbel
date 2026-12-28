import './setup.css';
import { useEffect, useState } from 'preact/hooks';
import { AUTOSTART_DONE, autostartDone, missing, type NativeBridge, type Permissions } from '../logic/platform';
import { Icon } from './Icon';

interface Props {
  bridge: NativeBridge;
  onClose: () => void;
}

const STEPS = {
  notifications: {
    title: 'Notifications',
    why: 'Pour afficher le rappel de ta leçon du jour.',
    action: 'Autoriser',
  },
  exactAlarms: {
    title: 'Alarmes et rappels',
    why: 'Pour que le rappel sonne à l’heure exacte, même téléphone en veille.',
    action: 'Ouvrir le réglage',
  },
  battery: {
    title: 'Batterie sans restriction',
    why: 'Sinon Android peut bloquer le rappel quand l’app est fermée. L’app ne fait rien en arrière-plan : cela ne consomme pas de batterie.',
    action: 'Autoriser',
  },
  autostart: {
    title: 'Démarrage automatique',
    why: 'Sur ce téléphone, active « Démarrage automatique » pour AutoBabbel dans l’écran qui va s’ouvrir : sans cela, les rappels sont effacés à chaque redémarrage.',
    action: 'Ouvrir le réglage',
  },
} as const;

/** Guides through the permissions the Android app needs, one line each, re-read whenever the app comes back in front. */
export function Setup({ bridge, onClose }: Props) {
  const [permissions, setPermissions] = useState<Permissions>();
  const [done, setDone] = useState(autostartDone());
  const [failed, setFailed] = useState(false);

  const read = () =>
    bridge.permissions().then(
      (p) => (setPermissions(p), setFailed(false)),
      () => setFailed(true),
    );
  useEffect(() => {
    void read();
    // The system screens are other apps: coming back is the moment to look again.
    const back = () => document.visibilityState === 'visible' && void read();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);

  const ask = async (step: keyof typeof STEPS) => {
    try {
      if (step === 'notifications') await bridge.askNotifications();
      if (step === 'exactAlarms') await bridge.askExactAlarms();
      if (step === 'battery') await bridge.askBattery();
      if (step === 'autostart') await bridge.openAutostart();
    } catch {
      setFailed(true);
    }
    void read();
  };
  const confirmAutostart = () => {
    try {
      localStorage.setItem(AUTOSTART_DONE, '1');
    } catch {
      // Asked again next time, nothing worse.
    }
    setDone(true);
  };

  const todo = permissions ? missing(permissions, done) : [];
  const shown = permissions ? (['notifications', 'exactAlarms', 'battery', ...(permissions.autostart ? (['autostart'] as const) : [])] as (keyof typeof STEPS)[]) : [];

  return (
    <div class="sheet-back" role="dialog" aria-label="Autorisations de l’app">
      <div class="sheet setup">
        <h2>Quelques autorisations</h2>
        <p class="muted">Pour que ton rappel quotidien arrive à l’heure. Tu peux y revenir depuis Réglages.</p>
        {failed && (
          <p class="banner error" role="alert">
            Le téléphone n’a pas répondu. Réessaie, ou accorde l’autorisation depuis les paramètres Android de l’app.
          </p>
        )}
        <ul class="setup-list">
          {shown.map((step) => {
            const ok = !todo.includes(step);
            return (
              <li key={step} data-step={step} data-ok={ok}>
                <span class={ok ? 'ok' : 'todo'}>{ok ? <Icon name="check" size={20} /> : <b>!</b>}</span>
                <div>
                  <b>{STEPS[step].title}</b>
                  <p class="small">{ok ? 'C’est en place.' : STEPS[step].why}</p>
                  {!ok && (
                    <div class="setup-actions">
                      <button type="button" class="btn" onClick={() => void ask(step)}>
                        {STEPS[step].action}
                      </button>
                      {step === 'autostart' && (
                        <button type="button" class="btn ghost" onClick={confirmAutostart}>
                          C’est fait
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" class={`btn ${todo.length === 0 && permissions ? 'green' : 'ghost'}`} onClick={onClose}>
          {todo.length === 0 && permissions ? 'Tout est prêt' : 'Plus tard'}
        </button>
      </div>
    </div>
  );
}
