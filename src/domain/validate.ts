import { MAX_TURNS, MIN_TURNS } from './conversation';
import { BLANK } from './describe';
import { normalize } from './grading';
import { imageHint } from './image';
import type { AudioClip, NewsBroadcast, Cefr, Exercise, ImageHint, Lesson, WordPair } from './types';

/** The AI answer cannot be used as a lesson at all. */
export class LessonFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LessonFormatError';
  }
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(str).filter((s) => s !== '') : [];

const withImage = (v: unknown) => {
  const image = imageHint(v);
  return image ? { image } : {};
};

function pairs(v: unknown, plurals = false): WordPair[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .map((p) => ({ target: str(p.target), native: str(p.native), ...(plurals && str(p.plural) ? { plural: str(p.plural) } : {}), ...withImage(p.image) }))
    .filter((p) => p.target !== '' && p.native !== '');
}

/** Ids of the rules an exercise works on. Which ones exist is checked where they are used. */
const tags = (v: unknown): string[] => [...new Set(strings(v).filter((s) => /^[a-z0-9-]{2,40}$/.test(s)))].slice(0, 3);

function unique(items: string[]): boolean {
  return new Set(items.map(normalize)).size === items.length;
}

type Draft = Exercise extends infer E ? (E extends Exercise ? Omit<E, 'id'> : never) : never;

/**
 * Returns the cleaned exercise, or `null` when it is unknown or unusable.
 * `clips` are the recordings an exercise may refer to by its `clip` field: an
 * exercise built on a recording that does not exist is unusable.
 */
export function parseExercise(
  raw: unknown,
  clips?: ReadonlyMap<string, AudioClip>,
  broadcasts?: ReadonlyMap<string, NewsBroadcast>,
): Draft | null {
  if (!isObj(raw)) return null;
  const wanted = str(raw.clip);
  const audio = wanted ? clips?.get(wanted) : undefined;
  if (wanted && !audio) return null;
  if (raw.type === 'dictation') {
    const prompt = str(raw.prompt);
    if (!audio || !prompt) return null;
    return {
      type: 'dictation',
      prompt,
      audio,
      translation: str(raw.translation) || undefined,
      explanation: str(raw.explanation) || undefined,
      ...(tags(raw.skills).length > 0 ? { skills: tags(raw.skills) } : {}),
    };
  }
  const bulletin = str(raw.news);
  const news = bulletin ? broadcasts?.get(bulletin) : undefined;
  if (bulletin && !news) return null;
  const draft = parseSilent(raw);
  // A note is read, not listened to. One sound per exercise: a recording comes before a bulletin.
  if (!draft || draft.type === 'note') return draft;
  const tagged = tags(raw.skills);
  const repair = /^[a-z0-9]{1,12}$/.test(str(raw.repair)) ? str(raw.repair) : '';
  const withTags = { ...draft, ...(tagged.length > 0 ? { skills: tagged } : {}), ...(repair ? { repair } : {}), ...withImage(raw.image) };
  return audio ? { ...withTags, audio } : news ? { ...withTags, news } : withTags;
}

function parseSilent(raw: Obj): Draft | null {
  const prompt = str(raw.prompt);
  const explanation = str(raw.explanation) || undefined;

  switch (raw.type) {
    case 'note': {
      const title = str(raw.title);
      const body = str(raw.body);
      if (!title || !body) return null;
      return { type: 'note', prompt, title, body, examples: pairs(raw.examples) };
    }
    case 'multiple_choice': {
      const options = strings(raw.options);
      const answer = raw.answer;
      if (!prompt || options.length < 2 || options.length > 6 || !unique(options)) return null;
      if (typeof answer !== 'number' || !Number.isInteger(answer)) return null;
      if (answer < 0 || answer >= options.length) return null;
      // Pictures stand for the options one for one, or not at all.
      const shown = Array.isArray(raw.pictures) ? raw.pictures.map(imageHint) : [];
      const pictures = shown.length === options.length && shown.every((p) => p !== undefined) ? (shown as ImageHint[]) : undefined;
      return {
        type: 'multiple_choice',
        prompt,
        explanation,
        question: str(raw.question) || undefined,
        options,
        ...(pictures ? { pictures } : {}),
        answer,
      };
    }
    case 'fill_blank': {
      const sentence = str(raw.sentence);
      const answers = strings(raw.answers);
      if (!prompt || answers.length === 0) return null;
      if (sentence.split(BLANK).length !== 2) return null;
      const options = strings(raw.options);
      if (options.length > 0) {
        const accepted = answers.map(normalize);
        if (options.length < 2 || !unique(options)) return null;
        if (!options.some((o) => accepted.includes(normalize(o)))) return null;
      }
      return {
        type: 'fill_blank',
        prompt,
        explanation,
        sentence,
        answers,
        options: options.length > 0 ? options : undefined,
        translation: str(raw.translation) || undefined,
      };
    }
    case 'word_order': {
      const source = str(raw.source);
      const words = strings(raw.words);
      if (!prompt || !source || words.length < 2) return null;
      return {
        type: 'word_order',
        prompt,
        explanation,
        source,
        words,
        distractors: strings(raw.distractors),
        alternatives: strings(raw.alternatives),
      };
    }
    case 'matching': {
      const list = pairs(raw.pairs);
      if (!prompt || list.length < 2 || list.length > 6) return null;
      if (!unique(list.map((p) => p.target)) || !unique(list.map((p) => p.native))) return null;
      return { type: 'matching', prompt, explanation, pairs: list };
    }
    case 'translation': {
      const source = str(raw.source);
      const reference = str(raw.reference);
      if (!prompt || !source || !reference) return null;
      return {
        type: 'translation',
        prompt,
        explanation,
        direction: raw.direction === 'to-native' ? 'to-native' : 'to-target',
        source,
        reference,
      };
    }
    case 'error_correction': {
      const sentence = str(raw.sentence);
      const reference = str(raw.reference);
      if (!prompt || !sentence || !reference) return null;
      // A sentence identical to its correction has nothing to fix.
      if (normalize(sentence) === normalize(reference)) return null;
      return { type: 'error_correction', prompt, explanation, sentence, reference };
    }
    case 'transform': {
      const sentence = str(raw.sentence);
      const instruction = str(raw.instruction);
      const reference = str(raw.reference);
      if (!prompt || !sentence || !instruction || !reference) return null;
      if (normalize(sentence) === normalize(reference)) return null;
      return { type: 'transform', prompt, explanation, sentence, instruction, reference };
    }
    case 'cloze': {
      const text = str(raw.text);
      const gaps = text.split(BLANK).length - 1;
      const answers = (Array.isArray(raw.answers) ? raw.answers : []).map((a) => strings(a));
      // One gap is a fill_blank; a text riddled with gaps cannot be read.
      if (!prompt || gaps < 2 || gaps > 8 || answers.length !== gaps || answers.some((a) => a.length === 0)) return null;
      return { type: 'cloze', prompt, explanation, text, answers, translation: str(raw.translation) || undefined };
    }
    case 'free_writing': {
      const instructions = str(raw.instructions);
      if (!prompt || !instructions) return null;
      const wanted = typeof raw.minWords === 'number' ? Math.round(raw.minWords) : 10;
      return {
        type: 'free_writing',
        prompt,
        explanation,
        instructions,
        guidance: strings(raw.guidance),
        minWords: Math.min(150, Math.max(3, wanted)),
      };
    }
    case 'conversation': {
      const scenario = str(raw.scenario);
      const opening = str(raw.opening);
      if (!prompt || !scenario || !opening) return null;
      const wanted = typeof raw.turns === 'number' ? Math.round(raw.turns) : 3;
      return {
        type: 'conversation',
        prompt,
        explanation,
        scenario,
        partner: str(raw.partner) || 'Interlocuteur',
        goals: strings(raw.goals),
        opening,
        turns: Math.min(MAX_TURNS, Math.max(MIN_TURNS, wanted)),
      };
    }
    default:
      // Unknown exercise types are skipped, never fatal.
      return null;
  }
}

export interface ParsedLesson {
  lesson: Lesson;
  /** Exercises dropped because their type is unknown or their content unusable. */
  skipped: number;
}

/** Turns the raw AI output into a lesson. Throws when nothing usable remains. */
export function parseLesson(
  raw: unknown,
  meta: { day: string; level: Cefr; createdAt?: string },
  clips?: ReadonlyMap<string, AudioClip>,
  broadcasts?: ReadonlyMap<string, NewsBroadcast>,
): ParsedLesson {
  if (!isObj(raw)) throw new LessonFormatError('La réponse n’est pas un objet.');
  const title = str(raw.title);
  if (!title) throw new LessonFormatError('La leçon n’a pas de titre.');
  if (!Array.isArray(raw.exercises)) {
    throw new LessonFormatError('La leçon n’a pas d’exercices.');
  }

  const exercises: Exercise[] = [];
  let skipped = 0;
  for (const item of raw.exercises) {
    const draft = parseExercise(item, clips, broadcasts);
    if (draft) exercises.push({ ...draft, id: `e${exercises.length + 1}` } as Exercise);
    else skipped++;
  }
  if (!exercises.some((e) => e.type !== 'note')) {
    throw new LessonFormatError('La leçon ne contient aucun exercice utilisable.');
  }

  return {
    skipped,
    lesson: {
      day: meta.day,
      createdAt: meta.createdAt ?? new Date().toISOString(),
      level: meta.level,
      title,
      theme: str(raw.theme),
      objectives: strings(raw.objectives),
      topics: strings(raw.topics),
      vocabulary: pairs(raw.vocabulary, true),
      exercises,
    },
  };
}
