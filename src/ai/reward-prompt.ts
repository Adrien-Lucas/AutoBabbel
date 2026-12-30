import type { RewardInput } from '../domain/reward';

/** A milestone: a real piece to read, long and rich, with where to go further. */
function milestonePrompt(input: RewardInput): string {
  return `Récompense de palier : l'élève (niveau ${input.level}) vient d'atteindre ${input.streak} jours de suédois d'affilée. C'est un moment rare, qui mérite beaucoup mieux que la petite récompense quotidienne.

Offre-lui un vrai dossier à lire, sur un sujet réellement passionnant de la Suède ou de la langue suédoise : un épisode d'histoire qui se raconte comme un récit, un phénomène de société, une figure marquante, une tradition et ce qu'elle dit du pays, l'histoire d'un mot ou d'une particularité de la langue… Choisis un sujet qu'on a envie de raconter à quelqu'un ensuite, pas une fiche d'encyclopédie.${input.interests ? `\nSes centres d'intérêt, si l'un s'y prête naturellement : ${input.interests}` : ''}

Champs :
- title : le titre du dossier, en suédois ou en français.
- target : une accroche de 2 à 3 phrases en suédois, qui donne envie de lire la suite.
- native : la traduction française de l'accroche, qui salue aussi le palier atteint.
- article : le dossier lui-même, en suédois, au niveau ${input.level} mais ambitieux : c'est une lecture longue, qui fait progresser. En Markdown : 4 à 6 parties avec un titre "### " chacune, de vrais paragraphes, entre 400 et 700 mots en tout. Termine par une partie "### Ord att minnas" : une liste de 8 à 12 mots ou expressions du texte avec leur traduction française.
- articleNative : en français, 4 à 6 phrases qui résument ce que raconte le dossier, pour que l'élève vérifie qu'il a compris.
- more : 3 à 5 pistes pour aller plus loin EN SUÉDOIS (vidéo, émission, article). Tu ne donnes jamais d'adresse web : pour chaque piste, label (en français, ce que l'élève y trouvera), site ("youtube", "wikipedia" pour Wikipédia en suédois, "svtplay", "radio" pour Sveriges Radio, ou "web") et query : les mots à chercher sur ce site, en suédois, assez précis pour tomber sur le bon contenu (un nom propre, le titre d'une émission ou d'une œuvre connue). L'application en fait un lien de recherche.

Règles :
- N'utilise que des faits bien établis. Aucune date, aucun chiffre, aucune citation dont tu n'es pas certain : dans le doute, reste général ou choisis un autre sujet.
- Ne cite dans more que des œuvres, émissions, personnes ou sujets dont tu es certain qu'ils existent.
- kind : le genre le plus proche.
- Ne reprends aucun de ces sujets déjà offerts : ${input.previous.length > 0 ? input.previous.slice(0, 200).join(' ; ') : '(aucun)'}`;
}

export function rewardPrompt(input: RewardInput): string {
  if (input.milestone) return milestonePrompt(input);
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
- target : le texte en suédois, au niveau ${input.level}, pour qu'il serve aussi de lecture.
- native : sa traduction française fidèle.
- title : un titre court, en suédois ou en français.
- kind : fact, history, idiom, culture, proverb ou word.
- Ne reprends aucun de ces sujets déjà offerts : ${input.previous.length > 0 ? input.previous.map((t) => `« ${t} »`).join(', ') : 'aucun pour l’instant'}.`;
}
