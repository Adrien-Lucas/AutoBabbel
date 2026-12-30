import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
import type { ReflectionInput } from '../domain/reflection';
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

const EXERCISE_FORMATS = () => `Types d'exercices disponibles (champ "type") :

- "note" : un écran sans réponse à donner, à lire sur un téléphone. Il sert à ce que tu veux : expliquer une règle, présenter du vocabulaire, donner un court texte ou un dialogue en ${T()} à lire, un point de culture, une astuce de mémorisation, un rappel après une série d'erreurs. Champs : prompt (l'intitulé court de l'écran), title, body (le texte, aussi long que nécessaire et pas plus, mis en forme en Markdown : voir plus bas), examples (liste de {target, native}, peut être vide).
- "multiple_choice" : prompt (la consigne ou la question), question (optionnel : le mot ou la phrase sur lequel porte la question), options (2 à 4 choix tous différents), answer (indice de la bonne option, à partir de 0), explanation.
- "fill_blank" : prompt, sentence (phrase en ${T()} contenant exactement une fois "___"), answers (toutes les réponses acceptées, la meilleure en premier), options (optionnel : 2 à 4 choix dont une réponse acceptée ; sans options l'élève tape sa réponse), translation (la phrase complète en ${N()}), explanation.
- "word_order" : prompt, source (la phrase en ${N()}), words (les mots en ${T()} dans le bon ordre, sans ponctuation), distractors (0 à 2 mots en trop), alternatives (autres phrases complètes acceptées, si l'ordre peut varier), explanation.
- "matching" : prompt, pairs (3 à 5 paires {target, native}, sans doublon d'un côté ni de l'autre).

Mise en forme : body (et, plus sobrement, explanation) s'affiche en Markdown sur un écran de téléphone étroit. Sers-t'en pour que le texte se lise d'un coup d'œil : paragraphes courts séparés par une ligne vide, listes à puces (- ) ou numérotées, **gras** pour le mot ou la terminaison à remarquer, *italique*, petits titres (### ), citations (> ) pour un dialogue ou un texte à lire, et tableaux (| a | b | avec la ligne |---|---|) pour comparer des formes ou poser un schéma de phrase : trois ou quatre colonnes courtes au plus. Un retour à la ligne simple est respecté. Pas de lien, pas d'image, pas de HTML. Les autres champs sont du texte brut, sans Markdown.

Ces cinq types sont corrigés automatiquement : chacun a une seule bonne réponse, sans ambiguïté.

Les quatre types suivants sont à réponse libre, et c'est toi qui corrigeras la réponse de l'élève :

- "translation" : prompt, direction ("to-target" si l'élève écrit en ${T()}, "to-native" s'il écrit en ${N()}), source (la phrase à traduire), reference (une traduction modèle), explanation.
- "error_correction" : prompt, sentence (une phrase en ${T()} contenant une seule faute, typique d'${native().speaker} à ce niveau), reference (la phrase corrigée), explanation (la règle enfreinte).
- "free_writing" : prompt (intitulé court), instructions (ce que l'élève doit écrire, en ${N()}, précis et concret), guidance (0 à 4 mots ou structures à réutiliser), minWords (longueur minimale que tu juges adaptée à l'élève et à la tâche).
- "conversation" : un jeu de rôle écrit entre l'élève et toi, réplique par réplique. prompt (intitulé court), scenario (la situation et le rôle de l'élève, en ${N()}, concrets : où il est, ce qu'il veut obtenir), partner (qui tu joues, en ${N()} : « la serveuse », « un collègue »), goals (1 à 3 choses que l'élève doit réussir à faire ou à dire, en ${N()}), opening (ta première réplique, en ${T()}, qui lance l'échange), turns (nombre de répliques que l'élève écrira, de 2 à 6 selon son niveau). Tu répondras à chacune de ses répliques sans le corriger, puis tu corrigeras l'ensemble à la fin. C'est l'exercice qui se rapproche le plus d'une vraie discussion : sers-t'en pour faire réutiliser en situation ce que la leçon vient d'enseigner, ou pour parler d'un sujet qui l'intéresse. Pas d'explanation ni de clip pour ce type.

Le champ explanation donne en une phrase la règle ou l'astuce à retenir.`;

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
- Durée : l'élève a choisi des leçons d'environ ${context.exerciseCount} écrans (10 à 15 minutes pour 10). Respecte ce budget de temps plutôt qu'un nombre exact : un long texte libre compte pour plusieurs écrans.
- Les formats disponibles sont ceux décrits ci-dessous, tels quels : l'application ne sait rien afficher d'autre.
- Renseigne topics (les notions réellement travaillées, en ${N()}) et vocabulary (les mots nouveaux de la leçon, s'il y en a).

${EXERCISE_FORMATS()}${context.audioClips?.length ? `

${LISTENING()}` : ''}${context.news?.length ? `\n\n${NEWS()}` : ''}`;
}

export function recapPrompt(input: RecapInput): string {
  return `L'élève vient de terminer la leçon « ${input.title} » (niveau ${input.level}).

Résultat (JSON) :
${JSON.stringify(input, null, 2)}

Écris le bilan en ${N()} :
- summary : 1 à 2 phrases, honnêtes et encourageantes, sur la séance.
- mistakes : pour chaque erreur, reprends son exerciseId et explique en une ou deux phrases la règle ou le mécanisme derrière la bonne réponse. Un verdict "accent" signifie que seuls les accents ou signes diacritiques manquaient.
- advice : 1 à 3 conseils concrets pour progresser, tirés de ces erreurs.
- weakPoints : 0 à 3 étiquettes courtes et réutilisables des notions à retravailler (ex. ${target().weakExamples}). Liste vide s'il n'y a pas d'erreur. knownPoints est le cahier d'erreurs de l'élève : si la notion y figure déjà, même formulée autrement, reprends son étiquette À L'IDENTIQUE au lieu d'en créer une nouvelle. N'en crée une que pour une notion vraiment absente, et choisis-la large (une règle de grammaire, pas un mot précis).
- merges : range le cahier. knownPoints contient souvent la même notion sous plusieurs formulations (la même règle nommée de deux ou trois façons). Pour chaque groupe de doublons : keep = l'étiquette à garder (la plus claire, recopiée à l'identique depuis knownPoints), drop = les autres, à l'identique aussi. Ne regroupe que ce qui se travaille vraiment ensemble ; deux règles voisines mais distinctes restent séparées. Liste vide s'il n'y a rien à regrouper.`;
}

export function gradePrompt(input: GradeInput): string {
  return `Corrige la réponse de l'élève à cet exercice (JSON) :
${JSON.stringify(input, null, 2)}

Critères :
- "translation" : la réponse est juste si elle rend fidèlement le sens de source dans une langue correcte. reference est un exemple, pas la seule réponse possible : accepte toute traduction correcte et naturelle.
- "error_correction" : la réponse est juste si la faute de source est corrigée et qu'aucune autre n'a été ajoutée.
- "free_writing" : juge le texte au niveau ${input.level}. Il doit répondre à task, compter au moins minWords mots et être compréhensible. N'exige pas ce qui dépasse le niveau.
- "conversation" : conversation est l'échange complet d'un jeu de rôle écrit, et answer ne contient que les répliques de l'élève, une par ligne. Juge-les au niveau ${input.level} : se fait-il comprendre, répond-il à ce qu'on lui dit, atteint-il ce que guidance demandait ? Ne juge pas les répliques de l'interlocuteur. Dans corrected, recopie ses répliques corrigées, une par ligne, dans le même ordre.
- Si heard est présent, l'exercice s'est fait à l'oreille : heard est ce que l'élève a entendu, mot pour mot.
- Si newsSummary est présent, l'élève répond après avoir écouté un journal radio dont newsSummary est le résumé officiel. Si newsTranscript est présent aussi, c'est sa transcription automatique : appuie-toi dessus pour vérifier ce que l'élève a compris, sans lui reprocher un nom propre ou un chiffre qui diffère (la machine a pu se tromper). Sans newsTranscript, juge la langue et la cohérence avec le résumé ; ne sanctionne pas un détail que tu ne peux pas vérifier, et ne le confirme pas non plus.
- Ignore la casse et la ponctuation finale. Des accents ou signes diacritiques manquants sont une vraie faute.

Réponds avec :
- verdict : "correct" si la réponse est juste (au plus un détail négligeable), "partial" si elle est compréhensible et globalement bonne mais contient de vraies fautes, "wrong" si le sens ou la consigne ne sont pas respectés.
- corrected : la réponse de l'élève corrigée, en changeant le moins de mots possible. Si elle est déjà juste, recopie-la telle quelle. Ne remplace pas son texte par reference s'il est correct autrement.
- comments : pour chaque faute, une phrase en ${N()} qui cite la faute et donne la règle. Au plus 4, les plus utiles d'abord. Liste vide si tout est juste ; pour un "free_writing" réussi, tu peux ajouter un seul conseil pour aller plus loin.`;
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
  return `Avant d'écrire la prochaine leçon, relis le dossier complet de ton élève et décide ce dont il a besoin maintenant.

Dossier (JSON) :
${JSON.stringify(input, null, 2)}

Ce que contient le dossier : hardWords, s'il est présent, liste les mots qu'il oublie le plus souvent dans ses révisions de vocabulaire (à faire revenir en contexte quand la leçon s'y prête) ; son niveau et ses tests de niveau, ses dernières leçons en détail (shape : la suite de leurs écrans ; chaque erreur avec ce qu'il a répondu, chaque texte qu'il a écrit avec ta correction), ses points faibles récurrents avec leur fréquence, les thèmes et le vocabulaire déjà vus, le temps écoulé depuis la dernière leçon, et notebook : tes propres notes de suivi, écrites lors de tes réflexions précédentes.

Réfléchis en professeur particulier, pas en générateur d'exercices. Tu as toute liberté sur le fond comme sur la forme de la leçon ; rien ne t'oblige à suivre un schéma, ni celui des leçons précédentes. Voici des questions à te poser, pas une liste à cocher :
- Quelles sont les causes derrière ses erreurs ? Une erreur isolée est un accident ; la même erreur dans plusieurs contextes est une règle non comprise, souvent une interférence de sa propre langue, ${the(native())}.
- Qu'est-ce qui est acquis (réussi plusieurs fois, y compris en production libre), fragile (reconnu mais pas produit) ou jamais vu ?
- Que montrent ses textes libres : ce qu'il sait vraiment utiliser, et ce qu'il évite ?
- Où en est le rythme : longue absence, ou plusieurs leçons le même jour (lessonsAlreadyDoneToday) ?
- La difficulté est-elle bien réglée ? S'ennuie-t-il, ou perd-il pied ?
- Tes hypothèses précédentes (notebook) se confirment-elles ?
- Où en est l'équilibre entre réparer et avancer, par rapport au réglage de l'élève (novelty) ? Regarde tes dernières leçons (recentLessons, topics) : si elles s'en sont écartées, celle-ci corrige le tir.
- Quelle forme de leçon servirait le mieux ce besoin-là, avec ce sujet-là ? Compare-la au déroulé des dernières leçons (recentLessons) : si tu t'apprêtes à refaire la même chose, demande-toi si c'est un choix ou une habitude.

${balance(input.novelty)} Tiens compte de ses centres d'intérêt quand ils servent la leçon. Pour une toute première leçon sans historique, appuie-toi sur le niveau et le test de niveau, et annonce ce que tu cherches à observer.

L'application propose ces écrans : note (texte à lire : explication, dialogue, lecture, culture…), QCM, phrase à trou, mots à remettre en ordre, paires à associer, traduction (dans les deux sens), correction d'une phrase fautive, texte libre, conversation (jeu de rôle écrit de quelques répliques, où tu donnes la réplique à l'élève). Les quatre derniers sont corrigés par toi, sur le fond.${input.audioClips.length > 0 ? LISTENING_FOR_PLAN() : ''}${input.news.length > 0 ? NEWS_FOR_PLAN() : ''}

Réponds avec :
- assessment : quelques phrases en ${N()} adressées à l'élève (tu), précises et honnêtes : où il en est, ce que tu as remarqué dans ses réponses, et pourquoi tu as choisi cette leçon et cette forme. Cite des faits de son dossier, pas des généralités.
- theme : le thème de la leçon.
- objectives : les objectifs concrets, formulés pour l'élève (autant qu'il en faut, souvent peu).
- newPoints : ce que la leçon apporte de neuf (thème, vocabulaire, structures), indépendamment de ses erreurs. Vide seulement si son réglage demande de la consolidation pure.
- review : les éléments à faire retravailler, chacun avec sa raison tirée du dossier. La liste peut être vide.
- difficulty : "easier", "same" ou "harder" par rapport aux dernières leçons.
- guidance : le déroulé que tu as conçu pour cette leçon et pourquoi : par quoi elle commence, comment elle progresse, sur quoi elle se termine, quels écrans et en quelle proportion, les pièges à tendre, les erreurs précises de l'élève à lui faire corriger, ce qu'il faut éviter. Sois assez précis pour que la leçon soit écrite telle que tu l'imagines.
- notebook : tes notes de suivi mises à jour (200 mots au plus, en ${N()}, pour toi seul) : constats durables sur l'élève, hypothèses à vérifier, ce qui a marché ou non, ce que tu prévois pour la suite. Réécris-les entièrement : garde ce qui reste vrai, retire ce qui est périmé.`;
}
