import { langs } from '../lang/langs';
import type { CalendarDay } from '../domain/streak';
import { StreakCard, type StreakView } from './Streak';
import { useState } from 'preact/hooks';
import { useBack } from '../logic/back';
import { Icon } from './Icon';
import { formatDay } from '../domain/day';
import type { Focus } from '../domain/focus';
import { SKILL_LABELS, SKILLS, type PlacementResult } from '../domain/placement';
import { LEVEL_NAMES, levelCounts, sortCards, type Card } from '../domain/review';
import { LevelDots } from './Review';
import './words.css';
import { buildNotebook, buildStats, focusOf, type NotebookEntry, type Stats } from '../domain/stats';
import type { LessonRecord, WeakPoint } from '../domain/types';

interface Props {
  /** The vocabulary deck, for the list of words. */
  cards?: readonly Card[];
  onKnown?: (card: Card) => void;
  onRemoveWord?: (card: Card) => void;
  /** Opens the placement test. Absent when it cannot be taken now. */
  onTest?: () => void;
  stats: Stats;
  notebook: NotebookEntry[];
  /** The latest placement test, for the level per skill. */
  latest?: PlacementResult;
  level: string;
  /** Absent in demo mode: practice sessions are written by the AI. */
  onPractise?: (focus: Focus) => void;
  onForget: (label: string) => void;
  /** The streak with its calendar of the last weeks. */
  streak?: StreakView;
  weeks?: CalendarDay[][];
}

const share = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);

function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Where the learner stands: figures, results over time, and the recurring mistakes to work on. */
export function ProgressScreen({ stats, notebook, latest, level, onPractise, onForget, streak, weeks, onTest , cards, onKnown, onRemoveWord }: Props) {
  const [open, setOpen] = useState<string | undefined>();
  const [asking, setAsking] = useState(false);
  const [words, setWords] = useState(false);
  useBack(words, () => setWords(false));
  if (words && cards) return <Words cards={cards} onKnown={onKnown} onRemove={onRemoveWord} onClose={() => setWords(false)} />;
  useBack(asking, () => setAsking(false));
  const tone = (percent: number) => (percent >= 80 ? 'good' : percent >= 50 ? 'mid' : 'low');

  return (
    <div class="screen">
      <h1 class="screen-title">Progrès</h1>
      {streak && weeks && <StreakCard streak={streak} weeks={weeks} today={weeks[weeks.length - 1]?.find((d) => d.state === 'today')?.day} />}

      {stats.lessons === 0 ? (
        <p class="muted">Termine une première leçon pour voir tes progrès ici.</p>
      ) : (
        <>
          <div class="tiles">
            <div class="tile level-tile">
              <b>{level}</b>
              <span>niveau</span>
              {onTest && (
                <button type="button" class="level-up" aria-label="Passer le test de niveau" onClick={() => setAsking(true)}>
                  <Icon name="arrow" size={20} />
                </button>
              )}
            </div>
            <div class="tile">
              <b>{stats.lessons}</b>
              <span>{stats.lessons > 1 ? 'leçons' : 'leçon'}</span>
            </div>
            <div class="tile">
              <b>{duration(stats.minutes)}</b>
              <span>de pratique, environ</span>
            </div>
            <div class="tile">
              <b>{share(stats.correct, stats.total)} %</b>
              <span>de bonnes réponses</span>
            </div>
          </div>

          <section class="card">
            <h2>Tes dernières leçons</h2>
            <div class="chart" role="img" aria-label={`Part de bonnes réponses de tes ${stats.scores.length} dernières leçons`}>
              {stats.scores.map((s) => (
                <i key={s.id} class={tone(s.percent)} style={{ height: `${Math.max(4, s.percent)}%` }} title={`${s.title} : ${s.percent} %`} />
              ))}
            </div>
            <p class="small muted chart-legend">
              <span>{formatDay(stats.scores[0]!.day)}</span>
              <span>{stats.scores.length > 1 ? formatDay(stats.scores[stats.scores.length - 1]!.day) : ''}</span>
            </p>
          </section>

          {stats.byType.length > 0 && (
            <section class="card">
              <h2>Par type d’exercice</h2>
              <ul class="rows">
                {stats.byType.map((t) => {
                  const percent = share(t.correct, t.total);
                  return (
                    <li key={t.type}>
                      <span class="row-label">{t.label}</span>
                      <span class="meter" aria-hidden="true">
                        <i class={tone(percent)} style={{ width: `${percent}%` }} />
                      </span>
                      <b>
                        {percent} % <small class="muted">({t.total})</small>
                      </b>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section class="card" aria-label="Vocabulaire">
            <h2>Vocabulaire</h2>
            <p>
              <b>{stats.words.total}</b> {stats.words.total > 1 ? 'mots' : 'mot'} en révision, dont <b>{stats.words.known}</b> bien {stats.words.known > 1 ? 'connus' : 'connu'}.
            </p>
            {cards && cards.length > 0 && (
              <>
                <LevelBar cards={cards} />
                <button type="button" class="btn ghost" onClick={() => setWords(true)}>
                  Voir mes mots
                </button>
              </>
            )}
          </section>
        </>
      )}

      {latest && (
        <section class="card">
          <h2>Niveau par compétence</h2>
          <ul class="rows plain">
            {SKILLS.map((skill) => (
              <li key={skill}>
                <span class="row-label">{SKILL_LABELS[skill]}</span>
                <b>{latest.skills[skill]}</b>
              </li>
            ))}
          </ul>
          <p class="small muted">
            D’après ton test du {formatDay(latest.date.slice(0, 10))}.
            {stats.levels.length > 1 && ` Tests passés : ${stats.levels.map((l) => l.level).join(' → ')}.`}
          </p>
        </section>
      )}

      <h2 class="section-title">Cahier d’erreurs</h2>
      {notebook.length === 0 ? (
        <p class="muted">Les erreurs qui reviennent dans tes leçons seront regroupées ici, règle par règle.</p>
      ) : (
        <>
          <p class="small muted">Les points que tes bilans relèvent le plus souvent. {onPractise ? 'Une séance d’entraînement est une courte leçon consacrée à une seule règle.' : 'Avec une clé API, tu peux lancer une séance d’entraînement sur une règle.'}</p>
          <ul class="notebook">
            {notebook.map((entry) => (
              <li key={entry.label} class="card">
                <button type="button" class="notebook-head" aria-expanded={open === entry.label} onClick={() => setOpen(open === entry.label ? undefined : entry.label)}>
                  <span>{entry.label}</span>
                  <b class="count">{entry.count} fois</b>
                </button>
                {open === entry.label && (
                  <div class="notebook-body">
                    <p class="small muted">Vu pour la dernière fois le {formatDay(entry.lastSeen)}.</p>
                    {entry.examples.map((e, i) => (
                      <p key={i} class="nb-mistake">
                        <s lang={langs().target}>{e.given}</s> → <b lang={langs().target}>{e.expected}</b>
                      </p>
                    ))}
                    <div class="notebook-actions">
                      {onPractise && (
                        <button type="button" class="btn" onClick={() => onPractise(focusOf(entry))}>
                          S’entraîner
                        </button>
                      )}
                      <button type="button" class="btn ghost" onClick={() => onForget(entry.label)}>
                        C’est acquis
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {asking && onTest && (
        <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && setAsking(false)}>
          <div class="sheet" role="dialog" aria-label="Test de niveau">
            <p class="sheet-word">Refaire le test de niveau ?</p>
            <p class="small">
              Une dizaine de minutes pour situer ton suédois de A1 à C2. Ton niveau actuel ({level}) sera remplacé par le résultat, et les prochaines leçons s’y adapteront.
            </p>
            <button
              type="button"
              class="btn"
              onClick={() => {
                setAsking(false);
                onTest();
              }}
            >
              Passer le test
            </button>
            <button type="button" class="btn ghost" onClick={() => setAsking(false)}>
              Plus tard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** How the deck is spread over the levels of knowledge. */
function LevelBar({ cards }: { cards: readonly Card[] }) {
  const counts = levelCounts(cards);
  return (
    <>
      <div class="stack levels" aria-hidden="true">
        {counts.map((n, level) => (
          <i key={level} data-level={level} style={{ flexGrow: n }} />
        ))}
      </div>
      <ul class="level-legend" data-testid="level-legend">
        {counts.map((n, level) => (
          <li key={level} data-level={level}>
            <i /> {LEVEL_NAMES[level]} <b>{n}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every word of the deck, by level of knowledge and date of last review. */
function Words({ cards, onKnown, onRemove, onClose }: { cards: readonly Card[]; onKnown?: (card: Card) => void; onRemove?: (card: Card) => void; onClose: () => void }) {
  const [level, setLevel] = useState<number | undefined>();
  const [open, setOpen] = useState<string | undefined>();
  const counts = levelCounts(cards);
  const shown = sortCards(cards).filter((c) => level === undefined || c.level === level);
  return (
    <div class="screen">
      <button type="button" class="back-link" onClick={onClose}>
        ‹ Progrès
      </button>
      <h1 class="screen-title">Mes mots</h1>
      <LevelBar cards={cards} />
      <div class="chips" role="group" aria-label="Filtrer par niveau">
        <button type="button" class="chip" aria-pressed={level === undefined} onClick={() => setLevel(undefined)}>
          Tous · {cards.length}
        </button>
        {counts.map((n, l) => (
          <button key={l} type="button" class="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>
            {LEVEL_NAMES[l]} · {n}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p class="muted">Aucun mot à ce niveau.</p>
      ) : (
        <ul class="words" data-testid="words">
          {shown.map((c) => (
            <li key={c.target} class="word-row">
              <button type="button" class="word-head" aria-expanded={open === c.target} onClick={() => setOpen(open === c.target ? undefined : c.target)}>
                <span>
                  <b lang={langs().target}>{c.target}</b>
                  <span class="muted">{c.native}</span>
                </span>
                <span class="word-state">
                  <LevelDots level={c.level} />
                  <span class="muted small">{c.last ? `revu le ${formatDay(c.last)}` : 'jamais révisé'}</span>
                </span>
              </button>
              {open === c.target && (
                <div class="word-actions">
                  {onKnown && c.level < 4 && (
                    <button type="button" class="btn small ghost" onClick={() => onKnown(c)}>
                      Je le connais déjà
                    </button>
                  )}
                  {onRemove && (
                    <button type="button" class="btn small ghost" onClick={() => onRemove(c)}>
                      Retirer de mes mots
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PageProps extends Pick<Props, 'level' | 'onPractise' | 'onForget' | 'onTest' | 'onKnown' | 'onRemoveWord' | 'streak' | 'weeks'> {
  lessons: readonly LessonRecord[];
  cards: readonly Card[];
  tests: readonly PlacementResult[];
  weakPoints: readonly WeakPoint[];
}

/** The screen computed from the stored data. Loaded on demand, with its calculations. */
export function ProgressPage({ lessons, cards, tests, weakPoints, ...rest }: PageProps) {
  return <ProgressScreen cards={cards} stats={buildStats(lessons, cards, tests)} notebook={buildNotebook(weakPoints, lessons)} latest={tests[tests.length - 1]} {...rest} />;
}
