import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from '../domain/fixtures';
import { lastLesson, wordOfTheDay } from '../domain/home';
import type { Card } from '../domain/review';
import { buildNotebook, buildStats, focusOf, lessonMinutes } from '../domain/stats';
import type { LessonRecord } from '../domain/types';
import { ProgressPage, ProgressScreen } from './Progress';

afterEach(cleanup);

const card = (target: string, level: Card['level']): Card => ({ target, native: `fr-${target}`, level, ...(level > 0 ? { last: '2026-12-01' } : {}), lapses: 0, source: 'lesson' });
const CARDS = [card('hej', 0), card('tack', 1), card('en bok', 3), card('ett hus', 4)];

function lesson(day: string, answers = RIGHT, extra: Partial<LessonRecord> = {}): LessonRecord {
  const record = finishedRecord(answers, day);
  return { ...record, lesson: { ...record.lesson, day, id: day }, status: 'completed', completedAt: `${day}T10:20:00.000Z`, ...extra };
}

const RECAP = { source: 'ai' as const, summary: '', advice: ['Relis les articles.'], weakPoints: ['Ordre des mots (V2)'], mistakes: [{ exerciseId: 'e1', question: 'Traduis', given: 'Idag jag äter', expected: 'Idag äter jag', verdict: 'partial' as const, explanation: '' }] };

describe('statistics', () => {
  it('counts lessons, days, answers and words', () => {
    const lessons = [lesson('2026-12-01'), lesson('2026-12-02', WRONG), { ...lesson('2026-12-03'), status: 'in_progress' as const }];
    const stats = buildStats(lessons, CARDS, []);
    expect(stats.lessons).toBe(2);
    expect(stats.activeDays).toBe(2);
    expect(stats.total).toBeGreaterThan(0);
    expect(stats.correct).toBeLessThan(stats.total);
    // Nothing fully right, but what was partly right counts for its share.
    expect(stats.scores[0]!.percent).toBe(100);
    expect(stats.scores[1]!.percent).toBeLessThan(50);
    expect(stats.words).toEqual({ total: 4, fresh: 1, learning: 1, known: 2 });
    expect(stats.byType[0]!.correct / stats.byType[0]!.total).toBeLessThanOrEqual(stats.byType[stats.byType.length - 1]!.correct / stats.byType[stats.byType.length - 1]!.total);
  });

  it('times a lesson from the first action, within bounds', () => {
    expect(lessonMinutes(lesson('2026-12-01', RIGHT, { startedAt: '2026-12-01T10:08:00.000Z' }))).toBe(12);
    expect(lessonMinutes(lesson('2026-12-01', RIGHT, { startedAt: '2026-12-01T01:00:00.000Z' }))).toBe(45);
    expect(lessonMinutes(lesson('2026-12-01'))).toBe(10);
  });
});

describe('error notebook', () => {
  const points = [
    { label: 'accents', count: 1, lastSeen: '2026-12-01' },
    { label: 'ordre des mots (V2)', count: 3, lastSeen: '2026-12-02' },
  ];
  const lessons = [lesson('2026-12-02', WRONG, { recap: RECAP })];

  it('lists the most frequent mistake first, with what was written', () => {
    const notebook = buildNotebook(points, lessons);
    expect(notebook.map((n) => n.label)).toEqual(['ordre des mots (V2)', 'accents']);
    expect(notebook[0]!.examples).toEqual([{ question: 'Traduis', given: 'Idag jag äter', expected: 'Idag äter jag' }]);
    expect(notebook[1]!.examples).toEqual([]);
    expect(focusOf(notebook[0]!)).toEqual({ rule: 'ordre des mots (V2)', examples: notebook[0]!.examples });
  });

  it('opens a rule, starts a practice session on it, or drops it', () => {
    const onPractise = vi.fn();
    const onForget = vi.fn();
    render(<ProgressScreen stats={buildStats(lessons, CARDS, [])} notebook={buildNotebook(points, lessons)} level="A2" onPractise={onPractise} onForget={onForget} />);
    expect(screen.getByText('3 fois')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ordre des mots/ }));
    expect(screen.getByText('Idag jag äter')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'S’entraîner' }));
    expect(onPractise).toHaveBeenCalledWith(expect.objectContaining({ rule: 'ordre des mots (V2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'C’est acquis' }));
    expect(onForget).toHaveBeenCalledWith('ordre des mots (V2)');
  });

  it('offers no practice without the AI, and says what to do before the first lesson', () => {
    render(<ProgressScreen stats={buildStats([], [], [])} notebook={buildNotebook(points, [])} level="A1" onForget={vi.fn()} />);
    expect(screen.getByText('Termine une première leçon pour voir tes progrès ici.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /accents/ }));
    expect(screen.queryByRole('button', { name: 'S’entraîner' })).toBeNull();
  });
});

describe('home reminders', () => {
  it('picks the same word all day and another the next', () => {
    const today = wordOfTheDay(CARDS, '2026-12-22');
    expect(wordOfTheDay([...CARDS].reverse(), '2026-12-22')).toEqual(today);
    const week = new Set(['22', '23', '24', '25', '26', '27', '28'].map((d) => wordOfTheDay(CARDS, `2026-12-${d}`)!.target));
    expect(week.size).toBeGreaterThan(1);
    expect(wordOfTheDay([], '2026-12-22')).toBeUndefined();
  });

  it('recalls the latest lesson finished before today', () => {
    const lessons = [lesson('2026-12-20'), lesson('2026-12-21', WRONG, { recap: RECAP }), lesson('2026-12-22')];
    const last = lastLesson(lessons, '2026-12-22')!;
    expect(last.record.lesson.day).toBe('2026-12-21');
    expect(last.advice).toBe('Relis les articles.');
    expect(last.score).toMatch(/^[01](\.\d)?\/4$/);
    expect(lastLesson([lesson('2026-12-22')], '2026-12-22')).toBeUndefined();
  });
});

describe('the last reminder received', () => {
  it('says what became of it, ignoring test notifications', async () => {
    const { lastPushLine } = await import('./Settings');
    expect(lastPushLine([])).toBe('Aucun rappel reçu sur ce téléphone pour l’instant.');
    const at = new Date(2026, 11, 23, 7, 24).toISOString();
    expect(lastPushLine([{ at, outcome: 'shown', test: true }, { at, outcome: 'done' }])).toBe('Dernier rappel reçu : 23/12 à 07:24, non affiché, la leçon du jour était déjà faite.');
  });

  it('offers the placement test from the level tile, after a confirmation', () => {
    const onTest = vi.fn();
    render(<ProgressScreen stats={buildStats([lesson('2026-12-02')], CARDS, [])} notebook={[]} level="A2" onForget={vi.fn()} onTest={onTest} />);
    fireEvent.click(screen.getByRole('button', { name: 'Passer le test de niveau' }));
    expect(screen.getByRole('dialog', { name: 'Test de niveau' }).textContent).toContain('A2');
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onTest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Passer le test de niveau' }));
    fireEvent.click(screen.getByRole('button', { name: 'Passer le test' }));
    expect(onTest).toHaveBeenCalledTimes(1);
  });

  it('lists the words by level, filters them, and lets one be marked known or removed', () => {
    const onKnown = vi.fn();
    const onRemoveWord = vi.fn();
    render(<ProgressScreen cards={CARDS} stats={buildStats([lesson('2026-12-02')], CARDS, [])} notebook={[]} level="A2" onForget={vi.fn()} onKnown={onKnown} onRemoveWord={onRemoveWord} />);
    expect(screen.getByTestId('level-legend').textContent).toContain('Nouveau 1');
    fireEvent.click(screen.getByRole('button', { name: 'Voir mes mots' }));
    expect(screen.getByRole('heading', { name: 'Mes mots' })).toBeTruthy();
    const rows = () => [...screen.getByTestId('words').querySelectorAll('.word-row b')].map((b) => b.textContent);
    expect(rows()).toEqual(['hej', 'tack', 'en bok', 'ett hus']);
    expect(screen.getByTestId('words').textContent).toContain('jamais révisé');
    expect(screen.getByTestId('words').textContent).toContain('revu le');
    fireEvent.click(screen.getByRole('button', { name: 'Bien connu · 1' }));
    expect(rows()).toEqual(['en bok']);
    fireEvent.click(screen.getByRole('button', { name: /en bok/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Je le connais déjà' }));
    expect(onKnown).toHaveBeenCalledWith(CARDS[2]);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer de mes mots' }));
    expect(onRemoveWord).toHaveBeenCalledWith(CARDS[2]);
    fireEvent.click(screen.getByRole('button', { name: '‹ Progrès' }));
    expect(screen.getByRole('heading', { name: 'Progrès' })).toBeTruthy();
  });
});

describe('what the progress page shows of the tutor', () => {
  const memory = { learner: ['Vit à Lyon, apprend pour un déménagement à Göteborg.'], teaching: ['Retient mieux avec des tableaux.'], threads: [] };

  it('lists what the tutor remembers, each line removable, and the levels with their trends', async () => {
    const onForgetMemory = vi.fn();
    render(
      <ProgressPage
        lessons={[]}
        cards={[]}
        tests={[]}
        weakPoints={[{ label: 'Genre des noms : en ou ett', count: 2, lastSeen: '2026-12-01' }]}
        skillBook={{ gender: { ok: [0, 0, 0], ko: [0, 2, 0], run: 0, last: '2026-12-01', lastKo: '2026-12-01' } }}
        levels={{ reading: 'B2', listening: 'B1', rules: 'B1', writing: 'A2' }}
        assessments={[
          {
            day: '2026-12-01',
            before: { reading: 'B1', listening: 'B1', rules: 'B1', writing: 'A2' },
            levels: { reading: 'B2', listening: 'B1', rules: 'B1', writing: 'A2' },
            globalBefore: 'B1',
            global: 'B1',
            trends: { reading: 'strong_up', listening: 'flat', rules: 'up', writing: 'down' },
            comment: 'Ta lecture a franchi un cap.',
          },
        ]}
        memory={memory}
        onForgetMemory={onForgetMemory}
        level="B1"
        onForget={vi.fn()}
      />,
    );
    const card = screen.getByRole('region', { name: 'Ce que ton professeur retient' });
    expect(card.textContent).toContain('Vit à Lyon');
    expect(card.textContent).not.toContain('À reprendre');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer : Retient mieux avec des tableaux.' }));
    expect(onForgetMemory).toHaveBeenCalledWith('teaching', 0);

    // Each sub-level with where it is heading, the tutor's word, and the levels gained so far.
    expect(screen.getByTestId('sub-reading').textContent).toContain('B2');
    expect(screen.getByTestId('sub-rules').textContent).toContain('légère hausse');
    expect(screen.getByTestId('sub-writing').textContent).toContain('en baisse');
    const levels = screen.getByRole('region', { name: 'Tes niveaux' });
    expect(levels.textContent).toContain('Ta lecture a franchi un cap.');
    expect(levels.textContent).toContain('Compréhension écrite : B1 → B2');
    // The notebook says how far the rule is, once the rules of the language are loaded.
    expect(await screen.findByText('fragile')).toBeTruthy();
  });

  it('shows neither card to a learner with no memory and no checkpoint yet', () => {
    render(<ProgressPage lessons={[]} cards={[]} tests={[]} weakPoints={[]} memory={{ learner: [], teaching: [], threads: [] }} level="A1" onForget={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Ce que ton professeur retient' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Bilans' })).toBeNull();
  });
});
