// Draws the app's logo in each of its colours and renders the images the web
// app and the Android app need. Usage: node scripts/make-icons.mjs
//
// The logo is a speech bubble. For a language learned it sits on that
// language's flag; for several languages at a time (`all`) it sits on a field
// of letters from many writing systems.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url).pathname;

export const LOGOS = {
  sv: {
    main: '#1d63d6',
    // The Swedish flag.
    flag: '<rect width="512" height="512" fill="#1d63d6"/><rect x="150" width="84" height="512" fill="#ffc93c"/><rect y="214" width="512" height="84" fill="#ffc93c"/>',
  },
  en: {
    main: '#1f2f7a',
    // The Union Jack, fitted to a square.
    flag:
      '<rect width="512" height="512" fill="#1f2f7a"/>' +
      '<path d="M0 0L512 512M512 0L0 512" stroke="#fff" stroke-width="104"/>' +
      '<path d="M0 0L512 512M512 0L0 512" stroke="#d6283c" stroke-width="40"/>' +
      '<path d="M256 0V512M0 256H512" stroke="#fff" stroke-width="150"/>' +
      '<path d="M256 0V512M0 256H512" stroke="#d6283c" stroke-width="90"/>',
  },
  fr: {
    main: '#2440b3',
    // The French flag.
    flag: '<rect width="171" height="512" fill="#2440b3"/><rect x="171" width="170" height="512" fill="#fff"/><rect x="341" width="171" height="512" fill="#e8394a"/>',
  },
  all: { main: '#6d3fd1', deep: '#4a2a9c' },
};

// Letter, x, y, size, turn: spread over the whole square, away from nothing in particular.
const GLYPHS = [
  ['文', 70, 110, 92, -12], ['A', 205, 86, 80, 8], ['Ω', 330, 100, 86, -6], ['あ', 448, 120, 90, 14],
  ['Ж', 52, 250, 84, 10], ['ñ', 470, 262, 88, -10], ['ع', 60, 400, 96, -8], ['é', 180, 470, 84, 12],
  ['字', 318, 462, 88, -14], ['ß', 446, 420, 86, 9], ['å', 256, 250, 70, 0], ['Я', 140, 180, 60, -18],
  ['λ', 392, 196, 64, 16], ['ö', 120, 330, 62, 14], ['ç', 400, 340, 62, -12],
];

const glyphs = () =>
  GLYPHS.map(([g, x, y, size, turn]) => `<text x="${x}" y="${y}" font-size="${size}" transform="rotate(${turn} ${x} ${y})" text-anchor="middle" dominant-baseline="central">${g}</text>`).join('');

const field = (c) =>
  c.flag ??
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.main}"/><stop offset="1" stop-color="${c.deep}"/></linearGradient></defs>
  <rect width="512" height="512" fill="url(#g)"/>
  <g fill="#fff" fill-opacity="0.2" font-family="DejaVu Sans, IPAGothic, FreeSans, sans-serif" font-weight="700">${glyphs()}</g>`;

/** The bubble with its three dots, drawn in a 512 square, with a soft shadow so it stands out on a white stripe. */
const bubble = (c) => `
  <path d="M132 136h248a40 40 0 0 1 40 40v130a40 40 0 0 1-40 40H250l-66 60v-60h-52a40 40 0 0 1-40-40V176a40 40 0 0 1 40-40z" fill="#0b1533" fill-opacity="0.28" transform="translate(0 12)"/>
  <path d="M132 136h248a40 40 0 0 1 40 40v130a40 40 0 0 1-40 40H250l-66 60v-60h-52a40 40 0 0 1-40-40V176a40 40 0 0 1 40-40z" fill="#fff" stroke="#0b1533" stroke-opacity="0.22" stroke-width="5"/>
  ${[192, 256, 320].map((x) => `<circle cx="${x}" cy="241" r="21" fill="${c.main}"/>`).join('')}`;

export const logo = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${field(c)}${bubble(c)}</svg>`;
// Android cuts its own shape out of a larger square: only the middle two thirds are sure to show.
const androidBack = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${field(c)}</svg>`;
const androidFront = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(0.9) translate(-256 -262)">${bubble(c)}</g></svg>`;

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
