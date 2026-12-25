import { formatDay } from '../../domain/day';
import { passagesIn, sentencesOf } from '../../domain/passages';
import type { NewsBroadcast } from '../../domain/types';
import { ListenPlayer } from './ListenPlayer';

/** Streams a Sveriges Radio news bulletin, with the passages the exercise names and, when it was transcribed, its sentences. */
export function NewsPlayer({ news, instructions = '', onSkip }: { news: NewsBroadcast; instructions?: string; onSkip?: () => void }) {
  const sentences = sentencesOf(news.transcript, news.seconds);
  return (
    <ListenPlayer
      id={news.id}
      src={news.audioUrl}
      seconds={news.seconds}
      long
      passages={passagesIn(instructions, news.seconds, sentences)}
      segments={sentences}
      onSkip={onSkip}
      head={
        <>
          <b>{news.program} · Sveriges Radio</b>
          <span class="muted small">
            {formatDay(news.date)} · {Math.round(news.seconds / 60)} min
          </span>
        </>
      }
    >
      {news.pageUrl && (
        <a class="small" href={news.pageUrl} target="_blank" rel="noopener noreferrer">
          Ouvrir sur sverigesradio.se
        </a>
      )}
    </ListenPlayer>
  );
}
