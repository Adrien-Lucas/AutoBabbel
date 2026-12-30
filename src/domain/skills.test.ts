import { describe, expect, it } from 'vitest';
import SV from '../lang/skills/sv';
import EN from '../lang/skills/en';
import FR from '../lang/skills/fr';
import { finishedRecord, RIGHT } from './fixtures';
import { applyLesson, brokenSkills, lessonEvidence, nextRung, note, parseSkillBook, rungOf, seedSkills, skillFor, skillRows, statusOf, type SkillBook } from './skills';
import type { Exercise, LessonRecord } from './types';

const known = new Set(SV.map((s) => s.id));
const many = (book: SkillBook, id: string, rung: 'recognise' | 'guided' | 'free', ok: boolean, n: number) =>
  Array.from({ length: n }).reduce<SkillBook>((b, _, i) => note(b, id, rung, ok, `2026-01-${String(i + 1).padStart(2, '0')}`), book);

describe('the lists of rules', () => {
  it.each([
    ['sv', SV, ['fr', 'en']],
    ['en', EN, ['fr', 'sv']],
    ['fr', FR, ['en', 'sv']],
  ] as const)('%s: unique ids and a name in both languages the app can show', (_, list, langs) => {
    expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
    expect(list.length).toBeGreaterThan(25);
    for (const skill of list) {
      expect(skill.id).toMatch(/^[a-z0-9-]{2,40}$/);
      for (const lang of langs) expect(skill.label[lang], `${skill.id} in ${lang}`).toBeTruthy();
    }
  });
});

describe('the skill book', () => {
  it('ranks an exercise by the proof it gives', () => {
    expect(rungOf('multiple_choice')).toBe('recognise');
    expect(rungOf('word_order')).toBe('guided');
    expect(rungOf('translation')).toBe('guided');
    expect(rungOf('conversation')).toBe('free');
  });

  it('calls a rule fragile after a mistake, until two right answers in a row', () => {
    let book = note({}, 'gender', 'guided', false, '2026-01-01');
    expect(statusOf(book.gender!)).toBe('fragile');
    book = note(book, 'gender', 'guided', true, '2026-01-02');
    expect(statusOf(book.gender!)).toBe('fragile');
    book = note(book, 'gender', 'guided', true, '2026-01-03');
    expect(statusOf(book.gender!)).toBe('guided');
    expect(book.gender).toMatchObject({ run: 2, lastKo: '2026-01-01', last: '2026-01-03' });
  });

  it('calls a rule acquired only once produced unprompted, several times running', () => {
    let book = many({}, 'v2', 'recognise', true, 6);
    expect(statusOf(book.v2!)).toBe('recognised');
    expect(nextRung(book.v2!)).toBe('guided');
    book = many(book, 'v2', 'guided', true, 3);
    expect(statusOf(book.v2!)).toBe('guided');
    expect(nextRung(book.v2!)).toBe('free');
    book = many(book, 'v2', 'free', true, 2);
    expect(statusOf(book.v2!)).toBe('acquired');
    // One mistake reopens it.
    book = note(book, 'v2', 'free', false, '2026-02-01');
    expect(statusOf(book.v2!)).toBe('fragile');
    expect(nextRung(book.v2!)).toBe('guided');
  });

  it('reads a lesson: tagged exercises prove their rules, corrected texts show the rules they broke', () => {
    const base = finishedRecord(RIGHT, '2026-01-05');
    const [, quiz, blank] = base.lesson.exercises;
    const text: Exercise = { type: 'free_writing', id: 'w', prompt: 'p', instructions: 'i', guidance: [], minWords: 5, skills: ['v2', 'gender', 'nope'] };
    const record: LessonRecord = {
      ...base,
      lesson: { ...base.lesson, exercises: [{ ...quiz!, skills: ['gender'] }, { ...blank!, skills: ['definite'] }, text] },
      results: {
        [quiz!.id]: base.results[quiz!.id]!,
        [blank!.id]: { answer: { type: 'fill_blank', text: 'x' }, evaluation: { verdict: 'wrong', correct: false } },
        w: {
          answer: { type: 'free_writing', text: 'Jag en råd vill.' },
          evaluation: { verdict: 'partial', correct: false, faults: [{ quote: 'en råd', fix: 'ett råd', rule: 'r', skill: 'gender' }, { quote: 'x', fix: 'y', rule: 'r', skill: 'spelling' }, { quote: 'a', fix: 'b', rule: 'r', skill: 'invented' }] },
        },
      },
    };
    expect(lessonEvidence(record, known)).toEqual([
      { skill: 'gender', rung: 'recognise', ok: true },
      { skill: 'definite', rung: 'guided', ok: false },
      { skill: 'gender', rung: 'free', ok: false },
      { skill: 'spelling', rung: 'free', ok: false },
      { skill: 'v2', rung: 'free', ok: true },
    ]);
    expect(brokenSkills(record, known)).toEqual(['definite', 'gender', 'spelling']);
    const book = applyLesson({}, record, known);
    expect(book.gender).toMatchObject({ ok: [1, 0, 0], ko: [0, 0, 1], run: 0 });
    expect(book.v2).toMatchObject({ ok: [0, 0, 1], run: 1 });
  });

  it('files the free-form notes of the earlier error notebook under the fixed rules', () => {
    const file = (label: string) => skillFor(label, SV)?.id;
    expect(file('accord genre en / ett')).toBe('gender');
    expect(file('ordre des mots V2')).toBe('v2');
    expect(file('place de inte (principale / subordonnée)')).toBe('subordinate-order');
    expect(file('ordre des mots dans les subordonnées')).toBe('subordinate-order');
    expect(file('ordre des mots dans les questions indirectes')).toBe('questions');
    expect(file('prétérit vs présent')).toBe('preterite');
    expect(file('accord des adjectifs neutres (-t)')).toBe('adj-agreement');
    expect(file('pluriel des noms neutres')).toBe('plural');
    expect(file('pronoms réfléchis et expressions fixes')).toBe('reflexive');
    expect(file('verbes à particule et participes')).toBe('particle-verbs');
    expect(file('noms composés et orthographe')).toBe('compounds');
    expect(file('quelque chose d’inconnu')).toBeUndefined();

    const book = seedSkills([{ label: 'accord genre en / ett', count: 4, lastSeen: '2026-12-30' }, { label: 'articles en / ett', count: 1, lastSeen: '2026-12-20' }], SV);
    expect(book.gender).toMatchObject({ ko: [0, 5, 0], run: 0 });
    expect(statusOf(book.gender!)).toBe('fragile');
  });

  it('gives the tutor the rules met, the most pressing first, and the names of the others', () => {
    let book = note({}, 'v2', 'guided', true, '2026-01-01');
    book = note(book, 'gender', 'guided', false, '2026-01-02');
    const { met, unmet } = skillRows(book, SV, 'fr');
    expect(met.map((r) => r.id)).toEqual(['gender', 'v2']);
    expect(met[0]).toMatchObject({ label: 'Genre des noms : en ou ett', status: 'fragile', next: 'guided', ok: 0, ko: 1 });
    expect(unmet).toHaveLength(SV.length - 2);
    expect(unmet[0]).toBe('definite : Forme définie du nom (-en, -et, -na)');
    expect(skillRows(book, SV, 'en').met[0]!.label).toBe('Noun gender: en or ett');
  });

  it('reads back a stored book, dropping what is not one', () => {
    expect(parseSkillBook({ v2: { ok: [1, 2, 'x'], ko: [0, -3], run: 2, last: '2026-01-01' }, bad: 3 })).toEqual({ v2: { ok: [1, 2, 0], ko: [0, 0, 0], run: 2, last: '2026-01-01' } });
    expect(parseSkillBook(null)).toEqual({});
  });
});
