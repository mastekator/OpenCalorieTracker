import { columnOf } from '../format';
import type { Block, ExportFormat } from './exportDoc';
import { GAP, toBlob } from './image';
import {
  drawBlock,
  lightTokens,
  type Columns,
  type Fragment,
  type Theme,
} from './layout';
import { paginate } from './paginate';
import { A4, writePdf, type PdfPage } from './pdf';

/** 150 dots an inch. */
const WIDTH = 1240;
const HEIGHT = 1754;
const MARGIN = 40;
export const TOP = 48;
/** The height between the app's name and «k / n». */
export const BODY = 744;
const INNER = A4.width - MARGIN * 2;
const SMALL = 9;
const FOOT = A4.height - 32;
/** The first page may be drawn a little smaller to hold the calendar and the weight. */
const ZOOMS = [1, 0.95, 0.9, 0.85, 0.8];

type Piece = Block | Columns;
export interface Page {
  blocks: Piece[];
  zoom: number;
}
type Table = Extract<Block, { type: 'table' }>;

/** More than the six weeks of a month. */
const isLong = ({ days }: Extract<Block, { type: 'calendar' }>) =>
  days.length > 0 && columnOf(days[0]!.date) + days.length > 42;

/** The report by A4 pages: the cover, the calendar and the weight, then the rest (ADR-0059 §6). */
export function pdfPages(
  ctx: CanvasRenderingContext2D,
  doc: Block[],
  theme: Theme,
  f: ExportFormat,
): Page[] {
  const of = (...types: Block['type'][]) =>
    doc.filter((b) => types.includes(b.type));
  const table = (id: Table['id']) =>
    doc.filter((b) => b.type === 'table' && b.id === id);
  /** Side by side; one alone takes the whole width. */
  const pair = (blocks: Block[]): Piece[] =>
    blocks.length === 2 ? [{ type: 'columns', blocks }] : blocks;
  const why = of('why');
  const calendar = of('calendar').map((b) =>
    b.type === 'calendar' && isLong(b) ? { ...b, compact: true } : b,
  );
  const long = calendar.some((b) => b.type === 'calendar' && b.compact);
  const cover = of('head', 'takeaway');
  const rest = [
    ...of('list'),
    ...pair([...table('kcal'), ...table('macros')]),
    ...pair([...table('meals'), ...table('weight')]),
    ...of('activity'),
    ...table('above'),
    ...table('dishes'),
    ...of('note'),
  ];
  const height = (b: Piece, zoom = 1) =>
    drawBlock(ctx, b, theme, f, 0, 0, INNER / zoom).height;
  const paged = (blocks: Piece[]): Page[] =>
    paginate<Piece>(
      blocks,
      BODY,
      GAP,
      (b) => height(b),
      (title) => f.t('report.share.cont', { title }),
    ).map((page) => ({ blocks: page, zoom: 1 }));

  const firsts: [first: Piece[], next: Piece[]][] = [
    [[...cover, ...pair([...calendar, ...why])], []],
    [[...cover, ...calendar], why],
  ];
  // A long calendar needs the page's width.
  for (const [first, next] of long ? firsts.slice(1) : firsts)
    for (const zoom of ZOOMS) {
      const used = first.reduce((sum, b) => sum + height(b, zoom) + GAP, -GAP);
      if (used * zoom > BODY) continue;
      return zoom === 1
        ? paged([...first, ...next, ...rest])
        : [{ blocks: first, zoom }, ...paged([...next, ...rest])];
    }
  return paged([...cover, ...calendar, ...why, ...rest]);
}

/** A page in points: the blocks, the app's name above and the period with «k / n» below. */
export function drawPage(
  ctx: CanvasRenderingContext2D,
  { blocks, zoom }: Page,
  k: number,
  n: number,
  theme: Theme,
  f: ExportFormat,
): Fragment[] {
  const c = theme.color;
  // Measuring the blocks painted over the canvas, and a JPEG turns the transparent black.
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, A4.width, A4.height);
  const fragments: Fragment[] = [];
  ctx.save();
  ctx.scale(zoom, zoom);
  let y = TOP / zoom;
  for (const b of blocks) {
    const drawn = drawBlock(ctx, b, theme, f, MARGIN / zoom, y, INNER / zoom);
    if (drawn.height) y += drawn.height + GAP;
    for (const x of drawn.fragments)
      fragments.push({
        text: x.text,
        x: x.x * zoom,
        y: x.y * zoom,
        size: x.size * zoom,
        width: x.width * zoom,
      });
  }
  ctx.restore();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const edge = (text: string, y: number, right: boolean, brand = false) => {
    ctx.font = `${brand ? 700 : 400} ${SMALL}px ${theme.font}`;
    ctx.fillStyle = brand ? c.accent : c['text-secondary'];
    const width = ctx.measureText(text).width;
    const x = right ? A4.width - MARGIN - width : MARGIN;
    ctx.fillText(text, x, y);
    fragments.push({ x, y, size: SMALL, text, width });
  };
  // The head of the first page has the name already.
  if (k > 1) edge(f.t('common.appName'), 26, false, true);
  edge(f.title, FOOT, false);
  edge(`${k} / ${n}`, FOOT, true);
  return fragments;
}

/** The report as an A4 PDF, for a doctor or the printer. */
export async function renderPdf(
  doc: Block[],
  f: ExportFormat,
  onProgress: (k: number, n: number) => void,
  signal: AbortSignal,
) {
  const theme = lightTokens();
  if (!theme) throw new Error('No :root tokens');
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');
  const pages = pdfPages(ctx, doc, theme, f);
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  ctx.scale(WIDTH / A4.width, HEIGHT / A4.height);
  const out: PdfPage[] = [];
  for (const [i, page] of pages.entries()) {
    signal.throwIfAborted();
    onProgress(i + 1, pages.length);
    const fragments = drawPage(ctx, page, i + 1, pages.length, theme, f);
    const jpeg = await toBlob(canvas, 'image/jpeg', 0.9);
    out.push({
      jpeg: new Uint8Array(await jpeg.arrayBuffer()),
      width: WIDTH,
      height: HEIGHT,
      fragments,
    });
  }
  return new Blob([writePdf(out, { title: f.title, lang: f.locale })], {
    type: 'application/pdf',
  });
}
