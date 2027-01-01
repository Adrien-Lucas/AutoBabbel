import type { AssessmentInput } from '../domain/assess';
import { t } from '../i18n';
import { MODEL_IDS } from '../domain/types';
import type { ConverseInput } from '../domain/conversation';
import { conversePrompt, REPLY_SCHEMA } from './conversation-prompt';
import type { WordInput } from '../domain/word';
import { PICTURES_SCHEMA, picturesPrompt, WORD_SCHEMA, wordPrompt } from './word-prompt';
import type { RewardInput } from '../domain/reward';
import { rewardPrompt } from './reward-prompt';
import { MILESTONE_SCHEMA, REWARD_SCHEMA } from './reward-schema';
import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';
import type { ReflectionInput } from '../domain/reflection';
import { assessPrompt, evaluationPrompt, gradePrompt, lessonPrompt, recapPrompt, reflectionPrompt, testStagePrompt, tutorSystem } from './prompts';
import { AiError, logAiError, type AiProvider, type WriterPlan } from './provider';
import { ASSESSMENT_SCHEMA, EVALUATION_SCHEMA, GRADE_SCHEMA, LESSON_SCHEMA, PLAN_SCHEMA, RECAP_SCHEMA, TEST_STAGE_SCHEMA } from './schemas';

/** Writes the recap, explains a touched word and plays the partner in a conversation. */
export const LIGHT_MODEL = 'claude-haiku-5-5';

/** Used when no model is given: the app's default choice. */
export const CLAUDE_MODEL = MODEL_IDS.sonnet;

type Effort = 'low' | 'medium' | 'high';

/**
 * Calls the Claude API straight from the device with the user's own key.
 * The SDK is loaded on demand so it does not weigh on app start.
 */
/** Thrown to go straight to the plain-JSON request. */
class NotStrict extends Error {}

export class ClaudeProvider implements AiProvider {
  readonly name = 'claude';

  constructor(
    private readonly apiKey: string,
    /** For comparisons: another model, and a hook told the tokens each answer used. */
    private readonly options: { model?: string; onUsage?: (usage: { input_tokens: number; output_tokens: number }) => void } = {},
  ) {}

  planLesson(input: ReflectionInput): Promise<unknown> {
    return this.ask(reflectionPrompt(input), PLAN_SCHEMA, 'high');
  }

  generateLesson(context: LessonContext, plan?: WriterPlan, onText?: (chars: number) => void): Promise<unknown> {
    // The lesson format is too large for the API's strict mode (it answers 400): asked as plain JSON, checked by the app.
    return this.ask(lessonPrompt(context, plan), LESSON_SCHEMA, 'high', onText, false);
  }

  generateRecap(input: RecapInput): Promise<unknown> {
    return this.ask(recapPrompt(input), RECAP_SCHEMA, 'low', undefined, true, true);
  }

  gradeAnswer(input: GradeInput): Promise<unknown> {
    // A translation is checked against a model answer: the small model does it, faster and cheaper.
    return this.ask(gradePrompt(input), GRADE_SCHEMA, 'low', undefined, true, input.type === 'translation' || input.type === 'transform');
  }

  generateTestStage(input: StageInput): Promise<unknown> {
    return this.ask(testStagePrompt(input), TEST_STAGE_SCHEMA, 'medium');
  }

  evaluateTest(input: EvaluationInput): Promise<unknown> {
    return this.ask(evaluationPrompt(input), EVALUATION_SCHEMA, 'medium');
  }

  generateReward(input: RewardInput): Promise<unknown> {
    // A milestone is a long article: more care, and no strict format, which long free text does not need.
    return input.milestone ? this.ask(rewardPrompt(input), MILESTONE_SCHEMA, 'medium', undefined, false) : this.ask(rewardPrompt(input), REWARD_SCHEMA, 'low');
  }

  assessLevels(input: AssessmentInput): Promise<unknown> {
    return this.ask(assessPrompt(input), ASSESSMENT_SCHEMA, 'medium');
  }

  explainWord(input: WordInput): Promise<unknown> {
    return this.ask(wordPrompt(input), WORD_SCHEMA, 'low', undefined, true, true);
  }

  pictureWords(words: { target: string; native: string }[]): Promise<unknown> {
    return this.ask(picturesPrompt(words), PICTURES_SCHEMA, 'low', undefined, true, true);
  }

  converse(input: ConverseInput): Promise<unknown> {
    return this.ask(conversePrompt(input), REPLY_SCHEMA, 'low', undefined, true, true);
  }

  /** With `onText`, the answer is received as it is written and its length so far is reported. */
  private async ask(prompt: string, schema: { type: 'object' }, effort: Effort, onText?: (chars: number) => void, strict = true, light = false): Promise<unknown> {
    const [{ default: Anthropic }, { jsonSchemaOutputFormat }] = await Promise.all([
      import('@anthropic-ai/sdk'),
      import('@anthropic-ai/sdk/helpers/json-schema'),
    ]);
    // Single-user app: the key is the user's own and never leaves this device.
    const client = new Anthropic({
      apiKey: this.apiKey,
      dangerouslyAllowBrowser: true,
      // The SDK sends the key as a bearer token, which the API did not accept from a browser.
      defaultHeaders: { 'x-api-key': this.apiKey },
    });

    const request = {
      // Simple tasks (recap, a word, a line of conversation) go to the small, cheaper model.
      model: light ? LIGHT_MODEL : (this.options.model ?? CLAUDE_MODEL),
      // Thinking counts towards this limit; kept under the size the SDK accepts without streaming.
      max_tokens: 20000,
      // If the model declines, the API reruns the request on its default fallback model.
      // The small model has no such fallback.
      ...(light ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      system: tutorSystem(),
    };
    const check = (stop: string | null) => {
      if (stop === 'refusal') throw new AiError(t('L’IA a refusé de répondre à cette demande.'));
      if (stop === 'max_tokens') throw new AiError(t('La réponse de l’IA a été coupée. Réessaie.'));
    };

    const textOf = (content: { type: string; text?: string }[]) => content.map((block) => (block.type === 'text' ? (block.text ?? '') : '')).join('');
    /**
     * Sends the request and reads the answer as it is written, reporting its length.
     * Undefined when the answer could not be read that way: the caller then asks the plain way.
     */
    const streamed = async (body: Parameters<typeof client.beta.messages.stream>[0]): Promise<string | undefined> => {
      try {
        let chars = 0;
        const stream = client.beta.messages.stream(body);
        stream.on('text', (delta) => onText?.((chars += delta.length)));
        const final = await stream.finalMessage();
        this.options.onUsage?.(final.usage);
        check(final.stop_reason);
        return textOf(final.content);
      } catch (error) {
        if (error instanceof AiError || error instanceof Anthropic.APIError) throw error;
        const why = `flux illisible : ${error instanceof Error ? `${error.name} ${error.message}` : String(error)}`.slice(0, 300);
        logAiError(why);
        console.warn(why);
        onText?.(0);
        return undefined;
      }
    };

    try {
      try {
        if (!strict) throw new NotStrict();
        if (onText) {
          const text = await streamed({
            ...request,
            messages: [{ role: 'user', content: prompt }],
            output_config: { effort, format: jsonSchemaOutputFormat(schema) },
          });
          if (text !== undefined) return extractJson(text);
        }
        const response = await client.beta.messages.parse({
          ...request,
          messages: [{ role: 'user', content: prompt }],
          output_config: { effort, format: jsonSchemaOutputFormat(schema) },
        });
        this.options.onUsage?.(response.usage);
        check(response.stop_reason);
        return response.parsed_output;
      } catch (error) {
        if (!(error instanceof NotStrict) && !(error instanceof Anthropic.BadRequestError)) throw error;
        // The API rejected the request, possibly the output schema: ask again for plain JSON,
        // which the app validates itself anyway.
        if (!(error instanceof NotStrict)) {
          const why = `400 (format strict) : ${apiMessage(error) ?? error.message}`.slice(0, 400);
          logAiError(why);
          console.warn(why);
        }
        const plain = {
          ...request,
          messages: [{ role: 'user' as const, content: `${prompt}\n\n${plainJsonInstruction(schema)}` }],
          output_config: { effort },
        };
        const text = onText ? await streamed(plain) : undefined;
        if (text !== undefined) return extractJson(text);
        const response = await client.beta.messages.create(plain);
        this.options.onUsage?.(response.usage);
        check(response.stop_reason);
        return extractJson(textOf(response.content));
      }
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (error instanceof Anthropic.AuthenticationError) {
        throw new AiError(t('Clé API refusée. Vérifie-la dans les réglages.'), { cause: error });
      }
      if (error instanceof Anthropic.PermissionDeniedError) {
        // Covers a key without access to the model and an organisation network policy.
        const detail = apiMessage(error);
        throw new AiError(detail ? t('Accès refusé par le service IA : {detail}', { detail }) : t('Accès refusé par le service IA.'), { cause: error });
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new AiError(t('Trop de requêtes pour le moment. Réessaie dans une minute.'), { cause: error });
      }
      if (error instanceof Anthropic.APIConnectionError) {
        throw new AiError(t('Connexion impossible. Vérifie ton réseau.'), { cause: error });
      }
      if (error instanceof Anthropic.APIError) {
        const detail = apiMessage(error);
        logAiError(`${error.status ?? '?'} : ${detail ?? error.message}`);
        throw new AiError(detail ? t('Erreur du service IA ({code}) : {detail}', { code: error.status ?? '?', detail }) : t('Erreur du service IA ({code}).', { code: error.status ?? '?' }), { cause: error });
      }
      throw new AiError(t('La génération a échoué.'), { cause: error });
    }
  }
}

/** The API's own explanation of an error, when it gave one. */
function apiMessage(error: { error?: unknown }): string | undefined {
  return (error.error as { error?: { message?: string } } | undefined)?.error?.message;
}

export function plainJsonInstruction(schema: object): string {
  return `Réponds uniquement par un objet JSON valide, sans texte autour ni bloc de code, conforme à ce schéma JSON (toutes les propriétés listées dans "required" sont obligatoires) :\n${JSON.stringify(schema)}`;
}

/** Reads the JSON object out of a free-text answer. */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new AiError(t('La réponse de l’IA est inutilisable. Réessaie.'));
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch (cause) {
    throw new AiError(t('La réponse de l’IA est inutilisable. Réessaie.'), { cause });
  }
}
