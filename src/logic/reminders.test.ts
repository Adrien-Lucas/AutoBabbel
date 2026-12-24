// @vitest-environment node
import { createECDH, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import { localTime, parseConfig, sendReminder, shouldSend } from '../../scripts/send-reminder.mjs';
import { DEFAULT_SETTINGS } from '../domain/types';
import { base64url, generateVapidKeys, reminderConfig, type PushState } from './reminders';

/** A subscription like the ones a browser hands out. */
function subscription() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: 'https://push.example.test/send/abc123',
    keys: { p256dh: base64url(ecdh.getPublicKey()), auth: base64url(randomBytes(16)) },
  };
}

async function config(hour = 19, breakDays: number[] = []) {
  const keys = await generateVapidKeys();
  const push: PushState = { publicKey: keys.publicKey, privateKey: keys.privateKey, subscription: subscription() };
  const settings = { ...DEFAULT_SETTINGS, apiKey: 'sk-ant-secret', breakDays, reminder: { enabled: true, hour } };
  return reminderConfig(push, settings, 'Europe/Paris', 'https://example.test/app/');
}

describe('reminder configuration', () => {
  it('holds what the sender needs and never the API key', async () => {
    const text = await config(7, [0]);
    expect(text).not.toContain('sk-ant-secret');
    expect(parseConfig(text)).toMatchObject({ v: 1, hour: 7, tz: 'Europe/Paris', breakDays: [0], subject: 'https://example.test/app/' });
  });

  it('makes keys the push library accepts, and a request the push service would take', async () => {
    const parsed = parseConfig(await config());
    expect(Buffer.from(parsed.publicKey, 'base64url')).toHaveLength(65);
    expect(Buffer.from(parsed.privateKey, 'base64url')).toHaveLength(32);
    let details: ReturnType<typeof webpush.generateRequestDetails> | undefined;
    await sendReminder(parsed, {
      test: true,
      send: async (...args: Parameters<typeof webpush.generateRequestDetails>) => {
        details = webpush.generateRequestDetails(...args);
      },
    });
    expect(details!.endpoint).toBe('https://push.example.test/send/abc123');
    expect(details!.headers.Authorization).toMatch(/^vapid t=.+, k=/);
    expect(details!.headers.TTL).toBe(43200);
    expect(details!.headers.Urgency).toBe('high');
    expect(details!.headers['Content-Encoding']).toBe('aes128gcm');
    // The payload travels encrypted.
    expect(details!.body!.toString('latin1')).not.toContain('reminder');
  });

  it('is refused when missing, cut or for an unknown time zone, without echoing it', async () => {
    expect(() => parseConfig(undefined)).toThrow(/missing/);
    expect(() => parseConfig('{"v":1,"hour":19}')).toThrow(/incomplete/);
    const text = await config();
    expect(() => parseConfig(text.replace('Europe/Paris', 'Mars/Olympus'))).toThrow();
    try {
      parseConfig(text.slice(0, 80));
    } catch (e) {
      expect((e as Error).message).not.toContain('privateKey');
    }
  });
});

describe('when the reminder is sent', () => {
  it('reads the hour and weekday of the learner’s time zone', () => {
    // 18:30 UTC on Monday 5 January 2026 is 19:30 in Paris and 03:30 on Tuesday in Tokyo.
    const now = new Date(Date.UTC(2026, 0, 5, 18, 30));
    expect(localTime(now, 'Europe/Paris')).toEqual({ hour: 19, weekday: 1 });
    expect(localTime(now, 'Asia/Tokyo')).toEqual({ hour: 3, weekday: 2 });
    expect(localTime(new Date(Date.UTC(2026, 0, 5, 23, 10)), 'Europe/Paris')).toEqual({ hour: 0, weekday: 2 });
  });

  it('sends during the chosen hour only, summer and winter', async () => {
    const parsed = parseConfig(await config(19));
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 5, 18, 7)))).toBe(true);
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 5, 18, 59)))).toBe(true);
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 5, 17, 59)))).toBe(false);
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 5, 19, 7)))).toBe(false);
    // In July Paris is two hours ahead of UTC.
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 6, 6, 17, 7)))).toBe(true);
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 6, 6, 18, 7)))).toBe(false);
  });

  it('stays quiet on the weekdays off', async () => {
    const parsed = parseConfig(await config(19, [1]));
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 5, 18, 7)))).toBe(false);
    expect(shouldSend(parsed, new Date(Date.UTC(2026, 0, 6, 18, 7)))).toBe(true);
  });

  it('passes the subscription and keys to the push library', async () => {
    const parsed = parseConfig(await config());
    const send = vi.fn().mockResolvedValue(undefined);
    await sendReminder(parsed, { send });
    expect(send).toHaveBeenCalledWith(parsed.subscription, '{"type":"reminder","test":false}', expect.objectContaining({
      vapidDetails: { subject: 'https://example.test/app/', publicKey: parsed.publicKey, privateKey: parsed.privateKey },
    }));
  });
});
