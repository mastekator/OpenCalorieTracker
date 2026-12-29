// Redraws two text lines of the README data path image (docs/assets/readme/data-path-*.png), everything else stays pixel for pixel.
// Run: node build.mjs <path to playwright-core> [--check]   (--check redraws the old words, to compare with img/before-*.png)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.argv[2]);
const check = process.argv.includes('--check');
const words = check
  ? ['Sends out only photos and goal chats.', 'Nothing else leaves your server: no telemetry, no analytics, no ads.']
  : ['Sends out only what a feature needs.', 'Features that send data are optional. No telemetry, no analytics, no ads.'];
// Values of --color-surface, --color-surface-2 and --color-text-secondary in tokens.css.
const themes = { light: ['#FFFFFF', '#F1F4F2', '#5A6661'], dark: ['#171B19', '#212624', '#A4AFAA'] };
const here = new URL('.', import.meta.url).pathname;
const browser = await chromium.launch();
await Promise.all(Object.entries(themes).map(async ([theme, [card, bg, text]]) => {
  const page = await browser.newPage({ viewport: { width: 840, height: 271 }, deviceScaleFactor: 2 });
  const png = readFileSync(`${here}img/before-${theme}.png`).toString('base64');
  await page.setContent(`<body style="margin:0;-webkit-font-smoothing:antialiased"><svg width="840" height="271" style="display:block;font-family:-apple-system,BlinkMacSystemFont,sans-serif" fill="${text}">
    <image href="data:image/png;base64,${png}" width="840" height="271"/>
    <rect x="320" y="175" width="212" height="15" fill="${card}"/><rect x="200" y="221" width="440" height="17" fill="${bg}"/>
    <text x="322" y="186" font-size="11">${words[0]}</text>
    <text x="420" y="233" font-size="12" text-anchor="middle">${words[1]}</text></svg>`);
  await page.screenshot({ path: `${here}img/${check ? 'check' : 'after'}-${theme}.png`, omitBackground: true });
}));
await browser.close();
