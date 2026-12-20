import { formatDay } from '../domain/day';
import { KIND_LABEL, type Reward } from '../domain/reward';

/** One reward: Swedish first, the French translation on demand so it stays a reading exercise. */
export function RewardCard({ reward, dated = false }: { reward: Reward; dated?: boolean }) {
  return (
    <article class={`reward ${reward.milestone ? 'milestone' : ''}`}>
      <span class="eyebrow">
        {reward.milestone ? `Palier ${reward.streak} jours · ` : ''}
        {KIND_LABEL[reward.kind]}
      </span>
      <h3>{reward.title}</h3>
      <p lang="sv">{reward.sv}</p>
      <details>
        <summary>Voir la traduction</summary>
        <p>{reward.fr}</p>
      </details>
      {dated && (
        <span class="muted small">
          {formatDay(reward.day)}
          {reward.streak > 0 ? ` · série de ${reward.streak} jour${reward.streak > 1 ? 's' : ''}` : ' · leçon bonus'}
        </span>
      )}
    </article>
  );
}

export function RewardsScreen({ rewards }: { rewards: Reward[] }) {
  return (
    <div class="screen">
      <h1 class="screen-title">Collection</h1>
      {rewards.length === 0 ? (
        <div class="empty">
          <b>Aucune récompense pour l’instant</b>
          <span>Termine une leçon : chaque jour débloque un petit texte sur la Suède.</span>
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
    </div>
  );
}
