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

export interface NativeBridge {
  permissions(): Promise<Permissions>;
  askNotifications(): Promise<void>;
  askBattery(): Promise<void>;
  askExactAlarms(): Promise<void>;
  openAutostart(): Promise<void>;
  /** Replaces every planned reminder. */
  schedule(dates: Date[], body: string): Promise<void>;
  /** Shows a reminder a few seconds from now. */
  test(): Promise<void>;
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
/** `owner/repo` the Android app was built from, for the optional link to GitHub. */
export const BUILT_FROM: string = (import.meta.env.VITE_GITHUB_REPO as string | undefined) ?? '';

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

