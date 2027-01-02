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
  // What the session holds is said before it starts.
  await expect(review).toContainText('Révision · 1 mot');
  await expect(page.getByTestId('review-plan')).toHaveText('1 nouveau');
  await review.getByRole('button', { name: 'Réviser' }).click();

  await expect(page.getByTestId('review-count')).toHaveText('1 / 1');
  await expect(page.getByLabel('Niveau : Nouveau')).toBeVisible();
  await expect(page.getByText('Que veut dire ce mot ?')).toBeVisible();
  await expect(page.getByText('tack', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Voir la réponse' }).click();
  await expect(page.getByTestId('review-answer')).toHaveText('merci');
  await page.getByRole('button', { name: 'J’ai hésité' }).click();
  await expect(page.getByTestId('review-result')).toHaveText('1 mot revu : 1 hésité.');
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.getByTestId('review-plan')).toContainText('1 mot revu aujourd’hui. Rien d’autre à revoir.');
  await expect(review.getByRole('button')).toHaveCount(0);

  // Kept after a reload.
  await page.waitForFunction(() => document.documentElement.dataset.back !== 'leaving');
  await page.reload();
  await expect(page.getByTestId('review-plan')).toContainText('1 mot revu aujourd’hui');

  // The next day it is offered again, as a word being learnt.
  await page.clock.setFixedTime(new Date(2026, 0, 6, 9, 0));
  await page.reload();
  await expect(page.getByTestId('review-plan')).toHaveText('1 à consolider');
  await page.getByRole('button', { name: 'Réviser' }).click();
  await expect(page.getByLabel('Niveau : En apprentissage')).toBeVisible();
});

test('a French word of an instruction can be revealed in Swedish, and a new exercise starts at its top', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();

  // The first screen is scrolled down before going on.
  await page.locator('.player-body').evaluate((body) => {
    body.insertAdjacentHTML('beforeend', '<div id="filler" style="height:1500px;flex:none"></div>');
    body.scrollTop = 600;
  });
  expect(await page.locator('.player-body').evaluate((body) => body.scrollTop)).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'Continuer' }).click();
  const prompt = page.locator('h2.prompt');
  await expect(prompt).toHaveText('Comment dit-on « merci » ?');
  await expect.poll(() => page.locator('.player-body').evaluate((body) => body.scrollTop)).toBe(0);

  await page.locator('#filler').evaluate((filler) => filler.remove());
  // A real tap on « merci », found where the browser drew it.
  const at = await prompt.evaluate((h2) => {
    const node = h2.firstChild as Text;
    const range = document.createRange();
    const start = node.data.indexOf('merci');
    range.setStart(node, start);
    range.setEnd(node, start + 5);
    const r = range.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('merci');
  await expect(sheet).not.toContainText('tack');
  await sheet.getByRole('button', { name: 'Révéler' }).click();
  await expect(sheet.locator('.sheet-word')).toHaveText('tack');
  await expect(page.getByTestId('word-meaning')).toHaveText('merci');
  await expect(sheet).toContainText('Ajouté à tes révisions.');
});
