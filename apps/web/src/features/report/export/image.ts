import type { Block, ExportFormat } from './exportDoc';
import { drawBlock, lightTokens, PAD, WIDTH, type Theme } from './layout';

export const GAP = 14;
/** 1080 px wide. */
const SCALE = 3;
/** 1080 × 15 000 ≈ 16 Mpx, the canvas limit of Safari on iOS. */
export const MAX_HEIGHT = 15_000;
/** «Days above target» in a picture; the text lists them all (E-4.1). */
export const ABOVE_SHOWN = 10;

/** The blocks of a picture: a long list of days above the target is cut. */
export const imageBlocks = (blocks: Block[], { t }: ExportFormat): Block[] =>
  blocks.map((b) =>
    b.type === 'table' && b.id === 'above' && b.rows.length > ABOVE_SHOWN
      ? {
          ...b,
          rows: b.rows.slice(0, ABOVE_SHOWN),
          note: t('report.above.more', { count: b.rows.length - ABOVE_SHOWN }),
        }
      : b,
  );

/** Draws the blocks one under another and returns the height with the margins. */
export function drawImage(
  ctx: CanvasRenderingContext2D,
  blocks: Block[],
  theme: Theme,
  f: ExportFormat,
) {
  let y = PAD;
  for (const b of blocks) {
    const { height } = drawBlock(ctx, b, theme, f, PAD, y);
    if (height) y += height + GAP;
  }
  return y - GAP + PAD;
}

/** The picture's size in pixels; a report too long for the limit is drawn smaller. */
export function imageSize(height: number) {
  const scale = Math.min(SCALE, MAX_HEIGHT / height);
  return {
    scale,
    width: Math.round(WIDTH * scale),
    height: Math.min(MAX_HEIGHT, Math.ceil(height * scale)),
  };
}

/** The whole report as one long PNG (ADR-0059 §6): always light, system font. */
export async function renderImage(blocks: Block[], f: ExportFormat) {
  const theme = lightTokens();
  if (!theme) throw new Error('No :root tokens');
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');
  const shown = imageBlocks(blocks, f);
  // The first pass on the default small canvas only measures.
  const { scale, width, height } = imageSize(drawImage(ctx, shown, theme, f));
  canvas.width = width;
  canvas.height = height;
  ctx.scale(scale, scale);
  ctx.fillStyle = theme.color.bg;
  ctx.fillRect(0, 0, width / scale, height / scale);
  drawImage(ctx, shown, theme, f);
  return toPng(canvas);
}

export const toBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      type,
      quality,
    ),
  );
export const toPng = (canvas: HTMLCanvasElement) => toBlob(canvas, 'image/png');
