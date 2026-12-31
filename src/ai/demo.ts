import type { ConverseInput } from '../domain/conversation';
import type { RewardInput } from '../domain/reward';
import { countWords, gradeText, type GradeInput } from '../domain/grading';
import { localEstimate, shiftLevel, type EvaluationInput, type StageInput } from '../domain/placement';
import { CEFR_LEVELS, type Cefr } from '../domain/types';
import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';
import { AiError, type AiProvider } from './provider';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Offline stand-in for the AI: fixed lessons, recap written from the facts. */
export class DemoProvider implements AiProvider {
  readonly name = 'demo';

  constructor(private readonly delayMs = 0) {}

  /** The demo has no tutor: the app skips the reflection for it. */
  async planLesson(): Promise<unknown> {
    return null;
  }

  async generateLesson(context: LessonContext): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    const { DEMO_LESSONS } = await import('./demo-lessons');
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
  /** Without a key the partner only keeps the exchange going with stock lines. */
  async converse(input: ConverseInput): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    if (input.turnsLeft === 0) return { reply: 'Tack för pratstunden. Hej då!' };
    const stock = ['Jaha, vad intressant! Kan du berätta mer?', 'Jag förstår. Och sedan?', 'Okej! Vad tycker du om det?', 'Vad bra. Något mer?'];
    return { reply: stock[input.lines.filter((l) => l.who === 'learner').length % stock.length] };
  }

  async assessLevels(): Promise<unknown> {
    throw new Error('no assessment in demo mode');
  }

  async explainWord(): Promise<unknown> {
    throw new AiError('Sans clé API, seuls les mots du vocabulaire de la leçon peuvent être révélés.');
  }

  async gradeAnswer(input: GradeInput): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    if (input.type === 'conversation') {
      return {
        verdict: 'correct',
        corrected: input.answer,
        comments: ['Mode démo : ta conversation n’est pas réellement corrigée. Ajoute une clé API pour une vraie correction.'],
      };
    }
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

  /** Picks unused built-in questions at the target level, then at the nearest levels. */
  async generateTestStage(input: StageInput): Promise<unknown> {
    const { DEMO_FREE_WRITING, DEMO_TEST_BANK } = await import('./demo-test');
    if (this.delayMs) await wait(this.delayMs);
    const asked = new Set(input.previous.map((p) => p.question));
    const text = (e: Record<string, unknown>) => {
      const main = String(e.type === 'fill_blank' ? e.sentence : e.prompt);
      return e.type === 'multiple_choice' && e.question ? `${main} — ${String(e.question)}` : main;
    };
    const byDistance = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]
      .map((d) => CEFR_LEVELS[CEFR_LEVELS.indexOf(input.targetLevel) + d])
      .filter((l): l is Cefr => l !== undefined);
    const questions: unknown[] = [];
    const closed = input.withFreeWriting ? input.count - 1 : input.count;
    for (const level of byDistance) {
      for (const item of DEMO_TEST_BANK[level]) {
        if (questions.length >= closed) break;
        if (!asked.has(text(item.exercise))) questions.push({ level, ...structuredClone(item) });
      }
    }
    if (input.withFreeWriting) {
      questions.push({ level: shiftLevel(input.targetLevel, 0), ...structuredClone(DEMO_FREE_WRITING) });
    }
    return { questions };
  }

  async evaluateTest(input: EvaluationInput): Promise<unknown> {
    if (this.delayMs) await wait(this.delayMs);
    const { level, justification, skills } = localEstimate(input.items, '');
    return { level, justification, skills };
  }

  async generateReward(input: RewardInput): Promise<unknown> {
    // Built-in content is loaded on demand: with an API key it is never needed.
    const { DEMO_REWARDS } = await import('./demo-rewards');
    if (this.delayMs) await wait(this.delayMs);
    const seen = new Set(input.previous);
    const pick = await this.pickReward(input, seen);
    if (!input.milestone) return pick;
    // A milestone comes with a long read: here, the built-in texts put together.
    return {
      ...pick,
      article: DEMO_REWARDS.slice(0, 5).map((r) => `### ${r.title}\n\n${r.target}`).join('\n\n'),
      articleNative: DEMO_REWARDS.slice(0, 5).map((r) => r.native).join(' '),
      more: [{ label: 'Des vidéos sur le fika', site: 'youtube', query: 'svensk fika' }],
    };
  }

  private async pickReward(input: RewardInput, seen: Set<string>): Promise<Record<string, unknown>> {
    const { DEMO_REWARDS } = await import('./demo-rewards');
    return DEMO_REWARDS.find((r) => !seen.has(r.title)) ?? {
      ...DEMO_REWARDS[input.previous.length % DEMO_REWARDS.length]!,
      title: `${DEMO_REWARDS[input.previous.length % DEMO_REWARDS.length]!.title} (${input.previous.length + 1})`,
    };
  }
}
