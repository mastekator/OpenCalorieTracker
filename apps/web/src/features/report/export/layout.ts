import type { DayState } from '@oct/shared';
import { capital, columnOf, dateFormat, utc } from '../format';
import {
  likelihoodOf,
  type Block,
  type ExportFormat,
  type Stat,
} from './exportDoc';
import { SEP } from '../../../i18n/translate';

const COLORS = [
  'bg',
  'surface',
  'surface-2',
  'separator',
  'border-strong',
  'text',
  'text-secondary',
  'accent',
  'on-accent',
  'accent-soft',
  'warning',
  'warning-soft',
  'protein',
  'burned',
] as const;
export type Palette = Record<(typeof COLORS)[number], string>;

export interface Theme {
  font: string;
  color: Palette;
}

/**
 * The light theme's token values: the plain `:root` rule of tokens.css, outside
 * `@media` and `[data-theme]`, so the picture is light whatever the screen shows.
 */
export function lightTokens(): Theme | null {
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

/** Blocks are laid out at 360 px, the width of a phone, and drawn larger. */
export const WIDTH = 360;
export const PAD = 20;
const CARD = 14;
const LINE = 1.35;
const COLUMN_GAP = 14;

/** The first frame of a story series: the head and the takeaway, set large. */
export interface Cover {
  type: 'cover';
  title: string;
  personal: string | null;
  text: string | null;
  note: string | null;
  stats: Stat[];
  disclaimer: string | null;
}

/** Two blocks side by side, on a page of the PDF; never cut. */
export interface Columns {
  type: 'columns';
  blocks: Block[];
}

type Ctx = CanvasRenderingContext2D;

/** A drawn line of text: the invisible text layer of the PDF is made of these. */
export interface Fragment {
  x: number;
  y: number;
  size: number;
  text: string;
  width: number;
}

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

/** Lines of `text` no wider than `width`; a longer word is cut between characters, nothing is dropped. */
export function wrap(ctx: Ctx, text: string, width: number) {
  const fits = (s: string) => ctx.measureText(s).width <= width;
  const lines: string[] = [];
  let line = '';
  // A non-breaking space stays inside its word.
  for (const word of text.split(/[ \t\n]+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && !fits(line + ch)) {
        lines.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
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

/** A calendar cell or legend swatch: fill, hatch for «above», dashes for «no food entries». */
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

type Style = {
  size?: number;
  weight?: number;
  color?: keyof Palette;
  align?: 'left' | 'right';
};

/** The height of a block drawn at `top`, with its left edge at `left`, and its lines of text. */
export function drawBlock(
  ctx: Ctx,
  block: Block | Cover | Columns,
  theme: Theme,
  f: ExportFormat,
  left = PAD,
  top = 0,
  inner = WIDTH - PAD * 2,
): { height: number; fragments: Fragment[] } {
  const { color: c, font: family } = theme;
  const fragments: Fragment[] = [];
  let y = top;
  /** While a card measures its content, nothing is painted. */
  let dry = false;
  const paint = (draw: () => void) => {
    if (!dry) draw();
  };
  const font = (size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${family}`;
  };
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  /** Wrapped text at `y`; moves `y` below it. */
  const text = (
    s: string,
    x: number,
    width: number,
    { size = 12, weight = 400, color = 'text', align = 'left' }: Style = {},
  ) => {
    font(size, weight);
    for (const line of wrap(ctx, s, width)) {
      const w = ctx.measureText(line).width;
      const at = align === 'right' ? x + width - w : x;
      // Half of the line's spare height above the glyphs.
      const ty = y + (size * (LINE - 1)) / 2;
      paint(() => {
        ctx.fillStyle = c[color];
        ctx.fillText(line, at, ty);
        fragments.push({ x: at, y: ty, size, text: line, width: w });
      });
      y += size * LINE;
    }
  };
  const widthOf = (s: string, size: number, weight: number) => {
    font(size, weight);
    return ctx.measureText(s).width;
  };
  const card = (
    fill: keyof Palette,
    x: number,
    w: number,
    body: () => void,
  ) => {
    const start = y;
    const was = dry;
    dry = true;
    body();
    const h = y - start;
    dry = was;
    y = start;
    paint(() => {
      ctx.fillStyle = c[fill];
      roundRect(ctx, x, start, w, h, 12);
      ctx.fill();
    });
    body();
  };
  const bar = (x: number, w: number, ratio: number, color: keyof Palette) =>
    paint(() => {
      ctx.fillStyle = c['surface-2'];
      roundRect(ctx, x, y, w, 4, 2);
      ctx.fill();
      if (ratio <= 0) return;
      ctx.fillStyle = c[color];
      roundRect(ctx, x, y, Math.max(4, w * ratio), 4, 2);
      ctx.fill();
    });
  const line = (x: number, w: number) =>
    paint(() => {
      ctx.fillStyle = c.separator;
      ctx.fillRect(x, y, w, 1);
    });
  const step = (s: string, x: number, w: number) => {
    y += 6;
    card('accent-soft', x, w, () => {
      y += 8;
      text(`→ ${f.t('report.why.step')}`, x + 10, w - 20, {
        size: 10,
        weight: 700,
        color: 'accent',
      });
      text(s, x + 10, w - 20, { size: 11.5 });
      y += 8;
    });
  };
  /** A kind is told by its shape: a tick, an arrow, a dashed ring. */
  const mark = (kind: 'good' | 'improve' | 'gap', x: number) =>
    paint(() => {
      const r = 8;
      const cy = y + 8;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + r, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (kind === 'good') {
        ctx.fillStyle = c.accent;
        ctx.fill();
        ctx.strokeStyle = c['on-accent'];
        icon(ctx, 'in', x + r, cy, 8);
      } else {
        ctx.strokeStyle = kind === 'gap' ? c['text-secondary'] : c.text;
        if (kind === 'gap') ctx.setLineDash([2, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        icon(ctx, kind === 'gap' ? 'none' : 'above', x + r, cy, 8);
      }
      ctx.restore();
    });
  const heading = (s: string) => {
    text(s, left, inner, { size: 14, weight: 700 });
    y += 6;
  };

  /** A cell's fill and mark, as a key to the calendar. */
  const swatch = (state: DayState, x: number, s: number, r: number) => {
    cell(ctx, c, state, x, y, s, s, r);
    ctx.strokeStyle = state === 'none' ? c['text-secondary'] : ink(c, state);
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    icon(ctx, state, x + s / 2, y + s / 2, 8);
  };

  const calendarGrid = (
    days: { date: string; state: DayState }[],
    norm: boolean,
    compact = false,
  ) => {
    const gap = 4;
    /** A line of a given size around `cx`, with its middle at `cy`. */
    const center = (s: string, size: number, cx: number, cy: number) => {
      const width = ctx.measureText(s).width;
      ctx.fillText(s, cx, cy);
      fragments.push({
        x: cx - width / 2,
        y: cy - size / 2,
        size,
        text: s,
        width,
      });
    };
    const cw = (inner - gap * 6) / 7;
    const ch = compact ? 24 : 36;
    const weekday = dateFormat(f.locale, { weekday: 'short' });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    font(9, 500);
    for (let i = 0; i < 7; i++) {
      const name = capital(weekday.format(utc(`2024-01-0${i + 1}`))); // a Monday
      ctx.fillStyle = c['text-secondary'];
      center(name, 9, left + i * (cw + gap) + cw / 2, y + 4.5);
    }
    y += 14;
    const lead = columnOf(days[0]!.date);
    days.forEach((d, i) => {
      const state = norm || d.state === 'none' ? d.state : 'has';
      const x = left + ((lead + i) % 7) * (cw + gap);
      const cy = y + Math.floor((lead + i) / 7) * (ch + gap);
      cell(ctx, c, state, x, cy, cw, ch, 6);
      ctx.fillStyle = state === 'none' ? c['text-secondary'] : ink(c, state);
      font(11, 600);
      // The mark is under the number; beside it in a low cell.
      const marked = state !== 'has';
      const dx = marked && compact ? 8 : 0;
      const dy = marked && !compact ? ch : 0;
      center(
        String(Number(d.date.slice(8))),
        11,
        x + cw / 2 - dx,
        cy + ch / 2 - dy * 0.14,
      );
      if (marked) {
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        icon(ctx, state, x + cw / 2 + dx, cy + ch / 2 + dy * 0.22, 8);
      }
    });
    ctx.textAlign = 'left';
    y += Math.ceil((lead + days.length) / 7) * (ch + gap) + 4;
    // Legend: only the states the picture can show.
    const legend: DayState[] = norm
      ? ['in', 'below', 'above', 'none']
      : ['has', 'none'];
    let x = left;
    for (const state of legend) {
      const label = f.t(`report.legend.${state === 'has' ? 'plain' : state}`);
      const w = 18 + widthOf(label, 9, 400);
      if (x > left && x + w > left + inner) {
        x = left;
        y += 18;
      }
      ctx.textBaseline = 'middle';
      swatch(state, x, 14, 3);
      ctx.fillStyle = c['text-secondary'];
      ctx.fillText(label, x + 18, y + 7);
      fragments.push({
        x: x + 18,
        y: y + 2.5,
        size: 9,
        text: label,
        width: w - 18,
      });
      x += w + 10;
    }
    ctx.textBaseline = 'top';
    y += 16;
  };
  /** Bars on one scale; the last one is what the block is about. */
  const compare = (
    bars: { label: string; value: string; ratio: number }[],
    x: number,
    w: number,
    color: keyof Palette,
  ) => {
    if (bars.length) y += 6;
    const lw = 90;
    const vw = 70;
    bars.forEach((b, i) => {
      const start = y;
      text(b.label, x, lw, { size: 10.5, color: 'text-secondary' });
      const under = y;
      y = start;
      text(b.value, x + w - vw, vw, {
        size: 10.5,
        weight: 600,
        align: 'right',
      });
      const end = Math.max(y, under);
      y = start + 5;
      bar(
        x + lw + 8,
        w - lw - vw - 16,
        b.ratio,
        i === bars.length - 1 ? color : 'text-secondary',
      );
      y = end + 3;
    });
  };
  /** Up to three numbers side by side. */
  const tiles = (stats: Stat[], x: number, w: number) => {
    const start = y;
    const tw = (w - 12) / 3;
    const tile = (i: number) => {
      const s = stats[i]!;
      const tx = x + i * (tw + 6) + 8;
      y = start + 8;
      text(s.value, tx, tw - 16, { size: 14, weight: 700 });
      text(s.label, tx, tw - 16, { size: 9.5, color: 'text-secondary' });
      y += 6;
      return y;
    };
    const was = dry;
    dry = true;
    const bottom = Math.max(...stats.map((_, i) => tile(i)));
    dry = was;
    stats.forEach((s, i) => {
      const bx = x + i * (tw + 6);
      paint(() => {
        ctx.fillStyle = c.surface;
        roundRect(ctx, bx, start, tw, bottom + 12 - start, 8);
        ctx.fill();
      });
      tile(i);
      y = bottom;
      bar(bx + 8, tw - 16, s.ratio, i === 2 ? 'protein' : 'accent');
    });
    y = bottom + 12;
  };

  switch (block.type) {
    case 'cover':
      text(f.t('report.title').toLocaleUpperCase(f.locale), left, inner, {
        size: 10,
        weight: 600,
        color: 'accent',
      });
      y += 2;
      text(block.title, left, inner, { size: 17, weight: 700 });
      if (block.personal)
        text(block.personal, left, inner, { color: 'text-secondary' });
      if (block.text) {
        y += 14;
        text(block.text, left, inner, { size: 24, weight: 700 });
      }
      if (block.note) {
        y += 8;
        text(block.note, left, inner);
      }
      if (block.stats.length) {
        y += 14;
        tiles(block.stats, left, inner);
      }
      if (block.disclaimer) {
        y += 12;
        text(block.disclaimer, left, inner, {
          size: 9.5,
          color: 'text-secondary',
        });
      }
      break;

    case 'head': {
      const name = f.t('common.appName');
      const kicker = f.t('report.title');
      const start = y;
      text(name, left, inner / 2, { size: 10, weight: 700, color: 'accent' });
      const under = y;
      y = start;
      text(kicker, left + inner / 2, inner / 2, {
        size: 10,
        color: 'text-secondary',
        align: 'right',
      });
      y = Math.max(y, under) + 8;
      text(block.title, left, inner, { size: 20, weight: 700 });
      text(block.meta, left, inner, { color: 'text-secondary' });
      if (block.personal)
        text(block.personal, left, inner, { color: 'text-secondary' });
      break;
    }

    case 'takeaway':
      card('accent-soft', left, inner, () => {
        const x = left + CARD;
        const w = inner - CARD * 2;
        y += CARD;
        text(block.title, x, w, { size: 11, weight: 700, color: 'accent' });
        y += 4;
        text(block.text, x, w, { size: 16, weight: 700 });
        if (block.note) {
          y += 6;
          text(block.note, x, w, { size: 11.5 });
        }
        if (block.stats.length) {
          y += 10;
          tiles(block.stats, x, w);
        }
        y += CARD;
      });
      break;

    case 'calendar': {
      const { days, norm, compact } = block;
      if (block.head) {
        text(block.head.title, left, inner, { size: 14, weight: 700 });
        if (block.head.meta)
          text(block.head.meta, left, inner, { color: 'text-secondary' });
        y += 8;
      }
      if (days.length) calendarGrid(days, norm, compact);
      const columns = compact ? 2 : 1;
      const w = (inner - COLUMN_GAP * (columns - 1)) / columns;
      let start = y;
      let end = y;
      block.series.forEach((s, i) => {
        const column = i % columns;
        if (!column) start = end;
        y = start + 6;
        const x = left + column * (w + COLUMN_GAP);
        swatch(s.state, x, 16, 4);
        text(s.text, x + 24, w - 24);
        end = Math.max(end, y);
      });
      y = end;
      break;
    }

    case 'why':
      card('surface', left, inner, () => {
        const x = left + CARD;
        const w = inner - CARD * 2;
        y += CARD;
        text(block.title, x, w, { size: 14, weight: 700 });
        compare(block.bars, x, w, 'protein');
        if (block.text) {
          y += 6;
          text(block.text, x, w);
        }
        block.items.forEach((it) => {
          y += 8;
          if (it.title === null) {
            mark('good', x);
            text(it.text, x + 24, w - 24);
            return;
          }
          const likely = it.likelihood && likelihoodOf(it.likelihood, f);
          const lw = likely ? widthOf(likely, 10, 600) : 0;
          const start = y;
          if (likely) {
            y += 1.5;
            text(likely, x + w - lw - 1, lw + 1, { size: 10, weight: 600 });
            const bars = { high: 3, medium: 2, low: 1 }[it.likelihood!];
            paint(() => {
              for (let i = 0; i < 3; i++) {
                ctx.fillStyle = i < bars ? c.protein : c['border-strong'];
                const h = 4 + i * 3;
                ctx.fillRect(x + w - lw - 18 + i * 4.5, start + 13 - h, 3, h);
              }
            });
            y = start;
          }
          text(it.title, x, w - (likely ? lw + 26 : 0), { weight: 700 });
          text(it.text, x, w, { size: 11.5, color: 'text-secondary' });
        });
        if (block.step) step(block.step, x, w);
        y += CARD;
      });
      break;

    case 'activity':
      card('surface', left, inner, () => {
        const x = left + CARD;
        const w = inner - CARD * 2;
        y += CARD;
        text(block.title, x, w, { size: 14, weight: 700 });
        y += 6;
        text(block.sum, x, w, { weight: 600 });
        compare(block.bars, x, w, 'burned');
        y += 6;
        text(block.note, x, w, { size: 10.5, color: 'text-secondary' });
        y += CARD;
      });
      break;

    case 'list': {
      heading(block.title);
      const { kind } = block;
      card('surface', left, inner, () => {
        const x = left + CARD;
        const w = inner - CARD * 2;
        y += 12;
        block.items.forEach((it, i) => {
          if (i) {
            y += 8;
            line(x, w);
            y += 9;
          }
          if (kind === 'dot' || kind === 'number') {
            const start = y;
            text(kind === 'dot' ? '•' : `${i + 1}.`, x, 24);
            y = start;
          } else mark(kind, x);
          text(it.text, x + 24, w - 24);
          if (it.step) step(it.step, x + 24, w - 24);
        });
        y += 12;
      });
      break;
    }

    case 'table':
      heading(block.title);
      card('surface', left, inner, () => {
        const x = left + CARD;
        const w = inner - CARD * 2;
        y += 2;
        block.rows.forEach(([label, value], i) => {
          if (i) line(x, w);
          const start = y + 8;
          // The value takes what the label leaves; half when they don't fit together.
          const full = widthOf(value, 12, 600) + 1;
          const vw = Math.min(
            Math.max(w / 2, w - 13 - widthOf(label, 12, 400)),
            full,
          );
          y = start;
          text(label, x, w - vw - 12);
          const under = y;
          y = start;
          // A line break takes the place of a dot, so none hangs at a line's end.
          for (const part of full > vw ? value.split(SEP) : [value])
            text(part, x + w - vw, vw, { weight: 600, align: 'right' });
          y = Math.max(y, under) + 8;
        });
        if (block.note) {
          line(x, w);
          y += 8;
          text(block.note, x, w, { size: 10.5, color: 'text-secondary' });
          y += 8;
        }
        y += 2;
      });
      break;

    case 'columns': {
      const w = (inner - COLUMN_GAP) / 2;
      const ends = block.blocks.map((b, i) => {
        const x = left + i * (w + COLUMN_GAP);
        const drawn = drawBlock(ctx, b, theme, f, x, top, w);
        fragments.push(...drawn.fragments);
        return top + drawn.height;
      });
      y = Math.max(y, ...ends);
      break;
    }

    case 'note':
      text(block.text, left, inner, { size: 10, color: 'text-secondary' });
  }
  return { height: y - top, fragments };
}
