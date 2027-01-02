import { fireEvent, render, screen, within } from '@testing-library/preact';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeLesson } from '../../domain/fixtures';
import { grade } from '../../domain/grading';
import type {
  Answer,
  Exercise,
  ExerciseResult,
  FillBlankExercise,
  GradedExercise,
  MatchingExercise,
  WordOrderExercise,
} from '../../domain/types';
import { ExerciseView, loadPlayers } from './ExerciseView';

beforeAll(async () => void (await loadPlayers()));

const lesson = makeLesson();
const get = <T extends Exercise>(id: string) => lesson.exercises.find((e) => e.id === id) as T;

function setup(exercise: Exercise, answer?: Answer) {
  const onDraft = vi.fn();
  const onSubmit = vi.fn();
  const result: ExerciseResult | undefined =
    answer && exercise.type !== 'note'
      ? { answer, evaluation: grade(exercise as GradedExercise, answer) }
      : undefined;
  const view = render(<ExerciseView exercise={exercise} result={result} onDraft={onDraft} onSubmit={onSubmit} />);
  return { onDraft, onSubmit, ...view };
}

describe('note', () => {
  it('shows title, body and examples', () => {
    setup(get('e1'));
    expect(screen.getByRole('heading', { name: 'Note' })).toBeTruthy();
    expect(screen.getByText('Texte.')).toBeTruthy();
    expect(screen.getByText('Hej!')).toBeTruthy();
    expect(screen.getByText('Salut !')).toBeTruthy();
  });
});

describe('multiple choice', () => {
  it('reports the selected option', () => {
    const { onDraft } = setup(get('e2'));
    const options = screen.getAllByRole('radio');
    expect(options.map((o) => o.textContent)).toEqual(['Tack', 'Hej', 'Nej']);
    fireEvent.click(options[1]!);
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'multiple_choice', choice: 1 });
    expect(options[1]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(options[0]!);
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'multiple_choice', choice: 0 });
    expect(options[1]!.getAttribute('aria-checked')).toBe('false');
  });

  it('once graded, marks the right and the chosen wrong option and locks', () => {
    const { onDraft } = setup(get('e2'), { type: 'multiple_choice', choice: 2 });
    const [tack, hej, nej] = screen.getAllByRole('radio') as HTMLButtonElement[];
    expect(tack!.className).toContain('right');
    expect(nej!.className).toContain('bad');
    expect(hej!.className).not.toMatch(/right|bad/);
    expect(tack!.disabled && hej!.disabled && nej!.disabled).toBe(true);
    fireEvent.click(hej!);
    expect(onDraft).not.toHaveBeenCalled();
  });
});

describe('fill in the blank, typed', () => {
  const input = () => screen.getByRole('textbox') as HTMLInputElement;

  it('reports the typed text and shows it in the sentence', () => {
    const { onDraft } = setup(get('e3'));
    fireEvent.input(input(), { target: { value: 'från' } });
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'fill_blank', text: 'från' });
    expect(screen.getByTestId('blank').textContent).toBe('från');
  });

  it('reports no answer while the field is blank', () => {
    const { onDraft } = setup(get('e3'));
    fireEvent.input(input(), { target: { value: '   ' } });
    expect(onDraft).toHaveBeenLastCalledWith(null);
  });

  it('submits on Enter, but not when empty', () => {
    const { onSubmit } = setup(get('e3'));
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.input(input(), { target: { value: 'från' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith({ type: 'fill_blank', text: 'från' });
  });

  it('offers å, ä and ö keys that insert at the cursor', () => {
    const { onDraft } = setup(get('e3'));
    fireEvent.input(input(), { target: { value: 'frn' } });
    input().setSelectionRange(2, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Insérer å' }));
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'fill_blank', text: 'från' });
    expect(screen.getByRole('button', { name: 'Insérer ä' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Insérer ö' })).toBeTruthy();
  });

  it('once graded, shows the given answer, locks and hides the letter keys', () => {
    setup(get('e3'), { type: 'fill_blank', text: 'fran' });
    expect(input().disabled).toBe(true);
    expect(input().value).toBe('fran');
    expect(screen.getByTestId('blank').className).toContain('near');
    expect(screen.queryByRole('button', { name: 'Insérer å' })).toBeNull();
  });
});

describe('fill in the blank, with options', () => {
  const exercise: FillBlankExercise = { ...get<FillBlankExercise>('e3'), options: ['till', 'från', 'på'] };

  it('shows choices instead of a text field', () => {
    const { onDraft } = setup(exercise);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'från' }));
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'fill_blank', text: 'från' });
    expect(screen.getByTestId('blank').textContent).toBe('från');
  });
});

describe('word order', () => {
  const exercise = get<WordOrderExercise>('e4');
  const bank = () => within(screen.getByTestId('bank'));
  const line = () => within(screen.getByTestId('answer-line'));
  const words = () => line().queryAllByRole('button').map((b) => b.textContent);

  it('starts with every word and distractor in the bank, not in order', () => {
    setup(exercise);
    const tiles = bank().getAllByRole('button').map((b) => b.textContent);
    expect([...tiles].sort()).toEqual(['Anna', 'Jag', 'heter', 'tack']);
    expect(tiles.slice(0, 3)).not.toEqual(['Jag', 'heter', 'Anna']);
    expect(words()).toEqual([]);
  });

  it('moves tapped words to the sentence, in tap order', () => {
    const { onDraft } = setup(exercise);
    for (const word of ['Jag', 'heter', 'Anna']) fireEvent.click(bank().getByRole('button', { name: word }));
    expect(words()).toEqual(['Jag', 'heter', 'Anna']);
    expect(onDraft).toHaveBeenLastCalledWith({ type: 'word_order', words: ['Jag', 'heter', 'Anna'] });
  });

  it('a used tile cannot be tapped twice', () => {
    setup(exercise);
    fireEvent.click(bank().getByRole('button', { name: 'Jag' }));
    const used = screen.getByTestId('bank').querySelector('.used') as HTMLButtonElement;
    expect(used.textContent).toBe('Jag');
    expect(used.disabled).toBe(true);
  });

  it('tapping a word in the sentence sends it back', () => {
    const { onDraft } = setup(exercise);
    fireEvent.click(bank().getByRole('button', { name: 'Jag' }));
    fireEvent.click(bank().getByRole('button', { name: 'tack' }));
    fireEvent.click(line().getByRole('button', { name: 'Jag' }));
    expect(words()).toEqual(['tack']);
    fireEvent.click(line().getByRole('button', { name: 'tack' }));
    expect(onDraft).toHaveBeenLastCalledWith(null);
  });

  it('handles the same word appearing twice', () => {
    const twice: WordOrderExercise = { ...exercise, id: 'dup', words: ['ja', 'ja', 'tack'], distractors: [] };
    const { onDraft } = setup(twice);
    const tiles = () => screen.getByTestId('bank').querySelectorAll<HTMLButtonElement>('button:not(.used)');
    while (tiles().length) fireEvent.click(tiles()[0]!);
    expect(words().sort()).toEqual(['ja', 'ja', 'tack']);
    expect(onDraft.mock.lastCall![0].words).toHaveLength(3);
  });

  it('once graded, rebuilds the given sentence and locks', () => {
    setup(exercise, { type: 'word_order', words: ['heter', 'Jag', 'Anna'] });
    expect(words()).toEqual(['heter', 'Jag', 'Anna']);
    expect(screen.getByTestId('answer-line').className).toContain('bad');
    expect((line().getAllByRole('button')[0] as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('matching', () => {
  const exercise = get<MatchingExercise>('e5');
  const cell = (text: string) => screen.getByRole('button', { name: text }) as HTMLButtonElement;

  it('submits without mistakes when every pair is matched first time', () => {
    const { onSubmit } = setup(exercise);
    for (const { target, native } of exercise.pairs) {
      expect(onSubmit).not.toHaveBeenCalled();
      fireEvent.click(cell(target));
      fireEvent.click(cell(native));
      expect(cell(target).className).toContain('matched');
      expect(cell(native).disabled).toBe(true);
    }
    expect(onSubmit).toHaveBeenCalledWith({ type: 'matching', mistakes: [] });
  });

  it('works when the French side is tapped first', () => {
    setup(exercise);
    fireEvent.click(cell('oui'));
    fireEvent.click(cell('ja'));
    expect(cell('ja').className).toContain('matched');
  });

  it('records a wrong pairing, flags it, and lets the learner go on', () => {
    const { onSubmit } = setup(exercise);
    fireEvent.click(cell('ja'));
    fireEvent.click(cell('non'));
    expect(cell('ja').className).toContain('shake');
    expect(cell('non').className).toContain('shake');
    expect(cell('ja').className).not.toContain('matched');
    for (const { target, native } of exercise.pairs) {
      fireEvent.click(cell(target));
      fireEvent.click(cell(native));
    }
    expect(onSubmit).toHaveBeenCalledWith({ type: 'matching', mistakes: [[0, 1]] });
  });

  it('tapping another word on the same side changes the selection', () => {
    const { onSubmit } = setup(exercise);
    fireEvent.click(cell('ja'));
    fireEvent.click(cell('nej'));
    expect(cell('ja').getAttribute('aria-pressed')).toBe('false');
    expect(cell('nej').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(cell('non'));
    expect(cell('nej').className).toContain('matched');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('once graded, shows every pair matched', () => {
    setup(exercise, { type: 'matching', mistakes: [[0, 1]] });
    expect(document.querySelectorAll('.matched')).toHaveLength(6);
  });
});
