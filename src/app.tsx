import { applyTheme, launcherLogo } from './lang/theme';
import { pictures } from './ui/Picture';
import { loadTexts, t } from './i18n';
import type { Lang } from './lang/langs';
import type { LanguageOverview } from './storage/repo';
import { APP_VERSION, SITE_URL, autostartDone, missing, type NativeBridge } from './logic/platform';
import { withGenerationLock } from './logic/lock';
import type { Update } from './logic/update';
import { loadPlayers } from './ui/exercises/ExerciseView';
import type { Focus } from './domain/focus';
import { loadLessonChars, saveLessonChars } from './domain/genprogress';
import { fetchBackup, fetchPrepared, lastRemoteBackup, sendBackup, sendDossier, syncStatus } from './logic/sync';
import { revealWord } from './logic/words';
import { buildSession, findCard, markKnown, rate, removeCard, replaceCard, type Card } from './domain/review';
import { playSound } from './ui/sounds';
import { readAiErrors } from './ai/provider';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { dayKey } from './domain/day';
import {
  DEFAULT_SETTINGS,
  EMPTY_SUMMARY,
  type LearnerSummary,
  type LessonRecord,
  lessonId,
  type Settings,
} from './domain/types';
import { completeLesson, converseLine, dropLesson, generateToday, gradeOpenAnswer, hasDemo, type Deps, type GenerationPhase } from './logic/session';
import { HistoryScreen } from './ui/History';
import { Home } from './ui/Home';
import { Icon, type IconName } from './ui/Icon';
import { Player } from './ui/Player';
import { continueTest, gradeTestAnswer, startTest } from './logic/placement';
import {
  EMPTY_PROFILE,
  stageCount,
  TEST_STAGES,
  testProgress,
  type PlacementResult,
  type PlacementTest,
  type Profile,
} from './domain/placement';
import type { PreparedControls, ReminderControls } from './ui/Settings';

/** The settings screen is not needed to start: it is fetched just after, or when first opened. */
const loadProgressPage = () => import('./ui/Progress').then((m) => m.ProgressPage);
const loadRecapScreen = () => import('./ui/Recap').then((m) => m.RecapScreen);
const loadReview = () => import('./ui/Review').then((m) => m.Review);
const loadRewardsScreen = () => import('./ui/Reward').then((m) => m.RewardsScreen);
const loadSettingsScreen = () => import('./ui/Settings').then((m) => m.SettingsScreen);
type SettingsScreenType = Awaited<ReturnType<typeof loadSettingsScreen>>;
import { disableReminder, enableReminder, reminderAlive, reminderConfig, ReminderError, remindersSupported, testNotification } from './logic/reminders';
import type { Backup } from './storage/backup';
import { suggestRetest } from './domain/retest';
import { learn, loadTimes, saveTimes } from './domain/genprogress';
import type { Reward } from './domain/reward';
import { calendar, currentStreak, isBreak } from './domain/streak';
import { useBack } from './logic/back';
import { REWARD_FROM_STREAK } from './domain/reward';
import { claimReward, completedDays, prepareReward, streakState } from './logic/rewards';

type Screen =
  | { name: 'home' | 'lesson' | 'finishing' | 'history' | 'progress' | 'rewards' | 'settings' | 'test' | 'test-loading' | 'review' }
  | { name: 'test-result'; result: PlacementResult }
  /** `intro`: the streak celebration still covers the recap. `gift`: today's reward is still to open. */
  | { name: 'recap'; record: LessonRecord; from: 'lesson' | 'home' | 'history'; streak?: number; intro?: boolean; gift?: boolean; verdict?: boolean }
  | { name: 'unbox'; streak: number };

/** The bottom navigation. A function: its labels are in the app's language, known only once the app has started. */
const tabs = (): { name: 'home' | 'history' | 'progress' | 'rewards' | 'settings'; label: string; icon: IconName }[] => [
  { name: 'home', label: t('Leçon'), icon: 'home' },
  { name: 'history', label: t('Historique'), icon: 'list' },
  { name: 'progress', label: t('Progrès'), icon: 'chart' },
  { name: 'rewards', label: t('Collection'), icon: 'gift' },
  { name: 'settings', label: t('Réglages'), icon: 'gear' },
];

function message(error: unknown): string {
  if (error instanceof Error && error.name === 'AiError') return error.message;
  if (error instanceof Error && error.name === 'TestFormatError') {
    return t('L’IA a renvoyé un test inutilisable. Réessaie.');
  }
  if (error instanceof Error && error.name === 'LessonFormatError') {
    return t('L’IA a renvoyé une leçon inutilisable. Réessaie.');
  }
  return t('La génération a échoué. Réessaie.');
}

export function App({ deps }: { deps: Deps }) {
  const [ready, setReady] = useState(false);
  const [day, setDay] = useState(() => dayKey(deps.now()));
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [summary, setSummary] = useState<LearnerSummary>(EMPTY_SUMMARY);
  const [record, setRecord] = useState<LessonRecord | undefined>();
  const [lessons, setLessons] = useState<LessonRecord[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [generating, setGenerating] = useState(false);
  const [phase, setPhase] = useState<GenerationPhase | undefined>();
  const [written, setWritten] = useState(0);
  const [error, setError] = useState<string | undefined>();
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [test, setTest] = useState<PlacementTest | undefined>();
  const [testError, setTestError] = useState<string | undefined>();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [overview, setOverview] = useState<LanguageOverview[]>([]);
  const [picking, setPicking] = useState(false);
  /** First launch: the questions that set the app up. */
  const [welcome, setWelcome] = useState(false);
  const [Onboarding, setOnboarding] = useState<typeof import('./ui/Onboarding').Onboarding | null>(null);
  const [LanguagePicker, setLanguagePicker] = useState<typeof import('./ui/LanguageSheet').LanguagePicker | null>(null);
  const openPicker = () => {
    setPicking(true);
    void import('./ui/LanguageSheet').then((m) => setLanguagePicker(() => m.LanguagePicker));
  };
  // Seen once in a while: loaded when a test ends.
  const [TestResultScreen, setTestResultScreen] = useState<typeof import('./ui/TestResult').TestResultScreen | null>(null);
  useEffect(() => {
    if (screen.name === 'test-result' && !TestResultScreen) void import('./ui/TestResult').then((m) => setTestResultScreen(() => m.TestResultScreen));
  }, [screen.name]);
  const [SettingsScreen, setSettingsScreen] = useState<SettingsScreenType | null>(null);
  const [ProgressPage, setProgressPage] = useState<Awaited<ReturnType<typeof loadProgressPage>> | null>(null);
  const [RecapScreen, setRecapScreen] = useState<Awaited<ReturnType<typeof loadRecapScreen>> | null>(null);
  const [Review, setReview] = useState<Awaited<ReturnType<typeof loadReview>> | null>(null);
  const [RewardsScreen, setRewardsScreen] = useState<Awaited<ReturnType<typeof loadRewardsScreen>> | null>(null);
  useEffect(() => {
    if (!ready || SettingsScreen) return;
    const fetchIt = () => {
      void loadSettingsScreen().then((c) => setSettingsScreen(() => c)).catch(() => undefined);
      void loadProgressPage().then((c) => setProgressPage(() => c)).catch(() => undefined);
      void loadRecapScreen().then((c) => setRecapScreen(() => c)).catch(() => undefined);
      void loadReview().then((c) => setReview(() => c)).catch(() => undefined);
      void loadRewardsScreen().then((c) => setRewardsScreen(() => c)).catch(() => undefined);
      void loadPlayers().catch(() => undefined);
    };
    // At once when the screen is wanted; otherwise shortly after start, so it also works offline later.
    if (screen.name === 'settings' || screen.name === 'progress' || screen.name === 'rewards' || screen.name === 'recap' || screen.name === 'review') return fetchIt();
    const timer = setTimeout(fetchIt, 2500);
    return () => clearTimeout(timer);
  }, [ready, screen.name, SettingsScreen]);
  /** The words of the review in progress, fixed when it starts. */
  const [session, setSession] = useState<Card[]>([]);
  const [reminderStale, setReminderStale] = useState(false);
  const generatingRef = useRef(false);
  generatingRef.current = generating;
  /** Inside the Android app: the bridge to the phone, and whether its permissions guide is open. */
  const [bridge, setBridge] = useState<NativeBridge | undefined>();
  const [setupOpen, setSetupOpen] = useState(false);
  const [KeySetup, setKeySetup] = useState<typeof import('./ui/KeySetup').KeySetup | null>(null);
  const [keyHelp, setKeyHelp] = useState(false);
  const [Celebrate, setCelebrate] = useState<typeof import('./ui/Celebrate') | null>(null);
  const openKeyHelp = () => {
    setKeyHelp(true);
    void import('./ui/KeySetup').then((m) => setKeySetup(() => m.KeySetup));
  };
  const [Setup, setSetup] = useState<typeof import('./ui/Setup').Setup | null>(null);
  useEffect(() => {
    void deps.native?.()?.then(async (b) => {
      setBridge(b);
      void import('./ui/Setup').then((m) => setSetup(() => m.Setup));
      // Anything still to allow is asked for as the app opens.
      const p = await b.permissions().catch(() => undefined);
      if (p && missing(p, autostartDone()).length > 0) setSetupOpen(true);
    });
  }, [deps]);

  /** The settings being saved, one change after the other, and how many changes were made on this screen. */
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const settingsEdits = useRef(0);
  const load = useCallback(async () => {
    const today = dayKey(deps.now());
    if (deps.onboarding && (await deps.repo.isNew())) {
      void import('./ui/Onboarding').then((m) => setOnboarding(() => m.Onboarding));
      setWelcome(true);
    }
    // The settings say which languages are in use: they are read, and the app's texts fetched, before anything else.
    // A change still being saved is waited for, so that what is read is never older than what the screen shows.
    await saving.current;
    const edits = settingsEdits.current;
    const s = await deps.repo.loadSettings();
    await loadTexts(s.appLang).catch(() => undefined);
    document.documentElement.lang = s.appLang;
    applyTheme(s.learning);
    pictures.on = s.images !== false;
    const [sum, rec, all, prof, placement, rw] = await Promise.all([
      deps.repo.loadSummary(),
      deps.repo.loadLesson(today),
      deps.repo.listLessons(),
      deps.repo.loadProfile(),
      deps.repo.loadTest(),
      deps.repo.listRewards(),
    ]);
    setRewards(rw);
    setCards(await deps.repo.loadCards());
    setOverview(await deps.repo.overview());
    // A reminder that is on needs a live subscription on this device.
    if (s.reminder.enabled && remindersSupported()) {
      const push = await deps.repo.loadPush();
      setReminderStale(!push || !(await reminderAlive(push)));
    }
    setProfile(prof);
    setTest(placement);
    setDay(today);
    // A setting changed while this was reading is newer than what was read: it stays.
    if (settingsEdits.current === edits) setSettings(s);
    setSummary(sum);
    setRecord(rec);
    setLessons(all);
    setReady(true);
  }, [deps]);

  // Inside the Android app the phone itself rings: reminders are planned again whenever what they depend on changes.
  const doneToday = lessons.some((l) => l.lesson.day === day && l.status === 'completed');
  useEffect(() => {
    if (!bridge || !ready) return;
    void import('./domain/schedule').then((m) => bridge.schedule(m.reminderDates(settings, deps.now(), doneToday))).catch(() => undefined);
  }, [bridge, ready, day, doneToday, settings.reminder.enabled, settings.reminder.hour, settings.breakDays.join(), JSON.stringify(settings.breaks)]);

  // The app's icon on the phone follows the languages learned. It changes while the app is out of sight:
  // some phones close an app whose icon changes.
  const logo = launcherLogo(settings.learning, overview.filter((o) => o.started).map((o) => o.lang));
  useEffect(() => {
    if (!bridge || !ready) return;
    const hidden = () => {
      if (document.visibilityState !== 'hidden' || localStorage.getItem('autobabbel:logo') === logo) return;
      localStorage.setItem('autobabbel:logo', logo);
      void bridge.icon(logo).catch(() => localStorage.removeItem('autobabbel:logo'));
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, [bridge, ready, logo]);

  // A lesson the phone wrote while the app was closed or behind shows as soon as the app is back in front.
  const [update, setUpdate] = useState<Update | undefined>();
  useEffect(() => {
    if (!bridge) return;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      if (!generatingRef.current) void load();
      void import('./logic/update').then((m) => m.checkUpdate(SITE_URL, APP_VERSION)).then(setUpdate);
    };
    back();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [bridge, load]);

  // A lesson prepared ahead is looked for at start and whenever the app comes back to the front.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') void fetchPrepared(deps).then((taken) => (taken ? load() : undefined));
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [deps, load]);


  useEffect(() => {
    void load();
  }, [load]);

  // A new day may have started while the app was in the background.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && dayKey(deps.now()) !== day) {
        setScreen({ name: 'home' });
        void load();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [day, deps, load]);

  const generate = async (focus?: Focus) => {
    setGenerating(true);
    setError(undefined);
    setWritten(0);
    const expected = loadLessonChars();
    let chars = 0;
    const kind = settings.apiKey.trim() ? 'ai' : 'demo';
    // Time each step, to refine the progress estimate of the next generations.
    const started = Date.now();
    let reflectedAt: number | undefined;
    let wroteAt = started;
    let wrote = false;
    const onPhase = (p: GenerationPhase) => {
      if (p === 'reflecting') reflectedAt = Date.now();
      else {
        wroteAt = Date.now();
        wrote = true;
      }
      setPhase(p);
    };
    try {
      const next = await withGenerationLock(() => generateToday(deps, onPhase, {
        focus,
        onWritten: (n) => {
          chars = n;
          setWritten(n / expected);
        },
      }));
      setRecord(next);
      if (!focus) saveLessonChars(chars);
      if (wrote && kind === 'ai') {
        saveTimes(kind, learn(loadTimes(kind), {
          reflecting: reflectedAt === undefined ? undefined : wroteAt - reflectedAt,
          writing: Date.now() - wroteAt,
        }));
      }
      setLessons(await deps.repo.listLessons());
    } catch (e) {
      setError(message(e));
    } finally {
      setGenerating(false);
      setPhase(undefined);
    }
  };

  const drop = async () => {
    if (!record) return;
    await dropLesson(deps, record);
    setRecord(await deps.repo.loadLesson(day));
    setLessons(await deps.repo.listLessons());
  };

  const saveRecord = (changed: LessonRecord) => {
    const next = changed.startedAt ? changed : { ...changed, startedAt: deps.now().toISOString() };
    setRecord(next);
    void deps.repo.saveLesson(next);
  };

  const finish = async () => {
    if (!record) return;
    if (settings.sound) playSound('done');
    setScreen({ name: 'finishing' });
    void import('./ui/Celebrate').then((m) => setCelebrate(m));
    const done = await completeLesson(deps, record);
    setRecord(done);
    const sum = await deps.repo.loadSummary();
    const all = await deps.repo.listLessons();
    setSummary(sum);
    setLessons(all);
    setCards(await deps.repo.loadCards());
    // A checkpoint may have moved the level.
    if (done.assessment) setSettings(await deps.repo.loadSettings());
    void sendDossier(deps).then(() => sendBackup(deps));
    const today = dayKey(deps.now());
    const state = streakState(sum, all, settings);
    const streak = state.lastDay === today ? currentStreak(state, today, settings) : 0;
    // The reward is opened by hand after the recap; a second lesson the same day has none left.
    const gift = currentStreak(state, today, settings) >= REWARD_FROM_STREAK && !(await deps.repo.loadReward(today));
    // Written while the recap is read, so that the present opens at once.
    if (gift) prepareReward(deps);
    setScreen({ name: 'recap', record: done, from: 'lesson', streak, intro: streak > 0, gift, verdict: done.assessment !== undefined });
  };

  /** From the home screen: the reward of the day still wrapped, as a present to open. */
  const changeCards = (change: (current: Card[]) => Card[]) => {
    setCards((current) => {
      const next = change(current);
      void deps.repo.saveCards(next);
      return next;
    });
  };

  // Words learned before pictures existed: the AI is asked, once and quietly, what theirs can be found with.
  const deck = useRef(cards);
  deck.current = cards;
  // Or left without a picture by the AI before it was asked for something that evokes the word: asked once more.
  const unpictured = cards.some((c) => c.image === undefined || (!c.image.wiki && !c.image.picto && localStorage.getItem(`autobabbel-pictures-pass-${settings.learning}`) !== '2'));
  useEffect(() => {
    if (!ready || !unpictured || !settings.apiKey.trim() || settings.images === false) return;
    const timer = setTimeout(() => void import('./logic/illustrate').then((m) => m.illustrateDeck(deps, () => deck.current, changeCards)).catch(() => undefined), 3000);
    return () => clearTimeout(timer);
  }, [ready, unpictured, settings.apiKey, settings.images, settings.learning]);

  const claim = (current: number) => {
    void import('./ui/Celebrate').then((m) => setCelebrate(m));
    setScreen({ name: 'unbox', streak: current });
  };

  const openTest = async () => {
    if (noDemo) return openKeyHelp();
    setTestError(undefined);
    setScreen({ name: 'test-loading' });
    try {
      setTest(await startTest(deps));
      setScreen({ name: 'test' });
    } catch (e) {
      setTestError(message(e));
    }
  };

  // The placement test chosen at the end of the first-launch questions starts once their answers are in place.
  const [testWanted, setTestWanted] = useState(false);
  useEffect(() => {
    if (!testWanted || welcome || !ready) return;
    setTestWanted(false);
    void openTest();
  }, [testWanted, welcome, ready]);

  const saveTest = (next: LessonRecord) => {
    if (!test) return;
    const updated = { ...test, record: next };
    setTest(updated);
    void deps.repo.saveTest(updated);
  };

  /** After the last question shown: next stage, or the rating. */
  const advanceTest = async () => {
    if (!test) return;
    setTestError(undefined);
    setScreen({ name: 'test-loading' });
    try {
      await deps.repo.saveTest(test);
      const step = await continueTest(deps, test);
      if (step.done) {
        setTest(undefined);
        setSettings(await deps.repo.loadSettings());
        setProfile(await deps.repo.loadProfile());
        setScreen({ name: 'test-result', result: step.result });
      } else {
        setTest(step.test);
        setScreen({ name: 'test' });
      }
    } catch (e) {
      setTestError(message(e));
    }
  };

  const retest = suggestRetest(lessons, settings.level, profile);
  const dismissTest = () => {
    const next = { ...profile, promptDismissed: true, ...(retest ? { retestDismissedAt: deps.now().toISOString() } : {}) };
    setProfile(next);
    void deps.repo.saveProfile(next);
  };

  const diagnostic = async () =>
    JSON.stringify({
      userAgent: navigator.userAgent,
      viewport: [window.innerWidth, window.innerHeight],
      hasKey: settings.apiKey.trim() !== '',
      aiErrors: readAiErrors(),
      pushes: await deps.repo.loadPushLog(),
      version: APP_VERSION,
      reminder: settings.reminder,
      background: bridge ? await bridge.diary().catch(() => null) : undefined,
      today: (await deps.repo.loadLesson(dayKey(deps.now()))) ?? null,
    });

  /** Shows what a touched Swedish word means, which puts it in the reviews. */
  const reveal = async (lesson: Pick<LessonRecord['lesson'], 'vocabulary' | 'level'>, word: string, context: string) => {
    const revealed = await revealWord(deps, lesson, word, context);
    if (revealed.added) setCards(await deps.repo.loadCards());
    return revealed;
  };

  const changeSettings = (next: Settings) => {
    setSettings(next);
    pictures.on = next.images !== false;
    // A level set by hand replaces the tutor's judgement: it gives the sub-levels anew at the next checkpoint.
    if (next.level !== settings.level && next.learning === settings.learning && summary.levels) {
      const cleared = { ...summary };
      delete cleared.levels;
      setSummary(cleared);
      void deps.repo.saveSummary(cleared);
    }
    // A new language for the app changes its texts, and may change the language learned: everything is read again.
    const reload = next.appLang !== settings.appLang;
    settingsEdits.current++;
    // Saved in the order they were made: a slider sends many changes in a row.
    const saved = saving.current.then(() => deps.repo.saveSettings(next)).catch(() => undefined);
    saving.current = saved;
    void saved.then(() => (reload ? load() : undefined));
  };
  /** Opens the space of another language: its own lessons, level, words and streak. */
  const switchLearning = async (lang: Lang) => {
    setPicking(false);
    if (generating || lang === settings.learning) return;
    await saving.current;
    await deps.repo.saveSettings({ ...settings, learning: lang });
    setError(undefined);
    setScreen({ name: 'home' });
    await load();
  };
  /** Example lessons exist only for Swedish explained in French. */
  const noDemo = !settings.apiKey && !hasDemo(settings);

  const prepared: PreparedControls = {
    available: deps.remote !== undefined && deps.remote({ ...settings, githubToken: settings.githubToken || 'x' }) !== undefined,
    status: syncStatus(),
    lastBackup: lastRemoteBackup(),
    restore: () => fetchBackup(deps),
    send: async () => {
      await deps.repo.saveSettings(settings);
      await sendDossier(deps, true);
      await sendBackup(deps, true);
      return syncStatus() ?? { at: '', ok: false, message: t('Cette fonction ne marche que dans l’app ouverte depuis son adresse github.io.') };
    },
  };

  const reminder: ReminderControls = bridge
    ? {
        native: true,
        supported: true,
        stale: false,
        enable: async () => {
          await bridge.askNotifications();
          if (!(await bridge.permissions()).notifications) throw new ReminderError(t('Les notifications sont bloquées pour l’app. Autorise-les dans les paramètres Android, puis réessaie.'));
        },
        disable: async () => undefined,
        config: async () => '',
        test: () => bridge.test(),
        setup: () => setSetupOpen(true),
        prepareNow: () => bridge.prepareNow(),
      }
    : {
    supported: remindersSupported(),
    stale: reminderStale,
    enable: async () => {
      await enableReminder(deps.repo);
      setReminderStale(false);
    },
    disable: () => disableReminder(deps.repo),
    config: async () => {
      const push = await deps.repo.loadPush();
      if (!push) throw new ReminderError(t('Le rappel n’est pas activé sur cet appareil.'));
      return reminderConfig(push, settings, Intl.DateTimeFormat().resolvedOptions().timeZone, new URL('./', location.href).href);
    },
    test: testNotification,
    log: () => deps.repo.loadPushLog(),
      };

  const restore = async (backup: Backup) => {
    await deps.repo.importBackup(backup);
    await load();
  };

  const reset = async () => {
    await deps.repo.resetProgress();
    await load();
    setScreen({ name: 'home' });
  };

  if (!ready || (welcome && !Onboarding)) return <div class="shell" aria-busy="true" />;
  if (welcome && Onboarding) {
    /** Saves the answers. The language comes first: the level belongs to the language learned. */
    const setUp = async (answers: Settings) => {
      await deps.repo.saveSettings({ ...answers, level: DEFAULT_SETTINGS.level });
      await deps.repo.loadSettings();
      await deps.repo.saveSettings(answers);
      await load();
      setWelcome(false);
    };
    return (
      <Onboarding
        canRemind={Boolean(bridge)}
        onDone={async ({ settings: answers, test: wanted }) => {
          await setUp(answers);
          if (wanted) setTestWanted(true);
        }}
        onRestore={async (backup) => {
          await restore(backup);
          setWelcome(false);
        }}
      />
    );
  }

  const TABS = tabs();
  const showTabs = TABS.some((tab) => tab.name === screen.name);

  // The back button: closes a guide first, then steps back from the screen. On the home screen it is not ours.
  /** After a lesson: the review to go on with, when words are waiting and today's review is not done. */
  const reviewOffer = (before?: () => Promise<void>) => {
    const next = buildSession(cards, day, settings.reviewSize);
    if (next.cards.length === 0 || next.doneToday >= settings.reviewSize) return undefined;
    return {
      count: next.cards.length,
      start: () => {
        void (async () => {
          await before?.();
          setSession(next.cards);
          setScreen({ name: 'review' });
        })();
      },
    };
  };

  useBack(screen.name !== 'home', () => {
    switch (screen.name) {
      case 'finishing':
        return;
      case 'recap':
        if (screen.intro) return setScreen({ ...screen, intro: false });
        if (screen.verdict) return setScreen({ ...screen, verdict: false });
        return setScreen({ name: screen.from === 'history' ? 'history' : 'home' });
      case 'unbox':
        void deps.repo.listRewards().then(setRewards);
        return setScreen({ name: 'home' });
      default:
        return setScreen({ name: 'home' });
    }
  });
  useBack(keyHelp, () => setKeyHelp(false));
  useBack(Boolean(bridge) && setupOpen, () => setSetupOpen(false));
  const done = new Set(completedDays(lessons));
  const state = streakState(summary, lessons, settings);
  const streak = {
    current: currentStreak(state, day, settings),
    best: state.best,
    doneToday: done.has(day),
    breakToday: isBreak(day, settings),
  };

  return (
    <div class="shell">
      {picking && LanguagePicker && (
        <LanguagePicker
          current={settings.learning}
          overview={overview}
          today={day}
          schedule={settings}
          canSwitch={!generating}
          onPick={(lang) => void switchLearning(lang)}
          onClose={() => setPicking(false)}
        />
      )}
      {keyHelp && KeySetup && <KeySetup settings={settings} onSave={changeSettings} onClose={() => setKeyHelp(false)} />}
      {bridge && setupOpen && Setup && !welcome && <Setup bridge={bridge} onClose={() => setSetupOpen(false)} />}
      {screen.name === 'home' && (
        <Home
          onKeyHelp={openKeyHelp}
          update={update}
          onInstall={bridge ? (url, onProgress) => bridge.update(url, onProgress) : undefined}
          day={day}
          record={record}
          summary={summary}
          demo={!settings.apiKey}
          noDemo={noDemo}
          learning={settings.learning}
          onPickLanguage={openPicker}
          generating={generating}
          phase={phase}
          written={written}
          onDrop={drop}
          error={error}
          onGenerate={() => (noDemo ? openKeyHelp() : void generate())}
          onOpen={() => setScreen({ name: 'lesson' })}
          onRecap={() => record && setScreen({ name: 'recap', record, from: 'home' })}
          test={test ? 'resume' : profile.tests.length === 0 && !profile.promptDismissed ? 'invite' : retest ? 'retest' : undefined}
          retest={retest}
          onTest={openTest}
          onDismissTest={dismissTest}
          streak={streak}
          weeks={calendar(day, done, settings)}
          reward={rewards.find((r) => r.day === day)}
          onClaim={() => claim(streak.current)}
          review={buildSession(cards, day, settings.reviewSize)}
          reviewSize={settings.reviewSize}
          onReview={() => {
            setSession(buildSession(cards, day, settings.reviewSize).cards);
            setScreen({ name: 'review' });
          }}
        />
      )}

      {screen.name === 'lesson' && record && (
        <Player
          record={record}
          onRecord={saveRecord}
          onGrade={(exercise, answer) => gradeOpenAnswer(deps, record.lesson, exercise, answer)}
          onFinish={finish}
          sound={settings.sound}
          onConverse={(exercise, lines) => converseLine(deps, record.lesson, exercise, lines)}
          onReveal={(word, context) => reveal(record.lesson, word, context)}
          onExit={() => setScreen({ name: 'home' })}
        />
      )}

      {screen.name === 'review' && Review && (
        <Review
          cards={session}
          sound={settings.sound}
          onRate={(card, rating) => {
            setCards((current) => {
              const next = replaceCard(current, rate(findCard(current, card.target) ?? card, rating, day));
              void deps.repo.saveCards(next);
              return next;
            });
          }}
          onExit={() => setScreen({ name: 'home' })}
          onGender={(ok) => void import('./logic/genderlog').then((m) => m.noteGender(deps, ok, day)).then(setSummary, () => undefined)}
        />
      )}

      {screen.name === 'test' && test && (
        <Player
          record={test.record}
          onRecord={saveTest}
          onGrade={(exercise, answer) => gradeTestAnswer(deps, test, exercise, answer)}
          onFinish={advanceTest}
          sound={settings.sound}
          onExit={() => setScreen({ name: 'home' })}
          finishLabel={stageCount(test) < TEST_STAGES ? t('Étape suivante') : t('Voir mon niveau')}
          progressValue={testProgress(test)}
        />
      )}

      {screen.name === 'test-loading' &&
        (testError ? (
          <div class="loading">
            <p class="banner error" role="alert">
              {testError}
            </p>
            <button type="button" class="btn" onClick={test ? advanceTest : openTest}>
              {t('Réessayer')}
            </button>
            <button type="button" class="btn ghost" onClick={() => setScreen({ name: 'home' })}>
              {t('Quitter')}
            </button>
          </div>
        ) : (
          <div class="loading" role="status">
            <span class="spinner big" />
            <b>
              {!test
                ? t('Le professeur prépare ton test…')
                : stageCount(test) < TEST_STAGES
                  ? t('Le professeur choisit les questions suivantes…')
                  : t('Le professeur évalue ton niveau…')}
            </b>
          </div>
        ))}

      {screen.name === 'test-result' && TestResultScreen && (
        <TestResultScreen result={screen.result} onClose={() => setScreen({ name: 'home' })} />
      )}

      {screen.name === 'finishing' && (
        <div class="loading" role="status">
          <span class="spinner big" />
          <b>{t('Le professeur relit tes réponses…')}</b>
        </div>
      )}

      {screen.name === 'recap' && RecapScreen && (
        <RecapScreen
          record={screen.record}
          streak={screen.streak}
          celebrate={screen.from === 'lesson' && !screen.intro && !screen.verdict}
          onGift={screen.gift ? () => setScreen({ name: 'unbox', streak: screen.streak ?? 0 }) : undefined}
          onReveal={(word, context) => reveal(screen.record.lesson, word, context)}
          review={screen.from === 'lesson' ? reviewOffer() : undefined}
          closeLabel={screen.from === 'lesson' ? t('Terminer') : t('Retour')}
          onClose={() => setScreen({ name: screen.from === 'history' ? 'history' : 'home' })}
        />
      )}

      {screen.name === 'recap' && screen.intro && Celebrate && (
        <Celebrate.StreakIntro streak={screen.streak ?? 0} onContinue={() => setScreen({ ...screen, intro: false })} />
      )}

      {/* After a checkpoint, and after the streak: the tutor's verdict on the levels, with its drum roll. */}
      {screen.name === 'recap' && !screen.intro && screen.verdict && screen.record.assessment && Celebrate && (
        <Celebrate.Verdict assessment={screen.record.assessment} sound={settings.sound} onContinue={() => setScreen({ ...screen, verdict: false })} />
      )}

      {screen.name === 'unbox' &&
        (Celebrate ? (
          <Celebrate.Unbox
            streak={screen.streak}
            sound={settings.sound}
            load={() => claimReward(deps)}
            onReveal={(word, context) => reveal({ vocabulary: [], level: settings.level }, word, context)}
            onDone={async () => {
              setRewards(await deps.repo.listRewards());
              setScreen({ name: 'home' });
            }}
            review={reviewOffer(async () => setRewards(await deps.repo.listRewards()))}
          />
        ) : (
          <div class="loading" role="status">
            <div class="spinner" />
          </div>
        ))}

      {screen.name === 'history' && (
        <HistoryScreen
          lessons={lessons}
          onOpen={(d) => {
            const found = lessons.find((l) => lessonId(l.lesson) === d);
            if (found) setScreen({ name: 'recap', record: found, from: 'history' });
          }}
        />
      )}

      {screen.name === 'progress' && ProgressPage && (
        <ProgressPage
          streak={streak}
          weeks={calendar(day, done, settings)}
          lessons={lessons}
          cards={cards}
          tests={profile.tests}
          weakPoints={summary.weakPoints}
          skillBook={summary.skills}
          levels={summary.levels}
          assessments={summary.assessments}
          memory={summary.memory}
          onForgetMemory={(part, index) => {
            if (!summary.memory) return;
            const next = { ...summary, memory: { ...summary.memory, [part]: summary.memory[part].filter((_, i) => i !== index) } };
            setSummary(next);
            void deps.repo.saveSummary(next);
          }}
          level={settings.level}
          onTest={() => void openTest()}
          onKnown={(card) => changeCards((current) => replaceCard(current, markKnown(findCard(current, card.target) ?? card, day)))}
          onRemoveWord={(card) => changeCards((current) => removeCard(current, card.target))}
          onPractise={
            settings.apiKey.trim() && !generating && record?.status !== 'in_progress'
              ? (focus) => {
                  setScreen({ name: 'home' });
                  void generate(focus);
                }
              : undefined
          }
          onForget={(label) => {
            const next = { ...summary, weakPoints: summary.weakPoints.filter((w) => w.label !== label) };
            setSummary(next);
            void deps.repo.saveSummary(next);
          }}
        />
      )}

      {screen.name === 'rewards' && RewardsScreen && <RewardsScreen rewards={rewards} onReveal={(word, context) => reveal({ vocabulary: [], level: settings.level }, word, context)} />}

      {screen.name === 'settings' && SettingsScreen && <SettingsScreen onKeyHelp={openKeyHelp} reminder={reminder} prepared={bridge ? undefined : prepared} version={bridge && APP_VERSION ? `0.${APP_VERSION}` : undefined} update={update} today={day} onExport={() => deps.repo.exportBackup(deps.now())} onShare={bridge && ((name, text) => bridge.share(name, text))} onImport={restore} settings={settings} onChange={changeSettings} onReset={reset} diagnostic={diagnostic} profile={profile} testInProgress={test !== undefined} onTest={openTest} />}

      {showTabs && (
        <nav class="tabs" aria-label={t('Navigation')}>
          {TABS.map((tab) => (
            <button
              key={tab.name}
              type="button"
              class="tab"
              aria-current={screen.name === tab.name ? 'page' : undefined}
              onClick={() => setScreen({ name: tab.name })}
            >
              <Icon name={tab.icon} />
              {tab.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
