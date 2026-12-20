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
  if (doneToday) return current > 1 ? `Série prolongée. Prochain palier : ${nextMilestone(current)} jours.` : 'C’est parti : reviens demain pour continuer ta série.';
  if (breakToday) return current > 0 ? 'Jour de pause : ta série est à l’abri.' : 'Jour de pause.';
  if (current > 0) return 'Fais ta leçon aujourd’hui pour garder ta série.';
  return 'Fais une leçon pour lancer ta série.';
}

export function StreakCard({ streak, weeks }: { streak: StreakView; weeks: CalendarDay[][] }) {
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
      <div class="calendar" role="img" aria-label="Calendrier des dernières semaines">
        {HEAD.map((h, i) => (
          <span class="cal-head" key={i}>{h}</span>
        ))}
        {weeks.flat().map((d) => (
          <span class={`cal-day ${d.state}`} key={d.day} title={`${formatDay(d.day)}${STATE_LABEL[d.state] ? ` : ${STATE_LABEL[d.state]}` : ''}`}>
            {Number(d.day.slice(8))}
          </span>
        ))}
      </div>
    </section>
  );
}
