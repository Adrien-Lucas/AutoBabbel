import { native, target } from '../lang/packs';
import { learnerText, transcript } from './conversation';
import { transcriptText } from './news';
import { isOpen, type Answer, type Evaluation, type Fault, type GradedExercise, type Scores, type Verdict } from './types';

/** Lowercases, drops punctuation and collapses spaces. Keeps diacritics. */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:"“”«»()…¿¡]/g, ' ')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
}

/**
 * Compares a typed answer with the accepted ones. Case, punctuation and
 * spacing are ignored. Missing diacritics give `accent`: still a mistake, but
 * reported apart from a wrong word.
 */
export function gradeText(given: string, accepted: readonly string[]): 'correct' | 'accent' | 'wrong' {
  const g = normalize(given);
  if (g === '') return 'wrong';
  const targets = accepted.map(normalize);
  if (targets.includes(g)) return 'correct';
  const bare = stripDiacritics(g);
  if (targets.some((t) => stripDiacritics(t) === bare)) return 'accent';
  return 'wrong';
}

/** Longest common run of words, in order, between two word lists. */
function commonWords(a: string[], b: string[]): number {
  const row = new Array<number>(b.length + 1).fill(0);
  for (const wa of a) {
    let diagonal = 0;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      row[j] = wa === b[j - 1] ? diagonal + 1 : Math.max(above, row[j - 1]!);
      diagonal = above;
    }
  }
  return row[b.length]!;
}

/**
 * Compares what was typed with what the recording says. Case, punctuation and
 * hyphens are ignored. `partial` when at least 70 % of the words are there in
 * order, diacritics aside.
 */
/** How many words of a recording were written down, in order and diacritics aside. */
export function dictationMatch(given: string, transcript: string): { common: number; total: number } {
  const words = (t: string) => normalize(t.replace(/[-–—]/g, ' ')).split(' ').filter(Boolean).map(stripDiacritics);
  const g = words(given);
  const t = words(transcript);
  return { common: commonWords(g, t), total: Math.max(g.length, t.length) };
}

export function gradeDictation(given: string, transcript: string): 'correct' | 'accent' | 'partial' | 'wrong' {
  const words = (t: string) => normalize(t.replace(/[-–—]/g, ' ')).split(' ').filter(Boolean);
  const g = words(given);
  const t = words(transcript);
  if (g.length === 0) return 'wrong';
  if (g.join(' ') === t.join(' ')) return 'correct';
  const bare = (list: string[]) => list.map(stripDiacritics);
  if (bare(g).join(' ') === bare(t).join(' ')) return 'accent';
  const ratio = commonWords(bare(g), bare(t)) / Math.max(g.length, t.length);
  return ratio >= 0.7 ? 'partial' : 'wrong';
}

function evaluation(verdict: Verdict): Evaluation {
  return { verdict, correct: verdict === 'correct' };
}

/** Grades an exercise that has one checkable answer. Open exercises are left `pending`. */
export function grade(exercise: GradedExercise, answer: Answer): Evaluation {
  if (exercise.type !== answer.type) return evaluation('wrong');
  switch (exercise.type) {
    case 'multiple_choice':
      return evaluation(
        (answer as { choice: number }).choice === exercise.answer ? 'correct' : 'wrong',
      );
    case 'fill_blank':
      return evaluation(gradeText((answer as { text: string }).text, exercise.answers));
    case 'word_order': {
      const given = (answer as { words: string[] }).words.join(' ');
      const accepted = [exercise.words.join(' '), ...exercise.alternatives];
      // Tiles carry their own spelling, so an accent slip cannot happen here.
      if (gradeText(given, accepted) !== 'correct') return evaluation('wrong');
      // Rebuilt at the second attempt: right in the end, but not yet sure.
      return evaluation((answer as { tries?: number }).tries === 2 ? 'partial' : 'correct');
    }
    case 'cloze': {
      const texts = (answer as { texts: string[] }).texts;
      const marks = exercise.answers.map((accepted, i) => gradeText(texts[i] ?? '', accepted));
      const right = marks.filter((m) => m === 'correct').length;
      if (right === marks.length) return evaluation('correct');
      if (marks.every((m) => m !== 'wrong')) return evaluation('accent');
      return evaluation(right * 2 >= marks.length ? 'partial' : 'wrong');
    }
    case 'gender': {
      const picks = (answer as { picks: number[] }).picks;
      const missed = exercise.items.filter((item, i) => picks[i] !== item.answer).length;
      return evaluation(missed === 0 ? 'correct' : missed * 3 <= exercise.items.length ? 'partial' : 'wrong');
    }
    case 'dictation':
      return evaluation(gradeDictation((answer as { text: string }).text, exercise.audio.text));
    case 'matching':
      return evaluation(
        (answer as { mistakes: unknown[] }).mistakes.length === 0 ? 'correct' : 'wrong',
      );
    default:
      return evaluation('pending');
  }
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/**
 * Grades on the device when possible. Returns `null` when the answer needs
 * the AI: an open exercise whose answer is not word for word the model answer.
 */
export function gradeLocally(exercise: GradedExercise, answer: Answer): Evaluation | null {
  if (!isOpen(exercise)) return grade(exercise, answer);
  if (exercise.type === 'free_writing' || exercise.type === 'conversation' || answer.type !== exercise.type) return null;
  const text = (answer as { text: string }).text;
  return gradeText(text, [exercise.reference]) === 'correct' ? evaluation('correct') : null;
}

export const PENDING: Evaluation = { verdict: 'pending', correct: false };
export const SKIPPED: Evaluation = { verdict: 'skipped', correct: false };

/** What the AI needs to grade one open answer. */
export interface GradeInput {
  level: string;
  type: 'translation' | 'error_correction' | 'transform' | 'free_writing' | 'conversation';
  /** For a conversation: the whole exchange, the learner's lines marked « Élève ». */
  conversation?: string;
  /** The instruction given to the learner. */
  task: string;
  /** Sentence to translate or to fix. */
  source?: string;
  reference?: string;
  guidance?: string[];
  minWords?: number;
  /** The exercise was done by ear on this recording: its exact words. */
  heard?: string;
  /** The exercise is about a news bulletin of which only this official summary is known. */
  newsSummary?: string;
  /** Automatic transcript of that bulletin, with times; names and numbers may be wrong. */
  newsTranscript?: string;
  /** The rules of the language, `id : name`, to file each mistake under. */
  skills?: string[];
  answer: string;
}

export function buildGradeInput(exercise: GradedExercise, answer: Answer, level: string, skills: readonly string[] = []): GradeInput {
  return {
    ...gradeInput(exercise, answer, level),
    ...(skills.length > 0 ? { skills: [...skills] } : {}),
    ...(exercise.audio ? { heard: exercise.audio.text } : {}),
    ...(exercise.news ? { newsSummary: exercise.news.summary } : {}),
    ...(exercise.news?.transcript ? { newsTranscript: transcriptText(exercise.news.transcript) } : {}),
  };
}

function gradeInput(exercise: GradedExercise, answer: Answer, level: string): GradeInput {
  const text = 'text' in answer ? answer.text.trim() : '';
  switch (exercise.type) {
    case 'translation':
      return {
        level,
        type: exercise.type,
        task: `Traduire en ${exercise.direction === 'to-target' ? target().name : native().name}`,
        source: exercise.source,
        reference: exercise.reference,
        answer: text,
      };
    case 'error_correction':
      return {
        level,
        type: exercise.type,
        task: `Corriger la faute dans la phrase en ${target().name}`,
        source: exercise.sentence,
        reference: exercise.reference,
        answer: text,
      };
    case 'transform':
      return { level, type: exercise.type, task: exercise.instruction, source: exercise.sentence, reference: exercise.reference, answer: text };
    case 'free_writing':
      return {
        level,
        type: exercise.type,
        task: exercise.instructions,
        guidance: exercise.guidance,
        minWords: exercise.minWords,
        answer: text,
      };
    case 'conversation': {
      const lines = answer.type === 'conversation' ? answer.lines : [];
      return {
        level,
        type: exercise.type,
        task: `Jeu de rôle écrit. ${exercise.scenario} (interlocuteur : ${exercise.partner})`,
        guidance: exercise.goals,
        conversation: transcript(lines, exercise.partner),
        answer: learnerText(lines),
      };
    }
    default:
      throw new Error(`Not an open exercise: ${exercise.type}`);
  }
}

export class GradeFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GradeFormatError';
  }
}

/** Validates the AI's grading of an open answer. */
export function parseGrade(raw: unknown): Evaluation {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new GradeFormatError('La correction n’est pas un objet.');
  }
  const { verdict, corrected, comments } = raw as Record<string, unknown>;
  if (verdict !== 'correct' && verdict !== 'partial' && verdict !== 'wrong') {
    throw new GradeFormatError('Verdict inconnu.');
  }
  const text = typeof corrected === 'string' ? corrected.trim() : '';
  if (verdict !== 'correct' && text === '') {
    throw new GradeFormatError('La correction ne donne pas de version corrigée.');
  }
  const list = Array.isArray(comments)
    ? comments.filter((c): c is string => typeof c === 'string').map((c) => c.trim()).filter(Boolean)
    : [];
  const found = parseFaults((raw as Record<string, unknown>).faults);
  const marks = parseScores((raw as Record<string, unknown>).scores);
  const quality = (raw as Record<string, unknown>).quality;
  return {
    verdict,
    correct: verdict === 'correct',
    corrected: text || undefined,
    // Each mistake reads as a comment too: what was written, what it should be, and why.
    comments: [...found.map((f) => `« ${f.quote} » → « ${f.fix} » : ${f.rule}`), ...list].slice(0, MAX_FAULTS + 1),
    ...(found.length > 0 || Array.isArray((raw as Record<string, unknown>).faults) ? { faults: found } : {}),
    ...(marks ? { scores: marks } : {}),
    ...(typeof quality === 'number' && Number.isFinite(quality) ? { quality: Math.max(0, Math.min(100, Math.round(quality))) } : {}),
  };
}

const MAX_FAULTS = 15;

function parseFaults(raw: unknown): Fault[] {
  if (!Array.isArray(raw)) return [];
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const out: Fault[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const f = item as Record<string, unknown>;
    const quote = text(f.quote);
    const fix = text(f.fix);
    if (!quote || !fix || quote === fix) continue;
    out.push({ quote, fix, rule: text(f.rule), ...(text(f.hint) ? { hint: text(f.hint) } : {}), ...(text(f.skill) ? { skill: text(f.skill) } : {}) });
  }
  return out.slice(0, MAX_FAULTS);
}

/** Marks out of 5. All zero means the answer was not a text to mark. */
function parseScores(raw: unknown): Scores | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const mark = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5, Math.round(v))) : 0);
  const scores = { message: mark(r.message), grammar: mark(r.grammar), vocabulary: mark(r.vocabulary) };
  return scores.message + scores.grammar + scores.vocabulary > 0 ? scores : undefined;
}
