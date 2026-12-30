const BASE = {
  kind: { type: 'string', enum: ['fact', 'history', 'idiom', 'culture', 'proverb', 'word'] },
  title: { type: 'string' },
  target: { type: 'string' },
  native: { type: 'string' },
} as const;

export const REWARD_SCHEMA = {
  type: 'object',
  properties: BASE,
  required: ['kind', 'title', 'target', 'native'],
  additionalProperties: false,
} as const;

/** A milestone day: the same, with a long article and where to go further. */
export const MILESTONE_SCHEMA = {
  type: 'object',
  properties: {
    ...BASE,
    article: { type: 'string' },
    articleNative: { type: 'string' },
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
  required: ['kind', 'title', 'target', 'native', 'article', 'articleNative', 'more'],
  additionalProperties: false,
} as const;
