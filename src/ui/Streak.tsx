import { formatDay } from '../domain/day';
import { nextMilestone, type CalendarDay } from '../domain/streak';
import { Icon } from './Icon';

export interface StreakView {
  current: number;
  best: number;
  doneToday: boolean;
  breakToday: boolean;
}

const HEAD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const STATE_LABEL: Record<CalendarDay['state'], string> = {
  done: 'leçon faite',
  break: 'pause',
  missed: 'manqué',
  today: 'aujourd’hui, à faire',
  future: 'à venir',
  none: '',
};

function message({ current, doneToday, breakToday }: StreakView): string {
  if (doneToday && breakToday) return 'Leçon bonus un jour de pause : bravo !';
  if (doneToday) return current > 1 ? 'Série prolongée, à demain !' : 'C’est parti : reviens demain, les récompenses commencent au 2ᵉ jour.';
  if (breakToday) return current > 0 ? 'Jour de pause : ta série est à l’abri.' : 'Jour de pause.';
  if (current > 0) return 'Fais ta leçon aujourd’hui pour garder ta série.';
  return 'Fais une leçon pour lancer ta série.';
}

/**
 * The day the next milestone falls on, if the learner misses no day: counted on
 * the days shown, days off skipped. Undefined when it is beyond them.
 */
export function goalDay(streak: StreakView, weeks: CalendarDay[][], today: string): string | undefined {
  let left = nextMilestone(streak.current) - streak.current;
  for (const d of weeks.flat()) {
    if (d.day < today || (d.day === today && streak.doneToday) || d.state === 'break') continue;
    if (--left === 0) return d.day;
  }
  return undefined;
}

export function StreakCard({ streak, weeks, today }: { streak: StreakView; weeks: CalendarDay[][]; today?: string }) {
  const goal = nextMilestone(streak.current);
  const left = goal - streak.current;
  const on = today ? goalDay(streak, weeks, today) : undefined;
  return (
    <section class="card streak" aria-label="Série">
      <div class="streak-head">
        <span class={`flame ${streak.current > 0 ? 'lit' : ''}`}>
          <Icon name="flame" size={30} />
        </span>
        <div class="grow">
          <b data-testid="streak-count">
            {streak.current} jour{streak.current > 1 ? 's' : ''}
          </b>
          <span class="muted small">{message(streak)}</span>
        </div>
        {streak.best > 0 && (
          <span class="pill" title="Record">
            Record {streak.best}
          </span>
        )}
      </div>
      <div class="streak-goal" data-testid="streak-goal">
        <div>
          <span>
            Palier <b>{goal} jours</b> : un dossier à lire
          </span>
          <span>
            encore {left} jour{left > 1 ? 's' : ''}
          </span>
        </div>
        <div class="bar" role="progressbar" aria-label="Vers le prochain palier" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={streak.current}>
          <i style={{ width: `${Math.round((streak.current / goal) * 100)}%` }} />
        </div>
      </div>
      <div class="calendar" role="img" aria-label="Calendrier des dernières semaines">
        {HEAD.map((h, i) => (
          <span class="cal-head" key={i}>{h}</span>
        ))}
        {weeks.flat().map((d) => (
          <span
            class={`cal-day ${d.state} ${d.day === on ? 'goal' : ''}`}
            key={d.day}
            title={`${formatDay(d.day)}${d.day === on ? ` : palier ${goal} jours` : STATE_LABEL[d.state] ? ` : ${STATE_LABEL[d.state]}` : ''}`}
          >
            {Number(d.day.slice(8))}
          </span>
        ))}
      </div>
    </section>
  );
}
