import { expect, test } from '@playwright/test';
import { answer, body, footer, playThrough, reload, seedStreak, start, passStreak, unwrap } from './helpers';

test.use({ serviceWorkers: 'block' });

const FIRST = 'Hej! Se présenter';
const SECOND = 'Fika! Au café';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 5, 9, 0));
});

test('generate, play a perfect lesson, read the recap', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('lundi 5 janvier')).toBeVisible();
  await expect(page.getByText(/Aucune IA n’est branchée/)).toBeVisible();

  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: FIRST })).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();

  await playThrough(page, FIRST, () => 'right');

  await expect(page.getByLabel(/^Score : [\d,]+ sur 11$/)).toBeVisible();
  await expect(page.getByTestId('recap-summary')).toContainText('Sans faute');
  await expect(page.getByText('Tes erreurs')).toHaveCount(0);

  // The lesson's words are waiting: the recap invites to review them straight away.
  await expect(page.getByTestId('review-invite')).toBeVisible();
  await page.getByRole('button', { name: /^Réviser \d+ mots?$/ }).click();
  await expect(page.getByTestId('review-count')).toContainText('1 /');
  await page.goBack();
  await expect(page.getByText('Leçon terminée', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toHaveCount(0);
});

test('mistakes are corrected on the spot and listed in the recap', async ({ page }) => {
  await start(page);
  const wrong = new Set(['e2', 'e3', 'e6', 'e7']);

  for (;;) {
    const id = (await body(page).getAttribute('data-exercise'))!;
    const type = await body(page).getAttribute('data-type');
    await answer(page, FIRST, wrong.has(id) ? 'wrong' : 'right');
    if (type !== 'note') {
      const feedback = page.getByRole('status');
      await expect(feedback).toHaveAttribute('data-verdict', wrong.has(id) ? 'wrong' : 'correct');
      if (id === 'e2') await expect(feedback).toContainText('Bonne réponse : Tack');
      if (id === 'e6') await expect(feedback).toContainText('Bonne réponse : Jag kommer från Frankrike');
    }
    const finish = page.getByRole('button', { name: 'Terminer la leçon' });
    if (await finish.isVisible()) {
      await finish.click();
      break;
    }
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(body(page)).not.toHaveAttribute('data-exercise', id);
  }
  await passStreak(page);

  await expect(page.getByLabel(/^Score : [\d,]+ sur 11$/)).toBeVisible();
  await expect(page.locator('.mistake')).toHaveCount(4);
  await expect(page.locator('.mistake').nth(2)).toContainText('Je viens de France.');
  await expect(page.locator('.mistake').nth(2)).toContainText('Jag kommer från Frankrike');
  await expect(page.getByText('Pour progresser')).toBeVisible();

  // A Swedish word of a correction can be touched and revealed, as in a lesson.
  await page.locator('.mistake .expected').first().click({ position: { x: 14, y: 10 } });
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Tack');
  await sheet.getByRole('button', { name: 'Révéler' }).click();
  await expect(page.getByTestId('word-meaning')).toHaveText('merci');
  await sheet.getByRole('button', { name: 'Continuer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.tag')).toContainText([FIRST]);

  await page.getByText('Toutes tes réponses').click();
  await expect(page.locator('.answers li')).toHaveCount(11);
  // Three plain mistakes, and the matching exercise partly right: its pairs found at the first try are counted.
  await expect(page.locator('.answers .ko')).toHaveCount(3);
  await expect(page.locator('.answers li > .near')).toHaveCount(1);
  await expect(page.locator('.answers .tag.grade', { hasText: '4 paires sur 5 du premier coup' })).toHaveText(/^Presque/);
});

test('typing without the accent is flagged apart; the å key fixes it', async ({ page }) => {
  await start(page);
  // Go to the typed exercise (e7).
  while ((await body(page).getAttribute('data-exercise')) !== 'e7') {
    const id = (await body(page).getAttribute('data-exercise'))!;
    await answer(page, FIRST, 'right');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(body(page)).not.toHaveAttribute('data-exercise', id);
  }
  const input = page.getByRole('textbox');
  await input.pressSequentially('fr');
  await page.getByRole('button', { name: 'Insérer å' }).click();
  await expect(input).toBeFocused();
  await input.pressSequentially('n');
  await expect(input).toHaveValue('från');
  await input.press('Enter');
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  await page.getByRole('button', { name: 'Continuer' }).click();

  // Next typed exercise is e10: answer the previous one is done, check accent verdict on a fresh lesson instead.
  await expect(body(page)).toHaveAttribute('data-exercise', 'e8');
});

test('an accent slip gets the “almost” verdict', async ({ page }) => {
  await start(page);
  while ((await body(page).getAttribute('data-exercise')) !== 'e7') {
    const id = (await body(page).getAttribute('data-exercise'))!;
    await answer(page, FIRST, 'right');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(body(page)).not.toHaveAttribute('data-exercise', id);
  }
  await page.getByRole('textbox').fill('Fran');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'accent');
  await expect(page.getByRole('status')).toContainText('Presque');
  await expect(footer(page)).toHaveClass(/accent/);
});

test('progress survives a reload in the middle of a lesson', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await answer(page, FIRST, 'wrong');
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'wrong');

  await reload(page);
  await expect(page.getByRole('heading', { name: FIRST })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 'e2');
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'wrong');
  await expect(page.getByRole('radio').first()).toBeDisabled();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(body(page)).toHaveAttribute('data-exercise', 'e3');
});

test('the next day brings a different lesson; the first stays in the history', async ({ page }) => {
  await start(page);
  await playThrough(page, FIRST, () => 'right');
  await page.getByRole('button', { name: 'Terminer' }).click();

  await page.clock.setFixedTime(new Date(2026, 0, 6, 7, 30));
  await reload(page);
  await expect(page.getByText('mardi 6 janvier')).toBeVisible();
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await expect(page.getByRole('heading', { name: SECOND })).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await playThrough(page, SECOND, (id) => (id === 'e3' ? 'wrong' : 'right'));
  await expect(page.getByLabel(/^Score : [\d,]+ sur 11$/)).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();

  await page.getByRole('button', { name: 'Historique' }).click();
  const items = page.locator('.history-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText(SECOND);
  await expect(items.nth(0)).toContainText('10 / 11');
  await expect(items.nth(1)).toContainText(FIRST);
  await expect(items.nth(1)).toContainText('11 / 11');

  await items.nth(1).click();
  await expect(page.getByRole('heading', { name: FIRST })).toBeVisible();
  await expect(page.getByText('lundi 5 janvier')).toBeVisible();
  await page.getByRole('button', { name: 'Retour' }).click();
  await expect(page.getByRole('heading', { name: 'Historique' })).toBeVisible();
});

test('a second lesson the same day, and dropping one', async ({ page }) => {
  await start(page);
  await playThrough(page, FIRST, () => 'right');
  await page.getByRole('button', { name: 'Terminer' }).click();

  await page.getByRole('button', { name: 'Nouvelle leçon' }).click();
  await expect(page.getByRole('heading', { name: SECOND })).toBeVisible();

  // Dropping asks first, and survives a reload.
  await page.getByRole('button', { name: 'Abandonner cette leçon' }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Abandonner cette leçon' }).click();
  await page.getByRole('button', { name: 'Oui, abandonner' }).click();
  await expect(page.getByRole('button', { name: 'Nouvelle leçon' })).toBeVisible();
  await reload(page);
  await page.getByRole('button', { name: 'Historique' }).click();
  await expect(page.locator('.history-item')).toHaveCount(1);

  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await page.getByRole('button', { name: 'Nouvelle leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await playThrough(page, SECOND, () => 'right');
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Historique' }).click();
  const items = page.locator('.history-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText(SECOND);
  await expect(items.nth(1)).toContainText(FIRST);
});

test('settings persist and reset clears progress', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Quitter la leçon' }).click();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Mon niveau').selectOption('B1');
  await page.getByRole('button', { name: 'Longue' }).click();
  await page.getByLabel('Centres d’intérêt').fill('randonnée');

  await reload(page);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Mon niveau')).toHaveValue('B1');
  await expect(page.getByRole('button', { name: 'Longue' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Centres d’intérêt')).toHaveValue('randonnée');

  await page.getByRole('button', { name: 'Réinitialiser la progression' }).click();
  await page.getByRole('button', { name: 'Oui, tout effacer' }).click();
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Mon niveau')).toHaveValue('B1');
});

test('open answers are graded on the spot: wrong, corrected, and accepted free text', async ({ page }) => {
  await start(page);
  while ((await body(page).getAttribute('data-exercise')) !== 'e11') {
    const id = (await body(page).getAttribute('data-exercise'))!;
    await answer(page, FIRST, 'right');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(body(page)).not.toHaveAttribute('data-exercise', id);
  }

  // Translation, with the accent missing: graded by the (demo) AI as partial.
  await expect(page.getByText('Merci, au revoir !')).toBeVisible();
  await page.getByRole('textbox').fill('Tack, hej da');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'partial');
  await expect(page.getByRole('status')).toContainText('Bonne réponse : Tack, hej då!');
  await expect(footer(page)).toHaveClass(/partial/);
  await page.getByRole('button', { name: 'Continuer' }).click();

  // Error correction: the field starts with the faulty sentence.
  const field = page.getByRole('textbox');
  await expect(field).toHaveValue('Jag heter från Frankrike.');
  await field.fill('Jag kommer från Frankrike.');
  await page.getByRole('button', { name: 'Vérifier' }).click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  await page.getByRole('button', { name: 'Continuer' }).click();

  // Free writing: blocked until long enough, Swedish keys work in the text area.
  const check = page.getByRole('button', { name: 'Vérifier' });
  await page.getByRole('textbox').pressSequentially('Hej! Jag heter Anna');
  await expect(page.getByTestId('word-count')).toHaveText('4 / 6 mots');
  await expect(check).toBeDisabled();
  await page.getByRole('textbox').pressSequentially(' och jag kommer fr');
  await page.getByRole('button', { name: 'Insérer å' }).click();
  await page.getByRole('textbox').pressSequentially('n Frankrike.');
  await expect(page.getByRole('textbox')).toHaveValue('Hej! Jag heter Anna och jag kommer från Frankrike.');
  await check.click();
  await expect(page.getByRole('status')).toHaveAttribute('data-verdict', 'correct');
  await page.getByRole('button', { name: 'Terminer la leçon' }).click();
  await passStreak(page);

  await expect(page.getByLabel(/^Score : [\d,]+ sur 11$/)).toBeVisible();
  await expect(page.locator('.mistake')).toHaveCount(1);
  await expect(page.locator('.mistake')).toContainText('Tack, hej da');
  await expect(page.locator('.mistake')).toContainText('Tack, hej då!');
});

test('a streak builds day after day, with a reward each day and a calendar', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('streak-count')).toHaveText('0 jour');
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await playThrough(page, FIRST, () => 'right');
  // The first day of a streak has no reward: they start on the second.
  await expect(page.getByTestId('recap-hint')).toContainText('dès le 2ᵉ jour');
  await expect(page.getByRole('button', { name: /Récupérer ma récompense/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.getByTestId('streak-count')).toHaveText('1 jour');
  await expect(page.getByTestId('streak-goal')).toContainText('Palier 7 jours');
  await expect(page.getByTestId('streak-goal')).toContainText('encore 6 jours');
  // Six more days without a miss: the milestone falls on Sunday the 11th, in this week.
  await expect(page.locator('.cal-day.goal')).toHaveText('11');

  await page.clock.setFixedTime(new Date(2026, 0, 6, 8, 0));
  await reload(page);
  await expect(page.getByTestId('streak-count')).toHaveText('1 jour');
  await expect(page.getByText('Fais ta leçon aujourd’hui pour garder ta série.')).toBeVisible();
  await page.getByRole('button', { name: 'Générer la leçon' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await playThrough(page, SECOND, () => 'right');
  await expect(page.getByText('Ta récompense', { exact: true })).toHaveCount(0);
  // The words of the reward can be touched, as in a lesson. « Tack » was learnt on the first day.
  await page.getByRole('button', { name: /Récupérer ma récompense/ }).click();
  await page.getByRole('button', { name: 'Ouvrir le cadeau' }).click({ force: true });
  await expect(page.getByRole('heading', { name: 'Fika', exact: true })).toBeVisible();
  await page.locator('.unboxed p[lang="sv"]').getByText('Fika är en paus').click({ position: { x: 12, y: 10 } });
  await expect(page.getByRole('dialog', { name: 'Le mot Fika' })).toContainText('Fika');
  await page.getByRole('button', { name: 'Révéler' }).click();
  await expect(page.getByRole('dialog', { name: 'Le mot Fika' })).toContainText('Sans clé API');
  await page.locator('.sheet-back').click({ position: { x: 5, y: 5 } });
  await expect(page.getByRole('dialog', { name: 'Le mot Fika' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajouter à ma collection' }).click();
  await expect(page.getByTestId('streak-count')).toHaveText('2 jours');
  await expect(page.locator('.cal-day.done')).toHaveCount(2);

  await page.getByRole('button', { name: 'Collection' }).click();
  await expect(page.locator('.reward')).toHaveCount(1);
  await expect(page.locator('.reward')).toContainText('Fika');
  await page.locator('.reward p[lang="sv"]').click({ position: { x: 12, y: 10 } });
  await expect(page.getByRole('dialog', { name: 'Le mot Fika' })).toContainText('Fika');
  await page.locator('.sheet-back').click({ position: { x: 5, y: 5 } });

  // Two days later, one scheduled day was missed.
  await page.clock.setFixedTime(new Date(2026, 0, 8, 8, 0));
  await reload(page);
  await expect(page.getByTestId('streak-count')).toHaveText('0 jour');
  await expect(page.getByText('Record 2')).toBeVisible();
  await expect(page.locator('.cal-day.missed')).toHaveCount(1);
});

test('break days protect the streak', async ({ page }) => {
  await start(page);
  await playThrough(page, FIRST, () => 'right');
  await page.getByRole('button', { name: 'Terminer' }).click();

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Mardi' }).click();
  await page.getByLabel('Début de la pause').fill('2026-01-07');
  await page.getByLabel('Fin de la pause').fill('2026-01-08');
  await page.getByRole('button', { name: 'Ajouter cette pause' }).click();
  await expect(page.getByText('Du mercredi 7 janvier au jeudi 8 janvier')).toBeVisible();

  await page.clock.setFixedTime(new Date(2026, 0, 8, 8, 0));
  await reload(page);
  await expect(page.getByTestId('streak-count')).toHaveText('1 jour');
  await expect(page.getByText('Jour de pause : ta série est à l’abri.')).toBeVisible();

  await page.clock.setFixedTime(new Date(2026, 0, 9, 8, 0));
  await reload(page);
  await expect(page.getByTestId('streak-count')).toHaveText('1 jour');
  await expect(page.locator('.cal-day.break')).not.toHaveCount(0);
});

test('data can be exported to a file and restored after a wipe', async ({ page }) => {
  await page.goto('/');
  await seedStreak(page);
  await start(page);
  await playThrough(page, FIRST, () => 'right');
  await unwrap(page, 'Fika');
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Clé API Claude').fill('sk-ant-secret-key');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exporter mes données' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('autobabbel-2026-01-05.json');
  await expect(page.getByRole('status')).toContainText('1 leçon, 1 récompense');
  const path = await download.path();
  const text = (await import('node:fs')).readFileSync(path, 'utf8');
  expect(text).not.toContain('sk-ant-secret-key');
  expect(text).toContain(FIRST);

  await page.getByRole('button', { name: 'Réinitialiser la progression' }).click();
  await page.getByRole('button', { name: 'Oui, tout effacer' }).click();
  await expect(page.getByTestId('streak-count')).toHaveText('0 jour');

  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByLabel('Fichier de sauvegarde').setInputFiles({ name: 'nope.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByRole('alert')).toHaveText('Ce fichier n’est pas une sauvegarde AutoBabbel.');

  await page.getByLabel('Fichier de sauvegarde').setInputFiles(path);
  await expect(page.getByTestId('backup-summary')).toContainText('1 leçon, 1 récompense');
  await page.getByRole('button', { name: 'Oui, restaurer' }).click();
  await expect(page.getByRole('status')).toHaveText('Sauvegarde restaurée.');
  await expect(page.getByLabel('Clé API Claude')).toHaveValue('sk-ant-secret-key');

  await page.getByRole('button', { name: 'Leçon', exact: true }).click();
  await expect(page.getByTestId('streak-count')).toHaveText('2 jours');
  await page.getByRole('button', { name: 'Collection' }).click();
  await expect(page.getByRole('heading', { name: 'Fika', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Historique' }).click();
  await expect(page.locator('.history-item')).toContainText(FIRST);
});

test.describe('first launch', () => {
  // A device where nothing was ever saved, and without the mark that keeps the other tests on the home screen.
  test.use({ storageState: { cookies: [], origins: [] }, locale: 'en-GB' });

  test('asks a few questions, then opens the app set up as answered', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to AutoBabbel' })).toBeVisible();
    await page.getByRole('button', { name: /Français/ }).click();
    await expect(page.getByRole('heading', { name: 'Bienvenue dans AutoBabbel' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('button', { name: /Suédois/ }).click();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('button', { name: /Longue/ }).click();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('button', { name: 'dim.' }).click();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('button', { name: 'Commencer au niveau A1' }).click();
    await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();

    // The questions do not come back.
    await reload(page);
    await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
    await expect(page.getByTestId('onboarding')).toHaveCount(0);
    await page.getByRole('button', { name: 'Réglages' }).click();
    await expect(page.getByRole('button', { name: 'Longue' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('on an iPhone, in a Safari tab', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  });

  test('the home screen says how to install the app, until put off', async ({ page }) => {
    await page.goto('/');
    const guide = page.locator('.ios-install');
    await expect(guide).toContainText('Sur l’écran d’accueil');
    await guide.getByRole('button', { name: 'Continuer dans le navigateur' }).click();
    await expect(guide).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
    await expect(guide).toHaveCount(0);
  });
});
