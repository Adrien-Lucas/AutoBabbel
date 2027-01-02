import { focusPlan, type Focus } from '../domain/focus';
import { learnerTurns, parseReply, type Line } from '../domain/conversation';
import type { ConversationExercise } from '../domain/types';
import { addWords } from '../domain/review';
import { skillRows, applyLesson, brokenSkills, loadSkills, seedSkills, skillFor, skillLabel } from '../domain/skills';
import { memoryOf } from '../domain/memory';
import type { Skill } from '../lang/skills/types';
import type { LearnerSummary } from '../domain/types';
import { parseNews, parseTranscript } from '../domain/news';
import { clipMap, lessonClips, pickClips, searchClips } from '../domain/listening';
import { generateValidated } from '../ai/retry';
import { dayKey } from '../domain/day';
import { buildGradeInput, parseGrade } from '../domain/grading';
import { latestResult } from '../domain/placement';
import { buildReflectionInput, parsePlan, planForWriter, reuseWords, type LessonPlan } from '../domain/reflection';
import { gradedExercises, isFinished, newRecord } from '../domain/progress';
import { buildRecapInput, localRecap, parseRecap } from '../domain/recap';
import { advance, streakFromHistory } from '../domain/streak';
import { buildLessonContext, updateSummary } from '../domain/summary';
import { LESSON_SCREENS, type Answer, type Evaluation, type GradedExercise, type Lesson, type LessonRecord, type Recap, type Settings } from '../domain/types';
import { parseLesson } from '../domain/validate';

import { genderOf, genderRound, missedWords } from '../domain/gender';
import { normalize } from '../domain/grading';
import { afterLesson, asExercise, dueRepairs, isStuck, parseRepairs, recallOf, repairBrief, stuckBrief } from '../domain/repairs';
import { CHECKPOINT, checkpointDue, checkpointPlan } from '../domain/checkpoint';
import { buildAssessmentInput } from '../domain/assess';
import { fromTest, parseAssessment, parseLevels, type Assessment } from '../domain/levels';
import type { Cefr } from '../domain/types';
import type { Deps } from './session';

function parsePlanOrNone(raw: unknown, memory?: LessonPlan['memory']): LessonPlan | undefined {
  try {
    return parsePlan(raw, memory);
  } catch {
    return undefined;
  }
}

export type GenerationPhase = 'reflecting' | 'writing';

/** The rules of the language being learned, as the AI is given them. */
async function rules(settings: Settings): Promise<{ list: Skill[]; lines: string[]; known: Set<string> }> {
  const list = await loadSkills(settings.learning).catch(() => []);
  return { list, lines: list.map((s) => `${s.id} : ${skillLabel(s, settings.appLang)}`), known: new Set(list.map((s) => s.id)) };
}

/**
 * Starts the skill book the first time it is needed. The earlier error
 * notebook, whose labels were free-form, is filed under the fixed rules: its
 * entries, and the past recaps that point to them, take the rules' names.
 */
async function withSkillBook(deps: Deps, summary: LearnerSummary, settings: Settings, list: readonly Skill[]): Promise<LearnerSummary> {
  if (summary.skills || list.length === 0) return summary;
  const name = (label: string) => {
    const skill = skillFor(label, list);
    return skill ? skillLabel(skill, settings.appLang) : label;
  };
  const merged = new Map<string, LearnerSummary['weakPoints'][number]>();
  for (const point of summary.weakPoints) {
    const label = name(point.label);
    const before = merged.get(label);
    merged.set(label, before ? { label, count: before.count + point.count, lastSeen: before.lastSeen > point.lastSeen ? before.lastSeen : point.lastSeen } : { ...point, label });
  }
  const next: LearnerSummary = {
    ...summary,
    skills: seedSkills(summary.weakPoints, list),
    weakPoints: [...merged.values()].sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen)),
  };
  await deps.repo.saveSummary(next);
  for (const past of await deps.repo.listLessons()) {
    const labels = past.recap?.weakPoints ?? [];
    const renamed = [...new Set(labels.map(name))];
    if (past.recap && renamed.join('|') !== labels.join('|')) await deps.repo.saveLesson({ ...past, recap: { ...past.recap, weakPoints: renamed } });
  }
  return next;
}

/**
 * Removes the quizzes whose right answer stands out by its length alone: they
 * are answered without understanding. The lesson keeps them if it would
 * otherwise be left too short.
 */
export function dropGuessable(lesson: Lesson): number {
  const guessable = (e: Lesson['exercises'][number]): boolean => {
    if (e.type !== 'multiple_choice' || e.options.length < 3) return false;
    const right = e.options[e.answer]!.length;
    const others = e.options.filter((_, i) => i !== e.answer).map((o) => o.length);
    return right >= 25 && right > Math.max(...others) * 1.5;
  };
  const kept = lesson.exercises.filter((e) => !guessable(e));
  const dropped = lesson.exercises.length - kept.length;
  if (dropped === 0 || kept.filter((e) => e.type !== 'note').length < 4) return 0;
  lesson.exercises = kept;
  return dropped;
}

/** Puts the choices of every quiz in a random order, so the place of the right one tells nothing. */
function shuffleChoices(lesson: Lesson, random: () => number): void {
  for (const exercise of lesson.exercises) {
    if (exercise.type !== 'multiple_choice') continue;
    const order = exercise.options.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    exercise.answer = order.indexOf(exercise.answer);
    exercise.options = order.map((i) => exercise.options[i]!);
  }
}

/**
 * The lesson to play now: the unfinished one of today if there is one,
 * otherwise a new lesson. A day can hold several lessons.
 *
 * With the AI, a new lesson is written in two steps: the tutor first reads the
 * learner's whole file and decides what the lesson should be, then writes it.
 * If the reflection fails, the lesson is written without a plan.
 */
export interface GenerateOptions {
  /** A practice session on one recurring mistake, in place of the tutor's own choice. */
  focus?: Focus;
  /** Told how many characters of the lesson have been written so far. */
  onWritten?: (chars: number) => void;
}

/** A reflection is reused for this long when the writing that followed it did not finish. */
const PLAN_KEPT_MS = 3 * 3600 * 1000;

export async function generateToday(deps: Deps, onPhase?: (phase: GenerationPhase) => void, options: GenerateOptions = {}): Promise<LessonRecord> {
  const day = dayKey(deps.now());
  const latest = await deps.repo.loadLesson(day);
  if (latest?.status === 'in_progress') return latest;

  const settings = await deps.repo.loadSettings();
  const provider = deps.provider(settings);
  const book = provider.name === 'demo' ? { list: [], lines: [], known: new Set<string>() } : await rules(settings);
  const summary = await withSkillBook(deps, await deps.repo.loadSummary(), settings, book.list);
  const profile = await deps.repo.loadProfile();
  const cards = await deps.repo.loadCards();
  const index = (await deps.clips?.().catch(() => [])) ?? [];
  // Recordings follow what the learner understands, which the placement test rates apart from what they write.
  const test = latestResult(profile);
  const levels = parseLevels(summary.levels) ?? (test ? fromTest(test) : undefined);
  const ear: Cefr = levels?.listening ?? settings.level;
  const candidates = pickClips(index, ear, summary.heardClips ?? [], undefined, undefined, summary.badClips ?? []);
  // The built-in demo lessons are fixed: no need to ask for today's news.
  const news =
    provider.name === 'demo' || !deps.news
      ? []
      : parseNews(await deps.news().catch(() => null), deps.now(), summary.heardClips ?? []);
  if (deps.transcript) {
    await Promise.all(
      news.map(async (n) => {
        const transcript = parseTranscript(await deps.transcript!(n.id).catch(() => null));
        if (transcript) n.transcript = transcript;
      }),
    );
  }

  let plan: LessonPlan | undefined;
  const { focus } = options;
  // An interrupted generation (page reloaded, connection lost) resumes from its reflection.
  const kept = focus ? undefined : await deps.repo.loadPendingPlan();
  if (kept && kept.day === day && deps.now().getTime() - Date.parse(kept.at) < PLAN_KEPT_MS) plan = parsePlanOrNone(kept.plan, memoryOf(summary));
  if (provider.name !== 'demo' && !plan && !focus) {
    onPhase?.('reflecting');
    try {
      const input = buildReflectionInput(settings, summary, profile, await deps.repo.listLessons(), day, candidates, news, { cards, skills: book.list });
      input.screens = LESSON_SCREENS[settings.lessonLength];
      // Mistakes that replaying did not cure: the tutor builds the lesson around their rule.
      const stuck = parseRepairs(summary.repairs).filter(isStuck).map(stuckBrief);
      if (stuck.length > 0) input.stuck = stuck;
      const parse = (raw: unknown) => parsePlan(raw, input.memory);
      plan = await generateValidated(() => provider.planLesson(input), parse);
      // Two lessons in a row are not built the same way: asked once more, then taken as it comes.
      if (plan.form && plan.form === input.forbiddenForm) {
        plan = await generateValidated(() => provider.planLesson(input), parse).catch(() => plan);
      }
      await deps.repo.savePendingPlan({ day, at: deps.now().toISOString(), plan });
    } catch {
      // No plan: the lesson is written from the compact profile alone.
    }
  }

  onPhase?.('writing');
  // Recordings that contain the words the tutor asked to be heard come first.
  const found = plan ? searchClips(index, plan.listen, settings.level, summary.heardClips ?? [], summary.badClips ?? []) : [];
  const offered = [...found, ...candidates.filter((c) => !found.some((f) => f.id === c.id))].slice(0, Math.max(candidates.length, found.length));
  // Past mistakes come back: the first time as they were, then in a sentence the tutor writes anew.
  const real = provider.name !== 'demo' && !focus;
  // Every seventh lesson is a checkpoint, of a fixed form: nothing is added to it.
  const checkpoint = real && checkpointDue(summary.lessonsCompleted);
  const due = real && !checkpoint ? dueRepairs(parseRepairs(summary.repairs), day) : [];
  // The quick round on genders and the repairs are part of the lesson's length, not an extra.
  const round = real && !checkpoint ? genderRound(cards, settings.learning, deps.random ?? Math.random) : undefined;
  const added = round ? 1 : 0;
  const reuse = reuseWords(cards, day);
  const context = buildLessonContext(settings, summary, levels, offered, news, {
    reuseWords: reuse,
    skills: book.lines,
    ...(due.length > 0 ? { repairs: due.map(repairBrief) } : {}),
  });
  context.screens = Math.max(4, LESSON_SCREENS[settings.lessonLength] - added);
  const id = await deps.repo.nextLessonId(day);
  const { lesson } = await generateValidated(
    () => {
      const own = plan ? planForWriter(plan) : undefined;
      const writerPlan = focus ? focusPlan(focus) : checkpoint ? checkpointPlan(settings.level, own) : own;
      if (options.onWritten) return provider.generateLesson(context, writerPlan, options.onWritten);
      return writerPlan ? provider.generateLesson(context, writerPlan) : provider.generateLesson(context);
    },
    (raw) => parseLesson(raw, { day, level: settings.level, createdAt: deps.now().toISOString() }, clipMap(index), new Map(news.map((n) => [n.id, n]))),
  );
  if (id !== day) lesson.id = id;
  if (provider.name !== 'demo') {
    dropGuessable(lesson);
    shuffleChoices(lesson, deps.random ?? Math.random);
  }
  if (real) {
    // Each repair is preceded by a reminder of the rule and of what was answered then.
    const byId = new Map(due.map((r) => [r.id, r]));
    const written = new Set<string>();
    for (const exercise of lesson.exercises) {
      const repair = exercise.repair ? byId.get(exercise.repair) : undefined;
      if (!repair || exercise.type === 'note' || written.has(repair.id)) delete exercise.repair;
      else {
        exercise.recall = recallOf(repair, false);
        written.add(repair.id);
      }
    }
    // A repair the tutor wrote no new sentence for comes back as it was.
    const asWas = due.filter((r) => !written.has(r.id)).map(asExercise);
    lesson.exercises = [...(round ? [{ ...round, id: 'g1' }] : []), ...asWas, ...lesson.exercises];
    const text = normalize(JSON.stringify(lesson.exercises));
    const words = reuse.map((w) => normalize(w.replace(/\s*\(.*$/, '')).split(' ').pop()!).filter(Boolean);
    if (words.length > 0) lesson.reused = { asked: words.length, used: words.filter((w) => text.includes(w)).length };
  }
  if (plan) {
    lesson.teacherNote = plan.assessment;
    if (plan.form) lesson.form = plan.form;
  }
  if (checkpoint) lesson.form = CHECKPOINT;
  if (plan) {
    if (plan.newPoints.length > 0) lesson.newPoints = plan.newPoints;
    await deps.repo.saveSummary({ ...(await deps.repo.loadSummary()), memory: plan.memory });
  }
  const record = newRecord(lesson);
  await deps.repo.saveLesson(record);
  if (plan) await deps.repo.clearPendingPlan();
  deps.warm?.(lessonClips(lesson));
  return record;
}

/** Abandons an unfinished lesson. Nothing of it is kept; finished lessons cannot be dropped. */
export async function dropLesson(deps: Deps, record: LessonRecord): Promise<void> {
  if (record.status === 'completed') return;
  await deps.repo.deleteLesson(record);
}

/** Asks the AI to grade an open answer. Throws when the AI is unreachable or answers nonsense twice. */
export async function gradeOpenAnswer(
  deps: Deps,
  lesson: Lesson,
  exercise: GradedExercise,
  answer: Answer,
): Promise<Evaluation> {
  const settings = await deps.repo.loadSettings();
  const provider = deps.provider(settings);
  // What the learner writes is judged at the level of their writing, which may differ from the lesson's.
  const writing = provider.name === 'demo' ? undefined : parseLevels((await deps.repo.loadSummary()).levels)?.writing;
  const input = buildGradeInput(exercise, answer, writing ?? lesson.level, provider.name === 'demo' ? [] : (await rules(settings)).lines);
  return generateValidated(() => provider.gradeAnswer(input), parseGrade);
}

/** The tutor's next line in a conversation exercise. */
export async function converseLine(deps: Deps, lesson: Lesson, exercise: ConversationExercise, lines: Line[]): Promise<string> {
  const provider = deps.provider(await deps.repo.loadSettings());
  const input = {
    level: lesson.level,
    scenario: exercise.scenario,
    partner: exercise.partner,
    goals: exercise.goals,
    lines,
    turnsLeft: Math.max(0, exercise.turns - learnerTurns(lines)),
  };
  return generateValidated(() => provider.converse(input), parseReply);
}

/** Second chance for answers saved without correction. Those that fail again stay pending. */
async function gradePending(deps: Deps, record: LessonRecord): Promise<LessonRecord> {
  const results = { ...record.results };
  for (const exercise of gradedExercises(record.lesson)) {
    const result = results[exercise.id];
    if (result?.evaluation.verdict !== 'pending') continue;
    try {
      const evaluation = await gradeOpenAnswer(deps, record.lesson, exercise, result.answer);
      results[exercise.id] = { ...result, evaluation };
    } catch {
      // Still unreachable: the answer stays uncorrected and out of the score.
    }
  }
  return { ...record, results };
}

/**
 * Closes a finished lesson: writes the recap, folds the lesson into the
 * learner summary and stores everything. If the AI recap fails, a plain local
 * recap is used so the lesson is never lost.
 */
export async function completeLesson(deps: Deps, record: LessonRecord): Promise<LessonRecord> {
  if (record.status === 'completed' || !isFinished(record)) return record;
  record = await gradePending(deps, record);

  const settings = await deps.repo.loadSettings();
  const input = buildRecapInput(record);
  let recap: Recap;
  try {
    const provider = deps.provider(settings);
    recap = await generateValidated(
      () => provider.generateRecap(input),
      (raw) => parseRecap(raw, input),
    );
  } catch {
    recap = localRecap(input);
  }

  const completed: LessonRecord = {
    ...record,
    status: 'completed',
    completedAt: deps.now().toISOString(),
    recap,
  };
  const book = deps.provider(settings).name === 'demo' ? { list: [], lines: [], known: new Set<string>() } : await rules(settings);
  const summary = await withSkillBook(deps, await deps.repo.loadSummary(), settings, book.list);
  // What the answers broke, rule by rule: the names the error notebook files them under.
  const broken = brokenSkills(completed, book.known);
  if (book.list.length > 0) {
    recap.skills = broken;
    recap.weakPoints = broken.map((id) => skillLabel(book.list.find((s) => s.id === id)!, settings.appLang));
    delete recap.merges;
  }
  // A checkpoint ends on the tutor's verdict on the learner's levels. Without it the levels stay as they are.
  let assessment: Assessment | undefined;
  if (completed.lesson.form === CHECKPOINT && book.list.length > 0) {
    try {
      const current = parseLevels(summary.levels);
      const rows = skillRows(applyLesson(summary.skills ?? {}, completed, book.known), book.list, settings.appLang).met;
      const test = latestResult(await deps.repo.loadProfile());
      const asked = buildAssessmentInput(completed, settings.level, current, summary.assessments ?? [], await deps.repo.listLessons(), rows, memoryOf(summary), test);
      assessment = await generateValidated(
        () => deps.provider(settings).assessLevels(asked),
        (raw) => parseAssessment(raw, completed.lesson.day, settings.level, current),
      );
      completed.assessment = assessment;
      if (assessment.global !== settings.level) await deps.repo.saveSettings({ ...settings, level: assessment.global });
    } catch {
      // The tutor could not be reached: no verdict this time.
    }
  }
  // Read before this lesson is saved as completed, so today is not counted twice.
  const before = summary.streak ?? streakFromHistory(
    (await deps.repo.listLessons()).filter((l) => l.status === 'completed').map((l) => l.lesson.day),
    settings,
  );
  const streak = advance(before, dayKey(deps.now()), settings);
  await deps.repo.saveSummary({
    ...updateSummary(summary, completed, recap),
    streak,
    ...(assessment ? { levels: assessment.levels, assessments: [...(summary.assessments ?? []), assessment].slice(-12) } : {}),
    ...(book.list.length > 0 ? { skills: applyLesson(summary.skills ?? {}, completed, book.known), repairs: afterLesson(parseRepairs(summary.repairs), completed, dayKey(deps.now())) } : {}),
  });
  await deps.repo.saveLesson(completed);
  let deck = addWords(await deps.repo.loadCards(), completed.lesson.vocabulary, 'lesson');
  // A noun whose article was missed in the quick round is a word not known yet.
  for (const exercise of completed.lesson.exercises) {
    const answer = completed.results[exercise.id]?.answer;
    if (exercise.type !== 'gender' || answer?.type !== 'gender') continue;
    const missed = new Set(missedWords(exercise, answer.picks));
    deck = deck.map((card) => (missed.has(genderOf(card.target, settings.learning)?.noun ?? '') ? { ...card, lapses: card.lapses + 1 } : card));
  }
  await deps.repo.saveCards(deck);
  return completed;
}
