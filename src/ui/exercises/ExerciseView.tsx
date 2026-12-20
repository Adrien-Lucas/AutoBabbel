import { NewsPlayer } from './NewsPlayer';
import { AudioPlayer } from './AudioPlayer';
import { DictationView } from './Dictation';
import type { Exercise } from '../../domain/types';
import { FillBlankView } from './FillBlank';
import { MatchingView } from './Matching';
import { MultipleChoiceView } from './MultipleChoice';
import { NoteView } from './Note';
import { OpenTextView } from './OpenText';
import type { ExerciseProps } from './types';
import { WordOrderView } from './WordOrder';

/** Picks the renderer for an exercise type. A new type needs one line here. */
export function ExerciseView(props: ExerciseProps<Exercise>) {
  const { audio, news } = props.exercise;
  return (
    <>
      {audio && <AudioPlayer clip={audio} />}
      {news && <NewsPlayer news={news} />}
      <Silent {...props} />
    </>
  );
}

function Silent(props: ExerciseProps<Exercise>) {
  const { exercise, ...rest } = props;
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
  }
}
