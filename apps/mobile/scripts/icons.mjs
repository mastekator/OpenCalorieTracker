// Renders the app icons and splash screens from the SVGs in ../icons (design OCT-164).
// Run from the repository root after changing an SVG: node apps/mobile/scripts/icons.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = (name) => readFileSync(join(root, 'icons', `${name}.svg`), 'utf8');
const ios = join(root, 'ios/App/App/Assets.xcassets');
const res = join(root, 'android/app/src/main/res');
const BG = { light: '#E5F5EC', dark: '#0E1110' };
// The same mark on a 108 dp adaptive canvas: the safe zone is the inner 66 dp.
const mono = svg('mono')
  .replace('viewBox="0 0 100 100"', 'viewBox="0 0 108 108"')
  .replace('translate(12 14) scale(.76)', 'translate(23 25) scale(.62)');
// The mark alone, without the background square, for the splash screens.
const mark = (theme) => svg(theme).replace(/<rect[^>]*\/>/, '');

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(file, w, h, body, background = 'transparent') {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(
    `<style>*{margin:0}html,body{width:${w}px;height:${h}px;background:${background};display:grid;place-items:center;overflow:hidden}svg{display:block}</style>${body}`,
  );
  await page.screenshot({
    path: file,
    omitBackground: background === 'transparent',
  });
}
const fill = (s, w, h = w) =>
  s.replace('<svg ', `<svg width="${w}" height="${h}" `);

// iOS: one 1024 px icon per appearance.
await render(
  `${ios}/AppIcon.appiconset/AppIcon-512@2x.png`,
  1024,
  1024,
  fill(svg('light'), 1024),
);
await render(
  `${ios}/AppIcon.appiconset/AppIcon-dark.png`,
  1024,
  1024,
  fill(svg('dark'), 1024),
);
await render(
  `${ios}/AppIcon.appiconset/AppIcon-tinted.png`,
  1024,
  1024,
  fill(svg('mono'), 1024),
  '#000',
);

// The launch screen fills the phone with a 1366 pt square, so ~1/3 of its side ends up ~150 pt wide.
for (const theme of ['light', 'dark'])
  await render(
    `${ios}/Splash.imageset/splash-${theme}.png`,
    2732,
    2732,
    fill(mark(theme), 900),
    BG[theme],
  );

// Android: legacy icons, adaptive layers and the pre-12 splash per density.
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const splash = {
  mdpi: [320, 480],
  hdpi: [480, 800],
  xhdpi: [720, 1280],
  xxhdpi: [960, 1600],
  xxxhdpi: [1280, 1920],
};
for (const [d, k] of Object.entries(densities)) {
  const icon = 48 * k;
  const layer = 108 * k;
  await render(
    `${res}/mipmap-${d}/ic_launcher.png`,
    icon,
    icon,
    fill(svg('light'), icon),
  );
  await render(
    `${res}/mipmap-${d}/ic_launcher_round.png`,
    icon,
    icon,
    `<div style="border-radius:50%;overflow:hidden">${fill(svg('light'), icon)}</div>`,
  );
  await render(
    `${res}/mipmap-${d}/ic_launcher_foreground.png`,
    layer,
    layer,
    fill(svg('android-foreground'), layer),
  );
  await render(
    `${res}/mipmap-${d}/ic_launcher_monochrome.png`,
    layer,
    layer,
    fill(mono, layer),
  );
  const [w, h] = splash[d];
  for (const [orient, W, H] of [
    ['port', w, h],
    ['land', h, w],
  ])
    for (const theme of ['light', 'dark']) {
      const night = theme === 'dark' ? '-night' : '';
      await render(
        `${res}/drawable-${orient}${night}-${d}/splash.png`,
        W,
        H,
        fill(mark(theme), Math.round(Math.min(W, H) * 0.4)),
        BG[theme],
      );
    }
}
for (const theme of ['light', 'dark'])
  await render(
    `${res}/drawable${theme === 'dark' ? '-night' : ''}/splash.png`,
    480,
    320,
    fill(mark(theme), 128),
    BG[theme],
  );
await browser.close();
