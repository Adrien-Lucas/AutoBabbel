import { clipUrl } from '../../domain/listening';
import { partsOf } from '../../domain/passages';
import type { AudioClip } from '../../domain/types';
import { ListenPlayer } from './ListenPlayer';

/** Plays a short recording: whole or by parts, as often as wanted. The transcript is not shown here. */
export function AudioPlayer({ clip, onSkip }: { clip: AudioClip; onSkip?: () => void }) {
  return <ListenPlayer id={clip.id} src={clipUrl(clip.id)} seconds={clip.seconds} segments={partsOf(clip.seconds)} segmentName="Partie" onSkip={onSkip} />;
}
