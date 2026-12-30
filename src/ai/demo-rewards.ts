import type { RewardKind } from '../domain/reward';

/** Built-in rewards for demo mode: well-established facts only. */
export const DEMO_REWARDS: { kind: RewardKind; title: string; target: string; native: string }[] = [
  {
    kind: 'word',
    title: 'Fika',
    target: 'Fika är en paus med kaffe och något sött, ofta en kanelbulle. Svenskar fikar gärna med vänner eller kollegor.',
    native: 'La fika est une pause avec du café et quelque chose de sucré, souvent un roulé à la cannelle. Les Suédois la prennent volontiers entre amis ou entre collègues.',
  },
  {
    kind: 'culture',
    title: 'Allemansrätten',
    target: 'I Sverige får alla gå i naturen, plocka bär och tälta en natt, även på privat mark. Men man får inte störa eller förstöra.',
    native: 'En Suède, chacun peut se promener dans la nature, cueillir des baies et camper une nuit, même sur un terrain privé. Mais on ne doit ni déranger ni abîmer.',
  },
  {
    kind: 'word',
    title: 'Lagom',
    target: 'Lagom betyder inte för mycket och inte för lite. Det är ett mycket svenskt ord.',
    native: '« Lagom » veut dire ni trop, ni trop peu. C’est un mot très suédois.',
  },
  {
    kind: 'fact',
    title: 'Kanelbullens dag',
    target: 'Den 4 oktober är det kanelbullens dag i Sverige. Dagen finns sedan 1999.',
    native: 'Le 4 octobre, c’est la journée du roulé à la cannelle en Suède. Elle existe depuis 1999.',
  },
  {
    kind: 'history',
    title: 'Regalskeppet Vasa',
    target: 'Skeppet Vasa sjönk i Stockholm år 1628, på sin första resa. Det bärgades 1961 och finns i dag på ett museum.',
    native: 'Le navire Vasa a coulé à Stockholm en 1628, lors de son premier voyage. Il a été renfloué en 1961 et se trouve aujourd’hui dans un musée.',
  },
  {
    kind: 'fact',
    title: 'Nobelpriset',
    target: 'Nobelpriset delas ut den 10 december varje år. Alfred Nobel, som uppfann dynamiten, var svensk.',
    native: 'Le prix Nobel est remis le 10 décembre chaque année. Alfred Nobel, l’inventeur de la dynamite, était suédois.',
  },
  {
    kind: 'idiom',
    title: 'Ingen ko på isen',
    target: '”Det är ingen ko på isen” betyder att det inte är någon fara.',
    native: '« Il n’y a pas de vache sur la glace » veut dire qu’il n’y a pas de danger, pas de quoi s’inquiéter.',
  },
  {
    kind: 'culture',
    title: 'Midsommar',
    target: 'På midsommar dansar svenskar runt en midsommarstång och äter sill och jordgubbar. Det firas i juni.',
    native: 'À la Saint-Jean, les Suédois dansent autour d’un mât et mangent du hareng et des fraises. La fête a lieu en juin.',
  },
  {
    kind: 'history',
    title: 'Dagen H',
    target: 'Sverige bytte från vänstertrafik till högertrafik den 3 september 1967. Dagen kallas Dagen H.',
    native: 'La Suède est passée de la conduite à gauche à la conduite à droite le 3 septembre 1967. Ce jour s’appelle « Dagen H ».',
  },
  {
    kind: 'culture',
    title: 'Lucia',
    target: 'Den 13 december firar Sverige Lucia. Barn bär vita kläder och ljus och sjunger.',
    native: 'Le 13 décembre, la Suède fête la Sainte-Lucie. Les enfants portent des vêtements blancs et des bougies, et chantent.',
  },
  {
    kind: 'idiom',
    title: 'Att glida in på en räkmacka',
    target: '”Att glida in på en räkmacka” betyder att få något utan att arbeta för det.',
    native: '« Arriver en glissant sur un sandwich aux crevettes » veut dire obtenir quelque chose sans effort.',
  },
  {
    kind: 'fact',
    title: 'Sveriges sjöar',
    target: 'Sverige har nästan 100 000 sjöar. Den största heter Vänern.',
    native: 'La Suède compte près de 100 000 lacs. Le plus grand s’appelle le Vänern.',
  },
  {
    kind: 'proverb',
    title: 'Borta bra men hemma bäst',
    target: '”Borta bra men hemma bäst.” Det är trevligt att resa, men det är bäst hemma.',
    native: '« Ailleurs c’est bien, mais chez soi c’est mieux. » Voyager est agréable, mais on n’est jamais aussi bien que chez soi.',
  },
  {
    kind: 'culture',
    title: 'Pippi Långstrump',
    target: 'Astrid Lindgren skrev böckerna om Pippi Långstrump. Den första boken kom ut 1945.',
    native: 'Astrid Lindgren a écrit les livres de Fifi Brindacier. Le premier est paru en 1945.',
  },
];
