import type { Block, ExportFormat } from './exportDoc';
import { imageBlocks, toPng } from './image';
import {
  drawBlock,
  lightTokens,
  PAD,
  WIDTH,
  type Cover,
  type Fragment,
  type Theme,
} from './layout';
import { paginate } from './paginate';

/** 360 × 640 drawn three times larger: 1080 × 1920. */
const HEIGHT = 640;
const SCALE = 3;
const BRAND = 11;
/** Between the app's name above and the frame's number below. */
const TOP = 50;
export const BODY = 540;
const GAP = 14;
/** Blocks are larger than in the long image; a frame that overflows gets smaller. */
const ZOOM = 1.25;

export interface Frame {
  blocks: (Block | Cover)[];
  zoom: number;
}

/** Sections that share a frame, in order; a section the report doesn't have makes no frame. */
const SECTIONS: ((b: Block) => boolean)[] = [
  (b) => b.type === 'calendar',
  (b) => b.type === 'list' && (b.kind === 'good' || b.kind === 'improve'),
  (b) =>
    b.type === 'list'
      ? b.kind === 'gap'
      : b.type === 'table' && b.id === 'above',
  (b) => b.type === 'table' && ['kcal', 'macros'].includes(b.id),
  (b) => b.type === 'table' && ['meals', 'dishes'].includes(b.id),
  // An old report's lists.
  (b) => b.type === 'list' && (b.kind === 'dot' || b.kind === 'number'),
  (b) =>
    b.type === 'why' ||
    b.type === 'activity' ||
    (b.type === 'table' && b.id === 'weight'),
];

const find = <T extends Block['type']>(blocks: Block[], type: T) =>
  blocks.find((b): b is Extract<Block, { type: T }> => b.type === type);

/** Draws a frame's blocks one under another and returns their bottom edge and lines of text, in frame units. */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  { blocks, zoom }: Frame,
  theme: Theme,
  f: ExportFormat,
): { bottom: number; fragments: Fragment[] } {
  const fragments: Fragment[] = [];
  let y = TOP / zoom;
  const inner = (WIDTH - PAD * 2) / zoom;
  ctx.save();
  ctx.scale(zoom, zoom);
  blocks.forEach((b, i) => {
    if (i) y += GAP;
    const drawn = drawBlock(ctx, b, theme, f, PAD / zoom, y, inner);
    y += drawn.height;
    for (const x of drawn.fragments)
      fragments.push({
        ...x,
        x: x.x * zoom,
        y: x.y * zoom,
        size: x.size * zoom,
        width: x.width * zoom,
      });
  });
  ctx.restore();
  return { bottom: y * zoom, fragments };
}

/** The series: a cover, then a frame or more for each section of the report (OCT-925 §6). */
export function storyFrames(
  ctx: CanvasRenderingContext2D,
  doc: Block[],
  theme: Theme,
  f: ExportFormat,
): Frame[] {
  const blocks = imageBlocks(doc, f);
  const head = find(blocks, 'head')!;
  const takeaway = find(blocks, 'takeaway');
  const cover: Cover = {
    type: 'cover',
    title: head.title,
    personal: head.personal,
    text: takeaway?.text ?? null,
    note: takeaway?.note ?? null,
    stats: takeaway?.stats ?? [],
    disclaimer: find(blocks, 'note')?.text ?? null,
  };
  const inner = (WIDTH - PAD * 2) / ZOOM;
  const pages = SECTIONS.flatMap((has) =>
    paginate(
      blocks.filter(has).map((b) =>
        b.type === 'calendar'
          ? {
              ...b,
              head: {
                title: f.t('report.calendar.label'),
                meta: head.meta,
              },
            }
          : b,
      ),
      BODY / ZOOM,
      GAP,
      (b) => drawBlock(ctx, b, theme, f, 0, 0, inner).height,
      (title) => f.t('report.share.cont', { title }),
    ),
  );
  return [[cover], ...pages].map((page) => {
    const frame = { blocks: page, zoom: ZOOM };
    while (drawBody(ctx, frame, theme, f).bottom > TOP + BODY)
      frame.zoom *= 0.95;
    return frame;
  });
}

/** A whole frame: the blocks, the period above and «k / n» below. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  frame: Frame,
  k: number,
  n: number,
  theme: Theme,
  f: ExportFormat,
) {
  const c = theme.color;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const { fragments } = drawBody(ctx, frame, theme, f);
  ctx.textBaseline = 'top';
  const edge = (
    text: string,
    y: number,
    right: boolean,
    color: string = c['text-secondary'],
    weight = 400,
  ) => {
    ctx.font = `${weight} ${BRAND}px ${theme.font}`;
    ctx.fillStyle = color;
    const x = right ? WIDTH - PAD - ctx.measureText(text).width : PAD;
    ctx.fillText(text, x, y);
  };
  edge(f.t('common.appName'), PAD, false, c.accent, 700);
  edge(f.title, PAD, true);
  edge(f.t('report.title'), HEIGHT - 16 - BRAND, false);
  edge(`${k} / ${n}`, HEIGHT - 16 - BRAND, true);
  return fragments;
}

/** The report as a series of 1080 × 1920 PNGs, one after another. */
export async function renderStories(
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
  const frames = storyFrames(ctx, doc, theme, f);
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  ctx.scale(SCALE, SCALE);
  const out: Blob[] = [];
  for (const [i, frame] of frames.entries()) {
    signal.throwIfAborted();
    onProgress(i + 1, frames.length);
    drawFrame(ctx, frame, i + 1, frames.length, theme, f);
    out.push(await toPng(canvas));
  }
  return out;
}
