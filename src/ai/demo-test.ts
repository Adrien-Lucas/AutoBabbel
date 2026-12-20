import type { Cefr } from '../domain/types';
import type { Skill } from '../domain/placement';

interface BankItem {
  skill: Skill;
  exercise: Record<string, unknown>;
}

const choice = (prompt: string, question: string | undefined, options: string[], answer: number, explanation: string) => ({
  type: 'multiple_choice',
  prompt,
  ...(question ? { question } : {}),
  options,
  answer,
  explanation,
});

const blank = (sentence: string, options: string[], answer: string, translation: string, explanation: string) => ({
  type: 'fill_blank',
  prompt: 'Complète la phrase',
  sentence,
  answers: [answer],
  options,
  translation,
  explanation,
});

/** Built-in placement questions for demo mode: four per level, closed answers only. */
export const DEMO_TEST_BANK: Record<Cefr, BankItem[]> = {
  A1: [
    { skill: 'vocabulary', exercise: choice('Que signifie ce mot ?', 'tack', ['Bonjour', 'Merci', 'Pardon'], 1, '« Tack » = merci.') },
    { skill: 'grammar', exercise: blank('Jag ___ från Frankrike.', ['heter', 'kommer', 'bor'], 'kommer', 'Je viens de France.', '« komma från » = venir de.') },
    { skill: 'grammar', exercise: choice('Quel est le bon article ?', '___ hus', ['en', 'ett'], 1, '« hus » est un mot en ett : ett hus.') },
    { skill: 'reading', exercise: choice('Quel animal Anna a-t-elle ?', 'Anna bor i Stockholm. Hon har en katt.', ['Un chien', 'Un cheval', 'Un chat'], 2, '« en katt » = un chat.') },
  ],
  A2: [
    { skill: 'grammar', exercise: choice('Quelle phrase est correcte ?', undefined, ['I dag jag arbetar hemma.', 'I dag arbetar jag hemma.', 'I dag arbetar hemma jag.'], 1, 'Règle V2 : le verbe reste en deuxième position.') },
    { skill: 'grammar', exercise: blank('I går ___ vi pizza.', ['äter', 'ätit', 'åt'], 'åt', 'Hier, nous avons mangé de la pizza.', 'Prétérit de « äta » : åt.') },
    { skill: 'vocabulary', exercise: choice('Que signifie ce mot ?', 'ibland', ['Parfois', 'Toujours', 'Jamais'], 0, '« ibland » = parfois.') },
    { skill: 'reading', exercise: choice('À quelle heure le magasin ferme-t-il ?', 'Affären öppnar klockan nio och stänger klockan sex.', ['À neuf heures', 'À midi', 'À six heures'], 2, '« stänger klockan sex » = ferme à six heures.') },
  ],
  B1: [
    { skill: 'grammar', exercise: choice('Quelle phrase est correcte ?', undefined, ['Jag vet att han kommer inte.', 'Jag vet han att inte kommer.', 'Jag vet att han inte kommer.'], 2, 'Dans une subordonnée, « inte » se place avant le verbe.') },
    { skill: 'grammar', exercise: blank('Det är boken ___ jag läste i somras.', ['vad', 'som', 'där'], 'som', 'C’est le livre que j’ai lu cet été.', 'Le pronom relatif usuel est « som ».') },
    { skill: 'vocabulary', exercise: choice('Que signifie ce verbe ?', 'att trivas', ['Se dépêcher', 'Se sentir bien quelque part', 'Se tromper'], 1, '« trivas » = se plaire, se sentir bien.') },
    { skill: 'reading', exercise: choice('Qu’ont-ils fait ?', 'Trots att det regnade hela dagen bestämde vi oss för att gå ut.', ['Ils sont sortis malgré la pluie', 'Ils sont restés à la maison', 'Ils ont attendu la fin de la pluie'], 0, '« trots att » = bien que.') },
  ],
  B2: [
    { skill: 'grammar', exercise: blank('Huset ___ 1920.', ['byggde', 'byggdes', 'bygger'], 'byggdes', 'La maison a été construite en 1920.', 'Passif en -s : byggdes.') },
    { skill: 'grammar', exercise: blank('Om jag ___ mer tid, skulle jag resa oftare.', ['har', 'haft', 'hade'], 'hade', 'Si j’avais plus de temps, je voyagerais plus souvent.', 'Hypothèse : om + prétérit, skulle + infinitif.') },
    { skill: 'vocabulary', exercise: choice('Que signifie cette expression ?', 'att ta hänsyn till', ['Tenir compte de', 'Se venger de', 'Renoncer à'], 0, '« ta hänsyn till » = tenir compte de.') },
    { skill: 'reading', exercise: choice('Qu’arrive-t-il au lancement ?', 'Företaget har skjutit upp lanseringen på obestämd tid.', ['Il est avancé', 'Il est reporté sans nouvelle date', 'Il est annulé définitivement'], 1, '« skjuta upp på obestämd tid » = reporter sine die.') },
  ],
  C1: [
    { skill: 'vocabulary', exercise: choice('Que signifie cette expression ?', 'att ana ugglor i mossen', ['Avoir de la chance', 'Être très fatigué', 'Soupçonner que quelque chose cloche'], 2, 'Littéralement « deviner des hiboux dans le marais ».') },
    { skill: 'grammar', exercise: blank('Hon är van ___ att tala inför publik.', ['med', 'vid', 'till'], 'vid', 'Elle a l’habitude de parler en public.', '« van vid » = habitué à.') },
    { skill: 'vocabulary', exercise: choice('Que signifie ce verbe ?', 'att förutsätta', ['Prédire', 'Présupposer, tenir pour acquis', 'Reporter'], 1, '« förutsätta » = présupposer ; « förutse » = prévoir.') },
    { skill: 'reading', exercise: choice('Que conclut l’enquête ?', 'Utredningen ger vid handen att åtgärderna knappast fått avsedd effekt.', ['Les mesures n’ont guère eu l’effet voulu', 'Les mesures ont eu l’effet voulu', 'Les mesures n’ont pas encore été appliquées'], 0, '« knappast » = guère ; « ge vid handen » = montrer.') },
  ],
  C2: [
    { skill: 'vocabulary', exercise: choice('Que signifie cette expression ?', 'att dra alla över en kam', ['Couper les cheveux en quatre', 'Mettre tout le monde dans le même sac', 'Tirer son épingle du jeu'], 1, 'Littéralement « passer tout le monde au même peigne ».') },
    { skill: 'grammar', exercise: blank('Han lär ___ mycket rik.', ['är', 'varit', 'vara'], 'vara', 'Il paraît qu’il est très riche.', '« lär » + infinitif exprime le ouï-dire.') },
    { skill: 'vocabulary', exercise: choice('Que signifie cette expression ?', 'i förekommande fall', ['Le cas échéant', 'Dans tous les cas', 'En aucun cas'], 0, 'Formule administrative : le cas échéant.') },
    { skill: 'reading', exercise: choice('Que dit la phrase ?', 'Att förslaget röstades ner torde knappast ha förvånat någon som följt debatten.', ['Le rejet a surpris tout le monde', 'La proposition a été adoptée de justesse', 'Le rejet n’a sans doute surpris aucun observateur attentif'], 2, '« torde knappast » = n’a sans doute guère.') },
  ],
};

export const DEMO_FREE_WRITING = {
  skill: 'writing' as Skill,
  exercise: {
    type: 'free_writing',
    prompt: 'À toi d’écrire',
    instructions: 'Présente-toi et décris ce que tu as fait hier, en quelques phrases.',
    guidance: [],
    minWords: 12,
  },
};
