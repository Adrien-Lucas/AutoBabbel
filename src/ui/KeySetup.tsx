import { useState } from 'preact/hooks';
import { AI_SERVICES, serviceOf, switchService, type AiService, type Settings } from '../domain/types';
import { learned, t } from '../i18n';
import './keysetup.css';

export const SERVICES: Record<AiService, { label: string; maker: string; account: string; keys: string; placeholder: string }> = {
  claude: {
    label: 'Claude',
    maker: 'Anthropic',
    account: 'https://console.anthropic.com/',
    keys: 'https://console.anthropic.com/settings/keys',
    placeholder: 'sk-ant-…',
  },
  openai: {
    label: 'ChatGPT',
    maker: 'OpenAI',
    account: 'https://platform.openai.com/',
    keys: 'https://platform.openai.com/api-keys',
    placeholder: 'sk-…',
  },
  deepseek: {
    label: 'DeepSeek',
    maker: 'DeepSeek',
    account: 'https://platform.deepseek.com/',
    keys: 'https://platform.deepseek.com/api_keys',
    placeholder: 'sk-…',
  },
};

/** One line to help choose a service: what it costs, how good it is. */
export function serviceNote(service: AiService): string {
  if (service === 'claude') return t('Celui avec lequel l’app a été mise au point. De l’ordre de 0,30 $ par leçon.');
  if (service === 'openai') return t('Un prix du même ordre que Claude.');
  return t('Le moins cher, de l’ordre de quelques centimes par leçon. Son {langue} est moins sûr.', { langue: learned() });
}

interface Props {
  settings: Settings;
  onSave: (settings: Settings) => void;
  onClose: () => void;
}

/** Explains what an API key is, helps choose a service and get a key, and takes it. */
export function KeySetup({ settings, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(settings);
  const service = serviceOf(draft.provider);
  const info = SERVICES[service];
  const key = draft.apiKey.trim();

  return (
    <div class="sheet-back" role="dialog" aria-label={t('Brancher une IA')}>
      <div class="sheet keysetup">
        <h2>{t('Brancher une IA')}</h2>
        <p class="muted">
          {t('Les leçons sont écrites et corrigées par une IA. L’app n’en fournit pas : tu ouvres un compte chez un service, tu le paies directement à l’usage, et tu colles ici la clé qu’il te donne. La clé reste sur cet appareil.')}
        </p>

        <div class="services" role="radiogroup" aria-label={t('Service IA')}>
          {AI_SERVICES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={s === service} class={s === service ? 'on' : ''} onClick={() => setDraft(switchService(draft, s))}>
              <b>{SERVICES[s].label}</b>
              <span class="small">{serviceNote(s)}</span>
            </button>
          ))}
        </div>

        <ol class="steps">
          <li>
            {t('Crée un compte sur')}{' '}
            <a href={info.account} target="_blank" rel="noopener">
              {info.account.replace('https://', '').replace(/\/$/, '')}
            </a>
            {t('. Ce n’est pas le même compte que l’abonnement {abonnement}, qui ne donne pas de clé.', { abonnement: service === 'claude' ? 'Claude Pro' : service === 'openai' ? 'ChatGPT Plus' : t('de l’app DeepSeek') })}
          </li>
          <li>{t('Ajoute un moyen de paiement ou quelques euros de crédit, dans la rubrique « Billing » ou « Top up ».')}</li>
          <li>
            {t('Ouvre la page')}{' '}
            <a href={info.keys} target="_blank" rel="noopener">
              API keys
            </a>
            {t(', crée une clé et copie-la. Elle n’est affichée qu’une fois.')}
          </li>
          <li>{t('Colle-la ci-dessous.')}</li>
        </ol>

        <label class="field">
          <span>{t('Clé API {service}', { service: info.label })}</span>
          <input type="password" autocomplete="off" placeholder={info.placeholder} value={draft.apiKey} onInput={(e) => setDraft({ ...draft, apiKey: e.currentTarget.value.trim() })} />
        </label>

        <button type="button" class="btn green" disabled={!key} onClick={() => (onSave(draft), onClose())}>
          {t('Enregistrer la clé')}
        </button>
        <button type="button" class="btn ghost" onClick={onClose}>
          {settings.apiKey ? t('Annuler') : t('Plus tard, rester en mode démo')}
        </button>
      </div>
    </div>
  );
}
