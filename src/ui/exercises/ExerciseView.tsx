import { NewsPlayer } from './NewsPlayer';
import { AudioPlayer } from './AudioPlayer';
import { DictationView } from './Dictation';
import type { Line } from '../../domain/conversation';
import type { ConversationExercise, Exercise } from '../../domain/types';
import { ConversationView } from './Conversation';
import { FillBlankView } from './FillBlank';
import { MatchingView } from './Matching';
import { MultipleChoiceView } from './MultipleChoice';
import { NoteView } from './Note';
import { OpenTextView } from './OpenText';
import type { ExerciseProps } from './types';
import { WordOrderView } from './WordOrder';

/** Picks the renderer for an exercise type. A new type needs one line here. */
export interface ViewProps extends ExerciseProps<Exercise> {
  /** The tutor's next line in a conversation exercise. */
  onConverse?: (exercise: ConversationExercise, lines: Line[]) => Promise<string>;
}

export function ExerciseView(props: ViewProps) {
  const { audio, news } = props.exercise;
  return (
    <>
      {audio && <AudioPlayer clip={audio} />}
      {news && <NewsPlayer news={news} />}
      <Silent {...props} />
    </>
  );
}

function Silent(props: ViewProps) {
  const { exercise, onConverse, ...rest } = props;
  switch (exercise.type) {
    case 'note':
      return <NoteView exercise={exercise} />;
    case 'multiple_choice':
      return <MultipleChoiceView exercise={exercise} {...rest} />;
    case 'fill_blank':
      return <FillBlankView exercise={exercise} {...rest} />;
    case 'word_order':
      return <WordOrderView exercise={exercise} {...rest} />;
    case 'matching':
      return <MatchingView exercise={exercise} {...rest} />;
    case 'dictation':
      return <DictationView exercise={exercise} {...rest} />;
    case 'translation':
    case 'error_correction':
    case 'free_writing':
      return <OpenTextView exercise={exercise} {...rest} />;
    case 'conversation':
      return <ConversationView exercise={exercise} {...rest} onConverse={onConverse && ((lines) => onConverse(exercise, lines))} />;
  }
}
