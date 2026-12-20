import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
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

Ces cinq types sont corrigés automatiquement : chacun a une seule bonne réponse, sans ambiguïté.

Les trois types suivants sont à réponse libre, et c'est toi qui corrigeras la réponse de l'élève :

- "translation" : prompt, direction ("fr-sv" si l'élève écrit en suédois, "sv-fr" s'il écrit en français), source (la phrase à traduire), reference (une traduction modèle), explanation.
- "error_correction" : prompt, sentence (une phrase suédoise contenant une seule faute, typique d'un francophone à ce niveau), reference (la phrase corrigée), explanation (la règle enfreinte).
- "free_writing" : prompt (ex. "À toi d'écrire"), instructions (ce que l'élève doit écrire, en français, précis et concret), guidance (0 à 4 mots ou structures à réutiliser), minWords (longueur minimale adaptée au niveau : 8 à 15 en A1, jusqu'à 120 en C1).

Le champ explanation donne en une phrase la règle ou l'astuce à retenir.`;

export function lessonPrompt(context: LessonContext): string {
  return `Écris la leçon du jour.

Profil de l'élève (JSON) :
${JSON.stringify(context, null, 2)}

Consignes :
- Niveau visé : ${context.level}. Environ ${context.exerciseCount} exercices, pour 10 à 15 minutes.
- Choisis un thème nouveau par rapport à coveredTopics${context.interests ? ', en tenant compte des centres d’intérêt' : ''}.
- Mélange du nouveau et de la révision : reprends du vocabulaire de knownVocabulary et fais retravailler les weakPoints et les erreurs des recentRecaps.
- Si skillLevels est présent (dernier test de niveau), fais travailler davantage les compétences les plus faibles.
- Commence par une "note" qui introduit le thème, et place une "note" avant chaque nouveau point de grammaire.
- Varie les types d'exercices et augmente la difficulté progressivement.
- Inclus 2 ou 3 exercices à réponse libre, dont exactement un "free_writing" placé en dernier, qui réutilise ce que la leçon vient d'enseigner.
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

export function gradePrompt(input: GradeInput): string {
  return `Corrige la réponse de l'élève à cet exercice (JSON) :
${JSON.stringify(input, null, 2)}

Critères :
- "translation" : la réponse est juste si elle rend fidèlement le sens de source dans une langue correcte. reference est un exemple, pas la seule réponse possible : accepte toute traduction correcte et naturelle.
- "error_correction" : la réponse est juste si la faute de source est corrigée et qu'aucune autre n'a été ajoutée.
- "free_writing" : juge le texte au niveau ${input.level}. Il doit répondre à task, compter au moins minWords mots et être compréhensible. N'exige pas ce qui dépasse le niveau.
- Ignore la casse et la ponctuation finale. Des accents manquants (å, ä, ö) sont une vraie faute.

Réponds avec :
- verdict : "correct" si la réponse est juste (au plus un détail négligeable), "partial" si elle est compréhensible et globalement bonne mais contient de vraies fautes, "wrong" si le sens ou la consigne ne sont pas respectés.
- corrected : la réponse de l'élève corrigée, en changeant le moins de mots possible. Si elle est déjà juste, recopie-la telle quelle. Ne remplace pas son texte par reference s'il est correct autrement.
- comments : pour chaque faute, une phrase en français qui cite la faute et donne la règle. Au plus 4, les plus utiles d'abord. Liste vide si tout est juste ; pour un "free_writing" réussi, tu peux ajouter un seul conseil pour aller plus loin.`;
}

export function testStagePrompt(input: StageInput): string {
  return `Écris l'étape ${input.stage} sur ${input.stages} d'un test de niveau adaptatif de suédois.

Contexte (JSON) :
${JSON.stringify(input, null, 2)}

Consignes :
- Écris exactement ${input.count} questions qui permettent de savoir si l'élève a le niveau ${input.targetLevel} : la plupart à ce niveau, une légèrement au-dessus si possible.
- Chaque question a un level (le niveau CECRL qu'elle teste réellement), un skill ("grammar", "vocabulary", "reading" ou "writing") et un exercise.
- Varie les compétences et les types d'exercices. Ne répète aucune question de previous, ni la même notion sous une autre forme.
- Une question de test est discriminante : quelqu'un du niveau visé y répond, quelqu'un du niveau inférieur se trompe. Pas d'indice dans la consigne, pas de traduction qui donne la réponse.
- Pour "reading", mets un court texte suédois dans question et pose la question de compréhension dans prompt.
- Types autorisés : "multiple_choice", "fill_blank", "word_order", "translation", "error_correction"${input.withFreeWriting ? ', "free_writing"' : ''}. Pas de "note" ni de "matching".
${input.withFreeWriting ? `- La dernière question est un "free_writing" (skill "writing") dont le sujet laisse un élève de niveau ${input.targetLevel} montrer ce qu'il sait faire, avec un minWords raisonnable pour ce niveau (10 à 60).` : '- Au plus une question à réponse libre ("translation" ou "error_correction") dans cette étape.'}

${EXERCISE_FORMATS}`;
}

export function evaluationPrompt(input: EvaluationInput): string {
  return `L'élève vient de terminer un test de niveau adaptatif de suédois en ${input.stages} étapes. Chaque étape visait un niveau (targets), choisi d'après les réponses précédentes.

Réponses (JSON) :
${JSON.stringify(input, null, 2)}

Évalue son niveau selon le CECRL :
- level : le niveau global, de A1 à C2. C'est le niveau le plus élevé auquel l'élève répond juste de façon fiable, pas le plus élevé auquel il a eu une bonne réponse. Les verdicts "accent" et "partial" valent une demi-réussite ; ignore les "pending".
- justification : 2 à 3 phrases en français, adressées à l'élève (tu), qui s'appuient sur ses réponses : ce qui est acquis, ce qui bloque le niveau suivant.
- skills : une estimation par compétence (grammar, vocabulary, reading, writing). Quand une compétence a peu de réponses, reste proche du niveau global.
Le test est court : en cas de doute entre deux niveaux, choisis le plus bas.`;
}
