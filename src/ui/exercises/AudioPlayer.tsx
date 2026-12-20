import { useRef, useState } from 'preact/hooks';
import { clipUrl } from '../../domain/listening';
import type { AudioClip } from '../../domain/types';
import { Icon } from '../Icon';

/** Plays a recording as often as wanted, at normal or slow speed. The transcript is not shown here. */
export function AudioPlayer({ clip }: { clip: AudioClip }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const play = (rate: number) => {
    const el = audio.current;
    if (!el) return;
    setFailed(false);
    el.pause();
    el.currentTime = 0;
    el.playbackRate = rate;
    // Keeps the voice natural when slowed down.
    el.preservesPitch = true;
    void el.play()?.catch(() => setFailed(true));
  };

  return (
    <div class="audio" data-clip={clip.id}>
      <audio
        ref={audio}
        src={clipUrl(clip.id)}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <button type="button" class={`audio-btn main ${playing ? 'playing' : ''}`} onClick={() => play(1)}>
        <Icon name="sound" />
        Écouter
      </button>
      <button type="button" class="audio-btn" onClick={() => play(0.7)}>
        Lentement
      </button>
      <span class="muted small">{Math.round(clip.seconds)} s</span>
      {failed && (
        <p class="error small" role="alert">
          L’enregistrement ne se charge pas. Vérifie ta connexion, puis réessaie.
        </p>
      )}
    </div>
  );
}
