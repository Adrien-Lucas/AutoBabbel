import { formatDay } from '../../domain/day';
import { newsSource } from '../../domain/news';
import { passagesIn, sentencesOf } from '../../domain/passages';
import type { NewsBroadcast } from '../../domain/types';
import { ListenPlayer } from './ListenPlayer';

/** Streams a news bulletin from its broadcaster, with the passages the exercise names. */
export function NewsPlayer({ news, instructions = '', onSkip }: { news: NewsBroadcast; instructions?: string; onSkip?: () => void }) {
  const sentences = sentencesOf(news.transcript, news.seconds);
  const source = newsSource(news.id);
  return (
    <ListenPlayer
      id={news.id}
      src={news.audioUrl}
      seconds={news.seconds}
      long
      passages={passagesIn(instructions, news.seconds, sentences)}
      onSkip={onSkip}
      head={
        <>
          <b>{news.program === source.name ? news.program : `${news.program} · ${source.name}`}</b>
          <span class="muted small">
            {formatDay(news.date)} · {Math.round(news.seconds / 60)} min
          </span>
        </>
      }
    >
      {news.pageUrl && (
        <a class="small" href={news.pageUrl} target="_blank" rel="noopener noreferrer">
          {source.site}
        </a>
      )}
    </ListenPlayer>
  );
}
