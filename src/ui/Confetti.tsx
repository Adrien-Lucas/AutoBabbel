import { useEffect, useMemo, useState } from 'preact/hooks';

const COLORS = ['#1d63d6', '#ffc93c', '#2a9d4b', '#e5484d', '#8b5cf6'];

/** A short fall of confetti over the screen, then nothing. Hidden for people who ask for less motion. */
export function Confetti({ pieces = 40 }: { pieces?: number }) {
  const [over, setOver] = useState(false);
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: Math.random() * 100,
        color: COLORS[i % COLORS.length],
        delay: Math.random() * 0.5,
        seconds: 1.6 + Math.random() * 1.4,
        dx: `${Math.round((Math.random() - 0.5) * 160)}px`,
        rot: `${Math.round(360 + Math.random() * 720)}deg`,
      })),
    [pieces],
  );
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), 3800);
    return () => clearTimeout(timer);
  }, []);
  if (over) return null;
  return (
    <div class="confetti" aria-hidden="true" data-testid="confetti">
      {items.map((p, i) => (
        <i
          key={i}
          style={{ left: `${p.left}%`, background: p.color, animationDuration: `${p.seconds}s`, animationDelay: `${p.delay}s`, '--dx': p.dx, '--rot': p.rot }}
        />
      ))}
    </div>
  );
}
