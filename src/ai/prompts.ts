import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';

export const TUTOR_SYSTEM = `Tu es un professeur de suédois pour un francophone. Tu enseignes le suédois standard actuel, tu expliques toujours en français, et tu suis les descripteurs du CECRL (A1 à C2).

Tes réponses sont lues par une application, jamais directement par l'élève : tu réponds uniquement avec le JSON demandé.

Règles de fond :
- Le suédois que tu écris doit être correct et naturel. En cas de doute sur une forme, choisis une tournure dont tu es sûr.
- Les consignes, explications et traductions sont en français. Le contenu à apprendre est en suédois.
- Tu tutoies l'élève et tu restes bref, concret et encourageant.`;

const EXERCISE_FORMATS = `Types d'exercices disponibles (champ "type") :

- "note" : courte leçon, rien à répondre. Champs : prompt (ex. "À retenir"), title, body (2 à 4 phrases en français), examples (liste de {sv, fr}).
- "multiple_choice" : prompt (la consigne ou la question), question (optionnel : le mot ou la phrase sur lequel porte la question), options (2 à 4 choix tous différents), answer (indice de la bonne option, à partir de 0), explanation.
- "fill_blank" : prompt, sentence (phrase suédoise contenant exactement une fois "___"), answers (toutes les réponses acceptées, la meilleure en premier), options (optionnel : 2 à 4 choix dont une réponse acceptée ; sans options l'élève tape sa réponse), translation (la phrase complète en français), explanation.
- "word_order" : prompt, source (la phrase en français), words (les mots suédois dans le bon ordre, sans ponctuation), distractors (0 à 2 mots en trop), alternatives (autres phrases complètes acceptées, si l'ordre peut varier), explanation.
- "matching" : prompt, pairs (3 à 5 paires {sv, fr}, sans doublon d'un côté ni de l'autre).

Chaque exercice noté a une seule bonne réponse sans ambiguïté, vérifiable automatiquement. Le champ explanation donne en une phrase la règle ou l'astuce à retenir.`;

export function lessonPrompt(context: LessonContext): string {
  return `Écris la leçon du jour.

Profil de l'élève (JSON) :
${JSON.stringify(context, null, 2)}

Consignes :
- Niveau visé : ${context.level}. Environ ${context.exerciseCount} exercices, pour 10 à 15 minutes.
- Choisis un thème nouveau par rapport à coveredTopics${context.interests ? ', en tenant compte des centres d’intérêt' : ''}.
- Mélange du nouveau et de la révision : reprends du vocabulaire de knownVocabulary et fais retravailler les weakPoints et les erreurs des recentRecaps.
- Commence par une "note" qui introduit le thème, et place une "note" avant chaque nouveau point de grammaire.
- Varie les types d'exercices et augmente la difficulté progressivement.
- Renseigne topics (2 à 4 notions travaillées, en français) et vocabulary (les mots nouveaux de la leçon).

${EXERCISE_FORMATS}`;
}

export function recapPrompt(input: RecapInput): string {
  return `L'élève vient de terminer la leçon « ${input.title} » (niveau ${input.level}).

Résultat (JSON) :
${JSON.stringify(input, null, 2)}

Écris le bilan en français :
- summary : 1 à 2 phrases, honnêtes et encourageantes, sur la séance.
- mistakes : pour chaque erreur, reprends son exerciseId et explique en une ou deux phrases la règle ou le mécanisme derrière la bonne réponse. Un verdict "accent" signifie que seuls les accents (å, ä, ö) manquaient.
- advice : 1 à 3 conseils concrets pour progresser, tirés de ces erreurs.
- weakPoints : 0 à 3 étiquettes courtes et réutilisables des notions à retravailler (ex. "articles en / ett", "ordre des mots V2"). Liste vide s'il n'y a pas d'erreur.`;
}
