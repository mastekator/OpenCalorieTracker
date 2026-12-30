// Draws img/og.png (1200x630), the link preview image. Run: node build.mjs <sprite.svg> <icon.svg> <playwright index.mjs>
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const [sprite, icon, playwright] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(playwright));
// The middle 630 px hold the icon and the name: some messengers crop the image to a square.
const FOOD = [
  ['salad', 24, 56, 240], ['coffee', 92, 372, 180], ['soup', 936, 56, 240], ['fruit-banana', 928, 372, 180],
];
const html = `<style>${readFileSync(`${dir}/tokens.css`, 'utf8')}</style><style>
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;position:relative;overflow:hidden;background:#E5F5EC;font-family:system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.disc{position:absolute;border-radius:50%;background:#F6EEE3;display:grid;place-items:center}
.disc svg{width:80%;height:80%}
.mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:36px}
.icon{width:210px;height:210px;border-radius:48px;overflow:hidden;background:#fff;padding:0}
.icon svg{display:block;width:100%;height:100%}
.name{font-size:58px;font-weight:700;letter-spacing:-.025em;color:#18211D}
</style><div hidden>${readFileSync(sprite, 'utf8')}</div>
${FOOD.map(([id, x, y, s]) => `<div class="disc" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px"><svg viewBox="0 0 48 48"><use href="#illo-${id}"/></svg></div>`).join('')}
<div class="mid"><div class="icon">${readFileSync(icon, 'utf8').replace('#E5F5EC"/>', '#FFFFFF"/>').replaceAll('stroke="#E5F5EC"', 'stroke="#FFFFFF"')}</div><div class="name">OpenCalorieTracker</div></div>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<!doctype html><html data-theme="light">${html}`);
await page.screenshot({ path: `${dir}/img/og.png` });
await browser.close();
