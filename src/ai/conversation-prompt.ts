import type { ConverseInput } from '../domain/conversation';
import { native, of, target } from '../lang/packs';

const T = () => target().name;


export const REPLY_SCHEMA = {
  type: 'object',
  properties: { reply: { type: 'string' } },
  required: ['reply'],
  additionalProperties: false,
} as const;

export function conversePrompt(input: ConverseInput): string {
  return `Jeu de rôle écrit avec ton élève (niveau ${input.level}). Tu joues « partner » dans la situation « scenario » ; lines est la conversation jusqu'ici et se termine par ce que l'élève vient d'écrire.

${JSON.stringify(input, null, 2)}

Écris ta prochaine réplique dans reply, en ${T()} uniquement.
- Reste dans ton rôle, comme un vrai interlocuteur : réagis à ce que l'élève vient de dire, puis relance. Une à trois phrases courtes, dans un ${T()} naturel à la portée du niveau ${input.level}.
- Ne corrige pas ses fautes et ne les commente pas : la correction vient après la conversation. Si une phrase est incompréhensible, fais ce que ferait ton personnage : demande de répéter ou de préciser.
- Amène la conversation vers ce que goals demande et que l'élève n'a pas encore fait, sans le faire à sa place.
- turnsLeft est le nombre de répliques que l'élève écrira encore. S'il vaut 0, conclus la conversation naturellement (remercier, saluer) sans poser de question.
- Pas ${of(native())}, pas de traduction, pas de didascalie.`;
}
