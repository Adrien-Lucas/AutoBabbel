import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { answer, answerStage, answerTest, body } from './helpers';

// Walks through the app and saves one image per screen in `screenshots/`.
// Run with `npm run screenshots`, then look at the PNG files.

const DIR = 'screenshots';
const LESSON = 'Hej! Se présenter';
mkdirSync(DIR, { recursive: true });

test.use({ serviceWorkers: 'block' });

async function shot(page: Page, name: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(450); // let transitions settle
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage });
}

async function next(page: Page) {
  const id = (await body(page).getAttribute('data-exercise'))!;
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(body(page)).not.toHaveAttribute('data-exercise', id);
}

test('app walkthrough', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  await shot(page, '01-home-empty');

  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  await shot(page, '02-home-ready');

  await page.getByRole('button', { name: 'Commencer' }).click();
  await shot(page, '03-note');
  await next(page);

  await shot(page, '04-multiple-choice');
  await answer(page, LESSON, 'right');
  await shot(page, '05-multiple-choice-correct');
  await next(page);

  await shot(page, '06-matching');
  await answer(page, LESSON, 'wrong');
  await shot(page, '07-matching-done');
  await next(page);
  await next(page); // second note

  await answer(page, LESSON, 'wrong');
  await shot(page, '08-fill-options-wrong');
  await next(page);

  await shot(page, '09-word-order');
  await answer(page, LESSON, 'right');
  await shot(page, '10-word-order-correct');
  await next(page);

  await page.getByRole('textbox').fill('fran');
  await shot(page, '11-fill-typed');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await shot(page, '12-fill-accent');
  await next(page);

  while ((await body(page).getAttribute('data-exercise')) !== 'e11') {
    await answer(page, LESSON, 'right');
    await next(page);
  }
  await shot(page, '12a-translation');
  await page.getByRole('textbox').fill('Tack, hej da');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await shot(page, '12b-translation-partial');
  await next(page);

  await shot(page, '12c-error-correction');
  await answer(page, LESSON, 'right');
  await next(page);

  await page.getByRole('textbox').fill('Hej! Jag heter Anna');
  await shot(page, '12d-free-writing');
  await answer(page, LESSON, 'right');
  await shot(page, '12e-free-writing-graded');
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await expect(page.getByTestId('recap-summary')).toBeVisible();
  await shot(page, '13-recap');
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 2300 });
  await page.getByText('Toutes tes réponses').click();
  await shot(page, '14-recap-full');
  await page.setViewportSize(size);

  await page.getByRole('button', { name: 'Terminer' }).click();
  await shot(page, '15-home-done');

  await page.getByRole('button', { name: 'Historique' }).click();
  await shot(page, '16-history');

  await page.getByRole('button', { name: 'Réglages' }).click();
  await shot(page, '17-settings');
});

test('component gallery', async ({ page }) => {
  await page.goto('/#gallery');
  await expect(page.locator('.gallery section')).toHaveCount(19);
  await shot(page, '00-gallery', true);
});

test('placement test walkthrough', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Quel est ton niveau ?' })).toBeVisible();
  await shot(page, '20-home-test-invite', true);

  await page.getByRole('button', { name: 'Passer le test' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't1');
  await shot(page, '21-test-question');
  await answerStage(page, 'right');
  await shot(page, '22-test-stage-end');
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  await answerStage(page, 'right', 3);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await answerTest(page, 'wrong');
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't9');
  await shot(page, '23-test-hard-question');
  await answerStage(page, 'wrong', 3);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await answerTest(page, 'right');
  await page.getByRole('button', { name: 'Voir mon niveau' }).click();
  await expect(page.getByLabel(/Ton niveau/)).toBeVisible();
  await shot(page, '24-test-result', true);

  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await shot(page, '25-settings-level-history', true);
});
