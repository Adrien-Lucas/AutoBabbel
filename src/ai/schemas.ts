/** JSON Schemas constraining the model output. The app still validates the result itself. */

/** What a picture is looked up with: two empty strings where there is nothing to show. */
const image = {
  type: 'object',
  properties: { wiki: { type: 'string' }, picto: { type: 'string' } },
  required: ['wiki', 'picto'],
  additionalProperties: false,
} as const;

const pair = {
  type: 'object',
  properties: { target: { type: 'string' }, native: { type: 'string' } },
  required: ['target', 'native'],
  additionalProperties: false,
} as const;

const exercise = {
  anyOf: [
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['note'] },
        prompt: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        examples: { type: 'array', items: pair },
      },
      required: ['type', 'prompt', 'title', 'body', 'examples'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['multiple_choice'] },
        prompt: { type: 'string' },
        question: { type: 'string' },
        options: { type: 'array', items: { type: 'string' } },
        answer: { type: 'integer' },
        explanation: { type: 'string' },
      },
      required: ['type', 'prompt', 'options', 'answer', 'explanation'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['fill_blank'] },
        prompt: { type: 'string' },
        sentence: { type: 'string' },
        answers: { type: 'array', items: { type: 'string' } },
        options: { type: 'array', items: { type: 'string' } },
        translation: { type: 'string' },
        explanation: { type: 'string' },
      },
      required: ['type', 'prompt', 'sentence', 'answers', 'translation', 'explanation'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['word_order'] },
        prompt: { type: 'string' },
        source: { type: 'string' },
        words: { type: 'array', items: { type: 'string' } },
        distractors: { type: 'array', items: { type: 'string' } },
        alternatives: { type: 'array', items: { type: 'string' } },
        explanation: { type: 'string' },
      },
      required: ['type', 'prompt', 'source', 'words', 'distractors', 'alternatives', 'explanation'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['matching'] },
        prompt: { type: 'string' },
        pairs: { type: 'array', items: pair },
      },
      required: ['type', 'prompt', 'pairs'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['translation'] },
        prompt: { type: 'string' },
        direction: { type: 'string', enum: ['to-target', 'to-native'] },
        source: { type: 'string' },
        reference: { type: 'string' },
        explanation: { type: 'string' },
      },
      required: ['type', 'prompt', 'direction', 'source', 'reference', 'explanation'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['error_correction'] },
        prompt: { type: 'string' },
        sentence: { type: 'string' },
        reference: { type: 'string' },
        explanation: { type: 'string' },
      },
      required: ['type', 'prompt', 'sentence', 'reference', 'explanation'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['free_writing'] },
        prompt: { type: 'string' },
        instructions: { type: 'string' },
        guidance: { type: 'array', items: { type: 'string' } },
        minWords: { type: 'integer' },
      },
      required: ['type', 'prompt', 'instructions', 'guidance', 'minWords'],
      additionalProperties: false,
    },
  ],
} as const;

/** `clip` and `news` are required so they cost no optional parameter: an empty string means none. */
const skillIds = { type: 'array', items: { type: 'string' } } as const;

const withClip = (variant: { properties: object; required: readonly string[] }) => ({
  ...variant,
  properties: { ...variant.properties, clip: { type: 'string' }, news: { type: 'string' }, skills: skillIds, repair: { type: 'string' } },
  required: [...variant.required, 'clip', 'news', 'skills', 'repair'],
});

/** Exercise types of lessons only: the placement test does not use them. */
const lessonOnly = [
  {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['transform'] },
      prompt: { type: 'string' },
      sentence: { type: 'string' },
      instruction: { type: 'string' },
      reference: { type: 'string' },
      explanation: { type: 'string' },
    },
    required: ['type', 'prompt', 'sentence', 'instruction', 'reference', 'explanation'],
    additionalProperties: false,
  },
  {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['cloze'] },
      prompt: { type: 'string' },
      text: { type: 'string' },
      answers: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
      translation: { type: 'string' },
      explanation: { type: 'string' },
    },
    required: ['type', 'prompt', 'text', 'answers', 'translation', 'explanation'],
    additionalProperties: false,
  },
] as const;

/** A pair with what its picture is found with: in lessons only. */
const picturedPair = { ...pair, properties: { ...pair.properties, image }, required: [...pair.required, 'image'] };

type Variant = { properties: Record<string, unknown>; required: readonly string[] };

/** Where a lesson asks for pictures: above an exercise, on a note's examples, on pairs to match, as the options of a choice. */
function pictured<V extends Variant>(variant: V, above: boolean) {
  const p = variant.properties;
  const options = 'options' in p && 'answer' in p;
  return {
    ...variant,
    properties: {
      ...p,
      ...('examples' in p ? { examples: { type: 'array', items: picturedPair } } : {}),
      ...('pairs' in p ? { pairs: { type: 'array', items: picturedPair } } : {}),
      ...(options ? { pictures: { type: 'array', items: image } } : {}),
      ...(above ? { image } : {}),
    },
    required: [...variant.required, ...(options ? ['pictures'] : []), ...(above ? ['image'] : [])],
  };
}

const lessonExercise = {
  anyOf: [
    ...exercise.anyOf.map((variant) => (variant.properties.type.enum[0] === 'note' ? pictured(variant, false) : pictured(withClip(variant), true))),
    ...lessonOnly.map((variant) => pictured(withClip(variant), true)),
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['dictation'] },
        prompt: { type: 'string' },
        clip: { type: 'string' },
        translation: { type: 'string' },
        explanation: { type: 'string' },
        skills: skillIds,
      },
      required: ['type', 'prompt', 'clip', 'translation', 'explanation', 'skills'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['conversation'] },
        prompt: { type: 'string' },
        scenario: { type: 'string' },
        partner: { type: 'string' },
        goals: { type: 'array', items: { type: 'string' } },
        opening: { type: 'string' },
        turns: { type: 'integer' },
        news: { type: 'string' },
        skills: skillIds,
        image,
      },
      required: ['type', 'prompt', 'scenario', 'partner', 'goals', 'opening', 'turns', 'news', 'skills', 'image'],
      additionalProperties: false,
    },
  ],
};

export const LESSON_SCHEMA = {
  type: 'object' as const,
  properties: {
    title: { type: 'string' },
    theme: { type: 'string' },
    objectives: { type: 'array', items: { type: 'string' } },
    topics: { type: 'array', items: { type: 'string' } },
    vocabulary: {
      type: 'array',
      items: { type: 'object', properties: { target: { type: 'string' }, native: { type: 'string' }, plural: { type: 'string' }, image }, required: ['target', 'native', 'plural', 'image'], additionalProperties: false },
    },
    exercises: { type: 'array', items: lessonExercise },
  },
  required: ['title', 'theme', 'objectives', 'topics', 'vocabulary', 'exercises'],
  additionalProperties: false,
};

export const RECAP_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    mistakes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { exerciseId: { type: 'string' }, explanation: { type: 'string' } },
        required: ['exerciseId', 'explanation'],
        additionalProperties: false,
      },
    },
    advice: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'mistakes', 'advice'],
  additionalProperties: false,
} as const;

export const GRADE_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['correct', 'partial', 'wrong'] },
    quality: { type: 'integer' },
    corrected: { type: 'string' },
    comments: { type: 'array', items: { type: 'string' } },
    faults: {
      type: 'array',
      items: {
        type: 'object',
        properties: { quote: { type: 'string' }, fix: { type: 'string' }, rule: { type: 'string' }, hint: { type: 'string' }, skill: { type: 'string' } },
        required: ['quote', 'fix', 'rule', 'hint', 'skill'],
        additionalProperties: false,
      },
    },
    scores: {
      type: 'object',
      properties: { message: { type: 'integer' }, grammar: { type: 'integer' }, vocabulary: { type: 'integer' } },
      required: ['message', 'grammar', 'vocabulary'],
      additionalProperties: false,
    },
  },
  required: ['faults', 'scores', 'quality', 'verdict', 'corrected', 'comments'],
  additionalProperties: false,
} as const;

const cefr = { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] } as const;

export const TEST_STAGE_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          level: cefr,
          skill: { type: 'string', enum: ['grammar', 'vocabulary', 'reading', 'writing'] },
          exercise,
        },
        required: ['level', 'skill', 'exercise'],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
} as const;

export const EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    level: cefr,
    justification: { type: 'string' },
    skills: {
      type: 'object',
      properties: { grammar: cefr, vocabulary: cefr, reading: cefr, writing: cefr },
      required: ['grammar', 'vocabulary', 'reading', 'writing'],
      additionalProperties: false,
    },
  },
  required: ['level', 'justification', 'skills'],
  additionalProperties: false,
} as const;

const stringList = { type: 'array', items: { type: 'string' } } as const;

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    assessment: { type: 'string' },
    theme: { type: 'string' },
    objectives: stringList,
    newPoints: stringList,
    review: stringList,
    difficulty: { type: 'string', enum: ['easier', 'same', 'harder'] },
    guidance: { type: 'string' },
    form: { type: 'string', enum: ['decouverte', 'atelier', 'ecoute', 'reparation', 'lecture', 'conversation'] },
    skills: stringList,
    listen: stringList,
    memory: {
      type: 'object',
      properties: { learner: stringList, teaching: stringList, threads: stringList },
      required: ['learner', 'teaching', 'threads'],
      additionalProperties: false,
    },
  },
  required: ['assessment', 'theme', 'form', 'objectives', 'newPoints', 'review', 'skills', 'listen', 'difficulty', 'guidance', 'memory'],
  additionalProperties: false,
} as const;

const subLevels = { type: 'object', properties: { reading: cefr, listening: cefr, rules: cefr, writing: cefr }, required: ['reading', 'listening', 'rules', 'writing'], additionalProperties: false } as const;
const trend = { type: 'string', enum: ['strong_up', 'up', 'flat', 'down'] } as const;

export const ASSESSMENT_SCHEMA = {
  type: 'object',
  properties: {
    reasoning: { type: 'string' },
    levels: subLevels,
    trends: { type: 'object', properties: { reading: trend, listening: trend, rules: trend, writing: trend }, required: ['reading', 'listening', 'rules', 'writing'], additionalProperties: false },
    comment: { type: 'string' },
  },
  required: ['reasoning', 'levels', 'trends', 'comment'],
  additionalProperties: false,
} as const;
