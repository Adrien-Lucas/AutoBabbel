import { expect, test } from '@playwright/test';

/** A press on the back button, once the app has had the time a finger needs to get there. */
async function back(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => document.documentElement.dataset.back === 'armed');
  // The browser settles its history a moment after the page does; no finger is that fast.
  await page.waitForTimeout(250);
  await page.goBack();
}

const tabs = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Navigation' });

test('the bottom bar stays on every tab, Progrès included', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Historique', 'Progrès', 'Collection', 'Réglages', 'Leçon']) {
    await tabs(page).getByRole('button', { name }).click();
    await expect(tabs(page).getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
    await expect(tabs(page)).toBeVisible();
  }
});

test('the back button closes what is open, then steps back to the home screen', async ({ page }) => {
  await page.goto('/');
  const home = page.getByRole('button', { name: 'Générer la leçon' });
  await expect(home).toBeVisible();

  // From a tab: back to the home screen.
  await tabs(page).getByRole('button', { name: 'Progrès' }).click();
  await expect(home).toHaveCount(0);
  await back(page);
  await expect(home).toBeVisible();

  // A guide closes first and leaves the screen under it.
  await page.getByRole('button', { name: 'Brancher une IA' }).click();
  await expect(page.getByRole('dialog', { name: 'Brancher une IA' })).toBeVisible();
  await back(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(home).toBeVisible();

  // In a lesson: the word sheet first, then the lesson, which is kept.
  await home.click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByText('Tack!', { exact: true }).click({ position: { x: 20, y: 10 } });
  await expect(page.getByRole('dialog')).toBeVisible();
  await back(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitter la leçon' })).toBeVisible();
  await back(page);
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();

  // Leaving by a tap leaves nothing behind: the app is still on its own page.
  await tabs(page).getByRole('button', { name: 'Réglages' }).click();
  await tabs(page).getByRole('button', { name: 'Leçon' }).click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  await page.waitForFunction(() => document.documentElement.dataset.back === '');
  expect(await page.evaluate(() => (window as unknown as { autobabbelBack: () => boolean }).autobabbelBack())).toBe(false);
});
