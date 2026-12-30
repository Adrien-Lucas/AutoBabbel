import type { ComponentChildren } from 'preact';
import type { Checkpoint } from '../domain/checkpoint';
import type { Memory } from '../domain/memory';
import { loadSkills, type SkillBook, type SkillStatus } from '../domain/skills';
import type { Skill } from '../lang/skills/types';
import { Target } from './exercises/Target';
import { learned, t } from '../i18n';
import { langs } from '../lang/langs';
import type { CalendarDay } from '../domain/streak';
import { StreakCard, type StreakView } from './Streak';
import { useEffect, useState } from 'preact/hooks';
import { useBack } from '../logic/back';
import { Icon } from './Icon';
import { formatDay } from '../domain/day';
import type { Focus } from '../domain/focus';
import { skillLabels, SKILLS, type PlacementResult } from '../domain/placement';
import { levelName, levelCounts, sortCards, type Card } from '../domain/review';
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
  /** Shown under the error notebook. */
  children?: ComponentChildren;
}

/** A text with its `\u0001…\u0002` stretches in bold: the numbers of a translated sentence. */
const BOLD = (value: string | number) => `\u0001${value}\u0002`;
function Rich({ text }: { text: string }) {
  return <>{text.split(/[\u0001\u0002]/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
}

const share = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);

function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Where the learner stands: figures, results over time, and the recurring mistakes to work on. */
export function ProgressScreen({ stats, notebook, latest, level, onPractise, onForget, streak, weeks, onTest , cards, onKnown, onRemoveWord, children }: Props) {
  const [open, setOpen] = useState<string | undefined>();
  const [asking, setAsking] = useState(false);
  const [words, setWords] = useState(false);
  useBack(words, () => setWords(false));
  if (words && cards) return <Words cards={cards} onKnown={onKnown} onRemove={onRemoveWord} onClose={() => setWords(false)} />;
  useBack(asking, () => setAsking(false));
  const labels = skillLabels();
  const total = BOLD(stats.words.total);
  const known = BOLD(stats.words.known);
  const tone = (percent: number) => (percent >= 80 ? 'good' : percent >= 50 ? 'mid' : 'low');

  return (
    <div class="screen">
      <h1 class="screen-title">{t('Progrès')}</h1>
      {streak && weeks && <StreakCard streak={streak} weeks={weeks} today={weeks[weeks.length - 1]?.find((d) => d.state === 'today')?.day} />}

      {stats.lessons === 0 ? (
        <p class="muted">{t('Termine une première leçon pour voir tes progrès ici.')}</p>
      ) : (
        <>
          <div class="tiles">
            <div class="tile level-tile">
              <b>{level}</b>
              <span>{t('niveau')}</span>
              {onTest && (
                <button type="button" class="level-up" aria-label={t('Passer le test de niveau')} onClick={() => setAsking(true)}>
                  <Icon name="arrow" size={20} />
                </button>
              )}
            </div>
            <div class="tile">
              <b>{stats.lessons}</b>
              <span>{stats.lessons > 1 ? t('leçons') : t('leçon')}</span>
            </div>
            <div class="tile">
              <b>{duration(stats.minutes)}</b>
              <span>{t('de pratique, environ')}</span>
            </div>
            <div class="tile">
              <b>{t('{n} %', { n: share(stats.correct, stats.total) })}</b>
              <span>{t('de bonnes réponses')}</span>
            </div>
          </div>

          <section class="card">
            <h2>{t('Tes dernières leçons')}</h2>
            <div class="chart" role="img" aria-label={t('Part de bonnes réponses de tes {n} dernières leçons', { n: stats.scores.length })}>
              {stats.scores.map((s) => (
                <i key={s.id} class={tone(s.percent)} style={{ height: `${Math.max(4, s.percent)}%` }} title={t('{titre} : {n} %', { titre: s.title, n: s.percent })} />
              ))}
            </div>
            <p class="small muted chart-legend">
              <span>{formatDay(stats.scores[0]!.day)}</span>
              <span>{stats.scores.length > 1 ? formatDay(stats.scores[stats.scores.length - 1]!.day) : ''}</span>
            </p>
          </section>

          {stats.byType.length > 0 && (
            <section class="card">
              <h2>{t('Par type d’exercice')}</h2>
              <ul class="rows">
                {stats.byType.map((type) => {
                  const percent = share(type.correct, type.total);
                  return (
                    <li key={type.type}>
                      <span class="row-label">{type.label}</span>
                      <span class="meter" aria-hidden="true">
                        <i class={tone(percent)} style={{ width: `${percent}%` }} />
                      </span>
                      <b>
                        {t('{n} %', { n: percent })} <small class="muted">({type.total})</small>
                      </b>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section class="card" aria-label={t('Vocabulaire')}>
            <h2>{t('Vocabulaire')}</h2>
            <p>
              <Rich
                text={
                  stats.words.total > 1
                    ? stats.words.known > 1
                      ? t('{total} mots en révision, dont {connus} bien connus.', { total, connus: known })
                      : t('{total} mots en révision, dont {connus} bien connu.', { total, connus: known })
                    : stats.words.known > 1
                      ? t('{total} mot en révision, dont {connus} bien connus.', { total, connus: known })
                      : t('{total} mot en révision, dont {connus} bien connu.', { total, connus: known })
                }
              />
            </p>
            {cards && cards.length > 0 && (
              <>
                <LevelBar cards={cards} />
                <button type="button" class="btn ghost" onClick={() => setWords(true)}>
                  {t('Voir mes mots')}
                </button>
              </>
            )}
          </section>
        </>
      )}

      {latest && (
        <section class="card">
          <h2>{t('Niveau par compétence')}</h2>
          <ul class="rows plain">
            {SKILLS.map((skill) => (
              <li key={skill}>
                <span class="row-label">{labels[skill]}</span>
                <b>{latest.skills[skill]}</b>
              </li>
            ))}
          </ul>
          <p class="small muted">
            {t('D’après ton test du {date}.', { date: formatDay(latest.date.slice(0, 10)) })}
            {stats.levels.length > 1 && ` ${t('Tests passés : {niveaux}.', { niveaux: stats.levels.map((l) => l.level).join(' → ') })}`}
          </p>
        </section>
      )}

      <h2 class="section-title">{t('Cahier d’erreurs')}</h2>
      {notebook.length === 0 ? (
        <p class="muted">{t('Les erreurs qui reviennent dans tes leçons seront regroupées ici, règle par règle.')}</p>
      ) : (
        <>
          <p class="small muted">{t('Les points que tes bilans relèvent le plus souvent.')} {onPractise ? t('Une séance d’entraînement est une courte leçon consacrée à une seule règle.') : t('Avec une clé API, tu peux lancer une séance d’entraînement sur une règle.')}</p>
          <ul class="notebook">
            {notebook.map((entry) => (
              <li key={entry.label} class="card">
                <button type="button" class="notebook-head" aria-expanded={open === entry.label} onClick={() => setOpen(open === entry.label ? undefined : entry.label)}>
                  <span>
                    {entry.label}
                    {entry.status && <small class={`skill-status ${entry.status}`}>{statusName(entry.status)}</small>}
                  </span>
                  <b class="count">{t('{n} fois', { n: entry.count })}</b>
                </button>
                {open === entry.label && (
                  <div class="notebook-body">
                    <p class="small muted">{t('Vu pour la dernière fois le {date}.', { date: formatDay(entry.lastSeen) })}</p>
                    {entry.examples.map((e, i) => (
                      <p key={i} class="nb-mistake">
                        <s lang={langs().target}>{e.given}</s> → <b lang={langs().target}>{e.expected}</b>
                      </p>
                    ))}
                    <div class="notebook-actions">
                      {onPractise && (
                        <button type="button" class="btn" onClick={() => onPractise(focusOf(entry))}>
                          {t('S’entraîner')}
                        </button>
                      )}
                      <button type="button" class="btn ghost" onClick={() => onForget(entry.label)}>
                        {t('C’est acquis')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {children}
      {asking && onTest && (
        <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && setAsking(false)}>
          <div class="sheet" role="dialog" aria-label={t('Test de niveau')}>
            <p class="sheet-word">{t('Refaire le test de niveau ?')}</p>
            <p class="small">
              {t('Une dizaine de minutes pour situer ton {langue} de A1 à C2. Ton niveau actuel ({niveau}) sera remplacé par le résultat, et les prochaines leçons s’y adapteront.', { langue: learned(), niveau: level })}
            </p>
            <button
              type="button"
              class="btn"
              onClick={() => {
                setAsking(false);
                onTest();
              }}
            >
              {t('Passer le test')}
            </button>
            <button type="button" class="btn ghost" onClick={() => setAsking(false)}>
              {t('Plus tard')}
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
            <i /> {levelName(level)} <b>{n}</b>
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
        ‹ {t('Progrès')}
      </button>
      <h1 class="screen-title">{t('Mes mots')}</h1>
      <LevelBar cards={cards} />
      <div class="chips" role="group" aria-label={t('Filtrer par niveau')}>
        <button type="button" class="chip" aria-pressed={level === undefined} onClick={() => setLevel(undefined)}>
          {t('Tous · {n}', { n: cards.length })}
        </button>
        {counts.map((n, l) => (
          <button key={l} type="button" class="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>
            {levelName(l)} · {n}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p class="muted">{t('Aucun mot à ce niveau.')}</p>
      ) : (
        <ul class="words" data-testid="words">
          {shown.map((c) => (
            <li key={c.target} class="word-row">
              <button type="button" class="word-head" aria-expanded={open === c.target} onClick={() => setOpen(open === c.target ? undefined : c.target)}>
                <span>
                  <b lang={langs().target}><Target text={c.target} /></b>
                  <span class="muted">{c.native}</span>
                </span>
                <span class="word-state">
                  <LevelDots level={c.level} />
                  <span class="muted small">{c.last ? t('revu le {date}', { date: formatDay(c.last) }) : t('jamais révisé')}</span>
                </span>
              </button>
              {open === c.target && (
                <div class="word-actions">
                  {onKnown && c.level < 4 && (
                    <button type="button" class="btn small ghost" onClick={() => onKnown(c)}>
                      {t('Je le connais déjà')}
                    </button>
                  )}
                  {onRemove && (
                    <button type="button" class="btn small ghost" onClick={() => onRemove(c)}>
                      {t('Retirer de mes mots')}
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
  skillBook?: SkillBook;
  checkpoints?: readonly Checkpoint[];
  memory?: Memory;
  /** Removes one line of what the tutor remembers. */
  onForgetMemory?: (part: keyof Memory, index: number) => void;
}

/** How far the learner is with a rule, in the app's language. */
function statusName(status: SkillStatus): string {
  switch (status) {
    case 'fragile':
      return t('fragile');
    case 'recognised':
      return t('reconnue');
    case 'guided':
      return t('employée avec aide');
    case 'free':
      return t('employée librement');
    case 'acquired':
      return t('acquise');
  }
}

const MARKS = ['comprehension', 'accuracy', 'writing'] as const;
const markName = (mark: (typeof MARKS)[number]): string => (mark === 'comprehension' ? t('Compréhension') : mark === 'accuracy' ? t('Règles') : t('Expression'));

/** The marks of the checkpoint lessons, as one line per skill. */
function Checkpoints({ list }: { list: readonly Checkpoint[] }) {
  const shown = list.slice(-8);
  const x = (i: number) => (shown.length === 1 ? 150 : 10 + (i * 280) / (shown.length - 1));
  const y = (value: number) => 90 - value * 0.8;
  return (
    <section class="card" aria-label={t('Bilans')}>
      <h2>{t('Bilans')}</h2>
      <p class="small muted">{t('Toutes les 7 leçons, une leçon bilan au même format mesure où tu en es. Notes sur 100.')}</p>
      <svg class="marks" viewBox="0 0 300 100" role="img" aria-label={t('Évolution des notes des bilans')}>
        <line x1="10" y1="90" x2="290" y2="90" class="axis" />
        <line x1="10" y1="10" x2="290" y2="10" class="axis" />
        {MARKS.map((mark) => {
          const points = shown.flatMap((c, i) => (c[mark] === undefined ? [] : [[x(i), y(c[mark]!)] as const]));
          return (
            <g key={mark} class={`mark-${mark}`}>
              <polyline points={points.map((p) => p.join(',')).join(' ')} />
              {points.map(([px, py]) => (
                <circle key={px} cx={px} cy={py} r="3.5" />
              ))}
            </g>
          );
        })}
      </svg>
      <ul class="mark-legend">
        {MARKS.map((mark) => {
          const last = [...shown].reverse().find((c) => c[mark] !== undefined)?.[mark];
          return (
            <li key={mark} class={`mark-${mark}`} data-testid={`mark-${mark}`}>
              <i /> {markName(mark)} <b>{last ?? '–'}</b>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the tutor keeps about the learner from one lesson to the next, each line removable. */
function MemoryCard({ memory, onForget }: { memory: Memory; onForget?: (part: keyof Memory, index: number) => void }) {
  const parts: [keyof Memory, string][] = [
    ['learner', t('Sur toi')],
    ['teaching', t('Sur ta façon d’apprendre')],
    ['threads', t('À reprendre')],
  ];
  return (
    <section class="card" aria-label={t('Ce que ton professeur retient')}>
      <h2>{t('Ce que ton professeur retient')}</h2>
      <p class="small muted">{t('Le professeur relit ces notes avant chaque leçon et les met à jour après. Retire ce qui est faux ou ne te regarde plus.')}</p>
      {parts.map(([part, title]) =>
        memory[part].length === 0 ? null : (
          <div key={part}>
            <h3 class="memory-title">{title}</h3>
            <ul class="memory">
              {memory[part].map((line, i) => (
                <li key={line}>
                  <span>{line}</span>
                  {onForget && (
                    <button type="button" class="icon-btn" aria-label={t('Retirer : {note}', { note: line })} onClick={() => onForget(part, i)}>
                      <Icon name="cross" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ),
      )}
    </section>
  );
}

/** The screen computed from the stored data. Loaded on demand, with its calculations. */
export function ProgressPage({ lessons, cards, tests, weakPoints, skillBook, checkpoints = [], memory, onForgetMemory, ...rest }: PageProps) {
  const [list, setList] = useState<readonly Skill[]>([]);
  useEffect(() => {
    void loadSkills(langs().target).then(setList).catch(() => undefined);
  }, []);
  const rules = skillBook ? { book: skillBook, list, appLang: langs().native } : undefined;
  const remembered = memory && memory.learner.length + memory.teaching.length + memory.threads.length > 0;
  return (
    <ProgressScreen cards={cards} stats={buildStats(lessons, cards, tests)} notebook={buildNotebook(weakPoints, lessons, rules)} latest={tests[tests.length - 1]} {...rest}>
      {checkpoints.length > 0 && <Checkpoints list={checkpoints} />}
      {remembered && <MemoryCard memory={memory} onForget={onForgetMemory} />}
    </ProgressScreen>
  );
}
