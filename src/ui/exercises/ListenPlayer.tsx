import { t } from '../../i18n';
import { useBack } from '../../logic/back';
import './listen.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clock, type Passage } from '../../domain/passages';
import { Icon } from '../Icon';

/** A passage is named in French where it is found (« Vers 1:05 »): said here in the app's language. */
function passageLabel(label: string): string {
  const near = /^Vers (.+)$/.exec(label);
  return near ? t('Vers {temps}', { temps: near[1]! }) : label;
}

/** Where each long recording was paused, so the next exercise on it resumes there. */
const positions = new Map<string, number>();

/** The one other speed: slow enough to catch each word, with the voice kept natural. */
const SLOW = 0.7;

interface Props {
  id: string;
  src: string;
  /** Length announced with the recording, used until the file itself says. */
  seconds: number;
  /** Shown above the controls. */
  head?: ComponentChildren;
  /** The passages the exercise asks to listen to. */
  passages?: Passage[];
  /** Long recordings are not downloaded before the first play, and resume where they were left. */
  long?: boolean;
  /** Present while the exercise can still be given up because the recording is inaudible. */
  onSkip?: () => void;
  children?: ComponentChildren;
}

/**
 * Plays a recording: whole or one passage alone, in a loop or not, slowly or
 * not. The first passage the exercise names is selected from the start. Nothing of what is said is ever shown here.
 */
export function ListenPlayer({ id, src, seconds, head, passages = [], long = false, onSkip, children }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(seconds);
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState(false);
  /** The stretch being played alone, if any. */
  const [range, setRange] = useState<Passage | null>(() => passages[0] ?? null);
  const [starts, setStarts] = useState(0);
  const [asking, setAsking] = useState(false);
  useBack(asking, () => setAsking(false));
  // Read by the audio events, which must see the latest choice.
  const live = useRef({ range, repeat });
  live.current = { range, repeat };

  useEffect(() => {
    const el = audio.current;
    const at = long ? positions.get(id) : undefined;
    if (el && at) {
      el.currentTime = at;
      setTime(at);
    }
  }, [id]);

  const start = (from?: number) => {
    const el = audio.current;
    if (!el) return;
    setFailed(false);
    if (from !== undefined) {
      el.currentTime = from;
      setTime(from);
    }
    el.playbackRate = rate;
    // Keeps the voice natural when slowed down.
    el.preservesPitch = true;
    setStarts((n) => n + 1);
    void el.play()?.catch(() => setFailed(true));
  };
  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (playing) return el.pause();
    const r = range;
    const ended = el.currentTime >= (r ? r.to : total) - 0.2;
    start(r && (el.currentTime < r.from || ended) ? r.from : !r && ended ? 0 : undefined);
  };
  const seek = (to: number) => {
    const el = audio.current;
    if (!el) return;
    const at = Math.max(0, Math.min(to, total));
    el.currentTime = at;
    setTime(at);
  };
  const playAlone = (passage: Passage) => {
    setRange(passage);
    live.current = { range: passage, repeat };
    start(passage.from);
  };
  const whole = () => {
    setRange(null);
    live.current = { range: null, repeat };
  };
  const speed = (next: number) => {
    setRate(next);
    if (audio.current) audio.current.playbackRate = next;
  };
  const onTime = (el: HTMLAudioElement) => {
    const { range: r, repeat: loop } = live.current;
    if (r && el.currentTime >= r.to) {
      if (loop) el.currentTime = r.from;
      else {
        el.pause();
        el.currentTime = r.to;
      }
    }
    setTime(el.currentTime);
    if (long) positions.set(id, el.currentTime);
  };
  const onEnded = (el: HTMLAudioElement) => {
    const { range: r, repeat: loop } = live.current;
    if (!loop) return setPlaying(false);
    el.currentTime = r ? r.from : 0;
    void el.play()?.catch(() => setFailed(true));
  };

  const pct = (at: number) => `${Math.max(0, Math.min(100, (at / (total || 1)) * 100))}%`;
  const jump = total > 30 ? 5 : 2;
  const alone = range !== null;
  // Giving up is offered only after a real try, or when nothing can be played at all.
  const tried = failed || starts >= 2;

  return (
    <div class="listen" data-listen={id}>
      <audio
        ref={audio}
        src={src}
        preload={long ? 'none' : 'auto'}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={(e) => onEnded(e.currentTarget)}
        onTimeUpdate={(e) => onTime(e.currentTarget)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0 && setTotal(e.currentTarget.duration)}
        onError={() => setFailed(true)}
      />
      {head && <div class="listen-head">{head}</div>}

      <div class="listen-main">
        <button type="button" class={`listen-play ${playing ? 'playing' : ''}`} aria-label={playing ? t('Pause') : t('Écouter')} onClick={toggle}>
          <Icon name={playing ? 'pause' : 'play'} size={28} />
        </button>
        <div class="listen-track-box">
          <div class="listen-track">
            {passages.map((p) => (
              <i key={`p${p.from}-${p.to}`} class="asked" style={{ left: pct(p.from), width: pct(p.to - p.from) }} />
            ))}
            {alone && <i class="alone" style={{ left: pct(range.from), width: pct(range.to - range.from) }} />}
            <i class="played" style={{ width: pct(time) }} />
            <i class="thumb" style={{ left: pct(time) }} />
            <input
              type="range"
              aria-label={t('Position dans l’enregistrement')}
              aria-valuetext={t('{temps} sur {total}', { temps: clock(time), total: clock(total) })}
              min={0}
              max={Math.max(1, Math.round(total * 10) / 10)}
              step={0.1}
              value={time}
              onInput={(e) => seek(Number(e.currentTarget.value))}
            />
          </div>
          <div class="listen-times">
            <span>{clock(time)}</span>
            <span>{clock(total)}</span>
          </div>
        </div>
      </div>

      <div class="listen-row controls">
        <button type="button" class="chip" aria-label={t('Reculer de {n} secondes', { n: jump })} onClick={() => seek(time - jump)}>
          −{jump} s
        </button>
        <button type="button" class="chip" aria-label={t('Avancer de {n} secondes', { n: jump })} onClick={() => seek(time + jump)}>
          +{jump} s
        </button>
        <button type="button" class="chip" aria-pressed={rate === SLOW} onClick={() => speed(rate === SLOW ? 1 : SLOW)}>
          {t('Lentement')}
        </button>
        <button type="button" class="chip" aria-pressed={repeat} onClick={() => setRepeat(!repeat)}>
          <Icon name="repeat" size={18} />
          {t('En boucle')}
        </button>
      </div>

      {(passages.length > 0 || alone) && (
        <div class="listen-row" role="group" aria-label={t('Passages')}>
          {passages.map((p) => (
            <button key={`${p.from}-${p.to}`} type="button" class="chip asked" aria-pressed={range?.from === p.from && range.to === p.to} onClick={() => playAlone(p)}>
              <Icon name="play" size={14} />
              {passageLabel(p.label)}
            </button>
          ))}
          {alone && (
            <button type="button" class="chip" onClick={whole}>
              <Icon name="cross" size={14} />
              {t('Tout écouter')}
            </button>
          )}
        </div>
      )}

      {failed && (
        <p class="error small" role="alert">
          {t('L’enregistrement ne se charge pas. Vérifie ta connexion, puis réessaie.')}
        </p>
      )}
      {onSkip && asking ? (
          <div class="listen-warning" role="alertdialog" aria-label={t('Passer cet exercice')}>
            <h4>{t('À n’utiliser qu’en dernier recours')}</h4>
            <p>
              {t('Un enregistrement difficile fait partie de l’entraînement : la vraie vie ne parle pas plus clairement. Avant de renoncer, réécoute, ralentis, isole un passage et mets-le en boucle.')}
            </p>
            <p>
              {t('Ne passe cet exercice que si le son est')} <b>{t('vraiment inaudible')}</b>
              {t(' : coupé, saturé ou couvert par du bruit. Il ne comptera pas dans ton score.')}
            </p>
            {!tried && <p class="small">{t('Écoute d’abord au moins deux fois.')}</p>}
            <button type="button" class="btn" onClick={() => setAsking(false)}>
              {t('Je réessaie')}
            </button>
            <button type="button" class="btn ghost danger" disabled={!tried} onClick={onSkip}>
              {t('L’audio est inaudible, passer')}
            </button>
          </div>
      ) : (
        (children || onSkip) && (
          <div class="listen-foot">
            <span>{children}</span>
            {onSkip && (
              <button type="button" class="text-link small listen-skip" onClick={() => setAsking(true)}>
                {t('Audio inaudible ?')}
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
