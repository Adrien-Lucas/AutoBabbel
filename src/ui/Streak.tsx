import { formatDay } from '../domain/day';
import { t } from '../i18n';
import { nextMilestone, type CalendarDay } from '../domain/streak';
import { Icon } from './Icon';

export interface StreakView {
  current: number;
  best: number;
  doneToday: boolean;
  breakToday: boolean;
}

/** The initials of the weekdays, Monday first. */
const head = (): string[] => t('L M M J V S D').split(' ');
const stateLabels = (): Record<CalendarDay['state'], string> => ({
  done: t('leçon faite'),
  break: t('pause'),
  missed: t('manqué'),
  today: t('aujourd’hui, à faire'),
  future: t('à venir'),
  none: '',
});

/** A count of days, as in « 3 jours ». */
const days = (n: number): string => (n > 1 ? t('{n} jours', { n }) : n === 1 ? t('{n} jour', { n }) : t('0 jour'));

function message({ current, doneToday, breakToday }: StreakView): string {
  if (doneToday && breakToday) return t('Leçon bonus un jour de pause : bravo !');
  if (doneToday) return current > 1 ? t('Série prolongée, à demain !') : t('C’est parti : reviens demain, les récompenses commencent au 2ᵉ jour.');
  if (breakToday) return current > 0 ? t('Jour de pause : ta série est à l’abri.') : t('Jour de pause.');
  if (current > 0) return t('Fais ta leçon aujourd’hui pour garder ta série.');
  return t('Fais une leçon pour lancer ta série.');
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
  const labels = stateLabels();
  // The sentence is cut where the number of days goes, which is shown in bold.
  const [beforeGoal, afterGoal] = t('Palier {jours} : un dossier à lire', { jours: '\u0000' }).split('\u0000');
  return (
    <section class="card streak" aria-label={t('Série')}>
      <div class="streak-head">
        <span class={`flame ${streak.current > 0 ? 'lit' : ''}`}>
          <Icon name="flame" size={30} />
        </span>
        <div class="grow">
          <b data-testid="streak-count">
            {days(streak.current)}
          </b>
          <span class="muted small">{message(streak)}</span>
        </div>
        {streak.best > 0 && (
          <span class="pill" title={t('Record')}>
            {t('Record {n}', { n: streak.best })}
          </span>
        )}
      </div>
      <div class="streak-goal" data-testid="streak-goal">
        <div>
          <span>
            {beforeGoal}
            <b>{t('{n} jours', { n: goal })}</b>
            {afterGoal}
          </span>
          <span>
            {left > 1 ? t('encore {n} jours', { n: left }) : t('encore {n} jour', { n: left })}
          </span>
        </div>
        <div class="bar" role="progressbar" aria-label={t('Vers le prochain palier')} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={streak.current}>
          <i style={{ width: `${Math.round((streak.current / goal) * 100)}%` }} />
        </div>
      </div>
      <div class="calendar" role="img" aria-label={t('Calendrier des dernières semaines')}>
        {head().map((h, i) => (
          <span class="cal-head" key={i}>{h}</span>
        ))}
        {weeks.flat().map((d) => (
          <span
            class={`cal-day ${d.state} ${d.day === on ? 'goal' : ''}`}
            key={d.day}
            title={
              d.day === on
                ? t('{jour} : palier {n} jours', { jour: formatDay(d.day), n: goal })
                : labels[d.state]
                  ? t('{jour} : {etat}', { jour: formatDay(d.day), etat: labels[d.state] })
                  : formatDay(d.day)
            }
          >
            {Number(d.day.slice(8))}
          </span>
        ))}
      </div>
    </section>
  );
}
