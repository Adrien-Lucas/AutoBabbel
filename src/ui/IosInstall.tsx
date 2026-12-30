import './ios-install.css';
import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { installLater, shouldInstall } from '../logic/ios';

/** On an iPhone, in a browser tab: how to put the app on the Home Screen, and why to do it first. */
export function IosInstall() {
  const [shown, setShown] = useState(shouldInstall);
  if (!shown) return null;
  return (
    <section class="banner ios-install" role="note">
      <strong>{t('Installe d’abord l’app sur ton iPhone')}</strong>
      <ol>
        <li>{t('Dans Safari, touche le bouton Partager (le carré avec une flèche vers le haut).')}</li>
        <li>{t('Choisis « Sur l’écran d’accueil », puis « Ajouter ».')}</li>
        <li>{t('Ouvre AutoBabbel depuis sa nouvelle icône.')}</li>
      </ol>
      <p>{t('Ce que tu fais ici, dans le navigateur, n’est pas repris par l’app installée, et Safari l’efface après une semaine sans visite.')}</p>
      <button
        type="button"
        class="btn ghost small"
        onClick={() => {
          installLater();
          setShown(false);
        }}
      >
        {t('Continuer dans le navigateur')}
      </button>
    </section>
  );
}
