import type { Block } from './exportDoc';

/** How many rows a block can be cut into; 1: it is never cut. */
function rowsOf(b: Block): number {
  switch (b.type) {
    case 'table':
      return b.rows.length;
    case 'list':
    case 'why':
      return b.items.length;
    case 'calendar':
      return 1 + b.series.length; // the grid, then the series
    default:
      return 1;
  }
}

/** Rows `from`…`to` of a block under its title; what follows the rows goes with the last one. */
function slice(
  b: Block,
  from: number,
  to: number,
  cont: (title: string) => string,
): Block {
  const last = to >= rowsOf(b);
  const title = (s: string) => (from ? cont(s) : s);
  switch (b.type) {
    case 'table':
      return {
        ...b,
        title: title(b.title),
        rows: b.rows.slice(from, to),
        note: last ? b.note : null,
      };
    case 'list':
      return { ...b, title: title(b.title), items: b.items.slice(from, to) };
    case 'why':
      return {
        ...b,
        title: title(b.title),
        bars: from ? [] : b.bars,
        text: from ? null : b.text,
        items: b.items.slice(from, to),
        step: last ? b.step : null,
      };
    case 'calendar':
      return {
        ...b,
        head: b.head && {
          title: title(b.head.title),
          meta: from ? null : b.head.meta,
        },
        days: from ? [] : b.days,
        series: b.series.slice(Math.max(0, from - 1), to - 1),
      };
    default:
      return b;
  }
}

/**
 * Blocks by pages (ADR-0059 §6). A block that fits a page is never cut; a longer one starts a page
 * and goes on by rows under its title. A row higher than a page is alone on it.
 */
export function paginate(
  blocks: Block[],
  pageHeight: number,
  gap: number,
  height: (b: Block) => number,
  cont: (title: string) => string,
): Block[][] {
  const pages: Block[][] = [];
  let used = 0;
  for (const b of blocks) {
    const h = height(b);
    if (!h) continue;
    if (pages.length && used + gap + h <= pageHeight) {
      pages.at(-1)!.push(b);
      used += gap + h;
      continue;
    }
    const n = rowsOf(b);
    let from = 0;
    let rest = b;
    while (n - from > 1 && height(rest) > pageHeight) {
      let to = from + 1;
      while (to < n - 1 && height(slice(b, from, to + 1, cont)) <= pageHeight)
        to++;
      pages.push([slice(b, from, to, cont)]);
      from = to;
      rest = slice(b, from, n, cont);
    }
    pages.push([rest]);
    used = height(rest);
  }
  return pages;
}
