import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversePrompt } from '../ai/conversation-prompt';
import { DemoProvider } from '../ai/demo';
import { gradePrompt, lessonPrompt } from '../ai/prompts';
import { LESSON_SCHEMA } from '../ai/schemas';
import { learnerText, parseReply, transcript, type Line } from '../domain/conversation';
import { describeGiven, describeQuestion } from '../domain/describe';
import { buildGradeInput, gradeLocally } from '../domain/grading';
import { advance, newRecord } from '../domain/progress';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, isOpen, type ConversationExercise, type Lesson } from '../domain/types';
import { buildLessonContext } from '../domain/summary';
import { parseExercise } from '../domain/validate';
import { converseLine, type Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { makeLesson } from '../domain/fixtures';
import { Player } from './Player';

afterEach(cleanup);

const RAW = {
  type: 'conversation',
  prompt: 'Au café',
  scenario: 'Tu es dans un café à Stockholm et tu veux commander.',
  partner: 'La serveuse',
  goals: ['Commander une boisson', 'Demander le prix'],
  opening: 'Hej! Vad vill du ha?',
  turns: 2,
  news: '',
};
const exercise = { ...(parseExercise(RAW) as ConversationExercise), id: 'c1' };
const LINES: Line[] = [
  { who: 'tutor', text: 'Hej! Vad vill du ha?' },
  { who: 'learner', text: 'En kaffe, tack.' },
  { who: 'tutor', text: 'Något mer?' },
  { who: 'learner', text: 'Vad kostar det?' },
];

describe('conversation exercise', () => {
  it('is read from the AI with a sensible number of replies', () => {
    expect(exercise).toMatchObject({ type: 'conversation', partner: 'La serveuse', turns: 2, goals: RAW.goals });
    expect((parseExercise({ ...RAW, turns: 40 }) as ConversationExercise).turns).toBe(6);
    expect((parseExercise({ ...RAW, turns: 0 }) as ConversationExercise).turns).toBe(2);
    expect(parseExercise({ ...RAW, opening: '' })).toBeNull();
    expect(isOpen(exercise)).toBe(true);
  });

  it('is offered to the lesson writer, in the schema and in the instructions', () => {
    const variants = (LESSON_SCHEMA.properties.exercises.items.anyOf as unknown as { properties: { type: { enum: string[] } } }[]).map((v) => v.properties.type.enum[0]);
    expect(variants).toContain('conversation');
    expect(lessonPrompt(buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY))).toContain('"conversation" : un jeu de rôle écrit');
  });

  it('is graded by the AI as a whole, on the learner’s lines', () => {
    const answer = { type: 'conversation' as const, lines: LINES };
    expect(gradeLocally(exercise, answer)).toBeNull();
    const input = buildGradeInput(exercise, answer, 'A2');
    expect(input.answer).toBe('En kaffe, tack.\nVad kostar det?');
    expect(input.conversation).toBe(transcript(LINES, 'La serveuse'));
    expect(input.conversation).toContain('La serveuse : Något mer?\nÉlève : Vad kostar det?');
    expect(input.guidance).toEqual(RAW.goals);
    expect(gradePrompt(input)).toContain('"conversation" : conversation est l\'échange complet');
    expect(describeGiven(exercise, answer)).toBe(learnerText(LINES));
    expect(describeQuestion(exercise)).toContain('Tu es dans un café');
  });

  it('asks the partner for a line, telling it how many replies remain', async () => {
    const converse = vi.fn().mockResolvedValue({ reply: ' Något mer? ' });
    const provider = Object.assign(new DemoProvider(), { converse });
    const deps = { repo: new Repo(new MemoryStore()), provider: () => provider, now: () => new Date() } as unknown as Deps;
    const lesson = { ...makeLesson(), level: 'A2' } as Lesson;
    expect(await converseLine(deps, lesson, exercise, LINES.slice(0, 2))).toBe('Något mer?');
    expect(converse.mock.calls[0]![0]).toMatchObject({ level: 'A2', partner: 'La serveuse', turnsLeft: 1, lines: LINES.slice(0, 2) });
    expect(() => parseReply({ reply: '  ' })).toThrow();
    expect(conversePrompt(converse.mock.calls[0]![0])).toContain('Ne corrige pas ses fautes');
    expect(await new DemoProvider().converse({ level: 'A1', scenario: '', partner: '', goals: [], lines: LINES, turnsLeft: 0 })).toEqual({ reply: 'Tack för pratstunden. Hej då!' });
  });
});

describe('conversation screen', () => {
  function play(onConverse: (e: ConversationExercise, lines: Line[]) => Promise<string>, onGrade = vi.fn().mockResolvedValue({ verdict: 'partial', correct: false, corrected: 'En kaffe, tack.\nVad kostar det?', comments: ['« kaffe » est un nom en -en.'] })) {
    const lesson = { ...makeLesson(), exercises: [exercise] } as Lesson;
    const onRecord = vi.fn();
    render(<Player record={newRecord(lesson)} onRecord={onRecord} onGrade={onGrade} onFinish={vi.fn()} onExit={vi.fn()} onConverse={onConverse} />);
    return { onRecord, onGrade };
  }
  const say = (text: string) => {
    fireEvent.input(screen.getByRole('textbox', { name: 'Ta réplique' }), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
  };

  it('runs the exchange reply by reply, then sends it all for correction', async () => {
    const onConverse = vi.fn().mockResolvedValueOnce('Något mer?').mockResolvedValueOnce('Tack, hej då!');
    const { onRecord, onGrade } = play(onConverse);
    expect(screen.getByText('Hej! Vad vill du ha?')).toBeTruthy();
    expect(screen.getByText('Commander une boisson')).toBeTruthy();
    expect(screen.getByTestId('turns-left').textContent).toBe('2 répliques restantes');
    expect(screen.queryByRole('button', { name: 'Vérifier' })).toBeNull();

    say('En kaffe, tack.');
    expect(await screen.findByText('Något mer?')).toBeTruthy();
    expect(onConverse.mock.calls[0]![1]).toEqual(LINES.slice(0, 2));
    expect(screen.getByTestId('turns-left').textContent).toBe('1 réplique restante');
    expect(onGrade).not.toHaveBeenCalled();

    say('Vad kostar det?');
    await waitFor(() => expect(onRecord).toHaveBeenCalled());
    const [, answer] = onGrade.mock.calls[0]!;
    expect(answer.lines).toEqual([...LINES, { who: 'tutor', text: 'Tack, hej då!' }]);
    expect(onRecord.mock.calls[0]![0].results.c1.evaluation.verdict).toBe('partial');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('lets a lost reply be retried without losing what was written', async () => {
    const onConverse = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('Något mer?');
    play(onConverse);
    say('En kaffe, tack.');
    expect(await screen.findByText('La réponse n’est pas arrivée. Vérifie ta connexion.')).toBeTruthy();
    expect(screen.getByText('En kaffe, tack.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Något mer?')).toBeTruthy();
    expect(onConverse.mock.calls[1]![1]).toEqual(LINES.slice(0, 2));
  });

  it('still gets corrected when the goodbye does not arrive', async () => {
    const onConverse = vi.fn().mockResolvedValueOnce('Något mer?').mockRejectedValueOnce(new Error('offline'));
    const { onGrade } = play(onConverse);
    say('En kaffe, tack.');
    await screen.findByText('Något mer?');
    say('Vad kostar det?');
    await waitFor(() => expect(onGrade).toHaveBeenCalled());
    expect(onGrade.mock.calls[0]![1].lines).toEqual(LINES);
  });

  it('shows the finished exchange read-only once corrected', () => {
    const lesson = { ...makeLesson(), exercises: [exercise] } as Lesson;
    const record = { ...newRecord(lesson), results: { c1: { answer: { type: 'conversation' as const, lines: LINES }, evaluation: { verdict: 'correct' as const, correct: true, corrected: 'En kaffe, tack.\nVad kostar det?' } } } };
    render(<Player record={record} onRecord={vi.fn()} onGrade={vi.fn()} onFinish={vi.fn()} onExit={vi.fn()} />);
    expect(screen.getByText('Vad kostar det?')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Terminer la leçon' })).toBeTruthy();
    void advance;
  });
});
