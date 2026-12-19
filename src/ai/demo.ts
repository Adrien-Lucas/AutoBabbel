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
}
