import { countWords, gradeText, type GradeInput } from '../domain/grading';
import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';
import { DEMO_LESSONS } from './demo-lessons';
import type { AiProvider } from './provider';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Offline stand-in for the AI: fixed lessons, recap written from the facts. */
export class DemoProvider implements AiProvider {
  readonly name = 'demo';

  constructor(private readonly delayMs = 0) {}

  async generateLesson(context: LessonContext): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    const lesson = DEMO_LESSONS[context.lessonsCompleted % DEMO_LESSONS.length];
    return structuredClone(lesson);
  }

  async generateRecap(input: RecapInput): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    const accents = input.mistakes.some((m) => m.verdict === 'accent');
    if (input.mistakes.length === 0) {
      const { correct, total } = input.score;
      return {
        summary: `Sans faute, ${correct} sur ${total} ! Tu maîtrises « ${input.title} ».`,
        mistakes: [],
        advice: ['Continue sur ta lancée : la régularité fait toute la différence.'],
        weakPoints: [],
      };
    }
    const advice = ['Relis à voix haute les phrases corrigées : l’oreille retient mieux que l’œil.'];
    if (accents) {
      advice.unshift('Les lettres å, ä et ö sont des lettres à part entière : prends le temps de les taper.');
    }
    return {
      summary: 'Bon travail ! Quelques points à revoir, rien d’inquiétant.',
      mistakes: input.mistakes.map((m) => ({
        exerciseId: m.exerciseId,
        explanation: m.explanation,
      })),
      advice,
      weakPoints: accents ? ['accents å, ä, ö', input.title] : [input.title],
    };
  }

  /** Crude stand-in for AI grading: compares with the model answer, or counts words. */
  async gradeAnswer(input: GradeInput): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    if (input.type === 'free_writing') {
      const words = countWords(input.answer);
      const min = input.minWords ?? 1;
      if (words >= min) {
        return {
          verdict: 'correct',
          corrected: input.answer,
          comments: ['Mode démo : ton texte n’est pas réellement corrigé. Ajoute une clé API pour une vraie correction.'],
        };
      }
      return {
        verdict: 'partial',
        corrected: input.answer,
        comments: [`Ton texte est trop court : ${words} mots sur les ${min} demandés.`],
      };
    }
    const reference = input.reference ?? '';
    const verdict = gradeText(input.answer, [reference]);
    if (verdict === 'correct') return { verdict: 'correct', corrected: reference, comments: [] };
    if (verdict === 'accent') {
      return {
        verdict: 'partial',
        corrected: reference,
        comments: ['Il ne manque que les accents : å, ä et ö sont des lettres à part entière.'],
      };
    }
    return {
      verdict: 'wrong',
      corrected: reference,
      comments: ['Mode démo : seule la réponse modèle est acceptée. Avec une clé API, l’IA accepte les autres formulations correctes.'],
    };
  }
}
