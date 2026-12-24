// Sends the daily lesson reminder as a web push. Run every hour by
// .github/workflows/reminder.yml with the REMINDER_CONFIG secret, which the
// app produces in Réglages. Nothing from that secret is ever printed.

/** Hour (0-23) and weekday (0 = Sunday) in a time zone. */
export function localTime(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return { hour: Number(get('hour')), weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')) };
}

/** Reads the secret. Throws with a message that reveals none of it. */
export function parseConfig(text) {
  let config;
  try {
    config = JSON.parse(text ?? '');
  } catch {
    throw new Error('REMINDER_CONFIG is missing or is not the text copied from the app.');
  }
  const ok =
    config && config.v === 1 && Number.isInteger(config.hour) && config.hour >= 0 && config.hour <= 23 &&
    typeof config.tz === 'string' && typeof config.subject === 'string' &&
    typeof config.publicKey === 'string' && typeof config.privateKey === 'string' &&
    typeof config.subscription?.endpoint === 'string' && typeof config.subscription?.keys?.p256dh === 'string' &&
    typeof config.subscription?.keys?.auth === 'string';
  if (!ok) throw new Error('REMINDER_CONFIG is incomplete: copy it again from the app.');
  localTime(new Date(), config.tz); // Throws on an unknown time zone.
  return { ...config, breakDays: Array.isArray(config.breakDays) ? config.breakDays : [] };
}

/** True during the chosen hour, except on the weekdays off. */
export function shouldSend(config, now) {
  const { hour, weekday } = localTime(now, config.tz);
  return hour === config.hour && !config.breakDays.includes(weekday);
}

export async function sendReminder(config, { test = false, prepared = false, send }) {
  const payload = JSON.stringify({ type: 'reminder', test, ...(prepared ? { prepared: true } : {}) });
  await send(config.subscription, payload, {
    vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
    // Kept half a day: a phone asleep at the reminder hour still gets it when it wakes,
    // and the app hides it if the lesson is done by then.
    TTL: 12 * 3600,
    urgency: 'high',
  });
}

async function main() {
  const config = parseConfig(process.env.REMINDER_CONFIG);
  const test = process.env.REMINDER_TEST === 'true';
  const due = shouldSend(config, new Date());
  if (process.argv.includes('--due')) {
    // Only tells the workflow whether this is the hour, so the lesson can be prepared first.
    if (process.env.GITHUB_OUTPUT) (await import('node:fs')).appendFileSync(process.env.GITHUB_OUTPUT, `due=${due ? 'yes' : 'no'}\n`);
    console.log(due ? 'This is the reminder hour.' : 'Not the reminder hour.');
    return;
  }
  if (!test && !due) {
    console.log('Not the reminder hour: nothing sent.');
    return;
  }
  const prepared = !test && process.env.REMINDER_PREPARED === 'yes';
  const { default: webpush } = await import('web-push');
  try {
    await sendReminder(config, { test, prepared, send: (...args) => webpush.sendNotification(...args) });
    console.log(test ? 'Test notification sent.' : prepared ? 'Reminder sent: the lesson is ready.' : 'Reminder sent.');
  } catch (error) {
    // The error of the library carries the endpoint: report the status only.
    const status = error?.statusCode;
    if (status === 404 || status === 410) {
      throw new Error('The phone no longer accepts this subscription: enable the reminder again in the app and update REMINDER_CONFIG.');
    }
    throw new Error(`The push service refused the reminder${status ? ` (status ${status})` : ''}.`);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
