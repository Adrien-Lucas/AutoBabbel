import { useState } from 'preact/hooks';
import { AI_SERVICES, serviceOf, switchService, type AiService, type Settings } from '../domain/types';
import './keysetup.css';

export const SERVICES: Record<AiService, { label: string; maker: string; note: string; account: string; keys: string; placeholder: string }> = {
  claude: {
    label: 'Claude',
    maker: 'Anthropic',
    note: 'Celui avec lequel l’app a été mise au point. De l’ordre de 0,30 $ par leçon.',
    account: 'https://console.anthropic.com/',
    keys: 'https://console.anthropic.com/settings/keys',
    placeholder: 'sk-ant-…',
  },
  openai: {
    label: 'ChatGPT',
    maker: 'OpenAI',
    note: 'Un prix du même ordre que Claude.',
    account: 'https://platform.openai.com/',
    keys: 'https://platform.openai.com/api-keys',
    placeholder: 'sk-…',
  },
  deepseek: {
    label: 'DeepSeek',
    maker: 'DeepSeek',
    note: 'Le moins cher, de l’ordre de quelques centimes par leçon. Son suédois est moins sûr.',
    account: 'https://platform.deepseek.com/',
    keys: 'https://platform.deepseek.com/api_keys',
    placeholder: 'sk-…',
  },
};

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
    <div class="sheet-back" role="dialog" aria-label="Brancher une IA">
      <div class="sheet keysetup">
        <h2>Brancher une IA</h2>
        <p class="muted">
          Les leçons sont écrites et corrigées par une IA. L’app n’en fournit pas : tu ouvres un compte chez un service, tu le paies
          directement à l’usage, et tu colles ici la clé qu’il te donne. La clé reste sur cet appareil.
        </p>

        <div class="services" role="radiogroup" aria-label="Service IA">
          {AI_SERVICES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={s === service} class={s === service ? 'on' : ''} onClick={() => setDraft(switchService(draft, s))}>
              <b>{SERVICES[s].label}</b>
              <span class="small">{SERVICES[s].note}</span>
            </button>
          ))}
        </div>

        <ol class="steps">
          <li>
            Crée un compte sur{' '}
            <a href={info.account} target="_blank" rel="noopener">
              {info.account.replace('https://', '').replace(/\/$/, '')}
            </a>
            . Ce n’est pas le même compte que l’abonnement {service === 'claude' ? 'Claude Pro' : service === 'openai' ? 'ChatGPT Plus' : 'de l’app DeepSeek'}, qui ne donne pas de clé.
          </li>
          <li>Ajoute un moyen de paiement ou quelques euros de crédit, dans la rubrique « Billing » ou « Top up ».</li>
          <li>
            Ouvre la page{' '}
            <a href={info.keys} target="_blank" rel="noopener">
              API keys
            </a>
            , crée une clé et copie-la. Elle n’est affichée qu’une fois.
          </li>
          <li>Colle-la ci-dessous.</li>
        </ol>

        <label class="field">
          <span>Clé API {info.label}</span>
          <input type="password" autocomplete="off" placeholder={info.placeholder} value={draft.apiKey} onInput={(e) => setDraft({ ...draft, apiKey: e.currentTarget.value.trim() })} />
        </label>

        <button type="button" class="btn green" disabled={!key} onClick={() => (onSave(draft), onClose())}>
          Enregistrer la clé
        </button>
        <button type="button" class="btn ghost" onClick={onClose}>
          {settings.apiKey ? 'Annuler' : 'Plus tard, rester en mode démo'}
        </button>
      </div>
    </div>
  );
}
