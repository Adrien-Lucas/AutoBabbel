const BASE = {
  kind: { type: 'string', enum: ['fact', 'history', 'idiom', 'culture', 'proverb', 'word'] },
  title: { type: 'string' },
  sv: { type: 'string' },
  fr: { type: 'string' },
} as const;

export const REWARD_SCHEMA = {
  type: 'object',
  properties: BASE,
  required: ['kind', 'title', 'sv', 'fr'],
  additionalProperties: false,
} as const;

/** A milestone day: the same, with a long article and where to go further. */
export const MILESTONE_SCHEMA = {
  type: 'object',
  properties: {
    ...BASE,
    article: { type: 'string' },
    articleFr: { type: 'string' },
    more: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          site: { type: 'string', enum: ['youtube', 'wikipedia', 'svtplay', 'radio', 'web'] },
          query: { type: 'string' },
        },
        required: ['label', 'site', 'query'],
        additionalProperties: false,
      },
    },
  },
  required: ['kind', 'title', 'sv', 'fr', 'article', 'articleFr', 'more'],
  additionalProperties: false,
} as const;
