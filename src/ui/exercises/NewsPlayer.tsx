import { useEffect, useRef } from 'preact/hooks';
import { formatDay } from '../../domain/day';
import type { NewsBroadcast } from '../../domain/types';

/** Where each bulletin was paused, so the next exercise on it resumes there. */
const positions = new Map<string, number>();

/** Streams a Sveriges Radio news bulletin, with the browser's own controls to pause and go back. */
export function NewsPlayer({ news }: { news: NewsBroadcast }) {
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = audio.current;
    const at = positions.get(news.id);
    if (el && at) el.currentTime = at;
  }, [news.id]);

  return (
    <div class="news" data-news={news.id}>
      <div class="news-head">
        <b>
          {news.program} · Sveriges Radio
        </b>
        <span class="muted small">
          {formatDay(news.date)} · {Math.round(news.seconds / 60)} min
        </span>
      </div>
      <audio
        ref={audio}
        controls
        preload="none"
        src={news.audioUrl}
        onTimeUpdate={(e) => positions.set(news.id, e.currentTarget.currentTime)}
      />
      {news.pageUrl && (
        <a class="small" href={news.pageUrl} target="_blank" rel="noopener noreferrer">
          Ouvrir sur sverigesradio.se
        </a>
      )}
    </div>
  );
}
