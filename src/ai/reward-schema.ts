export const REWARD_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['fact', 'history', 'idiom', 'culture', 'proverb', 'word'] },
    title: { type: 'string' },
    sv: { type: 'string' },
    fr: { type: 'string' },
  },
  required: ['kind', 'title', 'sv', 'fr'],
  additionalProperties: false,
} as const;
