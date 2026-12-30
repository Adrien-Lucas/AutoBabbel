import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { answer, answerStage, answerTest, body, seedStreak } from './helpers';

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
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  await shot(page, '01-home-empty');

  // Six days already done: today's lesson reaches the milestone of seven.
  await seedStreak(page, 6);
  await shot(page, '01c-home-milestone-ahead');
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByTestId('generation-percent')).toBeVisible();
  await shot(page, '01b-home-generating');
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  await shot(page, '02-home-ready');
  await page.getByRole('button', { name: 'Abandonner cette leçon' }).click();
  await shot(page, '02b-home-drop-confirm');
  await page.getByRole('button', { name: 'Annuler' }).click();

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
  await expect(page.getByTestId('streak-intro-count')).toContainText('7');
  await page.waitForTimeout(1600);
  await shot(page, '12f-streak');
  await page.getByRole('button', { name: 'Voir mon bilan' }).click();
  await expect(page.getByTestId('recap-summary')).toBeVisible();
  await shot(page, '13-recap');
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 2300 });
  await page.getByText('Toutes tes réponses').click();
  await shot(page, '14-recap-full');
  await page.setViewportSize(size);

  await page.getByRole('button', { name: /Récupérer ma récompense/ }).click();
  await shot(page, '14b-present');
  await page.getByRole('button', { name: 'Ouvrir le cadeau' }).click({ force: true });
  await expect(page.locator('.unboxed .reward')).toBeVisible();
  await page.waitForTimeout(900);
  await shot(page, '14c-reward-unboxed');
  await page.getByText('Lire le dossier').click();
  await shot(page, '14d-reward-dossier');
  await page.getByRole('button', { name: 'Ajouter à ma collection' }).click();
  await shot(page, '15-home-done');

  // Vocabulary review: what the session holds, a word with its level, then the list of words.
  await page.getByRole('button', { name: 'Réviser' }).click();
  await page.getByRole('button', { name: 'Voir la réponse' }).click();
  await shot(page, '15b-review');
  await page.getByRole('button', { name: 'Je savais' }).click();
  await page.getByRole('button', { name: 'Voir la réponse' }).click();
  await page.getByRole('button', { name: 'J’ai hésité' }).click();
  await page.getByRole('button', { name: 'Quitter la révision' }).click();
  await page.getByRole('button', { name: 'Progrès' }).click();
  await page.getByRole('button', { name: 'Voir mes mots' }).click();
  await shot(page, '15c-my-words');
  await page.getByRole('button', { name: '‹ Progrès' }).click();
  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await page.setViewportSize({ width: size.width, height: 1500 });
  await shot(page, '15b-home-streak-full');
  await page.setViewportSize(size);

  await page.getByRole('button', { name: 'Collection' }).click();
  await shot(page, '15c-collection');

  await page.getByRole('button', { name: 'Historique' }).click();
  await shot(page, '16-history');

  await page.getByRole('button', { name: 'Réglages' }).click();
  await shot(page, '17-settings');
  await page.getByRole('button', { name: 'Dimanche' }).click();
  await page.setViewportSize({ width: size.width, height: 1900 });
  await shot(page, '17b-settings-full');
  await page.setViewportSize(size);
});

test('teacher note on a lesson written by the AI', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  const plan = {
    assessment:
      'Tu es à l’aise avec les salutations, mais « en » et « ett » te coûtent encore des points et tes phrases restent très courtes. Aujourd’hui on commande au café : tu reverras le genre des noms et tu écriras trois phrases de suite.',
    theme: 'Au café',
    memory: { learner: [], teaching: ['Genre des noms fragile.'], threads: [] },
  };
  const lesson = {
    title: 'På kafé',
    theme: 'Commander au café',
    objectives: ['Commander une boisson', 'Revoir en / ett'],
    topics: ['café'],
    vocabulary: [{ target: 'kaffe', native: 'café' }],
    exercises: [
      { type: 'note', prompt: 'À retenir', title: 'Jag vill ha…', body: 'Jag vill ha en kaffe = je voudrais un café.', examples: [] },
      { type: 'multiple_choice', prompt: 'Que veut dire « kaffe » ?', options: ['café', 'thé'], answer: 0, explanation: 'kaffe = café.' },
    ],
  };
  let hold: (() => void) | undefined;
  await page.route('https://api.anthropic.com/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const isPlan = String(request.postDataJSON().messages[0].content).startsWith('Avant d');
    if (isPlan) await new Promise<void>((resolve) => (hold = resolve));
    const text = JSON.stringify(isPlan ? plan : lesson);
    await route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
    });
  });
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
  await page.goto('/');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Clé API Claude').fill('sk-ant-test-key');
  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByText(/relit ton parcours/)).toBeVisible();
  await shot(page, '18-home-reflecting');
  hold!();
  await expect(page.getByText('Le mot du professeur')).toBeVisible();
  await shot(page, '19-home-teacher-note');
});

test('listening exercises', async ({ page }) => {
  await page.goto('/#gallery');
  const cases = ['listening, multiple choice', 'listening, answered', 'dictation', 'dictation, partial', 'news', 'news, answered'];
  for (const [i, name] of cases.entries()) {
    await page.locator(`[data-case="${name}"]`).screenshot({ path: `${DIR}/26${'abcdef'[i]}-${name.replace(/[, ]+/g, '-')}.png` });
  }
});

test('component gallery', async ({ page }) => {
  await page.goto('/#gallery');
  await expect(page.locator('.gallery section')).toHaveCount(47);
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
