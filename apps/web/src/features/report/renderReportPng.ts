import type { DayState } from '@oct/shared';
import { capital, columnOf, dateFormat, utc } from './format';
import type { ReportMode } from './period';
import { shareMeta, type ShareFormat, type ShareView } from './share';

const COLORS = [
  'bg',
  'surface',
  'surface-2',
  'border-strong',
  'text',
  'text-secondary',
  'accent',
  'on-accent',
  'accent-soft',
  'warning',
  'warning-soft',
] as const;
type Palette = Record<(typeof COLORS)[number], string>;

/**
 * The light theme's token values: the plain `:root` rule of tokens.css, outside
 * `@media` and `[data-theme]`, so the picture is light whatever the screen shows.
 */
export function lightTokens() {
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // another origin's sheet
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSStyleRule) || rule.selectorText !== ':root')
        continue;
      const get = (name: string) => rule.style.getPropertyValue(name).trim();
      if (!get('--color-bg')) continue;
      return {
        font: get('--font-sans'),
        color: Object.fromEntries(
          COLORS.map((c) => [c, get(`--color-${c}`)]),
        ) as Palette,
      };
    }
  }
  return null;
}

/** The picture is laid out at 360 × 640 (OCT-153 4.2 at 1/3) and drawn 3×. */
const W = 360;
const H = 640;
const SCALE = 3;
const PAD = 18;
const INNER = W - PAD * 2;
const GAP = 8;
const CAL_MAX = 240;

type Ctx = CanvasRenderingContext2D;

function roundRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Lines of `text` within `width`; the last kept line ends with «…» when cut. */
function wrap(ctx: Ctx, text: string, width: number, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = kept[max - 1]!;
  while (last && ctx.measureText(`${last}…`).width > width)
    last = last.slice(0, -1);
  kept[max - 1] = `${last.trimEnd()}…`;
  return kept;
}

/** check / arrow-up / arrow-down / minus, as on the screen's calendar (2.1). */
function icon(ctx: Ctx, state: DayState, cx: number, cy: number, s: number) {
  const h = s / 2;
  ctx.beginPath();
  if (state === 'in') {
    ctx.moveTo(cx - h, cy);
    ctx.lineTo(cx - h / 3, cy + h * 0.6);
    ctx.lineTo(cx + h, cy - h * 0.6);
  } else if (state === 'above' || state === 'below') {
    const d = state === 'above' ? -1 : 1;
    ctx.moveTo(cx, cy - d * h);
    ctx.lineTo(cx, cy + d * h);
    ctx.moveTo(cx - h * 0.7, cy + d * h * 0.3);
    ctx.lineTo(cx, cy + d * h);
    ctx.lineTo(cx + h * 0.7, cy + d * h * 0.3);
  } else if (state === 'none') {
    ctx.moveTo(cx - h * 0.7, cy);
    ctx.lineTo(cx + h * 0.7, cy);
  }
  ctx.stroke();
}

/** A calendar cell or legend swatch: fill, hatch for «above», dashes for «no data». */
function cell(
  ctx: Ctx,
  c: Palette,
  state: DayState,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  if (state === 'none') {
    ctx.setLineDash([2, 1.5]);
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = c['border-strong'];
    ctx.stroke();
  } else {
    ctx.fillStyle =
      state === 'in'
        ? c['accent-soft']
        : state === 'above'
          ? c['warning-soft']
          : c['surface-2'];
    ctx.fill();
    if (state === 'above') {
      ctx.clip();
      ctx.strokeStyle = c.warning;
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 1.4;
      for (let i = -h; i < w; i += 4) {
        ctx.beginPath();
        ctx.moveTo(x + i, y + h);
        ctx.lineTo(x + i + h, y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

const ink = (c: Palette, state: DayState) =>
  state === 'in' ? c.accent : state === 'above' ? c.warning : c.text;

type Options = {
  view: ShareView;
  title: string;
  mode: ReportMode;
  locale: string;
  fmt: ShareFormat;
};

/** The report as a 1080 × 1920 PNG on Canvas 2D (ADR-0030 §6, OCT-153 4.2): always light, system font. */
export async function renderReportPng({
  view,
  title,
  mode,
  locale,
  fmt,
}: Options) {
  const { t, num } = fmt;
  const tokens = lightTokens();
  if (!tokens) throw new Error('No :root tokens');
  const { color: c, font: family } = tokens;
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';
  const font = (size: number, weight = 400) => {
    ctx.font = `${weight} ${size}px ${family}`;
  };
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  let y = PAD;
  const text = (
    s: string,
    size: number,
    weight: number,
    fill: string,
    x = PAD,
  ) => {
    font(size, weight);
    ctx.fillStyle = fill;
    ctx.fillText(s, x, y);
  };

  // Head.
  text(t('report.share.kicker').toUpperCase(), 9, 700, c.accent);
  y += 14;
  text(title, 22, 700, c.text);
  y += 28;
  text(shareMeta(view, fmt), 10, 400, c['text-secondary']);
  y += 12 + GAP;

  // Calendar: Monday-first weeks of the period, the weekday names on top.
  const states = view.days.map((d) =>
    view.norm || d.state === 'none' ? d.state : 'has',
  );
  const lead = view.days.length ? columnOf(view.days[0]!.date) : 0;
  const rows = Math.ceil((lead + view.days.length) / 7);
  const cg = 3;
  const cw = (INNER - cg * 6) / 7;
  const ch = Math.min(cw, (CAL_MAX - cg * (rows - 1)) / rows);
  const weekday = dateFormat(locale, { weekday: 'short' });
  font(8, 500);
  ctx.fillStyle = c['text-secondary'];
  ctx.textAlign = 'center';
  for (let i = 0; i < 7; i++)
    ctx.fillText(
      capital(weekday.format(utc(`2024-01-0${i + 1}`))), // 1 Jan 2024 is a Monday
      PAD + i * (cw + cg) + cw / 2,
      y,
    );
  y += 12;
  view.days.forEach((d, i) => {
    const state = states[i]!;
    const col = (lead + i) % 7;
    const row = Math.floor((lead + i) / 7);
    const x = PAD + col * (cw + cg);
    const top = y + row * (ch + cg);
    cell(ctx, c, state, x, top, cw, ch, 4);
    const big = ch >= 26;
    font(Math.min(8.5, ch * 0.45), 600);
    ctx.fillStyle = state === 'none' ? c['text-secondary'] : ink(c, state);
    ctx.textBaseline = 'middle';
    ctx.fillText(
      String(Number(d.date.slice(8))),
      x + cw / 2,
      top + (big ? ch * 0.36 : ch / 2),
    );
    if (big && state !== 'has') {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      icon(ctx, state, x + cw / 2, top + ch * 0.7, 7);
    }
    ctx.textBaseline = 'top';
  });
  ctx.textAlign = 'left';
  y += rows * (ch + cg) - cg + 6;

  // Legend: only the states the picture can show.
  const legend: DayState[] = view.norm
    ? ['in', 'above', 'below', 'none']
    : ['has', 'none'];
  let lx = PAD;
  font(7.5);
  for (const state of legend) {
    const label = t(`report.legend.${state === 'has' ? 'plain' : state}`);
    cell(ctx, c, state, lx, y, 10, 10, 2);
    ctx.fillStyle = c['text-secondary'];
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + 13, y + 5);
    ctx.textBaseline = 'top';
    lx += 13 + ctx.measureText(label).width + 8;
  }
  y += 10 + GAP;

  // Three numbers: average, total, macros.
  if (view.average) {
    const avg = view.average;
    const stats = [
      [t('report.share.avg'), num(avg.kcal)],
      [t(`report.share.total.${mode}`), num(view.eaten)],
      [
        t('report.share.macros'),
        [avg.proteinG, avg.fatG, avg.carbsG].map(num).join('/'),
      ],
    ];
    const sw = (INNER - 12) / 3;
    stats.forEach(([label, value], i) => {
      const x = PAD + i * (sw + 6);
      ctx.fillStyle = c.surface;
      roundRect(ctx, x, y, sw, 34, 6);
      ctx.fill();
      font(7.5);
      ctx.fillStyle = c['text-secondary'];
      ctx.fillText(label!, x + 8, y + 6);
      font(13, 700);
      ctx.fillStyle = c.text;
      ctx.fillText(value!, x + 8, y + 16);
    });
    y += 34 + GAP;
  }

  // Sections on surface cards; the footer below them stays at the bottom.
  const foot = H - 14 - 10;
  const section = (
    heading: string,
    items: string[],
    marker: (i: number) => string,
  ) => {
    font(8.5);
    const wrapped = items.map((s) => wrap(ctx, s, INNER - 20 - 12, 3));
    const lines = wrapped.reduce((n, l) => n + l.length, 0);
    const h = 8 + 14 + lines * 11.5 + (items.length - 1) * 2 + 8;
    if (y + h > foot - GAP) return; // shortcut: a block that doesn't fit is left out; the text has it in full.
    ctx.fillStyle = c.surface;
    roundRect(ctx, PAD, y, INNER, h, 8);
    ctx.fill();
    let iy = y + 8;
    font(10, 700);
    ctx.fillStyle = c.text;
    ctx.fillText(heading, PAD + 10, iy);
    iy += 14;
    font(8.5);
    wrapped.forEach((ls, i) => {
      const m = marker(i);
      ctx.fillText(m, PAD + 10, iy);
      for (const l of ls) {
        ctx.fillText(l, PAD + (m ? 22 : 10), iy);
        iy += 11.5;
      }
      iy += 2;
    });
    y += h + GAP;
  };
  if (view.happened.length)
    section(t('report.ai.happened'), view.happened, () => '•');
  if (view.dishes.length)
    section(
      t('report.share.dishes'),
      [view.dishes.map((d) => `${d.name} ×${num(d.times)}`).join(' · ')],
      () => '',
    );
  if (view.toTry.length)
    section(t('report.ai.to_try'), view.toTry, (i) => `${i + 1}.`);

  // Footer: disclaimer left, the app's mark and name right.
  font(7.5);
  ctx.fillStyle = c['text-secondary'];
  ctx.textBaseline = 'middle';
  ctx.fillText(t('report.disclaimer'), PAD, foot + 7);
  font(8.5, 700);
  const name = t('common.appName');
  const nx = W - PAD - ctx.measureText(name).width;
  ctx.fillStyle = c.text;
  ctx.fillText(name, nx, foot + 7);
  const mx = nx - 4 - 14;
  ctx.fillStyle = c.accent;
  roundRect(ctx, mx, foot, 14, 14, 4);
  ctx.fill();
  ctx.strokeStyle = c['on-accent'];
  ctx.lineWidth = 1;
  for (const r of [4.5, 2.2]) {
    ctx.beginPath();
    ctx.arc(mx + 7, foot + 7, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      'image/png',
    ),
  );
}
