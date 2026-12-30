/** What the installed Android app can do that a web page cannot. */
export interface Permissions {
  notifications: boolean;
  /** The app is exempt from battery restrictions. */
  battery: boolean;
  /** Reminders may ring at the exact minute. */
  exactAlarms: boolean;
  /** The phone has a maker's « autostart » screen, whose state cannot be read. */
  autostart: boolean;
}

/** `confirm`: Android is asking the person to accept the install. */
export interface UpdateStep {
  state: 'downloading' | 'installing' | 'confirm' | 'failed';
  percent: number;
  message: string;
}

export interface NativeBridge {
  permissions(): Promise<Permissions>;
  /** What the phone did in the background lately: alarms set and rung, preparations and how they ended. */
  diary(): Promise<{ phone: string; events: string[] }>;
  askNotifications(): Promise<void>;
  askBattery(): Promise<void>;
  askExactAlarms(): Promise<void>;
  openAutostart(): Promise<void>;
  /** Replaces the planned moments at which the phone prepares the lesson and rings. */
  schedule(dates: Date[]): Promise<void>;
  /** Prepares the lesson now, as the phone does at the reminder hour, to try it. */
  prepareNow(): Promise<void>;
  /** Shows the app in the launcher under the logo of a language, or of several (`all`). */
  icon(name: string): Promise<void>;
  /** Shows a reminder a few seconds from now. */
  test(): Promise<void>;
  /** One web request made by the phone itself, which the browser's cross-site rules do not hold back. */
  http(method: 'GET' | 'POST', url: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; body: unknown }>;
  /** Downloads and installs the app published at this address, reporting how it goes. */
  update(url: string, onProgress: (step: UpdateStep) => void): Promise<void>;
  /** Hands a file to another app: Drive, mail, the file manager. */
  share(name: string, text: string): Promise<void>;
}

/** True inside the Android app, false in a browser. The wrapper sets this before the page loads. */
export function isNative(): boolean {
  const capacitor = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return capacitor?.isNativePlatform?.() === true;
}

let bridge: Promise<NativeBridge> | undefined;

/** The bridge to the phone, fetched only inside the Android app. */
export function nativeBridge(): Promise<NativeBridge> | undefined {
  if (!isNative()) return undefined;
  return (bridge ??= import('../native/bridge').then((m) => m.bridge));
}

/** Where the web version lives: the Android app reads the news transcripts published there. */
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined) ?? '';
/** Build number of the Android app, 0 elsewhere. */
export const APP_VERSION: number = Number(import.meta.env.VITE_APP_VERSION ?? 0) || 0;

/** What the page tells the phone when it runs unseen, at the reminder hour. */
export interface BackgroundHost {
  done(result: string): void;
}
export function backgroundHost(): BackgroundHost | undefined {
  const host = (globalThis as { AutoBabbelHost?: BackgroundHost }).AutoBabbelHost;
  return host && typeof location !== 'undefined' && location.hash === '#prepare' ? host : undefined;
}

export const AUTOSTART_DONE = 'autobabbel:autostart-done';

/** What is still to allow for the reminders to arrive, in the order to do it. */
export function missing(p: Permissions, autostartDone: boolean): ('notifications' | 'battery' | 'exactAlarms' | 'autostart')[] {
  return [
    ...(!p.notifications ? (['notifications'] as const) : []),
    ...(!p.exactAlarms ? (['exactAlarms'] as const) : []),
    ...(!p.battery ? (['battery'] as const) : []),
    ...(p.autostart && !autostartDone ? (['autostart'] as const) : []),
  ];
}

export const autostartDone = (): boolean => {
  try {
    return localStorage.getItem(AUTOSTART_DONE) === '1';
  } catch {
    return false;
  }
};

