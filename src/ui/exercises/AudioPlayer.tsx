import { clipUrl } from '../../domain/listening';
import type { AudioClip } from '../../domain/types';
import { ListenPlayer } from './ListenPlayer';

/** Plays a short recording: as often as wanted. The transcript is not shown here. */
export function AudioPlayer({ clip, onSkip }: { clip: AudioClip; onSkip?: () => void }) {
  return <ListenPlayer id={clip.id} src={clipUrl(clip.id)} seconds={clip.seconds} onSkip={onSkip} />;
}
