import { expect, test } from '@playwright/test';
import { reload, start } from './helpers';

test('is installable: manifest, icons and theme colour', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(href!, page.url()).href)).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('./');
  expect(manifest.lang).toBe('fr');
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons) {
    const response = await request.get(`/${icon.src}`);
    expect(response.ok(), icon.src).toBe(true);
  }
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', /#/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
});

test('works offline after the first visit, with data intact', async ({ page, context }) => {
  await start(page);
  await page.getByRole('button', { name: 'Continuer' }).click();
  // Wait until the service worker has cached the shell and controls the page.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await reload(page);
  await expect(page.getByRole('heading', { name: 'Hej! Se présenter' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('radio', { name: 'Tack' })).toBeVisible();
});

test('the app shell stays small', async ({ page }) => {
  const sizes: number[] = [];
  page.on('response', async (response) => {
    const url = response.url();
    if (/\.(js|css)$/.test(url)) sizes.push((await response.body()).length);
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Générer la leçon' })).toBeVisible();
  const total = sizes.reduce((a, b) => a + b, 0);
  // Uncompressed JS + CSS needed to start. The AI SDK is loaded only on demand.
  expect(total).toBeLessThan(166_000);
});

for (const width of [320, 412]) {
  test(`fits a ${width}px wide screen without sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await start(page);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (let i = 0; i < 6; i++) {
      expect(await overflow(), `exercise ${i}`).toBeLessThanOrEqual(0);
      // The main action must always be reachable without scrolling.
      await expect(page.locator('.player-foot .btn')).toBeInViewport({ ratio: 1 });
      const tiles = await page.locator('.player-body button').all();
      for (const tile of tiles) {
        const box = await tile.boundingBox();
        if (box) expect(box.height, 'tap target height').toBeGreaterThanOrEqual(44);
      }
      const type = await page.locator('.player-body').getAttribute('data-type');
      if (type !== 'note') break;
      await page.getByRole('button', { name: 'Continuer' }).click();
    }
  });
}

test('keeps the code of every screen, so one never opened still opens once its file is gone from the site', async ({ page, context }) => {
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  // A few seconds after the start, the rest of this version's code is fetched and kept.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const held = (await (await caches.open('autobabbel-v1')).keys()).map((r) => r.url);
          const files: string[] = await (await fetch('./assets.json')).json();
          return files.every((file) => held.includes(new URL(file, location.href).href));
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  // Offline stands for a new version online: this version's files cannot be fetched any more.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Progrès' }).click();
  await expect(page.getByRole('heading', { name: 'Progrès' })).toBeVisible();
  await page.getByRole('button', { name: 'Réglages' }).click();
  await expect(page.getByRole('slider')).toBeVisible();
});
