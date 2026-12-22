import type { LessonPlan } from './reflection';

type WriterPlan = Omit<LessonPlan, 'notebook' | 'assessment'>;

/** One recurring mistake to practise, with what the learner actually got wrong. */
export interface Focus {
  rule: string;
  examples: { question: string; given: string; expected: string }[];
}

/** The plan handed to the lesson writer for a practice session on one rule. */
export function focusPlan(focus: Focus): WriterPlan {
  const examples = focus.examples
    .slice(0, 4)
    .map((e) => `« ${e.given} » au lieu de « ${e.expected} » (${e.question})`)
    .join(' ; ');
  return {
    theme: `Entraînement : ${focus.rule}`,
    objectives: [`Ne plus se tromper sur : ${focus.rule}`],
    newPoints: [],
    review: [focus.rule],
    difficulty: 'same',
    guidance:
      `Séance d’entraînement demandée par l’élève sur une seule règle qu’il rate souvent : ${focus.rule}. ` +
      'Séance courte (6 à 8 écrans), entièrement consacrée à cette règle : rappelle-la brièvement et clairement avec des exemples, ' +
      'puis fais-la pratiquer dans des contextes variés, du plus guidé au plus libre, avec du vocabulaire que l’élève connaît déjà. ' +
      'Pas d’autre nouveauté, pas d’écoute.' +
      (examples ? ` Ses erreurs récentes sur ce point : ${examples}.` : ''),
  };
}
