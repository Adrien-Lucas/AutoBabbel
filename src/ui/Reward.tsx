import { langs } from '../lang/langs';
import { learned, own, t } from '../i18n';
import { formatDay } from '../domain/day';
import { moreUrl, siteLabel } from '../domain/more';
import { kindLabel, type Reward } from '../domain/reward';
import type { Revealed } from '../logic/words';
import { Markdown } from './Markdown';
import './reward.css';
import { Touchable } from './WordSheet';

/** Where the language learned is spoken, as what the rewards are about: « un petit texte sur la Suède ». */
function place(): string {
  switch (langs().target) {
    case 'sv':
      return t('la Suède');
    case 'en':
      return t('les pays anglophones');
    case 'fr':
      return t('la France et le monde francophone');
  }
}

/** One reward: Swedish first, the French translation on demand so it stays a reading exercise. */
export function RewardCard({ reward, dated = false }: { reward: Reward; dated?: boolean }) {
  return (
    <article class={`reward ${reward.milestone ? 'milestone' : ''}`}>
      <span class="eyebrow">
        {reward.milestone ? `${t('Palier {n} jours', { n: reward.streak })} · ` : ''}
        {kindLabel(reward.kind)}
      </span>
      <h3>{reward.title}</h3>
      <p lang={langs().target}>{reward.target}</p>
      <details>
        <summary>{t('Voir la traduction')}</summary>
        <p>{reward.native}</p>
      </details>
      {reward.article && (
        <details class="dossier">
          <summary>{t('Lire le dossier')}</summary>
          <div lang={langs().target}>
            <Markdown text={reward.article} />
          </div>
          {reward.articleNative && (
            <details>
              <summary>{t('Ai-je bien compris ? Le résumé en {langue}', { langue: own() })}</summary>
              <p>{reward.articleNative}</p>
            </details>
          )}
          {reward.more && reward.more.length > 0 && (
            <>
              <b class="more-title">{t('Pour aller plus loin, en {langue}', { langue: learned() })}</b>
              <ul class="more">
                {reward.more.map((m) => (
                  <li key={`${m.site}|${m.query}`}>
                    <a href={moreUrl(m)} target="_blank" rel="noopener noreferrer">
                      {m.label}
                    </a>
                    <span class="muted small"> · {siteLabel(m.site)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </details>
      )}
      {dated && (
        <span class="muted small">
          {formatDay(reward.day)}
          {' · '}
          {reward.streak > 1 ? t('série de {n} jours', { n: reward.streak }) : reward.streak > 0 ? t('série de {n} jour', { n: reward.streak }) : t('leçon bonus')}
        </span>
      )}
    </article>
  );
}

export function RewardsScreen({ rewards, onReveal }: { rewards: Reward[]; onReveal?: (word: string, context: string) => Promise<Revealed> }) {
  return (
    <Touchable class="screen" onReveal={onReveal}>
      <h1 class="screen-title">{t('Collection')}</h1>
      {rewards.length === 0 ? (
        <div class="empty">
          <b>{t('Aucune récompense pour l’instant')}</b>
          <span>{t('À partir du 2ᵉ jour de série, chaque leçon débloque un petit texte sur {lieu}. Aux paliers, un vrai dossier.', { lieu: place() })}</span>
        </div>
      ) : (
        <>
          <p class="muted small">
            {rewards.length > 1 ? t('{n} récompenses débloquées', { n: rewards.length }) : t('{n} récompense débloquée', { n: rewards.length })}
          </p>
          {rewards.map((r) => (
            <RewardCard key={r.day} reward={r} dated />
          ))}
        </>
      )}
    </Touchable>
  );
}
