import type { Settings } from '../domain/types';
import type { Repo } from '../storage/repo';
import { learned, t } from '../i18n';
import { langs } from '../lang/langs';

/** What this device needs to receive pushes, and what the sender needs to reach it. Never part of a backup. */
export interface PushState {
  /** VAPID keys made on this device, base64url. The private one only leaves it inside the configuration the user copies. */
  publicKey: string;
  privateKey: string;
  subscription: PushSubscriptionJSON;
}

export class ReminderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReminderError';
  }
}

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  let text = '';
  for (const b of new Uint8Array(bytes as ArrayBuffer)) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A signing key pair for web push, in the form the sender expects. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string; raw: Uint8Array }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: base64url(raw), privateKey: jwk.d ?? '', raw };
}

/** The text to store as the REMINDER_CONFIG secret of the repository. */
export function reminderConfig(push: PushState, settings: Settings, tz: string, subject: string): string {
  return JSON.stringify({
    v: 1,
    hour: settings.reminder.hour,
    tz,
    breakDays: settings.breakDays,
    subject,
    publicKey: push.publicKey,
    privateKey: push.privateKey,
    subscription: push.subscription,
  });
}

export function remindersSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new ReminderError(t('L’app n’est pas encore prête hors ligne. Recharge la page puis réessaie.'));
  return reg;
}

/** Asks for permission and subscribes this device to pushes. */
export async function enableReminder(repo: Repo): Promise<PushState> {
  if (!remindersSupported()) throw new ReminderError(t('Ce navigateur ne sait pas recevoir de notifications pour cette app.'));
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new ReminderError(t('Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du navigateur, puis réessaie.'));
  }
  const reg = await registration();
  const keys = await generateVapidKeys();
  try {
    // A subscription made with other keys must go first.
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keys.raw.buffer as ArrayBuffer });
    const state: PushState = { publicKey: keys.publicKey, privateKey: keys.privateKey, subscription: subscription.toJSON() };
    await repo.savePush(state);
    return state;
  } catch (cause) {
    throw new ReminderError(
      cause instanceof Error && cause.message
        ? t('L’abonnement aux notifications a échoué : {cause}', { cause: cause.message })
        : t('L’abonnement aux notifications a échoué.'),
    );
  }
}

export async function disableReminder(repo: Repo): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // The stored state is cleared whatever the browser answers.
  }
  await repo.clearPush();
}

/** False when the browser dropped or replaced the subscription the sender knows. */
export async function reminderAlive(push: PushState): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const current = await reg?.pushManager.getSubscription();
    return current?.endpoint === push.subscription.endpoint;
  } catch {
    return false;
  }
}

/** The title of the reminder: « C’est l’heure du suédois ! », « C’est l’heure de l’anglais ! ». */
export function reminderTitle(): string {
  const langue = learned();
  return /^[aeiouyh]/i.test(langue) ? t('C’est l’heure de l’{langue} !', { langue }) : t('C’est l’heure du {langue} !', { langue });
}

/** Shows a notification from the device itself, to check they are displayed. */
export async function testNotification(): Promise<void> {
  const reg = await registration();
  await reg.showNotification(reminderTitle(), {
    body: t('Voici à quoi ressemblera ton rappel.'),
    icon: './icon-192.png',
    badge: './badge-96.png',
    tag: 'lesson-reminder',
    lang: langs().native,
  });
}
