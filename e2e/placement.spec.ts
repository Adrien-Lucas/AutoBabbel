import { expect, test } from '@playwright/test';
import { answerStage, answerTest, body, reload } from './helpers';

test('a perfect test climbs to C2, sets the level and joins the history', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Quel est ton niveau ?' })).toBeVisible();
  await page.getByRole('button', { name: 'Passer le test' }).click();

  await answerStage(page, 'right');
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't5');
  await answerStage(page, 'right');
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't9');
  await answerStage(page, 'right');
  await expect(body(page)).toHaveAttribute('data-type', 'free_writing');
  await page.getByRole('button', { name: 'Voir mon niveau' }).click();

  await expect(page.getByLabel('Ton niveau : C2')).toBeVisible();
  await expect(page.getByText('12 bonnes réponses sur 12')).toBeVisible();
  await expect(page.getByLabel('Niveau par compétence')).toContainText('Grammaire');
  await page.getByRole('button', { name: 'Terminer' }).click();

  // The invitation is gone, the level is set and listed.
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quel est ton niveau ?' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Mon niveau')).toHaveValue('C2');
  await expect(page.getByLabel('Historique de niveau')).toContainText('Niveau C2');
  await expect(page.getByLabel('Historique de niveau')).toContainText('12/12');
});

test('a failed test goes down and rates A1', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer le test' }).click();
  for (let stage = 1; stage <= 2; stage++) {
    await answerStage(page, 'wrong');
    await page.getByRole('button', { name: 'Étape suivante' }).click();
  }
  // Last stage: three wrong answers, then the free text.
  for (let i = 0; i < 3; i++) {
    await answerTest(page, 'wrong');
    await page.getByRole('button', { name: 'Continuer' }).click();
  }
  await answerTest(page, 'right');
  await page.getByRole('button', { name: 'Voir mon niveau' }).click();
  await expect(page.getByLabel('Ton niveau : A1')).toBeVisible();
  await expect(page.getByText(/Estimation calculée par l’application/)).toBeVisible();
});

test('a test in progress survives leaving and reloading', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer le test' }).click();
  await answerTest(page, 'right');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't2');
  await page.getByRole('button', { name: 'Quitter la leçon' }).click();
  await expect(page.getByRole('heading', { name: 'Ton test est en cours' })).toBeVisible();

  await reload(page);
  await page.getByRole('button', { name: 'Reprendre le test' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't2');
  await expect(page.getByRole('progressbar', { name: 'Progression' })).toHaveAttribute('aria-valuenow', '8');
});

test('declining the invitation hides it for good; the test stays available in settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await expect(page.getByRole('heading', { name: 'Quel est ton niveau ?' })).toHaveCount(0);
  await reload(page);
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quel est ton niveau ?' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Passer le test de niveau' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 't1');
});
