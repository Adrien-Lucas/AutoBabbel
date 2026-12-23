import { expect, test } from '@playwright/test';
import { playThrough } from './helpers';

// The headless shell refuses notifications whatever the permission: use the full browser.
test.use({ channel: 'chromium' });

/** Hands a push to the app's service worker, as the browser does when one arrives. */
async function push(page: import('@playwright/test').Page, payload: object) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  const registrationId = await new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const found = registrations.find((r) => r.scopeURL.startsWith(new URL(page.url()).origin));
      if (found) resolve(found.registrationId);
    });
  });
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin,
    registrationId,
    data: JSON.stringify(payload),
  });
  await cdp.detach();
}

const notifications = (page: import('@playwright/test').Page) =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.getNotifications()).map((n) => `${n.title} | ${n.body}`);
  });

const setReminder = (page: import('@playwright/test').Page, patch: object) =>
  page.evaluate(
    (patch) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('autobabbel', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          const get = store.get('settings');
          get.onsuccess = () => store.put({ ...(get.result ?? {}), ...patch }, 'settings');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    patch,
  );

test('a reminder push shows a notification only when the lesson is still to do', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  // Reminders off: nothing is shown.
  await push(page, { type: 'reminder' });
  await page.waitForTimeout(500);
  expect(await notifications(page)).toEqual([]);

  // A test push is always shown.
  await push(page, { type: 'reminder', test: true });
  await expect.poll(() => notifications(page)).toEqual(['C’est l’heure du suédois ! | Test réussi : les rappels arrivent bien sur ce téléphone.']);
  await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));

  // Reminders on, no lesson today: the reminder is shown.
  await setReminder(page, { reminder: { enabled: true, hour: 19 } });
  await push(page, { type: 'reminder' });
  await expect.poll(() => notifications(page)).toEqual(['C’est l’heure du suédois ! | Ta leçon du jour t’attend.']);
  await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach((n) => n.close()));

  // A break day: nothing.
  await setReminder(page, { breakDays: [new Date().getDay()] });
  await push(page, { type: 'reminder' });
  await page.waitForTimeout(500);
  expect(await notifications(page)).toEqual([]);
  await setReminder(page, { breakDays: [] });

  // Lesson done today: nothing.
  await page.reload();
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await playThrough(page, 'Hej! Se présenter', () => 'right');
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.getByTestId('streak-count')).toHaveText('1 jour');
  await push(page, { type: 'reminder' });
  await page.waitForTimeout(500);
  expect(await notifications(page)).toEqual([]);
  // Each push received is recorded, with what became of it.
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByText(/Dernier rappel reçu : .*non affiché, la leçon du jour était déjà faite/)).toBeVisible();
  await page.getByRole('button', { name: 'Copier le diagnostic' }).click();
  const outcomes = JSON.parse(await page.getByLabel('Diagnostic').inputValue()).pushes.map((p: { outcome: string }) => p.outcome);
  expect(outcomes).toEqual(['done', 'break', 'shown', 'shown', 'off']);
});
