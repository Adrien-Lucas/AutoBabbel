import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addWords, type Card } from '../domain/review';
import type { MultipleChoiceExercise, NoteExercise } from '../domain/types';
import { parseExercise } from '../domain/validate';
import { parseExplanation } from '../domain/word';
import { setFetcher } from '../logic/images';
import { ExerciseView, loadPlayers } from './exercises/ExerciseView';
import { pictures } from './Picture';
import { Review } from './Review';
import { WordSheet } from './WordSheet';

/** Every pictogram keyword is found, except « nothing »; Wikipedia knows no article. */
function pictograms() {
  setFetcher(async (url) => {
    const keyword = /\/en\/search\/(.+)$/.exec(url)?.[1];
    if (keyword && keyword !== 'nothing') return { status: 200, body: [{ _id: keyword.length }] };
    return { status: 200, body: { entities: {} } };
  });
}

const choice: MultipleChoiceExercise = {
  id: 'e1',
  type: 'multiple_choice',
  prompt: 'Quelle image correspond à « en axel » ?',
  options: ['une épaule', 'une gorge', 'une toux'],
  pictures: [{ picto: 'shoulder' }, { picto: 'throat' }, { picto: 'cough' }],
  answer: 0,
};

beforeEach(async () => {
  localStorage.clear();
  pictures.on = true;
  pictograms();
  await loadPlayers();
});
afterEach(() => {
  cleanup();
  setFetcher(undefined);
});

describe('what the tutor may ask pictures for', () => {
  it('keeps a picture on an exercise, on a pair and on each option', () => {
    const parsed = parseExercise({ ...choice, image: { wiki: 'Shoulder', picto: '' } });
    expect(parsed).toMatchObject({ image: { wiki: 'Shoulder' }, pictures: [{ picto: 'shoulder' }, { picto: 'throat' }, { picto: 'cough' }] });
    const note = parseExercise({ type: 'note', prompt: '', title: 'Le corps', body: 'Trois mots.', examples: [{ target: 'en axel', native: 'une épaule', image: { picto: 'shoulder' } }, { target: 'en vana', native: 'une habitude' }] });
    expect((note as NoteExercise).examples).toEqual([{ target: 'en axel', native: 'une épaule', image: { picto: 'shoulder' } }, { target: 'en vana', native: 'une habitude' }]);
  });

  it('drops the pictures of a choice when one option has none', () => {
    const parsed = parseExercise({ ...choice, pictures: [{ picto: 'shoulder' }, { picto: '' }, { picto: 'cough' }] });
    expect(parsed).not.toHaveProperty('pictures');
    expect(parsed).toMatchObject({ options: choice.options });
  });

  it('keeps what a touched word’s picture is found with', () => {
    expect(parseExplanation({ target: 'ett spår', native: 'une voie', note: '', wiki: 'Railway track', picto: 'rails' }).image).toEqual({ wiki: 'Railway track', picto: 'rails' });
    expect(parseExplanation({ target: 'en vana', native: 'une habitude', note: '', wiki: '', picto: '' })).not.toHaveProperty('image');
  });

  it('carries the picture of a lesson’s word into the reviews, also for a word already there', () => {
    const deck = addWords([{ target: 'en hals', native: 'une gorge', level: 2, lapses: 0, source: 'lesson' }], [
      { target: 'en hals', native: 'une gorge', image: { picto: 'throat' } },
      { target: 'en axel', native: 'une épaule', image: { wiki: 'Shoulder' } },
    ], 'lesson');
    expect(deck.map((c) => c.image)).toEqual([{ picto: 'throat' }, { wiki: 'Shoulder' }]);
    expect(deck[0]!.level).toBe(2);
  });
});

describe('a choice between pictures', () => {
  it('shows the options as pictures, and their words only once answered', async () => {
    const onDraft = vi.fn();
    const view = render(<ExerciseView exercise={choice} onDraft={onDraft} onSubmit={vi.fn()} />);
    const first = await screen.findByRole('radio', { name: 'Image 1' });
    expect(screen.getAllByTestId('picture')).toHaveLength(3);
    expect(screen.queryByText('une épaule')).toBeNull();
    fireEvent.click(first);
    expect(onDraft).toHaveBeenCalledWith({ type: 'multiple_choice', choice: 0 });

    view.rerender(<ExerciseView exercise={choice} onDraft={onDraft} onSubmit={vi.fn()} result={{ answer: { type: 'multiple_choice', choice: 0 }, evaluation: { verdict: 'correct', correct: true } }} />);
    expect(await screen.findByText('une épaule')).toBeTruthy();
    expect(screen.getByText('Sergio Palao · ARASAAC · CC BY-NC-SA')).toBeTruthy();
  });

  it('asks with the written options when a picture is missing', async () => {
    render(<ExerciseView exercise={{ ...choice, pictures: [{ picto: 'shoulder' }, { picto: 'nothing' }, { picto: 'cough' }] }} onDraft={vi.fn()} onSubmit={vi.fn()} />);
    expect(await screen.findByRole('radio', { name: 'une gorge' })).toBeTruthy();
    expect(screen.queryByTestId('picture')).toBeNull();
  });

  it('asks with the written options when pictures are turned off', async () => {
    pictures.on = false;
    render(<ExerciseView exercise={choice} onDraft={vi.fn()} onSubmit={vi.fn()} />);
    expect(await screen.findByRole('radio', { name: 'une épaule' })).toBeTruthy();
  });
});

describe('pictures around the lesson', () => {
  it('shows each word’s picture beside its translation in a matching exercise', async () => {
    const pairs = [
      { target: 'en axel', native: 'une épaule', image: { picto: 'shoulder' } },
      { target: 'en hals', native: 'une gorge', image: { picto: 'throat' } },
      { target: 'en vana', native: 'une habitude' },
    ];
    render(<ExerciseView exercise={{ id: 'm1', type: 'matching', prompt: 'Associe', pairs }} result={undefined} busy={false} onDraft={vi.fn()} onSubmit={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByTestId('picture')).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'une épaule' }).querySelector('img')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'en axel' }).querySelector('img')).toBeNull();
  });

  it('shows a picture above an exercise that has one', async () => {
    render(<ExerciseView exercise={{ id: 'e2', type: 'fill_blank', prompt: 'Qu’est-ce que c’est ?', sentence: 'Det är en ___.', answers: ['hund'], image: { picto: 'dog' } }} onDraft={vi.fn()} onSubmit={vi.fn()} />);
    expect(await screen.findByTestId('picture')).toBeTruthy();
  });

  it('lays a note’s pictured examples out as a board, and lists the others', async () => {
    const note: NoteExercise = { id: 'e3', type: 'note', prompt: '', title: 'Chez le médecin', body: 'Trois mots.', examples: [{ target: 'en hosta', native: 'une toux', image: { picto: 'cough' } }, { target: 'Jag har feber.', native: 'J’ai de la fièvre.' }] };
    const { container } = render(<ExerciseView exercise={note} onDraft={vi.fn()} onSubmit={vi.fn()} />);
    await screen.findByTestId('picture');
    expect(container.querySelector('.word-board')?.textContent).toContain('hosta');
    expect(container.querySelector('.examples')?.textContent).toContain('Jag har feber.');
    expect(container.querySelector('.examples')?.textContent).not.toContain('hosta');
  });

  it('shows the picture of a touched word with its meaning', async () => {
    render(<WordSheet picked={{ word: 'spår', context: 'Tåget går från spår 3.' }} onReveal={async () => ({ target: 'ett spår', native: 'une voie', image: { picto: 'rails' }, added: true })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Révéler' }));
    expect(await screen.findByTestId('picture')).toBeTruthy();
    expect(screen.getByTestId('word-meaning').textContent).toBe('une voie');
  });
});

describe('pictures in a review', () => {
  const card = (level: Card['level']): Card => ({ target: 'en hosta', native: 'une toux', level, lapses: 0, source: 'lesson', image: { picto: 'cough' } });

  it('asks a well-known word from its picture alone, the translation one tap away', async () => {
    render(<Review cards={[card(3)]} onRate={vi.fn()} onExit={vi.fn()} />);
    expect(await screen.findByTestId('picture')).toBeTruthy();
    expect(screen.queryByText('une toux')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir la traduction' }));
    expect(screen.getByText('une toux')).toBeTruthy();
  });

  it('shows the picture beside the translation for a word still being learned', async () => {
    render(<Review cards={[card(2)]} onRate={vi.fn()} onExit={vi.fn()} />);
    expect(await screen.findByTestId('picture')).toBeTruthy();
    expect(screen.getByText('une toux')).toBeTruthy();
  });

  it('keeps the picture for the answer when the word is asked for its meaning', async () => {
    render(<Review cards={[card(0)]} onRate={vi.fn()} onExit={vi.fn()} />);
    // A noun: its article first, then its meaning.
    expect(screen.getByText('___ hosta')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'en' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Voir la réponse' })).toBeTruthy());
    expect(screen.queryByTestId('picture')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir la réponse' }));
    expect(await screen.findByTestId('picture')).toBeTruthy();
  });

  it('asks a word without a picture the usual way', async () => {
    render(<Review cards={[{ ...card(3), image: { picto: 'nothing' } }]} onRate={vi.fn()} onExit={vi.fn()} />);
    expect(await screen.findByText('une toux')).toBeTruthy();
    expect(screen.queryByTestId('picture')).toBeNull();
  });
});
