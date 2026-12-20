export interface ReminderConfig {
  v: 1;
  hour: number;
  tz: string;
  breakDays: number[];
  subject: string;
  publicKey: string;
  privateKey: string;
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
}
export function localTime(now: Date, timeZone: string): { hour: number; weekday: number };
export function parseConfig(text: string | undefined): ReminderConfig;
export function shouldSend(config: ReminderConfig, now: Date): boolean;
export function sendReminder(
  config: ReminderConfig,
  options: { test?: boolean; send: (subscription: ReminderConfig['subscription'], payload: string, options: any) => Promise<unknown> },
): Promise<void>;
