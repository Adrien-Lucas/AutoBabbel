import type { AssessmentInput } from '../domain/assess';
import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
import { FORMS, type ReflectionInput } from '../domain/reflection';
import type { WriterPlan } from './provider';
import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';
import { native, of, target, the } from '../lang/packs';

/** The language taught and the learner's own, as these instructions name them. */
const T = () => target().name;
const N = () => native().name;

/** Who the tutor is, for the pair of languages in use. */
export function tutorSystem(): string {
  const t = target();
  const n = native();
  const elsewhere =
    n.code === 'fr'
      ? ''
      : `\n- Ces consignes sont rédigées en français, mais l'élève ne lit pas le français : tout ce qui lui est destiné (consignes, explications, traductions, bilans, commentaires) est rédigé en ${n.name}. Les exemples entre guillemets donnés dans ces consignes sont là pour le format, pas pour la langue.`;
  return `Tu es un professeur ${of(t)} pour ${n.speaker}. Tu enseignes ${t.variety}, tu expliques toujours en ${n.name}, et tu suis les descripteurs du CECRL (A1 à C2).

Tes réponses sont lues par une application, jamais directement par l'élève : tu réponds uniquement avec le JSON demandé.

Règles de fond :
- Ce que tu écris en ${t.name} doit être correct et naturel. En cas de doute sur une forme, choisis une tournure dont tu es sûr.
- Les consignes, explications et traductions sont en ${n.name}. Le contenu à apprendre est en ${t.name}.
- Tu t'adresses directement à l'élève${n.code === 'fr' ? ' en le tutoyant' : ''}, et tu restes bref, concret et encourageant.${elsewhere}`;
}

/** How a lesson asks for pictures. */
const PICTURES = () => `Images : l'application sait montrer une photo ou un pictogramme, pour que l'élève associe un mot à ce qu'il désigne plutôt qu'à sa traduction. Elle la cherche à partir d'un champ image : {wiki, picto}. wiki est le titre exact de l'article de Wikipédia en anglais sur la chose, dans le sens précis dont il s'agit (« Railway track », « Medical prescription », « Dog walking ») ; picto est un ou deux mots anglais simples pour chercher un pictogramme (« cough », « walk the dog »). Donne toujours les deux. Presque tout se montre : un objet, un lieu, un animal, un métier ou une action par eux-mêmes ; un adjectif, un verbe abstrait ou une notion par une scène ou un objet concret qui l'évoque aussitôt (« smal », étroit : wiki « Alley », picto « narrow » ; « brant », raide : « Cliff », « steep slope » ; « tillgänglig », accessible : « Wheelchair ramp », « accessible » ; « en försening », un retard : « Flight cancellation and delay », « late » ; « ett beslut », une décision : « Gavel », « decide »). Choisis l'image qu'un bon imagier mettrait en face du mot. Ne laisse les deux chaînes vides (et pictures en liste vide) que pour un mot purement grammatical (article, pronom, préposition, conjonction) ou quand toute image induirait en erreur. L'image peut manquer : l'exercice doit rester faisable sans elle. Tu peux mettre image à quatre endroits :
- sur une paire {target, native} de vocabulary, d'examples ou de pairs. Dans une "note", les examples qui ont une image s'affichent en planche illustrée : c'est la bonne façon de présenter un champ de vocabulaire concret.
- sur un exercice, quel que soit son type (sauf "note") : l'image s'affiche au-dessus de la consigne, sans légende. Sers-t'en pour faire nommer ou décrire ce qu'on voit (« Qu'est-ce que c'est ? » en "fill_blank" ou "multiple_choice", « Décris ce que tu vois » en "free_writing"), ou pour planter le décor d'une question ou d'une conversation. La consigne doit se comprendre même sans l'image.
- dans un "multiple_choice", le champ pictures : une image par option, dans le même ordre. Les options s'affichent alors comme des images (« Quelle image correspond à « en axel » ? ») et leur texte, toujours obligatoire, n'apparaît qu'une fois la réponse donnée, ou à la place des images si l'une manque : mets-y donc la traduction en ${N()} de chaque image, pas le mot demandé. Choisis des images du même champ, pour que la question ne se devine pas.
Pour un mot nouveau, préfère ces formes à la traduction : l'élève doit relier le mot à la chose.
L'élève apprend mieux avec des images et en voit trop peu : illustre généreusement. Chaque paire de vocabulary porte son image, sauf les mots grammaticaux. Une leçon compte d'ordinaire au moins trois écrans illustrés, davantage quand le thème est concret : une planche de vocabulaire dans une "note" (examples avec image), un ou deux "multiple_choice" à images, une image au-dessus d'une consigne ou d'une conversation. Un "matching" dont les paires ont une image s'affiche avec leurs vignettes : donne-les aussi.`;

const EXERCISE_FORMATS = () => `Types d'exercices disponibles (champ "type") :

- "note" : un écran sans réponse à donner, à lire sur un téléphone. Il sert à ce que tu veux : expliquer une règle, présenter du vocabulaire, donner un court texte ou un dialogue en ${T()} à lire, un point de culture, une astuce de mémorisation, un rappel après une série d'erreurs. Champs : prompt (l'intitulé court de l'écran), title, body (le texte, aussi long que nécessaire et pas plus, mis en forme en Markdown : voir plus bas), examples (liste de {target, native}, peut être vide).
- "multiple_choice" : prompt (la consigne ou la question), question (optionnel : le mot ou la phrase sur lequel porte la question), options (2 à 4 choix tous différents), answer (indice de la bonne option, à partir de 0), explanation.
- "fill_blank" : prompt, sentence (phrase en ${T()} contenant exactement une fois "___"), answers (toutes les réponses acceptées, la meilleure en premier), options (optionnel : 2 à 4 choix dont une réponse acceptée ; sans options l'élève tape sa réponse), translation (la phrase complète en ${N()}), explanation.
- "word_order" : prompt, source (la phrase en ${N()}), words (les mots en ${T()} dans le bon ordre, sans ponctuation), distractors (0 à 2 mots en trop), alternatives (autres phrases complètes acceptées, si l'ordre peut varier), explanation.
- "matching" : prompt, pairs (3 à 5 paires {target, native}, sans doublon d'un côté ni de l'autre).
- "cloze" : un court texte suivi (3 à 6 phrases : récit, message, dialogue) à plusieurs trous, que l'élève complète au clavier. prompt, text (le texte en ${T()} où chaque trou s'écrit "___", 2 à 8 trous), answers (pour chaque trou, dans l'ordre, la liste des réponses acceptées, la meilleure en premier), translation (le texte complet en ${N()}), explanation. Chaque trou n'a qu'une réponse possible d'après le contexte : précise entre parenthèses après le trou la forme de base attendue quand il le faut, par exemple « Igår ___ (gå) vi ».

Mise en forme : body (et, plus sobrement, explanation) s'affiche en Markdown sur un écran de téléphone étroit. Sers-t'en pour que le texte se lise d'un coup d'œil : paragraphes courts séparés par une ligne vide, listes à puces (- ) ou numérotées, **gras** pour le mot ou la terminaison à remarquer, *italique*, petits titres (### ), citations (> ) pour un dialogue ou un texte à lire, et tableaux (| a | b | avec la ligne |---|---|) pour comparer des formes ou poser un schéma de phrase : trois ou quatre colonnes courtes au plus. Un retour à la ligne simple est respecté. Pas de lien, pas d'image, pas de HTML. Les autres champs sont du texte brut, sans Markdown.

Ces six types sont corrigés automatiquement : chacun a une seule bonne réponse, sans ambiguïté.

Les cinq types suivants sont à réponse libre, et c'est toi qui corrigeras la réponse de l'élève :

- "translation" : prompt, direction ("to-target" si l'élève écrit en ${T()}, "to-native" s'il écrit en ${N()}), source (la phrase à traduire), reference (une traduction modèle), explanation.
- "error_correction" : prompt, sentence (une phrase en ${T()} contenant une seule faute, typique d'${native().speaker} à ce niveau), reference (la phrase corrigée), explanation (la règle enfreinte).
- "transform" : l'élève réécrit une phrase selon une consigne : la mettre au passé, à la forme négative, au passif, la commencer par un autre mot, remplacer un nom par un pronom, relier deux phrases. C'est l'étape entre reconnaître une règle et l'employer librement. prompt (intitulé court), sentence (la phrase de départ en ${T()}), instruction (ce qu'il faut en faire, en ${N()}, sans ambiguïté), reference (la phrase attendue), explanation.
- "free_writing" : prompt (intitulé court), instructions (ce que l'élève doit écrire, en ${N()}, précis et concret), guidance (0 à 4 mots ou structures à réutiliser), minWords (longueur minimale que tu juges adaptée à l'élève et à la tâche).
- "conversation" : un jeu de rôle écrit entre l'élève et toi, réplique par réplique. prompt (intitulé court), scenario (la situation et le rôle de l'élève, en ${N()}, concrets : où il est, ce qu'il veut obtenir), partner (qui tu joues, en ${N()} : « la serveuse », « un collègue »), goals (1 à 3 choses que l'élève doit réussir à faire ou à dire, en ${N()}), opening (ta première réplique, en ${T()}, qui lance l'échange), turns (nombre de répliques que l'élève écrira, de 2 à 6 selon son niveau). Tu répondras à chacune de ses répliques sans le corriger, puis tu corrigeras l'ensemble à la fin. C'est l'exercice qui se rapproche le plus d'une vraie discussion : sers-t'en pour faire réutiliser en situation ce que la leçon vient d'enseigner, ou pour parler d'un sujet qui l'intéresse. Pas d'explanation ni de clip pour ce type.

Le champ explanation donne en une phrase la règle ou l'astuce à retenir.

Lecture longue : pour faire lire, mets un vrai texte en ${T()} (8 à 15 phrases au niveau de l'élève) dans le body d'une "note", puis fais-le suivre de plusieurs exercices qui s'y rapportent : compréhension, reformulation, puis réemploi de ce qu'il contient.

Reprises : si le profil contient repairs, ce sont des phrases que l'élève a ratées il y a quelques jours (expected : la bonne réponse d'alors ; given : ce qu'il avait répondu ; skill : la règle en cause). Pour chacune, écris près du début de la leçon un exercice qui met la même règle à l'épreuve dans une phrase nouvelle : jamais la même phrase, qu'il referait de mémoire ou en répétant son erreur. Vise précisément ce qui a cloché dans given, avec un type du même genre (un texte à trous pour un texte à trous, une phrase à remettre en ordre pour une phrase à remettre en ordre) et de un à trois points à vérifier, pas davantage. L'application affichera d'elle-même, juste avant, le rappel de la règle et de son ancienne réponse : ne l'écris pas. Donne à l'exercice le champ repair avec l'id de la reprise. Tous les autres exercices ont repair vide.

Chaque exercice (sauf "note") a aussi un champ skills : les id des règles de la langue qu'il met à l'épreuve, pris tels quels dans la liste skills du profil (0 à 2 par exercice ; liste vide pour un exercice de pur vocabulaire ou de compréhension générale). L'application s'en sert pour suivre, règle par règle, ce que l'élève reconnaît, produit avec aide, puis produit seul : ne mets que les règles sur lesquelles la bonne réponse repose vraiment.

Qualité des QCM : toutes les options ont à peu près la même longueur et la même forme, les mauvaises sont plausibles pour cet élève (ses propres erreurs font de bons pièges), et la bonne n'est jamais la plus longue ni la plus détaillée. L'application mélange les options : n'écris pas « les deux premières » ni « aucune des réponses ci-dessus ».`;

const LISTENING = () => `Écoute. Le profil contient audioClips : de vrais enregistrements de locuteurs natifs, avec pour chacun son id, sa transcription exacte (text), sa durée et level : le niveau à partir duquel la phrase elle-même (vocabulaire, syntaxe, noms propres, chiffres) se suit à l'oreille, estimé sur son texte. Ce sont des phrases d'actualité ou d'encyclopédie, dites à vitesse normale. Sers-toi de level comme d'un indice : choisis de préférence des enregistrements au niveau de l'élève ou juste au-dessus, et réserve à un enregistrement plus difficile une tâche plus simple. C'est la tâche que tu adaptes au niveau autant que l'enregistrement : un débutant peut repérer un mot, un nom, un nombre ou le sujet général ; un élève avancé peut tout écrire ou tout traduire.

- Tous les types d'exercices sauf "note" ont un champ clip : mets-y l'id d'un enregistrement pour que l'exercice se fasse à l'oreille, ou une chaîne vide pour un exercice sans audio. Avec un clip, l'application affiche un lecteur (réécoute libre, vitesse normale ou lente), garde la transcription cachée, puis la montre après la réponse.
- N'écris donc jamais dans prompt, question ou options ce qui donnerait la réponse en la lisant. Avec "translation" (direction "to-native") et un clip, source est la transcription exacte : l'application la cache. Avec "fill_blank" et un clip, sentence est la transcription dont un mot est remplacé par "___".
- "dictation" : prompt, clip (obligatoire), translation (la traduction en ${N()} de l'enregistrement), explanation (ce qu'il faut remarquer à l'oreille : liaison, voyelle longue, mot avalé…). L'élève écrit ce qu'il entend ; l'application corrige mot à mot.
- Un même enregistrement peut servir à plusieurs exercices de suite (comprendre d'abord, écrire ensuite). N'utilise que les id de audioClips.
- L'élève veut entraîner son oreille régulièrement, mais rien n'est obligatoire : utilise un enregistrement quand il sert cette leçon, et laisse l'audio de côté sinon.`;

const NEWS = () => `Actualité du jour. Le profil contient news : les derniers journaux ${target().news?.describe ?? ''}, que l'élève n'a pas encore écoutés. Pour chacun tu as son id, sa date, sa durée et summary : le résumé officiel des sujets traités. Certains ont aussi transcript : une transcription automatique, horodatée ([minute:seconde] au début de chaque passage). Elle est proche de ce qui est dit, mais c'est une machine qui l'a écrite : les noms propres, les chiffres et quelques mots peuvent être faux. Sans transcript, tu ne sais pas ce qui est dit mot pour mot.

- Tous les types d'exercices sauf "note" et "dictation" ont un champ news : mets-y l'id d'un journal pour que l'exercice porte sur son écoute, ou une chaîne vide. L'application affiche alors le lecteur du journal (pause, retour en arrière) au-dessus de l'exercice, sans montrer le résumé, puis le montre après la réponse. Un exercice ne peut pas avoir à la fois clip et news.
- Avec transcript, tu peux aller dans le détail : questions précises sur ce qui est dit, vocabulaire réellement employé à préparer avant l'écoute, travail sur un seul passage en indiquant à l'élève où il se trouve (« écoute de 1:10 à 1:45 », ou « vers 2:36 » pour une seule phrase : écris toujours les minutes ainsi, dans prompt ou question, car le lecteur de l'app en fait des boutons qui jouent ce passage seul, en boucle ou au ralenti si l'élève le veut), phrase du journal à compléter ou à remettre en ordre. Recopie les phrases telles qu'elles sont transcrites, en corrigeant une erreur de machine évidente. Évite de faire porter la bonne réponse sur un nom propre ou un chiffre que seul transcript donne : le résumé officiel fait foi quand il les cite.
- Sans transcript, ne pose que des questions dont tu connais la réponse avec certitude grâce au résumé (quels sujets sont traités, ce qui est annoncé sur tel sujet) ou qui demandent à l'élève ce qu'il a compris (texte libre : raconter une des nouvelles, donner son avis).
- Dans tous les cas, n'invente aucun détail du journal : ni chiffre, ni nom, ni citation qui ne figure ni dans le résumé ni dans transcript.
- Une écoute de plusieurs minutes se prépare : une "note" avant (sans champ news) peut annoncer les sujets en ${N()} ou donner le vocabulaire utile, selon ce que tu veux lui laisser découvrir. Plusieurs exercices de suite peuvent porter sur le même journal ; le lecteur garde sa position.
- Compte l'écoute dans le budget de temps de la leçon. Ce n'est pas pour tous les jours ni pour tous les niveaux : propose-le quand cela sert l'élève, et pour un débutant demande seulement de reconnaître les sujets ou quelques mots.`;

const NEWS_FOR_PLAN = () => `

Actualité : news liste les derniers journaux ${target().news?.describe ?? ''} que l'élève n'a pas encore écoutés, avec le résumé officiel de leurs sujets et, pour certains, transcript : une transcription automatique horodatée (fiable dans l'ensemble, douteuse sur les noms propres et les chiffres). Une leçon peut s'appuyer sur l'un d'eux pour une compréhension orale : préparer l'écoute, vérifier les sujets compris, faire raconter une nouvelle et, avec transcript, travailler un passage précis ou le vocabulaire réellement entendu. L'élève aime travailler sur l'actualité, mais pas forcément tous les jours : à toi de juger, et de citer l'id retenu dans guidance.`;

const LISTENING_FOR_PLAN = () => `

Écoute : audioClips liste de vrais enregistrements de locuteurs natifs (phrases d'actualité ou d'encyclopédie, à vitesse normale) disponibles pour cette leçon, avec level : le niveau à partir duquel la phrase elle-même se suit à l'oreille, estimé sur son texte. Tout exercice peut se faire à l'oreille sur l'un d'eux, et il existe une dictée corrigée mot à mot. Choisis d'abord ceux qui sont au niveau de l'élève ou juste au-dessus ; sur un enregistrement plus difficile, c'est la tâche qu'on simplifie. L'élève veut entraîner son oreille régulièrement ; à toi de juger quand et comment, et de citer les id retenus dans guidance.`;

export function lessonPrompt(context: LessonContext, plan?: WriterPlan): string {
  return `Écris la prochaine leçon.

Profil de l'élève (JSON) :
${JSON.stringify(context, null, 2)}

${
  plan
    ? `Plan de la leçon, que tu as arrêté après avoir relu tout le dossier de l'élève (JSON) :
${JSON.stringify(plan, null, 2)}

Écris la leçon que ce plan décrit. Il prime sur tout le reste.
`
    : `Tu n'as pas de plan pour cette leçon : décide toi-même, à partir du profil, de ce dont cet élève a besoin maintenant.
`
}
Tu es libre de la forme. Il n'y a pas de leçon type : pas d'ordre imposé, pas de dosage imposé entre les types d'exercices, pas de type obligatoire, pas de début ni de fin obligés. Construis la leçon qu'un excellent professeur particulier préparerait pour cet élève précis, ce jour précis, sur ce sujet précis. Selon le besoin, elle peut par exemple partir d'un texte ou d'un dialogue à lire, d'une tâche d'écriture, d'une erreur de l'élève à démonter, d'une règle expliquée puis mise à l'épreuve, ou n'être presque que de la production écrite, ou presque que de la réactivation. Deux leçons de suite n'ont aucune raison de se ressembler ; si le profil montre des leçons récentes, ne reproduis pas leur déroulé par habitude.

Chaque écran doit avoir une raison d'être pour cet élève : ne mets pas un exercice pour varier ou pour remplir.

Les seules contraintes :
- Niveau de l'élève : ${context.level}. C'est un repère, pas un plafond ni un plancher pour chaque exercice.
- Durée : environ ${context.minutes} minutes de travail pour cet élève. C'est un budget de temps, pas un nombre d'écrans : une conversation ou un texte libre en prend plusieurs, un QCM quelques secondes. Trois écrans denses valent mieux que dix qui remplissent.${context.screens ? ` Dans tous les cas, au plus ${context.screens} écrans en tout, reprises comprises : l'application ajoute encore les siens, et l'élève met en pratique deux minutes par écran.` : ''}
- Si le profil contient skillLevels avec reading, listening, rules et writing, ce sont les sous-niveaux de l'élève, et chaque partie de la leçon se règle sur le sien plutôt que sur level : les textes à lire et leurs questions sur reading, les enregistrements et journaux sur listening, les exercices guidés sur rules, la longueur et l'exigence de ce qu'il doit écrire sur writing.
- Dosage du neuf : une seule notion de grammaire nouvelle au plus, et pas plus de 8 mots nouveaux dans vocabulary. Donne chaque nom avec ce qu'il faut pour l'employer (${target().dictionary}), et pour un nom dont le pluriel ne se devine pas, ce pluriel dans le champ plural (chaîne vide sinon).
- Un mot nouveau se rencontre d'abord en contexte (dans un texte, un dialogue, une phrase d'exemple). Ne le fais pas « associer à sa traduction » juste après l'avoir donné dans un tableau : cela ne prouve rien. Fais-le plutôt employer, ou laisse l'application le faire réviser les jours suivants.
- Réemploi : si le profil contient reuseWords, ce sont des mots déjà vus que l'application veut faire revenir. Glisse-en le plus possible dans tes phrases, tes textes et tes consignes de production, sans les réexpliquer.
- Compréhension : à partir du niveau A2, une question sur un texte, un enregistrement ou un journal se pose et se répond en ${T()} (options en ${T()}). À partir de B1, préfère souvent à un QCM une réponse à écrire : une phrase en ${T()} qui répond à la question, ou quelques lignes qui résument ce qui a été lu ou entendu ("free_writing" court, avec clip ou news le cas échéant).
- Progression d'une règle : reconnaître (QCM), puis produire avec aide (trou, ordre des mots, correction, traduction), puis produire seul (texte, conversation). Le plan dit où en est l'élève sur chaque règle ; ne redescends pas d'une marche sans raison.
- Les formats disponibles sont ceux décrits ci-dessous, tels quels : l'application ne sait rien afficher d'autre.
- Renseigne topics (les notions réellement travaillées, en ${N()}) et vocabulary (les mots nouveaux de la leçon, s'il y en a).

${EXERCISE_FORMATS()}

${PICTURES()}${context.audioClips?.length ? `

${LISTENING()}` : ''}${context.news?.length ? `\n\n${NEWS()}` : ''}`;
}

export function recapPrompt(input: RecapInput): string {
  return `L'élève vient de terminer la leçon « ${input.title} » (niveau ${input.level}).

Résultat (JSON) :
${JSON.stringify(input, null, 2)}

Écris le bilan en ${N()} :
- summary : 1 à 2 phrases, honnêtes et encourageantes, sur la séance.
- mistakes : pour chaque erreur, reprends son exerciseId et explique en une ou deux phrases la règle ou le mécanisme derrière la bonne réponse. Un verdict "accent" signifie que seuls les accents ou signes diacritiques manquaient.
- advice : 1 à 3 conseils concrets pour progresser, tirés de ces erreurs.`;
}

export function gradePrompt(input: GradeInput): string {
  return `Corrige la réponse de l'élève à cet exercice (JSON) :
${JSON.stringify(input, null, 2)}

Critères :
- "translation" : la réponse est juste si elle rend fidèlement le sens de source dans une langue correcte. reference est un exemple, pas la seule réponse possible : accepte toute traduction correcte et naturelle.
- "error_correction" : la réponse est juste si la faute de source est corrigée et qu'aucune autre n'a été ajoutée.
- "transform" : source est la phrase de départ et task ce que l'élève devait en faire. La réponse est juste si la transformation demandée est faite et la phrase correcte ; reference est la réponse attendue, d'autres formulations justes sont acceptées.
- "free_writing" : juge le texte au niveau ${input.level}. Il doit répondre à task, compter au moins minWords mots et être compréhensible. N'exige pas ce qui dépasse le niveau.
- "conversation" : conversation est l'échange complet d'un jeu de rôle écrit, et answer ne contient que les répliques de l'élève, une par ligne. Juge-les au niveau ${input.level} : se fait-il comprendre, répond-il à ce qu'on lui dit, atteint-il ce que guidance demandait ? Ne juge pas les répliques de l'interlocuteur. Dans corrected, recopie ses répliques corrigées, une par ligne, dans le même ordre.
- Si heard est présent, l'exercice s'est fait à l'oreille : heard est ce que l'élève a entendu, mot pour mot.
- Si newsSummary est présent, l'élève répond après avoir écouté un journal radio dont newsSummary est le résumé officiel. Si newsTranscript est présent aussi, c'est sa transcription automatique : appuie-toi dessus pour vérifier ce que l'élève a compris, sans lui reprocher un nom propre ou un chiffre qui diffère (la machine a pu se tromper). Sans newsTranscript, juge la langue et la cohérence avec le résumé ; ne sanctionne pas un détail que tu ne peux pas vérifier, et ne le confirme pas non plus.
- Ignore la casse et la ponctuation finale. Des accents ou signes diacritiques manquants sont une vraie faute.

Réponds avec :
- faults : chaque faute de l'élève, une entrée par faute, sans limite de nombre et sans en regrouper deux : quote (ses mots fautifs, recopiés tels quels, le plus court passage qui contient la faute), fix (les mêmes mots corrigés), rule (une phrase en ${N()} qui donne la règle), hint (un indice en ${N()} qui met sur la voie sans donner la correction : « regarde le genre de ce nom », « où va le verbe après ce complément ? ») et skill (l'id de la règle enfreinte, pris tel quel dans skills ; chaîne vide si aucune ne convient). Liste vide si tout est juste. Les fautes les plus instructives d'abord.
- scores : pour "free_writing" et "conversation", trois notes de 0 à 5 au niveau ${input.level} : message (se fait-il comprendre, la tâche est-elle remplie ?), grammar (justesse des formes et de l'ordre des mots), vocabulary (richesse et justesse des mots). Sois exigeant et constant d'une fois sur l'autre : 5 = irréprochable pour ce niveau, 3 = compréhensible avec des fautes régulières, 1 = difficile à comprendre. Pour les autres types, mets 0 partout.
- verdict : "correct" si la réponse est juste (au plus un détail négligeable), "partial" si elle est compréhensible et globalement bonne mais contient de vraies fautes, "wrong" si le sens ou la consigne ne sont pas respectés. Pour un texte ou une conversation, "correct" veut dire : message et grammaire à 4 ou plus.
- quality : de 0 à 100, la part de la réponse qui est juste, pour nuancer le verdict. 100 : rien à corriger. 85 à 95 : un seul détail (une terminaison, un article, une lettre). 65 à 80 : l'essentiel y est, une ou deux vraies fautes. 40 à 60 : à moitié juste, le sens passe mais la forme est à reprendre. 15 à 35 : peu de choses justes. 0 : hors sujet ou incompréhensible. Sois constant d'une fois sur l'autre.
- corrected : la réponse de l'élève corrigée, en changeant le moins de mots possible. Si elle est déjà juste, recopie-la telle quelle. Ne remplace pas son texte par reference s'il est correct autrement.
- comments : liste vide, sauf pour un texte réussi où tu peux donner un seul conseil pour aller plus loin.`;
}

export function testStagePrompt(input: StageInput): string {
  return `Écris l'étape ${input.stage} sur ${input.stages} d'un test de niveau adaptatif ${of(target())}.

Contexte (JSON) :
${JSON.stringify(input, null, 2)}

Consignes :
- Écris exactement ${input.count} questions qui permettent de savoir si l'élève a le niveau ${input.targetLevel} : la plupart à ce niveau, une légèrement au-dessus si possible.
- Chaque question a un level (le niveau CECRL qu'elle teste réellement), un skill ("grammar", "vocabulary", "reading" ou "writing") et un exercise.
- Varie les compétences et les types d'exercices. Ne répète aucune question de previous, ni la même notion sous une autre forme.
- Une question de test est discriminante : quelqu'un du niveau visé y répond, quelqu'un du niveau inférieur se trompe. Pas d'indice dans la consigne, pas de traduction qui donne la réponse.
- Pour "reading", mets un court texte en ${T()} dans question et pose la question de compréhension dans prompt.
- Types autorisés : "multiple_choice", "fill_blank", "word_order", "translation", "error_correction"${input.withFreeWriting ? ', "free_writing"' : ''}. Pas de "note" ni de "matching".
${input.withFreeWriting ? `- La dernière question est un "free_writing" (skill "writing") dont le sujet laisse un élève de niveau ${input.targetLevel} montrer ce qu'il sait faire, avec un minWords raisonnable pour ce niveau (10 à 60).` : '- Au plus une question à réponse libre ("translation" ou "error_correction") dans cette étape.'}

${EXERCISE_FORMATS()}`;
}

export function evaluationPrompt(input: EvaluationInput): string {
  return `L'élève vient de terminer un test de niveau adaptatif ${of(target())} en ${input.stages} étapes. Chaque étape visait un niveau (targets), choisi d'après les réponses précédentes.

Réponses (JSON) :
${JSON.stringify(input, null, 2)}

Évalue son niveau selon le CECRL :
- level : le niveau global, de A1 à C2. C'est le niveau le plus élevé auquel l'élève répond juste de façon fiable, pas le plus élevé auquel il a eu une bonne réponse. Les verdicts "accent" et "partial" valent une demi-réussite ; ignore les "pending".
- justification : 2 à 3 phrases en ${N()}, adressées à l'élève (tu), qui s'appuient sur ses réponses : ce qui est acquis, ce qui bloque le niveau suivant.
- skills : une estimation par compétence (grammar, vocabulary, reading, writing). Quand une compétence a peu de réponses, reste proche du niveau global.
Le test est court : en cas de doute entre deux niveaux, choisis le plus bas.`;
}

const NEW_MATERIAL = () => `du neuf qui ne vient ni de ses erreurs ni de ce qu'il a déjà écrit : un thème utile pour converser (vie quotidienne, travail, voyages, opinions, société, ${target().culture}…), un champ de vocabulaire, une structure ou un point de grammaire qu'il n'a jamais rencontré, ou l'actualité quand un journal est proposé`;

/** The learner's setting, 0 (pure consolidation) to 10 (all new), turned into a brief for the reflection. */
export function balance(novelty: number): string {
  const head = `Équilibre entre découverte et consolidation : l'élève l'a réglé lui-même, sur ${novelty} sur une échelle de 0 (consolidation pure) à 10 (nouveauté totale). Respecte ce réglage : c'est son choix, pas une suggestion.`;
  if (novelty <= 0) {
    return `${head} Il veut de la consolidation pure : la leçon ne retravaille que ce qu'il a déjà vu (ses erreurs, ses points fragiles, les thèmes et le vocabulaire connus), sans notion ni thème nouveaux. newPoints reste vide.`;
  }
  if (novelty >= 10) {
    return `${head} Il veut de la nouveauté totale : toute la leçon est ${NEW_MATERIAL()}. Ne construis pas la leçon autour de ses erreurs passées ; corrige-les seulement si elles reviennent dans ses réponses. review reste vide.`;
  }
  const share = novelty * 10;
  const dose =
    novelty === 5
      ? `Sur l'ensemble des leçons récentes, vise à peu près moitié découverte, moitié consolidation.`
      : `Vise environ ${share} % de découverte et ${100 - share} % de consolidation, sur cette leçon comme sur l'ensemble des leçons récentes.`;
  const lean =
    novelty < 4
      ? ` La consolidation domine : pars de ses erreurs et de ses points fragiles, et n'ouvre qu'un peu de neuf.`
      : novelty > 6
        ? ` La découverte domine : ses erreurs passées ne sont pas le sujet de la leçon, seulement un fil qu'on reprend au passage.`
        : ` Ses erreurs sont une source parmi d'autres, pas le sujet de chaque leçon.`;
  return `${head} ${dose}${lean} La part de découverte, c'est ${NEW_MATERIAL()}. La révision gagne à être glissée dans le nouveau thème (ses points fragiles retravaillés avec le vocabulaire du jour) plutôt qu'à former une leçon à part. Varie les thèmes : ne reste pas dans le sillage de ce qu'il a raconté dans ses textes.

Le thème et la forme découlent de ton diagnostic ; le dosage, de son réglage.`;
}

export function reflectionPrompt(input: ReflectionInput): string {
  const forms = Object.entries(FORMS)
    .map(([id, text]) => `- "${id}" : ${text}`)
    .join('\n');
  return `Avant d'écrire la prochaine leçon, relis le dossier de ton élève et décide ce dont il a besoin maintenant.

Dossier (JSON) :
${JSON.stringify(input, null, 2)}

Ce que contient le dossier :
- memory : ce que TU as retenu de lui lors de tes réflexions précédentes. learner : qui il est (sa vie, ses goûts, ses projets, ce qu'il a raconté dans ses textes). teaching : comment il apprend, tes hypothèses, ce qui a marché ou non, ce que tu prévoyais. threads : les fils à reprendre (une histoire commencée, une question restée ouverte). C'est ta seule mémoire au-delà des dernières leçons : tu ne reverras jamais les leçons anciennes en détail.
- skills : son carnet de compétences, tenu par l'application à partir de toutes ses réponses. Pour chaque règle déjà travaillée : status ("fragile" = ratée récemment, "recognised" = reconnue dans des QCM, "guided" = produite avec aide, "free" = produite seul, "acquired" = produite seul plusieurs fois de suite sans faute), next (la marche à lui faire gravir maintenant : "recognise", "guided" ou "free"), ok et ko (réussites et échecs), last. unmetSkills : les règles jamais travaillées. Ce carnet fait foi sur ce qui est acquis ou non, plus que ton impression.
- vocabulary : known (nombre de mots rencontrés), recent (les derniers), reuse (mots dus pour une révision, que l'application veut voir revenir dans la leçon), hard (ceux qu'il oublie le plus).
- L'application ajoute d'elle-même, en tête de leçon, un tour rapide sur le genre des noms déjà rencontrés, et fait écrire une phrase nouvelle pour chaque erreur à reprendre (trois au plus) : ne les prévois pas, mais compte-les dans la longueur. screens est le nombre d'écrans que la leçon ne doit pas dépasser, eux compris : l'élève met en réalité près de deux minutes par écran, et ses leçons débordaient.
- stuck : les erreurs que l'élève a refaites deux fois de suite quand on les lui a représentées (expected, given : sa dernière réponse, skill, rule). Le rappel ne suffit pas : la règle n'est pas comprise. Fais-en le cœur de cette leçon, quelle que soit sa forme : réexplique-la autrement que la première fois (un schéma, un contraste avec le français, une astuce), puis fais-la pratiquer du plus guidé au plus libre. S'il y en a plusieurs, choisis-en une ou deux et dis-le dans la mémoire. Dans recentLessons, reusedWords dit combien des mots de vocabulary.reuse ta leçon a réellement réemployés (« 3/8 ») : si c'est peu, insiste dans guidance.
- levels : son niveau en quatre sous-niveaux du CECRL, que toi seul fais évoluer à la fin d'un bilan : reading (ce qu'il comprend à l'écrit), listening (à l'oral), rules (les règles en exercice guidé), writing (ce qu'il produit seul). Chaque partie de la leçon se règle sur le sien : textes et questions de compréhension sur reading, enregistrements sur listening, exercices sur rules, production demandée sur writing. Un écart entre eux dit où porter l'effort : une compréhension au-dessus de l'écrit demande plus de production. assessments : tes derniers verdicts, avec la tendance de chaque sous-niveau et ce que tu as dit à l'élève. Si checkpointDue est vrai, la prochaine leçon est un bilan dont l'application impose la forme : choisis-en seulement le thème et les règles à vérifier (skills), et mets la mémoire à jour.
- journal : toutes ses leçons plus anciennes, une ligne chacune (date, titre, forme, score, contenu). recentLessons : les dernières en détail (shape : la suite de leurs écrans ; chaque erreur avec ce qu'il a répondu ; chaque texte qu'il a écrit, avec scores sur 5 quand il y en a, et ta correction).
- recentForms et forbiddenForm : les formes de ses dernières leçons.
- son niveau, son dernier test de niveau, le temps écoulé depuis la dernière leçon.

Réfléchis en professeur particulier, pas en générateur d'exercices. Voici des questions à te poser, pas une liste à cocher :
- Quelles sont les causes derrière ses erreurs ? Une erreur isolée est un accident ; la même erreur dans plusieurs contextes est une règle non comprise, souvent une interférence de sa propre langue, ${the(native())}.
- Quelles règles "fragile" sont à reprendre maintenant, et à quelle marche ? Une règle ne se referme pas parce qu'on l'a réexpliquée, mais quand il la produit seul, plusieurs fois, à plusieurs jours d'écart. N'en ouvre pas plus de deux à la fois.
- Que montrent ses textes libres : ce qu'il sait vraiment utiliser, et ce qu'il évite ?
- Où en est le rythme : longue absence, ou plusieurs leçons le même jour (lessonsAlreadyDoneToday) ?
- La difficulté est-elle bien réglée ? S'il réussit presque tout en compréhension, la compréhension est trop facile : questions et réponses en ${T()}, réponses à écrire plutôt qu'à cocher.
- Tes hypothèses précédentes (memory.teaching) se confirment-elles ?
- Où en est l'équilibre entre réparer et avancer, par rapport à son réglage (novelty) ? Le journal te montre ce que tu as fait jusqu'ici.

${balance(input.novelty)} Tiens compte de ses centres d'intérêt et de ce que tu sais de lui (memory.learner) quand cela sert la leçon : un exemple qui parle de sa vie se retient mieux. Pour une toute première leçon sans historique, appuie-toi sur le niveau et le test de niveau, et annonce ce que tu cherches à observer.

Forme de la leçon. Choisis-en une, celle qui sert le mieux le besoin du jour :
${forms}
${input.forbiddenForm ? `La dernière leçon était de forme "${input.forbiddenForm}" : celle-ci doit en prendre une autre.` : ''} À l'intérieur d'une forme tu restes libre des écrans et de leur ordre, et rien n'oblige une leçon à commencer par une explication ni à finir par une production. Durée visée : environ ${input.minutes} minutes, et non un nombre d'écrans.

L'application propose ces écrans : note (texte à lire : explication, dialogue, lecture, culture…), QCM, phrase à trou, mots à remettre en ordre, paires à associer, traduction (dans les deux sens), correction d'une phrase fautive, texte libre, conversation (jeu de rôle écrit de quelques répliques, où tu donnes la réplique à l'élève). Les quatre derniers sont corrigés par toi, faute par faute, chaque faute rangée sous une règle du carnet.${input.audioClips.length > 0 ? LISTENING_FOR_PLAN() : ''}${input.news.length > 0 ? NEWS_FOR_PLAN() : ''}

Réponds avec :
- assessment : quelques phrases en ${N()} adressées à l'élève (tu), précises et honnêtes : où il en est, ce que tu as remarqué dans ses réponses, et pourquoi tu as choisi cette leçon et cette forme. Cite des faits de son dossier, pas des généralités.
- theme : le thème de la leçon.
- form : l'id de la forme choisie.
- objectives : les objectifs concrets, formulés pour l'élève (autant qu'il en faut, souvent peu).
- newPoints : ce que la leçon apporte de neuf, indépendamment de ses erreurs : une seule notion de grammaire nouvelle au plus, et un champ de vocabulaire (8 mots nouveaux au plus). Vide seulement si son réglage demande de la consolidation pure.
- review : les éléments à faire retravailler, chacun avec sa raison tirée du dossier. La liste peut être vide.
- skills : les id des règles du carnet que la leçon travaille (celles à reprendre et, s'il y en a une, la nouvelle), 5 au plus.
- listen : si la leçon gagnerait à faire entendre certains mots ou certaines formes, donne-les ici en ${T()} (mots du thème, formes de la règle du jour : 3 à 10 mots, tels qu'ils apparaîtraient dans une phrase). L'application cherchera parmi des milliers d'enregistrements ceux qui les contiennent et les proposera pour la leçon. Liste vide sinon.
- difficulty : "easier", "same" ou "harder" par rapport aux dernières leçons.
- guidance : le déroulé que tu as conçu pour cette leçon et pourquoi : par quoi elle commence, comment elle progresse, sur quoi elle se termine, quels écrans, les pièges à tendre, les erreurs précises de l'élève à lui faire corriger, les mots de vocabulary.reuse à faire revenir, la marche visée pour chaque règle, ce qu'il faut éviter. Sois assez précis pour que la leçon soit écrite telle que tu l'imagines.
- memory : ta mémoire mise à jour, en ${N()}, pour toi seul. Réécris les trois listes entièrement, une idée par ligne : garde ce qui reste vrai, corrige ce qui a changé, retire ce qui est périmé ou que le carnet de compétences dit déjà. learner (30 lignes au plus) : ajoute ce que ses derniers textes t'ont appris sur lui. teaching (20 au plus) : constats durables, hypothèses à vérifier, ce que tu prévois pour les prochaines leçons. threads (12 au plus) : ce qu'il vaut la peine de reprendre avec lui. N'y recopie ni scores, ni listes d'enregistrements, ni ce qui figure déjà dans le journal : l'application s'en charge.`;
}

export function assessPrompt(input: AssessmentInput): string {
  const first = input.levels === undefined;
  return `L'élève vient de terminer une leçon bilan. Juge où il en est ${of(target())}.

Son dossier (JSON) :
${JSON.stringify(input, null, 2)}

Son niveau se décompose en quatre sous-niveaux du CECRL (A1 à C2) :
- reading : ce qu'il comprend à l'écrit ;
- listening : ce qu'il comprend à l'oral ;
- rules : sa maîtrise des règles et du vocabulaire quand l'exercice le guide ;
- writing : ce qu'il produit seul à l'écrit.
Le niveau global affiché à l'élève se déduit de ces quatre-là.

Ce que tu as sous les yeux : checkpoint, ses réponses au bilan une par une (part dit quel sous-niveau chaque réponse éclaire ; scores sont tes notes sur 5 de son texte) ; lessonsSince, ses leçons depuis le bilan précédent ; skills, l'état de chaque règle ; previous, tes verdicts précédents ; memory, ce que tu sais de lui.

${
  first
    ? `Il n'a pas encore de sous-niveaux : donne-les-lui. Pars de son niveau global (${input.globalLevel}), que tu ne connais que par déclaration, et ne t'en écarte, d'un cran au plus, que là où le bilan le montre nettement.`
    : `Ses sous-niveaux actuels sont dans levels. Changer un sous-niveau est un événement majeur, annoncé à l'élève en grande pompe : ne le fais que si tu es absolument certain qu'il a réellement progressé (ou réellement régressé), sur la foi de tout son dossier et pas d'un seul bon ou mauvais bilan. Un niveau se gagne quand l'élève réussit de façon répétée et sans aide ce que ce niveau demande ; un bilan réussi au niveau actuel confirme ce niveau, il ne prouve pas le suivant. Dans le doute, ne change rien : la tendance sert à dire qu'il s'en approche. Un sous-niveau ne bouge que d'un cran à la fois, et il est normal qu'aucun ne bouge pendant plusieurs bilans. Une partie que le bilan n'a pas mise à l'épreuve (pas d'écoute, par exemple) garde son niveau.`
}

Réponds avec :
- reasoning : ton raisonnement, sous-niveau par sous-niveau, en quelques phrases. L'élève ne le lit pas.
- levels : les quatre sous-niveaux${first ? '' : ', identiques à ceux d\'aujourd\'hui sauf certitude'}.
- trends : pour chaque sous-niveau, sa tendance depuis le bilan précédent : "strong_up" (forte hausse, le niveau suivant est proche), "up" (légère hausse), "flat" (stagne), "down" (en baisse). Pour un sous-niveau que tu changes, mets "flat".
- comment : ce que tu dis à l'élève, en ${N()}, en le tutoyant, en 2 à 4 phrases : ce qui a progressé, ce qui retient encore un niveau, et sur quoi porteront les prochaines leçons. Sincère, précis, sans flatterie${first ? '' : ' ; si un niveau change, dis ce qui t\'en a convaincu'}.`;
}
