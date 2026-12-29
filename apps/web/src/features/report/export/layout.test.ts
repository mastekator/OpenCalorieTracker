import { describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/locales/en';
import { translate, type Key, type Params } from '../../../i18n/translate';
import {
  draftOf,
  fatMonth,
  LONG_DISH,
  NORM,
  REVIEW_V2,
  weightMonth,
  lose,
  PERSON,
} from '../fixtures';
import {
  exportDoc,
  reportText,
  type Block,
  type ExportFormat,
} from './exportDoc';
import {
  ABOVE_SHOWN,
  drawImage,
  imageBlocks,
  imageSize,
  MAX_HEIGHT,
} from './image';
import { BODY, drawBody, drawFrame, storyFrames } from './stories';
import { drawBlock, PAD, WIDTH, wrap, type Theme } from './layout';
import { drawPage, pdfPages } from './pdfPages';

/** Every character is 0.6 of the font size wide. */
function fakeContext() {
  const target: Record<string, unknown> = {
    font: '',
    measureText(s: string) {
      const size = Number(/([\d.]+)px/.exec(ctx.font)![1]);
      return { width: [...s].length * size * 0.6 };
    },
  };
  const ctx = new Proxy(target, {
    get: (o, k: string) => (k in o ? o[k] : () => {}),
  }) as unknown as CanvasRenderingContext2D;
  return ctx;
}

const theme = {
  font: 'sans-serif',
  color: new Proxy({}, { get: () => '#000' }),
} as Theme;
const f: ExportFormat = {
  t: (key: Key, params?: Params) => translate('en', en, key, params),
  num: (n) => String(Math.round(n)),
  locale: 'en',
  weight: (kg) => `${kg} kg`,
  signed: (kg) => `${kg} kg`,
  weightChange: (w) => `${(w?.change ?? 0).toFixed(1)} kg`,
  units: 'metric',
  title: 'October 2026',
  mode: 'custom',
};
const WORD = 'a'.repeat(40);
const EIGHTY =
  'Mushrooms with sour cream and herbs, baked potatoes and a very large salad today';

describe('wrap', () => {
  it('cuts a long word between characters and drops nothing', () => {
    const ctx = fakeContext();
    ctx.font = '400 10px sans-serif'; // 6 px a character
    const lines = wrap(ctx, `${WORD} ${EIGHTY}`, 100);
    expect(Math.max(...lines.map((l) => l.length * 6))).toBeLessThanOrEqual(
      100,
    );
    expect(lines.join('').replaceAll(' ', '')).toBe(
      `${WORD}${EIGHTY}`.replaceAll(' ', ''),
    );
  });
});

describe('drawBlock', () => {
  const long = `${LONG_DISH} ${WORD} ${EIGHTY}`;
  const blocks: Block[] = [
    { type: 'head', title: long, meta: long, personal: long },
    {
      type: 'takeaway',
      title: long,
      text: long,
      note: long,
      stats: [0, 1, 2].map(() => ({ value: long, label: long, ratio: 1 })),
    },
    {
      type: 'calendar',
      days: [{ date: '2026-10-01', state: 'in' }],
      norm: true,
      series: [{ state: 'above', text: long }],
    },
    {
      type: 'why',
      title: long,
      bars: [{ label: long, value: '−1 kg', ratio: 1 }],
      text: long,
      items: [
        { title: long, likelihood: 'high', text: long, own: false },
        { title: null, likelihood: null, text: long, own: false },
      ],
      step: long,
    },
    {
      type: 'list',
      kind: 'improve',
      title: long,
      items: [{ text: long, step: long }],
    },
    {
      type: 'table',
      id: 'dishes',
      title: long,
      rows: [[long, long]],
      note: long,
    },
    {
      type: 'activity',
      title: long,
      sum: long,
      bars: [
        { label: long, value: '12,345 kcal', ratio: 1 },
        { label: long, value: '≈ 12,345 kcal', ratio: 0.5 },
      ],
      note: long,
      line: long,
    },
    { type: 'note', text: long },
  ];
  it.each(blocks.map((b) => [b.type, b] as const))(
    '%s: the longest texts stay inside and whole',
    (_, block) => {
      const { height, fragments } = drawBlock(
        fakeContext(),
        block,
        theme,
        f,
        PAD,
        100,
      );
      for (const x of fragments) {
        expect(x.x).toBeGreaterThanOrEqual(PAD);
        expect(x.x + x.width).toBeLessThanOrEqual(WIDTH - PAD + 0.001);
        expect(x.y + x.size).toBeLessThanOrEqual(100 + height);
      }
      const squash = (s: string) => s.replaceAll(/\s/g, '');
      const shown = squash(fragments.map((x) => x.text).join(''));
      expect(shown.split(squash(long)).length).toBeGreaterThan(1);
    },
  );
});

describe('a table row', () => {
  const lines = (label: string, value: string) =>
    drawBlock(
      fakeContext(), // 7.2 px a character, 292 px inside the card
      {
        type: 'table',
        id: 'dishes',
        title: 'T',
        rows: [[label, value]],
        note: null,
      },
      theme,
      f,
    ).fragments.map((x) => x.text);

  it('the value takes what the label leaves', () => {
    const value = '112 times and 62,368 kcal'; // 25 characters, over a half
    expect(lines('Oatmeal', value)).toEqual(['T', 'Oatmeal', value]);
  });

  it('a value that does not fit beside its label gets a half', () => {
    const got = lines('Oatmeal with berries', '112 times and 62,368 kcal');
    expect(got).toContain('112 times and 62,368');
    expect(got).toContain('kcal');
    const dot = lines('Oatmeal with berries', '112 times\u00a0· 62,368 kcal');
    expect(dot.slice(-2)).toEqual(['112 times', '62,368 kcal']);
  });
});

describe('the long image', () => {
  // 92 days, all but the first above the target, with the longest names and the whole AI text.
  const { data: month } = weightMonth(-0.2, lose(0.4), true, PERSON);
  const data = {
    ...draftOf('2026-08-01', Array(92).fill(NORM.kcal + 900), {
      person: PERSON,
    }),
    weight: month.weight,
    weightBlock: month.weightBlock,
  };
  data.dishes = {
    ...data.dishes,
    frequent: draftOf('2026-08-01', [1]).dishes.frequent.flatMap((d) =>
      Array.from({ length: 10 }, () => ({ ...d, name: LONG_DISH })),
    ),
  };
  const item = {
    ref: { days: ['2026-08-01'] },
    text: LONG_DISH,
    step: LONG_DISH,
  };
  const text = {
    ...REVIEW_V2,
    good: [item, item, item],
    improve: [item, item, item],
    gaps: [item, item, item],
  };
  const blocks = imageBlocks(exportDoc(data, text, { personal: true }, f), f);

  it('lists up to ten days above the target and counts the rest', () => {
    const above = blocks.find((b) => b.type === 'table' && b.id === 'above');
    expect(above).toMatchObject({ note: '82 more days' });
    expect((above as { rows: unknown[] }).rows).toHaveLength(ABOVE_SHOWN);
  });

  it('of 92 days is not higher than the limit', () => {
    const height = drawImage(fakeContext(), blocks, theme, f);
    expect(imageSize(height).height).toBeLessThanOrEqual(MAX_HEIGHT);
  });

  it('the series of the same report: nothing cut, «k / n» and the period on every frame', () => {
    const ctx = fakeContext();
    const frames = storyFrames(
      ctx,
      exportDoc(data, text, { personal: true }, f),
      theme,
      f,
    );
    const said = vi.fn<(text: string, x: number, y: number) => void>();
    Object.defineProperty(ctx, 'fillText', { value: said });
    const shown: string[] = [];
    frames.forEach((frame, i) => {
      const { bottom, fragments } = drawBody(ctx, frame, theme, f);
      expect(bottom).toBeLessThanOrEqual(50 + BODY);
      expect(frame.zoom).toBeGreaterThan(0.6);
      for (const x of fragments) {
        expect(x.x).toBeGreaterThanOrEqual(PAD - 0.001);
        expect(x.x + x.width).toBeLessThanOrEqual(WIDTH - PAD + 0.001);
      }
      shown.push(...fragments.map((x) => x.text));
      said.mockClear();
      drawFrame(ctx, frame, i + 1, frames.length, theme, f);
      const texts = said.mock.calls.map(([s]) => s);
      expect(texts).toContain(`${i + 1} / ${frames.length}`);
      expect(texts).toContain('October 2026');
    });
    const squash = (s: string) => s.replaceAll(/\s/g, '');
    const all = squash(shown.join(''));
    // 10 dishes, 9 texts and 9 steps.
    expect(all.split(squash(LONG_DISH)).length - 1).toBeGreaterThanOrEqual(28);
    expect(all).toContain('82moredays');
    expect(all).toContain(squash(f.t('report.disclaimer')));
  });

  it('an empty section makes no frame', () => {
    const sections = (doc: Block[]) =>
      storyFrames(fakeContext(), doc, theme, f).map((x) =>
        x.blocks.map((b) => (b.type === 'table' ? b.id : b.type)),
      );
    const doc: Block[] = [
      { type: 'head', title: 'October', meta: '31 days', personal: null },
      { type: 'calendar', days: [], norm: true, series: [] },
      {
        type: 'table',
        id: 'dishes',
        title: 'D',
        rows: [['a', 'b']],
        note: null,
      },
    ];
    expect(sections(doc)).toEqual([['cover'], ['calendar'], ['dishes']]);
    // Short neighbours share a frame.
    const list = (kind: 'good' | 'improve'): Block => ({
      type: 'list',
      kind,
      title: kind,
      items: [{ text: 'a', step: null }],
    });
    expect(sections([doc[0]!, list('good'), list('improve')])).toEqual([
      ['cover'],
      ['list', 'list'],
    ]);
    const personal = sections(exportDoc(month, null, { personal: true }, f));
    expect(personal).toContainEqual(['kcal', 'macros']);
    expect(personal).toContainEqual(['dishes', 'meals']);
    const without = sections(exportDoc(month, null, { personal: false }, f));
    expect(personal.flat()).toContain('why');
    expect(without.flat()).not.toContain('why');
    expect(without.flat()).not.toContain('weight');
  });

  it('is 1080 px wide and only a longer one is scaled down', () => {
    expect(imageSize(3000)).toEqual({ scale: 3, width: 1080, height: 9000 });
    expect(imageSize(10_000)).toEqual({
      scale: 1.5,
      width: 540,
      height: MAX_HEIGHT,
    });
  });
});

describe('body composition (ADR-0065 §5)', () => {
  const { data } = fatMonth(0, lose(0.4), -0.15);
  /** All the words of the image, the stories, the PDF and the text. */
  const formats = (personal: boolean) => {
    const blocks = exportDoc(data, null, { personal }, f);
    const ctx = fakeContext();
    const said = vi.fn<(text: string) => void>();
    Object.defineProperty(ctx, 'fillText', { value: said });
    drawImage(ctx, imageBlocks(blocks, f), theme, f);
    const image = said.mock.calls.map(([s]) => s).join(' ');
    const stories = storyFrames(ctx, blocks, theme, f)
      .flatMap((frame) => drawBody(ctx, frame, theme, f).fragments)
      .map((x) => x.text)
      .join(' ');
    const pages = pdfPages(ctx, blocks, theme, f);
    const pdf = pages
      .flatMap((p, i) => drawPage(ctx, p, i + 1, pages.length, theme, f))
      .map((x) => x.text)
      .join(' ');
    return { image, stories, pdf, text: reportText(blocks, f) };
  };

  it('the personal export has it in every format', () => {
    expect(data.v === 2 && data.weightBlock.body).toBeTruthy();
    for (const [name, words] of Object.entries(formats(true)))
      expect([name, words]).toEqual([
        name,
        expect.stringMatching(/Body fat.*Fat mass.*Lean mass/s),
      ]);
  });

  it('without «Weight and personal details» no format has it', () => {
    for (const [name, words] of Object.entries(formats(false)))
      expect([name, words]).toEqual([
        name,
        expect.not.stringMatching(/Body fat|Fat mass|Lean mass|fat is going/),
      ]);
  });
});
