import type { WordInput } from '../domain/word';

export const WORD_SCHEMA = {
  type: 'object',
  properties: {
    target: { type: 'string' },
    native: { type: 'string' },
    note: { type: 'string' },
  },
  required: ['target', 'native', 'note'],
  additionalProperties: false,
} as const;

export function wordPrompt(input: WordInput): string {
  return `Pendant sa leçon, l'élève (niveau ${input.level}) a touché un mot pour en voir le sens. Le mot ira dans sa liste de vocabulaire à réviser.

${JSON.stringify(input, null, 2)}

Réponds avec :
- target : le mot sous sa forme de dictionnaire, telle qu'on l'apprend : nom au singulier indéfini avec son article ("en bok", "ett hus"), verbe à l'infinitif avec "att" ("att gå"), adjectif à la forme de base. Si le mot fait partie d'une expression figée ou d'un verbe à particule dans ce contexte, donne l'expression entière. Si ce n'est pas un mot suédois (mot français, nom propre, chiffre), mets une chaîne vide.
- native : sa traduction française dans ce contexte, courte (un à quatre mots, deux sens séparés par une virgule au plus).
- note : une précision brève en français quand la forme rencontrée diffère de la forme de dictionnaire ("prétérit de att gå", "pluriel défini") ou qu'un piège mérite d'être signalé ; sinon une chaîne vide.`;
}
