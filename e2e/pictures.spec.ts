import { expect, test } from '@playwright/test';

// Requests made by the page, not by its service worker, so that the test can answer them.
test.use({ serviceWorkers: 'block' });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('pictures are looked up, shown, and done without when a service is down', async ({ page }) => {
  const asked: string[] = [];
  // Tests never reach the real services unless they ask to: here they are played by the test.
  await page.addInitScript(() => localStorage.setItem('autobabbel-pictures-live', '1'));
  await page.route(/www\.wikidata\.org/, (route) => {
    const title = new URL(route.request().url()).searchParams.get('titles') ?? '';
    asked.push(title);
    const file = title === 'Shoulder' ? 'Shoulder.jpg' : undefined;
    return route.fulfill({ json: file ? { entities: { Q1: { claims: { P18: [{ mainsnak: { datavalue: { value: file } } }] } } } } : { entities: {} } });
  });
  await page.route(/commons\.wikimedia\.org/, (route) =>
    route.fulfill({ json: { query: { pages: { 1: { imageinfo: [{ thumburl: 'https://upload.wikimedia.org/test/shoulder.png', extmetadata: { Artist: { value: '<b>Ann</b>' }, LicenseShortName: { value: 'CC BY 4.0' } } }] } } } } }),
  );
  await page.route(/api\.arasaac\.org/, (route) => {
    const keyword = decodeURIComponent(route.request().url().split('/').pop() ?? '');
    // The service has no pictogram of a bike lane, and is down for prescriptions.
    if (keyword === 'bike lane') return route.fulfill({ status: 404, json: [] });
    if (keyword === 'prescription') return route.abort();
    return route.fulfill({ json: [{ _id: 2368 }] });
  });
  await page.route(/upload\.wikimedia\.org|static\.arasaac\.org/, (route) => route.fulfill({ body: PNG, contentType: 'image/png' }));

  await page.goto('/#gallery');

  const choice = page.locator('[data-case="picture choice"]');
  await expect(choice.getByRole('radio')).toHaveCount(4);
  await expect(choice.getByRole('radio', { name: 'Image 1' })).toBeVisible();
  await expect(choice.getByTestId('picture')).toHaveCount(4);
  await expect(choice.getByText('une épaule')).toHaveCount(0);

  const answered = page.locator('[data-case="picture choice, answered"]');
  await expect(answered.locator('.pic-choice b', { hasText: 'une épaule' })).toBeVisible();
  await expect(answered.getByText(/Ann · CC BY 4\.0 · Wikimedia Commons/)).toBeVisible();

  // Nothing found for the picture above the question: the question stands on its own.
  const question = page.locator('[data-case="picture above a question"]');
  await expect(question.getByText('Qu’est-ce que c’est ?')).toBeVisible();
  await expect(question.getByTestId('picture')).toHaveCount(0);

  // Three of the four pictured words have their picture; the fourth keeps its place on the board.
  const note = page.locator('[data-case="note with pictured words"]');
  await expect(note.locator('.word-board li')).toHaveCount(4);
  await expect(note.getByTestId('picture')).toHaveCount(3);
  await expect(note.locator('.examples')).toContainText('Jag har ont i halsen.');

  expect(asked).toContain('Shoulder');
});

test('without the test’s say-so, an automated browser asks no picture service', async ({ page }) => {
  let calls = 0;
  await page.route(/wikidata|wikimedia|arasaac/, (route) => {
    calls += 1;
    return route.abort();
  });
  await page.goto('/#gallery');
  const choice = page.locator('[data-case="picture choice"]');
  await expect(choice.getByRole('radio', { name: 'une épaule' })).toBeVisible();
  expect(calls).toBe(0);
});
