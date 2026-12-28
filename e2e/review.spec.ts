import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
});

test('touch a word, confirm to see it, then review it from the home screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();

  // A real tap on the Swedish example: the word under the finger is found by the browser.
  // Beside the word, on the same line: nothing happens.
  await page.getByText('Tack!', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByText('Tack!', { exact: true }).click({ position: { x: 20, y: 10 } });
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Tack');
  await expect(sheet).toContainText('Le mot sera ajouté à tes révisions');
  await expect(sheet).not.toContainText('merci');
  await sheet.getByRole('button', { name: 'Révéler' }).click();
  await expect(page.getByTestId('word-meaning')).toHaveText('merci');
  await expect(sheet).toContainText('Ajouté à tes révisions.');
  await sheet.getByRole('button', { name: 'Continuer' }).click();
  await expect(sheet).toHaveCount(0);

  // French text and buttons do not open the sheet.
  await page.getByText('Salut ! / Bonjour !').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Quitter la leçon' }).click();
  const review = page.getByRole('region', { name: 'Révision du vocabulaire' });
  await expect(review).toContainText('1 mot à revoir');
  await review.getByRole('button', { name: 'Réviser' }).click();

  await expect(page.getByText('Que veut dire ce mot ?')).toBeVisible();
  await expect(page.getByText('tack', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Voir la réponse' }).click();
  await expect(page.getByTestId('review-answer')).toHaveText('merci');
  await page.getByRole('button', { name: 'Je savais' }).click();
  await expect(page.getByText('1 mot revu, tous connus.')).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.getByRole('region', { name: 'Révision du vocabulaire' })).toHaveCount(0);

  // Still nothing to review after a reload: the word comes back tomorrow.
  // Going home took the back-button history entry away: let that finish first.
  await page.waitForFunction(() => document.documentElement.dataset.back !== 'leaving');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Révision du vocabulaire' })).toHaveCount(0);
});
