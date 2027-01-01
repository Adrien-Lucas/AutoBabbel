// Draws the notification icon: a rounded speech bubble with two glyphs cut out, white on nothing,
// as Android wants its status-bar icons. Run with `node scripts/make-notification-icon.mjs`.
// The glyphs are drawn with the fonts of the machine it runs on.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BUBBLE = 'M8 2.5h8c3.3 0 6 2.7 6 6v5c0 3.3-2.700 6-6 6H9.5L4 22.5V18c-1.300-1.100-2-2.700-2-4.500v-5c0-3.300 2.700-6 6-6z';
const FONT = 'font-family="Arial,Helvetica,Noto Sans CJK JP,sans-serif" font-weight="900"';
const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">
  <mask id="m"><rect width="24" height="24" fill="#fff"/>
    <text x="8.2" y="14.6" text-anchor="middle" ${FONT} font-size="9.5" fill="#000">A</text>
    <text x="15.7" y="14.3" text-anchor="middle" ${FONT} font-size="8.5" fill="#000">文</text>
  </mask>
  <path fill="#fff" mask="url(#m)" d="${BUBBLE}"/>
</svg>`;

const res = 'android/app/src/main/res';
const outputs = [
  [24, `${res}/drawable-mdpi/ic_stat_lesson.png`],
  [36, `${res}/drawable-hdpi/ic_stat_lesson.png`],
  [48, `${res}/drawable-xhdpi/ic_stat_lesson.png`],
  [72, `${res}/drawable-xxhdpi/ic_stat_lesson.png`],
  [96, `${res}/drawable-xxxhdpi/ic_stat_lesson.png`],
  [96, 'public/badge-96.png'],
];

const browser = await chromium.launch();
for (const [size, path] of outputs) {
  mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(size)}</body>`);
  await page.screenshot({ path, omitBackground: true });
  await page.close();
}
await browser.close();
