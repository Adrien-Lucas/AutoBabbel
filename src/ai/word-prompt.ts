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
    wiki: { type: 'string' },
    picto: { type: 'string' },
  },
  required: ['target', 'native', 'note', 'wiki', 'picto'],
  additionalProperties: false,
} as const;

export function wordPrompt(input: WordInput): string {
  return `Pendant sa leçon, l'élève (niveau ${input.level}) a touché un mot. S'il est en ${T()}, il veut en voir le sens ; s'il est en ${N()} (dans une consigne ou une explication), il veut savoir comment on le dit en ${T()}. Le mot ira dans sa liste de vocabulaire à réviser.

${JSON.stringify(input, null, 2)}

Réponds avec :
- target : le mot en ${T()} sous sa forme de dictionnaire, telle qu'on l'apprend : ${target().dictionary}. Pour un mot touché en ${N()}, c'est son équivalent en ${T()} le plus courant dans le sens qu'il a dans ce contexte. Si le mot fait partie d'une expression figée ou d'un verbe à particule dans ce contexte, donne l'expression entière. Si le mot n'a pas à être appris (nom propre, chiffre, mot-outil sans équivalent comme un article ou une préposition seule), mets une chaîne vide.
- native : sa traduction en ${N()} dans ce contexte, courte (un à quatre mots, deux sens séparés par une virgule au plus) ; pour un mot touché en ${N()}, ce mot lui-même sous sa forme de dictionnaire.
- note : une précision brève en ${N()} quand la forme rencontrée diffère de la forme de dictionnaire (un temps, un pluriel, une forme fléchie), qu'un piège mérite d'être signalé ou, pour un mot touché en ${N()}, qu'un autre mot ${T()} conviendrait dans un autre sens ; sinon une chaîne vide.
- wiki et picto : de quoi trouver une image du mot, seulement s'il désigne quelque chose qui se montre (objet, lieu, animal, aliment, partie du corps, action concrète). wiki : le titre exact de l'article de Wikipédia en anglais sur cette chose, dans ce sens précis (« Railway track », « Medical prescription », « Dog walking »). picto : un ou deux mots anglais simples pour chercher un pictogramme (« cough », « walk the dog »). Pour un mot abstrait ou grammatical, deux chaînes vides.`;
}
