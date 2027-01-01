import type { AssessmentInput } from '../domain/assess';
import { t } from '../i18n';
import type { ConverseInput } from '../domain/conversation';
import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
import type { RecapInput } from '../domain/recap';
import type { ReflectionInput } from '../domain/reflection';
import type { RewardInput } from '../domain/reward';
import type { LessonContext } from '../domain/summary';
import type { WordInput } from '../domain/word';
import { extractJson, plainJsonInstruction } from './claude';
import { conversePrompt, REPLY_SCHEMA } from './conversation-prompt';
import { assessPrompt, evaluationPrompt, gradePrompt, lessonPrompt, recapPrompt, reflectionPrompt, testStagePrompt, tutorSystem } from './prompts';
import { AiError, logAiError, type AiProvider, type WriterPlan } from './provider';
import { rewardPrompt } from './reward-prompt';
import { MILESTONE_SCHEMA, REWARD_SCHEMA } from './reward-schema';
import { ASSESSMENT_SCHEMA, EVALUATION_SCHEMA, GRADE_SCHEMA, LESSON_SCHEMA, PLAN_SCHEMA, RECAP_SCHEMA, TEST_STAGE_SCHEMA } from './schemas';
import { PICTURES_SCHEMA, picturesPrompt, WORD_SCHEMA, wordPrompt } from './word-prompt';

/** A service that speaks the « chat completions » protocol: OpenAI and DeepSeek. */
export interface CompatService {
  name: 'openai' | 'deepseek';
  base: string;
  /**
   * Model names by order of preference, for lessons and for the simple tasks.
   * These services rename their models often: the first one the key can use is taken.
   */
  main: string[];
  light: string[];
}

export const OPENAI: CompatService = {
  name: 'openai',
  base: 'https://api.openai.com/v1',
  main: ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-5.6-terra', 'gpt-5.6-sol'],
  light: ['gpt-6-luna', 'gpt-5.6-luna', 'gpt-5.4-mini', 'gpt-5.4-nano'],
};

export const DEEPSEEK: CompatService = {
  name: 'deepseek',
  base: 'https://api.deepseek.com',
  main: ['deepseek-pro', 'deepseek-v4-pro', 'deepseek-reasoner'],
  light: ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-chat'],
};

export interface HttpAnswer {
  status: number;
  body: unknown;
}
/** Sends one request. The Android app passes its own, which is not held back by the browser's cross-site rules. */
export type Http = (method: 'GET' | 'POST', url: string, headers: Record<string, string>, body?: unknown) => Promise<HttpAnswer>;

export const browserHttp: Http = async (method, url, headers, body) => {
  const response = await fetch(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json().catch(() => undefined) };
};

/** The first preferred model the service lists, or the first preference when the list is unknown. */
export function pickModel(preferred: string[], available: string[]): string {
  return preferred.find((id) => available.includes(id)) ?? preferred[0]!;
}

const messageOf = (body: unknown): string | undefined => (body as { error?: { message?: string } } | undefined)?.error?.message;

export class CompatProvider implements AiProvider {
  readonly name: 'openai' | 'deepseek';
  private models?: Promise<string[]>;

  constructor(
    private readonly service: CompatService,
    private readonly apiKey: string,
    private readonly http: Http = browserHttp,
  ) {
    this.name = service.name;
  }

  planLesson(input: ReflectionInput): Promise<unknown> {
    return this.ask(reflectionPrompt(input), PLAN_SCHEMA);
  }
  generateLesson(context: LessonContext, plan?: WriterPlan): Promise<unknown> {
    return this.ask(lessonPrompt(context, plan), LESSON_SCHEMA);
  }
  generateRecap(input: RecapInput): Promise<unknown> {
    return this.ask(recapPrompt(input), RECAP_SCHEMA, true);
  }
  gradeAnswer(input: GradeInput): Promise<unknown> {
    return this.ask(gradePrompt(input), GRADE_SCHEMA, input.type === 'translation' || input.type === 'transform');
  }
  generateTestStage(input: StageInput): Promise<unknown> {
    return this.ask(testStagePrompt(input), TEST_STAGE_SCHEMA);
  }
  evaluateTest(input: EvaluationInput): Promise<unknown> {
    return this.ask(evaluationPrompt(input), EVALUATION_SCHEMA);
  }
  generateReward(input: RewardInput): Promise<unknown> {
    return this.ask(rewardPrompt(input), input.milestone ? MILESTONE_SCHEMA : REWARD_SCHEMA);
  }
  assessLevels(input: AssessmentInput): Promise<unknown> {
    return this.ask(assessPrompt(input), ASSESSMENT_SCHEMA);
  }

  explainWord(input: WordInput): Promise<unknown> {
    return this.ask(wordPrompt(input), WORD_SCHEMA, true);
  }
  pictureWords(words: { target: string; native: string }[]): Promise<unknown> {
    return this.ask(picturesPrompt(words), PICTURES_SCHEMA, true);
  }
  converse(input: ConverseInput): Promise<unknown> {
    return this.ask(conversePrompt(input), REPLY_SCHEMA, true);
  }

  private get headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' };
  }

  /** The models this key can use, asked once. An empty list when the service does not say. */
  private available(): Promise<string[]> {
    return (this.models ??= this.http('GET', `${this.service.base}/models`, this.headers).then(
      (answer) => {
        const data = (answer.body as { data?: { id?: unknown }[] } | undefined)?.data;
        return answer.status === 200 && Array.isArray(data) ? data.map((m) => m.id).filter((id): id is string => typeof id === 'string') : [];
      },
      () => [],
    ));
  }

  private async ask(prompt: string, schema: object, light = false): Promise<unknown> {
    const model = pickModel(light ? this.service.light : this.service.main, await this.available());
    let answer: HttpAnswer;
    try {
      answer = await this.http('POST', `${this.service.base}/chat/completions`, this.headers, {
        model,
        messages: [
          { role: 'system', content: tutorSystem() },
          { role: 'user', content: `${prompt}\n\n${plainJsonInstruction(schema)}` },
        ],
        response_format: { type: 'json_object' },
      });
    } catch (cause) {
      throw new AiError(t('Connexion impossible. Vérifie ton réseau.'), { cause });
    }
    if (answer.status !== 200) throw this.failure(answer, model);
    const choice = (answer.body as { choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown } }[] } | undefined)?.choices?.[0];
    if (choice?.finish_reason === 'content_filter' || choice?.message?.refusal) throw new AiError(t('L’IA a refusé de répondre à cette demande.'));
    if (choice?.finish_reason === 'length') throw new AiError(t('La réponse de l’IA a été coupée. Réessaie.'));
    return extractJson(typeof choice?.message?.content === 'string' ? choice.message.content : '');
  }

  private failure(answer: HttpAnswer, model: string): AiError {
    const detail = messageOf(answer.body);
    if (answer.status === 401) return new AiError(t('Clé API refusée. Vérifie-la dans les réglages.'));
    if (answer.status === 402) return new AiError(t('Le crédit de ton compte IA est épuisé. Recharge-le sur le site du service.'));
    if (answer.status === 429) return new AiError(detail ? t('Trop de requêtes, ou crédit épuisé : {detail}', { detail }) : t('Trop de requêtes, ou crédit épuisé. Réessaie dans une minute.'));
    logAiError(`${this.service.name} ${model} ${answer.status} : ${detail ?? ''}`);
    if (answer.status === 403) return new AiError(detail ? t('Accès refusé par le service IA : {detail}', { detail }) : t('Accès refusé par le service IA.'));
    return new AiError(detail ? t('Erreur du service IA ({code}) : {detail}', { code: answer.status, detail }) : t('Erreur du service IA ({code}).', { code: answer.status }));
  }
}
