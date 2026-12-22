/** One line of a conversation exercise. */
export interface Line {
  who: 'tutor' | 'learner';
  text: string;
}

/** What the AI is given to say its next line. */
export interface ConverseInput {
  level: string;
  /** The situation and the learner's role, in French. */
  scenario: string;
  /** Who the tutor plays. */
  partner: string;
  goals: string[];
  /** The conversation so far, ending with the learner's line. */
  lines: Line[];
  /** Replies the learner still has to write after this one. 0: say goodbye. */
  turnsLeft: number;
}

export const MIN_TURNS = 2;
export const MAX_TURNS = 6;

export class ConversationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConversationError';
  }
}

/** Reads the tutor's next line from the AI's answer. */
export function parseReply(raw: unknown): string {
  const reply = typeof raw === 'object' && raw !== null ? (raw as { reply?: unknown }).reply : undefined;
  if (typeof reply !== 'string' || !reply.trim()) throw new ConversationError('no reply');
  return reply.trim().slice(0, 600);
}

/** The conversation as text, for the grader and the recap. */
export const transcript = (lines: readonly Line[], partner = 'Interlocuteur'): string =>
  lines.map((l) => `${l.who === 'tutor' ? partner : 'Élève'} : ${l.text}`).join('\n');

export const learnerText = (lines: readonly Line[]): string =>
  lines
    .filter((l) => l.who === 'learner')
    .map((l) => l.text)
    .join('\n');

export const learnerTurns = (lines: readonly Line[]): number => lines.filter((l) => l.who === 'learner').length;
