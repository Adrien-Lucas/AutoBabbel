import { langs } from '../lang/langs';
import { formatDay } from '../domain/day';
import { moreUrl, SITE_LABEL } from '../domain/more';
import { KIND_LABEL, type Reward } from '../domain/reward';
import type { Revealed } from '../logic/words';
import { Markdown } from './Markdown';
import './reward.css';
import { Touchable } from './WordSheet';

/** One reward: Swedish first, the French translation on demand so it stays a reading exercise. */
export function RewardCard({ reward, dated = false }: { reward: Reward; dated?: boolean }) {
  return (
    <article class={`reward ${reward.milestone ? 'milestone' : ''}`}>
      <span class="eyebrow">
        {reward.milestone ? `Palier ${reward.streak} jours · ` : ''}
        {KIND_LABEL[reward.kind]}
      </span>
      <h3>{reward.title}</h3>
      <p lang={langs().target}>{reward.target}</p>
      <details>
        <summary>Voir la traduction</summary>
        <p>{reward.native}</p>
      </details>
      {reward.article && (
        <details class="dossier">
          <summary>Lire le dossier</summary>
          <div lang={langs().target}>
            <Markdown text={reward.article} />
          </div>
          {reward.articleNative && (
            <details>
              <summary>Ai-je bien compris ? Le résumé en français</summary>
              <p>{reward.articleNative}</p>
            </details>
          )}
          {reward.more && reward.more.length > 0 && (
            <>
              <b class="more-title">Pour aller plus loin, en suédois</b>
              <ul class="more">
                {reward.more.map((m) => (
                  <li key={`${m.site}|${m.query}`}>
                    <a href={moreUrl(m)} target="_blank" rel="noopener noreferrer">
                      {m.label}
                    </a>
                    <span class="muted small"> · {SITE_LABEL[m.site]}</span>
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
          {reward.streak > 0 ? ` · série de ${reward.streak} jour${reward.streak > 1 ? 's' : ''}` : ' · leçon bonus'}
        </span>
      )}
    </article>
  );
}

export function RewardsScreen({ rewards, onReveal }: { rewards: Reward[]; onReveal?: (word: string, context: string) => Promise<Revealed> }) {
  return (
    <Touchable class="screen" onReveal={onReveal}>
      <h1 class="screen-title">Collection</h1>
      {rewards.length === 0 ? (
        <div class="empty">
          <b>Aucune récompense pour l’instant</b>
          <span>À partir du 2ᵉ jour de série, chaque leçon débloque un petit texte sur la Suède. Aux paliers, un vrai dossier.</span>
        </div>
      ) : (
        <>
          <p class="muted small">
            {rewards.length} récompense{rewards.length > 1 ? 's' : ''} débloquée{rewards.length > 1 ? 's' : ''}
          </p>
          {rewards.map((r) => (
            <RewardCard key={r.day} reward={r} dated />
          ))}
        </>
      )}
    </Touchable>
  );
}
