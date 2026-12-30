/**
 * Writes today's lesson ahead of time, on GitHub, from the copy of the
 * learner's file the phone left in data/dossier.json. The result goes to
 * data/prepared.json, which the app picks up. Built and run by
 * .github/workflows/reminder.yml. Prints nothing from the file.
 *
 *   ANTHROPIC_KEY      the Claude API key
 *   REMINDER_CONFIG    read only for the learner's time zone, so "today" is their day
 *   LESSON_TZ          a time zone given directly, for a dry run
 *   DOSSIER, PREPARED  optional paths, for a dry run on a sample file
 *   TRIAL_MODEL        a trial with another model: always writes, and prints the lesson and the tokens used
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ClaudeProvider } from '../src/ai/claude';
import type { Clip } from '../src/domain/listening';
import { fetchNews } from '../src/domain/news';
import { prepareLesson } from '../src/logic/prepare';
import { modelId } from '../src/domain/types';
import { parseBackup } from '../src/storage/backup';

function timeZone(config: string | undefined): string | undefined {
  try {
    const tz: unknown = (JSON.parse(config ?? '') as { tz?: unknown }).tz;
    return typeof tz === 'string' ? tz : undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<number> {
  const key = process.env.ANTHROPIC_KEY ?? '';
  const dossierPath = process.env.DOSSIER || 'data/dossier.json';
  const preparedPath = process.env.PREPARED || 'data/prepared.json';
  const zone = process.env.LESSON_TZ || timeZone(process.env.REMINDER_CONFIG);
  if (zone) process.env.TZ = zone;
  if (!key) {
    console.log('No API key: nothing prepared.');
    return 2;
  }
  if (!existsSync(dossierPath)) {
    console.log('No learner file yet: nothing prepared.');
    return 2;
  }

  const dossier = parseBackup(readFileSync(dossierPath, 'utf8'));
  const readJson = (path: string): unknown => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
  const trial = process.env.TRIAL_MODEL ?? '';
  const usage: { input_tokens: number; output_tokens: number }[] = [];
  const started = Date.now();
  // Received as it is written, like on the phone: a long answer is safer that way.
  let streamed = 0;
  const result = await prepareLesson(dossier, {
    // The model chosen in the app, unless this is a trial of another one.
    provider: new ClaudeProvider(key, trial ? { model: trial, onUsage: (u) => usage.push(u) } : { model: modelId((dossier.data.settings as { model?: unknown } | undefined)?.model) }),
    force: trial !== '',
    now: () => new Date(),
    clips: async () => (readJson('public/audio/sv/index.json') as Clip[] | null) ?? [],
    news: fetchNews,
    onWritten: (chars) => (streamed = chars),
    transcript: async (id) => (/^sr-\d+$/.test(id) ? readJson(`public/news/${id}.json`) : null),
  });

  if ('skipped' in result) {
    console.log(result.skipped === 'break' ? 'A day off: nothing prepared.' : 'A lesson already exists today: nothing prepared.');
    return 2;
  }
  mkdirSync(dirname(preparedPath), { recursive: true });
  writeFileSync(preparedPath, JSON.stringify(result.prepared) + '\n');
  const { lesson } = result.prepared.record;
  const types = lesson.exercises.map((e) => e.type).join(', ');
  console.log(`Lesson prepared in ${Math.round((Date.now() - started) / 1000)} s: ${lesson.exercises.length} screens (${types}). ${streamed > 0 ? `Received as a stream, ${streamed} characters.` : 'Not received as a stream.'}`);
  if (trial) {
    console.log(`TRIAL model ${trial} calls ${JSON.stringify(usage.map((u) => [u.input_tokens, u.output_tokens]))}`);
    console.log(`TRIAL lesson ${JSON.stringify(lesson)}`);
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    // The message of an API error never contains the key or the learner's file.
    console.error(`Preparation failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exit(1);
  },
);
