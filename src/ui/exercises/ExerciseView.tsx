import { instructionsOf } from '../../domain/passages';
import { t } from '../../i18n';
import { useEffect, useState } from 'preact/hooks';
import { DictationView } from './Dictation';
import type { Line } from '../../domain/conversation';
import type { ConversationExercise, Exercise } from '../../domain/types';
import { ConversationView } from './Conversation';
import { FillBlankView } from './FillBlank';
import { MultipleChoiceView } from './MultipleChoice';
import { NoteView } from './Note';
import { Picture } from '../Picture';
import { OpenTextView } from './OpenText';
import type { ExerciseProps } from './types';
import { WordOrderView } from './WordOrder';

/** Picks the renderer for an exercise type. A new type needs one line here. */
export interface ViewProps extends ExerciseProps<Exercise> {
  /** The tutor's next line in a conversation exercise. */
  onConverse?: (exercise: ConversationExercise, lines: Line[]) => Promise<string>;
  /** Gives the exercise up because its recording is inaudible. */
  onSkip?: () => void;
}

type Players = typeof import('./players');
let players: Players | undefined;
let loading: Promise<Players> | undefined;

/** The listening player is fetched when a lesson is opened, not with the app. */
export function loadPlayers(): Promise<Players> {
  return (loading ??= import('./players').then((m) => (players = m)));
}

export function ExerciseView(props: ViewProps) {
  const [ready, setReady] = useState(players);
  useEffect(() => {
    if (!ready) void loadPlayers().then(setReady);
  }, []);
  const { audio, news } = props.exercise;
  // An exercise can be given up for its recording only while it is unanswered.
  const skip = props.result || props.busy || props.exercise.type === 'note' ? undefined : props.onSkip;
  return (
    <>
      {audio && ready && <ready.AudioPlayer clip={audio} onSkip={skip} />}
      {news && ready && <ready.NewsPlayer news={news} instructions={instructionsOf(props.exercise)} onSkip={skip} />}
      {props.exercise.type !== 'note' && props.exercise.repair && <span class="tag repair">{t('Reprise d’une erreur passée')}</span>}
      {props.exercise.type !== 'note' && props.exercise.recall && ready && <ready.Recall recall={props.exercise.recall} />}
      {props.exercise.type !== 'note' && props.exercise.image && <Picture hint={props.exercise.image} class="exercise-pic" />}
      <Silent {...props} extra={ready} />
    </>
  );
}

function Silent(props: ViewProps & { extra?: Players }) {
  const { exercise, onConverse, onSkip: _onSkip, extra, ...rest } = props;
  switch (exercise.type) {
    case 'note':
      return <NoteView exercise={exercise} Board={extra?.WordBoard} />;
    case 'multiple_choice':
      if (exercise.pictures) return extra ? <extra.PictureChoiceView exercise={exercise} {...rest} /> : null;
      return <MultipleChoiceView exercise={exercise} {...rest} />;
    case 'fill_blank':
      return <FillBlankView exercise={exercise} {...rest} />;
    case 'word_order':
      return <WordOrderView exercise={exercise} {...rest} />;
    case 'matching':
      return extra ? <extra.PictureMatchingView exercise={exercise} {...rest} /> : null;
    case 'dictation':
      return <DictationView exercise={exercise} {...rest} />;
    case 'cloze':
      return extra ? <extra.ClozeView exercise={exercise} {...rest} /> : null;
    case 'gender':
      return extra ? <extra.GenderView exercise={exercise} {...rest} /> : null;
    case 'translation':
    case 'error_correction':
    case 'transform':
    case 'free_writing':
      return <OpenTextView exercise={exercise} {...rest} />;
    case 'conversation':
      return <ConversationView exercise={exercise} {...rest} onConverse={onConverse && ((lines) => onConverse(exercise, lines))} />;
  }
}
