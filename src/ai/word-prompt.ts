import type { WordInput } from '../domain/word';
import { native, target } from '../lang/packs';

const T = () => target().name;
const N = () => native().name;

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
- target : le mot sous sa forme de dictionnaire, telle qu'on l'apprend : ${target().dictionary}. Si le mot fait partie d'une expression figée ou d'un verbe à particule dans ce contexte, donne l'expression entière. Si ce n'est pas un mot en ${T()} (mot en ${N()}, nom propre, chiffre), mets une chaîne vide.
- native : sa traduction en ${N()} dans ce contexte, courte (un à quatre mots, deux sens séparés par une virgule au plus).
- note : une précision brève en ${N()} quand la forme rencontrée diffère de la forme de dictionnaire (un temps, un pluriel, une forme fléchie) ou qu'un piège mérite d'être signalé ; sinon une chaîne vide.`;
}
