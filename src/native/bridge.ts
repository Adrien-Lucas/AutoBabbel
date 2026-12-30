import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import type { NativeBridge, UpdateStep } from '../logic/platform';
import { reminderTitle } from '../logic/reminders';
import { t } from '../i18n';

interface AppSetup {
  status(): Promise<{ battery: boolean; autostart: boolean; diary?: string; maker?: string }>;
  askBattery(): Promise<void>;
  openAutostart(): Promise<void>;
  plan(options: { times: number[]; texts: Record<string, string> }): Promise<void>;
  prepareNow(): Promise<void>;
  icon(options: { name: string }): Promise<void>;
  update(options: { url: string }): Promise<void>;
  addListener(event: 'update', listener: (step: UpdateStep) => void): Promise<{ remove(): Promise<void> }>;
}
/** Written for this app: android/app/src/main/java/.../AppSetupPlugin.java. */
const AppSetup = registerPlugin<AppSetup>('AppSetup');

const CHANNEL = 'lesson';
/** Planned reminders use ids from here; the test uses the one just below. */
const FIRST_ID = 1000;

async function channel(): Promise<void> {
  await LocalNotifications.createChannel({ id: CHANNEL, name: t('Rappel de la leçon'), description: t('Une notification par jour, à l’heure choisie.'), importance: 4, visibility: 1 });
}

let updates: { remove(): Promise<void> } | undefined;

export const bridge: NativeBridge = {
  async permissions() {
    const [notifications, exact, setup] = await Promise.all([LocalNotifications.checkPermissions(), LocalNotifications.checkExactNotificationSetting(), AppSetup.status()]);
    return { notifications: notifications.display === 'granted', exactAlarms: exact.exact_alarm === 'granted', battery: setup.battery, autostart: setup.autostart };
  },
  async diary() {
    const { diary, maker } = await AppSetup.status();
    return { phone: maker ?? '', events: (diary ?? '').split('\n').filter(Boolean) };
  },
  async askNotifications() {
    await LocalNotifications.requestPermissions();
  },
  askBattery: () => AppSetup.askBattery(),
  async askExactAlarms() {
    await LocalNotifications.changeExactNotificationSetting();
  },
  openAutostart: () => AppSetup.openAutostart(),

  async update(url, onProgress) {
    await updates?.remove();
    updates = await AppSetup.addListener('update', onProgress);
    await AppSetup.update({ url });
  },

  async schedule(dates) {
    // Reminders planned by an earlier version rang without preparing anything.
    const pending = (await LocalNotifications.getPending()).notifications.filter((n) => n.id >= FIRST_ID);
    if (pending.length > 0) await LocalNotifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
    await channel();
    await AppSetup.plan({
      times: dates.map((d) => d.getTime()),
      // The phone shows these while the app is closed: they are given in the app's language.
      texts: {
        title: reminderTitle(),
        waiting: t('Ta leçon du jour t’attend.'),
        ready: t('Ta leçon du jour est prête.'),
        channel: t('Rappel de la leçon'),
        channelNote: t('Une notification par jour, à l’heure choisie.'),
        work: t('Préparation de la leçon'),
        workNote: t('Affichée pendant que le téléphone écrit la leçon du jour.'),
        working: t('Préparation de la leçon du jour…'),
      },
    });
  },
  prepareNow: () => AppSetup.prepareNow(),
  icon: (name) => AppSetup.icon({ name }),
  async test() {
    await channel();
    await LocalNotifications.schedule({
      notifications: [{ id: FIRST_ID - 1, title: reminderTitle(), body: t('Voici à quoi ressemblera ton rappel.'), channelId: CHANNEL, schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }],
    });
  },
  async http(method, url, headers, body) {
    // A lesson can take several minutes to come back.
    const answer = await CapacitorHttp.request({ method, url, headers, ...(body === undefined ? {} : { data: body }), connectTimeout: 30_000, readTimeout: 600_000 });
    let parsed: unknown = answer.data;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        parsed = undefined;
      }
    }
    return { status: answer.status, body: parsed };
  },
  async share(name, text) {
    const file = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [file.uri], dialogTitle: t('Enregistrer la sauvegarde') });
  },
};
