import './gallery.css';
import { ProgressScreen } from './Progress';
import type { Line } from '../domain/conversation';
import { Review } from './Review';
import { WordSheet } from './WordSheet';
import type { NoteExercise } from '../domain/types';
import { DEMO_LESSONS } from '../ai/demo-lessons';
import { grade } from '../domain/grading';
import type { Answer, Evaluation, Exercise, ExerciseResult, GradedExercise } from '../domain/types';
import { parseLesson } from '../domain/validate';
import { ExerciseView } from './exercises/ExerciseView';
import { Feedback } from './Feedback';

const noop = () => {};

const lesson = parseLesson(structuredClone(DEMO_LESSONS[0]), { day: '2026-01-05', level: 'A1' }).lesson;
const pick = <T extends Exercise['type']>(type: T, nth = 0) =>
  lesson.exercises.filter((e) => e.type === type)[nth] as Extract<Exercise, { type: T }>;

function result(exercise: GradedExercise, answer: Answer): ExerciseResult {
  return { answer, evaluation: grade(exercise, answer) };
}

interface CaseProps {
  title: string;
  exercise: Exercise;
  answer?: Answer;
  /** For AI-graded answers, the verdict to display. */
  evaluation?: Evaluation;
  /** A first attempt that was wrong. */
  retry?: Answer;
}

function Case({ title, exercise, answer, evaluation, retry }: CaseProps) {
  const res =
    answer && exercise.type !== 'note'
      ? evaluation
        ? { answer, evaluation }
        : result(exercise, answer)
      : undefined;
  return (
    <section data-case={title}>
      <h4>{title}</h4>
      <ExerciseView exercise={exercise} result={res} retry={retry} onDraft={noop} onSubmit={noop} onSkip={noop} />
      {res && exercise.type !== 'note' && (
        <div class={`player-foot ${res.evaluation.verdict}`}>
          <Feedback exercise={exercise} result={res} />
        </div>
      )}
    </section>
  );
}

const PICTURE_CHOICE: Exercise = {
  id: 'pc',
  type: 'multiple_choice',
  prompt: 'Quelle image correspond à « en axel » ?',
  options: ['une épaule', 'une gorge', 'une toux', 'de la fièvre'],
  pictures: [{ wiki: 'Shoulder', picto: 'shoulder' }, { picto: 'throat' }, { picto: 'cough' }, { wiki: 'Fever', picto: 'fever' }],
  answer: 0,
  explanation: '« en axel » : une épaule.',
};
const PICTURE_PROMPT: Exercise = { id: 'pp', type: 'fill_blank', prompt: 'Qu’est-ce que c’est ?', sentence: 'Det är en ___.', answers: ['cykelbana'], translation: 'C’est une piste cyclable.', image: { wiki: 'Bike lane', picto: 'bike lane' } };
const PICTURE_NOTE: Exercise = {
  id: 'pn',
  type: 'note',
  prompt: 'Vocabulaire',
  title: 'Chez le médecin',
  body: 'Quatre mots pour dire ce qui ne va pas.',
  examples: [
    { target: 'en hosta', native: 'une toux', image: { picto: 'cough' } },
    { target: 'feber', native: 'de la fièvre', image: { wiki: 'Fever', picto: 'fever' } },
    { target: 'en tablett', native: 'un comprimé', image: { picto: 'pill' } },
    { target: 'ett recept', native: 'une ordonnance', image: { wiki: 'Medical prescription', picto: 'prescription' } },
    { target: 'Jag har ont i halsen.', native: 'J’ai mal à la gorge.' },
  ],
};
const TRANSFORM: Exercise = { id: 'tf', type: 'transform', prompt: 'Transforme la phrase', sentence: 'Jag äter frukost klockan sju.', instruction: 'Mets la phrase au passé (prétérit).', reference: 'Jag åt frukost klockan sju.', explanation: 'äta est irrégulier : äter, åt, ätit.' };
const CLOZE: Exercise = {
  id: 'cz',
  type: 'cloze',
  prompt: 'Complète le récit au prétérit',
  text: 'Igår ___ (gå) vi till stan. Vi ___ (köpa) en bok och ___ (äta) lunch på ett kafé.',
  answers: [['gick'], ['köpte'], ['åt']],
  translation: 'Hier nous sommes allés en ville. Nous avons acheté un livre et déjeuné dans un café.',
  repair: '3',
};
const GENDER: Exercise = {
  id: 'gd',
  type: 'gender',
  prompt: 'en ou ett ? Choisis l’article de chaque nom.',
  choices: ['en', 'ett'],
  items: [
    { word: 'förslag', native: 'une proposition', answer: 1 },
    { word: 'bok', native: 'un livre', answer: 0 },
    { word: 'råd', native: 'un conseil', answer: 1 },
    { word: 'förening', native: 'une association', answer: 0 },
  ],
};

/** Every exercise type in its main states, for visual review. Open with `#gallery`. */
const RICH_NOTE: NoteExercise = {
  id: 'rich',
  type: 'note',
  prompt: 'Lis attentivement : c’est l’outil de toute la leçon.',
  title: 'Deux moules, une seule question',
  body: `Chaque proposition suédoise entre dans l'un de ces **deux moules**. Si tu reconnais le moule, la place de *inte* est réglée.

### Les deux moules

| Moule | Ordre | Exemple |
|---|---|---|
| Principale | verbe, sujet, **inte** | I år firar vi **inte** jul. |
| Subordonnée | sujet, **inte**, verbe | …eftersom vi **inte** firar jul. |

\`inte\`, \`aldrig\`, \`ofta\` et \`tyvärr\` vont tous dans la même case.

C'est le mot qui ouvre la proposition qui choisit le moule :
- och, men, eller, för → moule **principale**
- att, eftersom, när, om → moule **subordonnée**

> Attention au piège : *för* et *eftersom* veulent tous les deux dire « parce que ».

1. Repère le mot d'ouverture.
2. Choisis le moule.`,
  examples: [{ target: 'Jag vet att han inte kommer.', native: 'Je sais qu’il ne vient pas.' }],
};

export function Gallery() {
  const mc = pick('multiple_choice');
  const typed = pick('fill_blank', 1);
  const chips = pick('fill_blank', 0);
  const order = pick('word_order');
  const match = pick('matching');
  const clip = { id: '213', text: 'Ingen var i lägenheten.', seconds: 3 };
  const heard: Exercise = { ...mc, id: 'l1', audio: clip, prompt: 'Écoute. De quoi parle-t-on ?', question: undefined, options: ['D’un appartement vide', 'D’un restaurant complet'], answer: 0 };
  const onNews: Exercise = {
    ...mc,
    id: 'n1',
    prompt: 'Écoute le journal. Quel sujet n’est pas traité aujourd’hui ?',
    question: undefined,
    options: ['Le vaccin contre la grippe', 'Le prix de l’électricité', 'Le chien de service de l’année'],
    answer: 1,
    explanation: 'Les trois sujets du jour : le vaccin, un artiste, et le chien Scott.',
    news: {
      id: 'sr-2907963',
      program: 'Klartext',
      title: 'Klartext',
      date: '2026-12-18',
      summary: 'Årets influensavaccin fungerar sämre än vanligt. Konstnären Henrik Pätzke berättar om sitt skapande. Scott är årets tjänstehund.',
      seconds: 300,
      audioUrl: 'https://static-cdn.sr.se/laddahem/podradio/2026/12/klartext.mp3',
      pageUrl: 'https://www.sverigesradio.se/avsnitt/2907963',
    },
  };
  // A bulletin that was transcribed, in an exercise that names passages.
  const onPassage: Exercise = {
    ...onNews,
    id: 'n2',
    prompt: 'Écoute de 0:56 à 3:20 (réécoute permise). Vers 2:36, quel mot manque ?',
    news: { ...onNews.news!, transcript: Array.from({ length: 34 }, (_, i) => ({ start: Math.round(i * 8.7 + (i % 3) * 2), text: `Mening ${i + 1}.` })) },
  };
  const longClip: Exercise = { id: 'l3', type: 'dictation', prompt: 'Écris ce que tu entends', audio: { id: '19', text: 'x', seconds: 11.8 }, translation: 'x', explanation: 'x' };
  const talkLines: Line[] = [
    { who: 'tutor', text: 'Hej! Vad vill du ha?' },
    { who: 'learner', text: 'En kaffe, tack.' },
    { who: 'tutor', text: 'Självklart. Något mer?' },
    { who: 'learner', text: 'Vad kostar det?' },
    { who: 'tutor', text: 'Det blir 35 kronor. Tack och hej då!' },
  ];
  const talk: Exercise = {
    id: 'c1',
    type: 'conversation',
    prompt: 'Au café',
    scenario: 'Tu es dans un café à Stockholm. Tu veux commander une boisson et savoir combien ça coûte.',
    partner: 'La serveuse',
    goals: ['Commander une boisson', 'Demander le prix'],
    opening: 'Hej! Vad vill du ha?',
    turns: 2,
  };
  const dictation: Exercise = { id: 'l2', type: 'dictation', prompt: 'Écris ce que tu entends', audio: clip, translation: 'Personne n’était dans l’appartement.', explanation: 'Le « ä » de lägenheten est long.' };
  return (
    <div class="gallery">
      <Case title="conversation" exercise={talk} />
      <Case
        title="conversation, corrected"
        exercise={talk}
        answer={{ type: 'conversation', lines: talkLines }}
        evaluation={{ verdict: 'partial', correct: false, corrected: 'En kaffe, tack.\nVad kostar det?', comments: ['« kaffe » est un nom en -en : en kaffe.'] }}
      />
      <section data-case="progress">
        <h4>progress</h4>
        <ProgressScreen onTest={() => undefined}
          level="A2"
          stats={{
            lessons: 14,
            activeDays: 11,
            minutes: 172,
            correct: 131,
            total: 168,
            byType: [
              { type: 'translation', label: 'Traduction', correct: 9, total: 20 },
              { type: 'word_order', label: 'Ordre des mots', correct: 17, total: 26 },
              { type: 'dictation', label: 'Dictée', correct: 8, total: 11 },
              { type: 'multiple_choice', label: 'Choix multiple', correct: 52, total: 58 },
            ],
            scores: [55, 60, 72, 48, 80, 75, 90, 66, 85, 70, 92, 88, 79, 95].map((percent, i) => ({ id: String(i), day: `2026-12-${String(i + 5).padStart(2, '0')}`, title: 'Leçon', percent })),
            words: { total: 96, fresh: 18, learning: 41, known: 37 },
            levels: [{ date: '2026-12-01', level: 'A1' }, { date: '2026-12-15', level: 'A2' }],
          }}
          latest={{ date: '2026-12-15T09:00:00.000Z', level: 'A2', justification: '', skills: { grammar: 'A2', vocabulary: 'A2', reading: 'B1', writing: 'A1' }, source: 'ai', score: { correct: 8, total: 12 } }}
          notebook={[
            { label: 'Ordre des mots après un adverbe (règle V2)', count: 5, lastSeen: '2026-12-18', examples: [{ question: 'Traduis', given: 'Idag jag äter fisk', expected: 'Idag äter jag fisk' }] },
            { label: 'en / ett', count: 2, lastSeen: '2026-12-16', examples: [] },
          ]}
          onPractise={noop}
          onForget={noop}
        />
      </section>
      <section data-case="review">
        <h4>review</h4>
        <div style={{ height: '420px', display: 'flex' }}>
          <Review cards={[{ target: 'en kanelbulle', native: 'une brioche à la cannelle', level: 2, last: '2026-01-02', lapses: 0, source: 'lesson' }]} onRate={noop} onExit={noop} />
        </div>
      </section>
      <section data-case="word sheet">
        <h4>word sheet</h4>
        <div style={{ position: 'relative', height: '260px', transform: 'translateZ(0)' }}>
          <WordSheet picked={{ word: 'gick', context: 'Jag gick hem.' }} onReveal={async () => ({ target: 'att gå', native: 'aller, marcher', note: 'prétérit de att gå', added: true })} onClose={noop} />
        </div>
      </section>
      <Case title="picture choice" exercise={PICTURE_CHOICE} />
      <Case title="picture choice, answered" exercise={PICTURE_CHOICE} answer={{ type: 'multiple_choice', choice: 1 }} />
      <Case title="picture above a question" exercise={PICTURE_PROMPT} />
      <Case title="note with pictured words" exercise={PICTURE_NOTE} />
      <section data-case="review from a picture">
        <h4>review from a picture</h4>
        <div style={{ height: '460px', display: 'flex' }}>
          <Review cards={[{ target: 'en hosta', native: 'une toux', level: 3, last: '2026-01-02', lapses: 0, source: 'lesson', image: { picto: 'cough' } }]} onRate={noop} onExit={noop} />
        </div>
      </section>
      <Case title="news" exercise={onNews} />
      <Case title="news, answered" exercise={onNews} answer={{ type: 'multiple_choice', choice: 0 }} />
      <Case title="news with passages" exercise={onPassage} />
      <Case title="listening, long recording" exercise={longClip} />
      <Case title="listening, skipped" exercise={heard} answer={{ type: 'skipped' }} evaluation={{ verdict: 'skipped', correct: false }} />
      <Case title="listening, multiple choice" exercise={heard} />
      <Case title="listening, answered" exercise={heard} answer={{ type: 'multiple_choice', choice: 0 }} />
      <Case title="dictation" exercise={dictation} />
      <Case title="dictation, partial" exercise={dictation} answer={{ type: 'dictation', text: 'Ingen var i lagenhet' }} />
      <Case title="dictation, correct" exercise={dictation} answer={{ type: 'dictation', text: 'ingen var i lägenheten' }} />
      <Case title="note" exercise={pick('note', 1)} />
      <Case title="note, markdown" exercise={RICH_NOTE} />
      <Case title="multiple choice" exercise={mc} />
      <Case title="multiple choice, correct" exercise={mc} answer={{ type: 'multiple_choice', choice: 0 }} />
      <Case title="multiple choice, wrong" exercise={pick('multiple_choice', 1)} answer={{ type: 'multiple_choice', choice: 2 }} />
      <Case title="fill blank, options" exercise={chips} />
      <Case title="fill blank, options, wrong" exercise={chips} answer={{ type: 'fill_blank', text: 'kommer' }} />
      <Case title="fill blank, typed" exercise={typed} />
      <Case title="fill blank, accent" exercise={typed} answer={{ type: 'fill_blank', text: 'fran' }} />
      <Case title="fill blank, correct" exercise={typed} answer={{ type: 'fill_blank', text: 'från' }} />
      <Case title="word order" exercise={order} />
      <Case title="word order, correct" exercise={order} answer={{ type: 'word_order', words: order.words }} />
      <Case title="word order, wrong" exercise={order} answer={{ type: 'word_order', words: ['Jag', 'heter', 'från'] }} />
      <Case title="word order, second try" exercise={order} retry={{ type: 'word_order', words: [order.words[1]!, order.words[0]!, ...order.words.slice(2)] }} />
      <Case title="word order, right at the second try" exercise={order} answer={{ type: 'word_order', words: order.words, tries: 2 }} />
      <Case title="cloze, a repair" exercise={CLOZE} />
      <Case title="cloze, mixed" exercise={CLOZE} answer={{ type: 'cloze', texts: ['gick', 'köpade', 'at'] }} />
      <Case title="gender round" exercise={GENDER} />
      <Case title="gender round, one missed" exercise={GENDER} answer={{ type: 'gender', picks: [1, 0, 0, 0] }} />
      <Case title="transform" exercise={TRANSFORM} />
      <Case title="matching" exercise={match} />
      <Case title="matching, with mistakes" exercise={match} answer={{ type: 'matching', mistakes: [[0, 1]] }} />
      <Case title="translation" exercise={pick('translation')} />
      <Case
        title="translation, partial"
        exercise={pick('translation')}
        answer={{ type: 'translation', text: 'Tack, hej da' }}
        evaluation={{ verdict: 'partial', correct: false, corrected: 'Tack, hej då!', comments: ['Il manque l’accent : « då », pas « da ».'] }}
      />
      <Case title="error correction" exercise={pick('error_correction')} />
      <Case
        title="free writing, marks and mistakes"
        exercise={pick('free_writing')}
        answer={{ type: 'free_writing', text: 'Jag vill ha en råd. Jag inte vill gå.' }}
        evaluation={{
          verdict: 'partial',
          correct: false,
          corrected: 'Jag vill ha ett råd. Jag vill inte gå.',
          comments: ['a', 'b', 'Pour aller plus loin, relie tes phrases avec « eftersom ».'],
          faults: [
            { quote: 'en råd', fix: 'ett råd', rule: '« råd » est un nom neutre.', hint: 'Vérifie le genre de « råd ».', skill: 'gender' },
            { quote: 'Jag inte vill', fix: 'Jag vill inte', rule: 'Dans une principale, « inte » suit le verbe.', hint: 'Où va « inte » ?', skill: 'adverb-place' },
          ],
          fixed: [true, false],
          scores: { message: 4, grammar: 2, vocabulary: 3 },
        }}
      />
      <Case title="free writing" exercise={pick('free_writing')} />
      <Case
        title="free writing, pending"
        exercise={pick('free_writing')}
        answer={{ type: 'free_writing', text: 'Hej! Jag heter Anna och jag kommer från Frankrike.' }}
        evaluation={{ verdict: 'pending', correct: false }}
      />
    </div>
  );
}
