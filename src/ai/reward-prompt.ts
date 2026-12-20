import type { RewardInput } from '../domain/reward';

export function rewardPrompt(input: RewardInput): string {
  const streak =
    input.streak > 1
      ? `Sa série est de ${input.streak} jours d'affilée.`
      : input.streak === 1
        ? 'Il commence une nouvelle série aujourd’hui.'
        : 'C’est une leçon bonus, faite un jour de pause.';
  const size = input.milestone
    ? `C'est un palier (${input.streak} jours) : offre une récompense spéciale, plus longue (5 à 8 phrases), qui raconte une vraie petite histoire, et salue le palier dans la traduction.`
    : 'Reste court : 2 à 3 phrases.';
  return `Récompense du jour : l'élève (niveau ${input.level}) vient de terminer sa leçon. ${streak}

Offre-lui un petit texte qui donne envie de continuer le suédois : un fait étonnant sur la Suède, une anecdote historique, une expression idiomatique, un point de culture, un proverbe, ou un mot à l'origine intéressante. Varie les genres et les sujets d'un jour à l'autre.${input.interests ? `\nSes centres d'intérêt, si l'un s'y prête naturellement : ${input.interests}` : ''}

${size}

Règles :
- N'utilise que des faits bien établis. Aucune date, aucun chiffre, aucune citation dont tu n'es pas certain : dans le doute, choisis un autre sujet.
- sv : le texte en suédois, au niveau ${input.level}, pour qu'il serve aussi de lecture.
- fr : sa traduction française fidèle.
- title : un titre court, en suédois ou en français.
- kind : fact, history, idiom, culture, proverb ou word.
- Ne reprends aucun de ces sujets déjà offerts : ${input.previous.length > 0 ? input.previous.map((t) => `« ${t} »`).join(', ') : 'aucun pour l’instant'}.`;
}
