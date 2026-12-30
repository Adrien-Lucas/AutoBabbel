// Draws the app's logo in each of its colours and renders the images the web
// app and the Android app need. Usage: node scripts/make-icons.mjs
//
// The logo is a speech bubble on a field of letters from many writing systems.
// It exists once per language learned, in that language's colours and with a
// greeting in it, and once for several languages at a time (`all`).
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url).pathname;

export const LOGOS = {
  sv: { main: '#1d63d6', deep: '#154aa3', accent: '#ffc93c', word: 'Hej!' },
  en: { main: '#1f2f7a', deep: '#141f57', accent: '#ff6b6b', word: 'Hi!' },
  fr: { main: '#4338ca', deep: '#3127a0', accent: '#ff7d92', word: 'Oui !' },
  all: { main: '#6d3fd1', deep: '#4a2a9c', accent: '#3ad1b5', word: '' },
};

// Letter, x, y, size, turn: spread over the whole square, away from nothing in particular.
const GLYPHS = [
  ['文', 70, 110, 92, -12], ['A', 205, 86, 80, 8], ['Ω', 330, 100, 86, -6], ['あ', 448, 120, 90, 14],
  ['Ж', 52, 250, 84, 10], ['ñ', 470, 262, 88, -10], ['ع', 60, 400, 96, -8], ['é', 180, 470, 84, 12],
  ['字', 318, 462, 88, -14], ['ß', 446, 420, 86, 9], ['å', 256, 250, 70, 0], ['Я', 140, 180, 60, -18],
  ['λ', 392, 196, 64, 16], ['ö', 120, 330, 62, 14], ['ç', 400, 340, 62, -12],
];

const glyphs = (opacity) =>
  GLYPHS.map(([g, x, y, size, turn]) => `<text x="${x}" y="${y}" font-size="${size}" transform="rotate(${turn} ${x} ${y})" text-anchor="middle" dominant-baseline="central">${g}</text>`).join('');

const field = (c, size = 512) => `
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.main}"/><stop offset="1" stop-color="${c.deep}"/></linearGradient></defs>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <g fill="#fff" fill-opacity="0.17" font-family="DejaVu Sans, IPAGothic, FreeSans, sans-serif" font-weight="700" transform="scale(${size / 512})">${glyphs()}</g>`;

/** The two bubbles, drawn in a 512 square. */
const bubbles = (c) => `
  <path d="M300 300h112a30 30 0 0 1 30 30v62a30 30 0 0 1-30 30h-14v38l-40-38h-58a30 30 0 0 1-30-30v-62a30 30 0 0 1 30-30z" fill="${c.accent}"/>
  <path d="M112 108h256a40 40 0 0 1 40 40v130a40 40 0 0 1-40 40H222l-62 58v-58h-48a40 40 0 0 1-40-40V148a40 40 0 0 1 40-40z" fill="#fff"/>
  ${
    c.word
      ? `<text x="240" y="216" font-size="${c.word.length > 4 ? 96 : 112}" font-family="Inter, DejaVu Sans, sans-serif" font-weight="800" fill="${c.main}" text-anchor="middle" dominant-baseline="central">${c.word}</text>`
      : [176, 240, 304].map((x) => `<circle cx="${x}" cy="213" r="21" fill="${c.main}"/>`).join('')
  }`;

export const logo = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${field(c)}${bubbles(c)}</svg>`;
// Android cuts its own shape out of a larger square: only the middle two thirds are sure to show.
const androidBack = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${field(c)}</svg>`;
const androidFront = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(0.8) translate(-256 -262)">${bubbles(c)}</g></svg>`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const browser = await chromium.launch();
  const render = async (svg, size, path, transparent = false) => {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: root + path, omitBackground: transparent });
    await page.close();
  };
  mkdirSync(root + 'public/icons', { recursive: true });
  mkdirSync(root + 'android/app/src/main/res/drawable-nodpi', { recursive: true });
  for (const [name, colours] of Object.entries(LOGOS)) {
    await render(logo(colours), 192, `public/icons/${name}.png`);
    await render(androidBack(colours), 432, `android/app/src/main/res/drawable-nodpi/ic_bg_${name}.png`);
    await render(androidFront(colours), 432, `android/app/src/main/res/drawable-nodpi/ic_fg_${name}.png`, true);
  }
  // What a browser installs: the logo for several languages.
  writeFileSync(root + 'public/icon.svg', logo(LOGOS.all) + '\n');
  await render(logo(LOGOS.all), 192, 'public/icon-192.png');
  await render(logo(LOGOS.all), 512, 'public/icon-512.png');
  await browser.close();
}
