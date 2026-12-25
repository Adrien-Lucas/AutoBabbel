import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clock, type Passage } from '../../domain/passages';
import { Icon } from '../Icon';

/** Where each long recording was paused, so the next exercise on it resumes there. */
const positions = new Map<string, number>();

const RATES = [0.6, 0.8, 1, 1.2];
const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;

interface Props {
  id: string;
  src: string;
  /** Length announced with the recording, used until the file itself says. */
  seconds: number;
  /** Shown above the controls. */
  head?: ComponentChildren;
  /** The passages the exercise asks to listen to. */
  passages?: Passage[];
  /** Sentences or parts of the recording, each playable alone. */
  segments?: Passage[];
  /** What a segment is called: « Phrase » or « Partie ». */
  segmentName?: string;
  /** Long recordings are not downloaded before the first play, and resume where they were left. */
  long?: boolean;
  /** Present while the exercise can still be given up because the recording is inaudible. */
  onSkip?: () => void;
  children?: ComponentChildren;
}

/**
 * Plays a recording: whole, one passage or one segment alone, in a loop or
 * not, slower or faster. Nothing of what is said is ever shown here.
 */
export function ListenPlayer({ id, src, seconds, head, passages = [], segments = [], segmentName = 'Phrase', long = false, onSkip, children }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(seconds);
  const [rate, setRate] = useState(1);
  const [repeat, setRepeat] = useState(false);
  /** The stretch being played alone, if any. */
  const [range, setRange] = useState<Passage | null>(null);
  const [starts, setStarts] = useState(0);
  const [asking, setAsking] = useState(false);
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

  const current = segments.findIndex((s) => time >= s.from && time < s.to);
  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [current]);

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
  const step = (by: number) => {
    const target = segments[(range && segments.includes(range) ? segments.indexOf(range) : Math.max(current, 0)) + by];
    if (target) playAlone(target);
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

  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / (total || 1)) * 100))}%`;
  const jump = total > 30 ? 5 : 2;
  const alone = range !== null;
  const isSegment = alone && segments.includes(range);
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
        <button type="button" class={`listen-play ${playing ? 'playing' : ''}`} aria-label={playing ? 'Pause' : 'Écouter'} onClick={toggle}>
          <Icon name={playing ? 'pause' : 'play'} size={28} />
        </button>
        <div class="listen-track-box">
          <div class="listen-track">
            {passages.map((p) => (
              <i key={`p${p.from}-${p.to}`} class="asked" style={{ left: pct(p.from), width: pct(p.to - p.from) }} />
            ))}
            {alone && <i class="alone" style={{ left: pct(range.from), width: pct(range.to - range.from) }} />}
            <i class="played" style={{ width: pct(time) }} />
            {segments.length <= 80 && segments.slice(1).map((s) => <i key={`s${s.from}`} class="tick" style={{ left: pct(s.from) }} />)}
            <i class="thumb" style={{ left: pct(time) }} />
            <input
              type="range"
              aria-label="Position dans l’enregistrement"
              aria-valuetext={`${clock(time)} sur ${clock(total)}`}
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

      <div class="listen-row">
        <button type="button" class="chip" aria-label={`Reculer de ${jump} secondes`} onClick={() => seek(time - jump)}>
          −{jump} s
        </button>
        <button type="button" class="chip" aria-label={`Avancer de ${jump} secondes`} onClick={() => seek(time + jump)}>
          +{jump} s
        </button>
        <button type="button" class="chip icon" aria-pressed={repeat} onClick={() => setRepeat(!repeat)}>
          <Icon name="repeat" size={18} />
          En boucle
        </button>
        <span class="listen-rates" role="group" aria-label="Vitesse">
          {RATES.map((r) => (
            <button key={r} type="button" class="chip" aria-pressed={rate === r} aria-label={`Vitesse ${rateLabel(r)}`} onClick={() => speed(r)}>
              {rateLabel(r)}
            </button>
          ))}
        </span>
      </div>

      {(passages.length > 0 || alone) && (
        <div class="listen-row" role="group" aria-label="Passages">
          <button type="button" class="chip" aria-pressed={!alone} onClick={whole}>
            Tout
          </button>
          {passages.map((p) => (
            <button key={`${p.from}-${p.to}`} type="button" class="chip asked" aria-pressed={range === p} onClick={() => playAlone(p)}>
              <Icon name="play" size={14} />
              {p.label}
            </button>
          ))}
          {isSegment && (
            <span class="chip on">
              {segmentName} {range.label} seule
            </span>
          )}
        </div>
      )}

      {segments.length > 0 && (
        <div class="listen-segments">
          <div class="listen-segments-head">
            <span class="small muted">
              {segmentName}s : touche pour écouter seule
            </span>
            <span>
              <button type="button" class="icon-btn small" aria-label={`${segmentName} précédente`} onClick={() => step(-1)}>
                <Icon name="prev" size={18} />
              </button>
              <button type="button" class="icon-btn small" aria-label={`${segmentName} suivante`} onClick={() => step(1)}>
                <Icon name="next" size={18} />
              </button>
            </span>
          </div>
          <div class="listen-strip" ref={strip}>
            {segments.map((s, i) => (
              <button
                key={s.from}
                type="button"
                class="seg"
                aria-label={`${segmentName} ${s.label}, à ${clock(s.from)}`}
                aria-pressed={range === s}
                aria-current={i === current ? 'true' : undefined}
                // Wider for a longer stretch, so the strip reads like the recording.
                style={{ minWidth: `${Math.round(Math.max(44, Math.min(120, (s.to - s.from) * 9)))}px` }}
                onClick={() => playAlone(s)}
              >
                <b>{s.label}</b>
                <span>{clock(s.from)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {failed && (
        <p class="error small" role="alert">
          L’enregistrement ne se charge pas. Vérifie ta connexion, puis réessaie.
        </p>
      )}
      {children}

      {onSkip &&
        (asking ? (
          <div class="listen-warning" role="alertdialog" aria-label="Passer cet exercice">
            <h4>À n’utiliser qu’en dernier recours</h4>
            <p>
              Un enregistrement difficile fait partie de l’entraînement : la vraie vie ne parle pas plus clairement. Avant de renoncer, réécoute, ralentis à 0,6×,
              isole un passage et mets-le en boucle.
            </p>
            <p>
              Ne passe cet exercice que si le son est <b>vraiment inaudible</b> : coupé, saturé ou couvert par du bruit. Il ne comptera pas dans ton score.
            </p>
            {!tried && <p class="small">Écoute d’abord au moins deux fois.</p>}
            <button type="button" class="btn" onClick={() => setAsking(false)}>
              Je réessaie
            </button>
            <button type="button" class="btn ghost danger" disabled={!tried} onClick={onSkip}>
              L’audio est inaudible, passer
            </button>
          </div>
        ) : (
          <button type="button" class="text-link small listen-skip" onClick={() => setAsking(true)}>
            Audio inaudible ?
          </button>
        ))}
    </div>
  );
}
