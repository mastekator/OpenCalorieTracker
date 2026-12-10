import { describe, expect, it } from 'vitest';
import { en } from '../../../i18n/locales/en';
import { translate, type Key, type Params } from '../../../i18n/translate';
import {
  draftOf,
  LONG_DISH,
  NORM,
  REVIEW_V2,
  weightMonth,
  lose,
  PERSON,
} from '../fixtures';
import { exportDoc, type Block, type ExportFormat } from './exportDoc';
import {
  ABOVE_SHOWN,
  drawImage,
  imageBlocks,
  imageSize,
  MAX_HEIGHT,
} from './image';
import { drawBlock, PAD, WIDTH, wrap, type Theme } from './layout';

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

  it('is 1080 px wide and only a longer one is scaled down', () => {
    expect(imageSize(3000)).toEqual({ scale: 3, width: 1080, height: 9000 });
    expect(imageSize(10_000)).toEqual({
      scale: 1.5,
      width: 540,
      height: MAX_HEIGHT,
    });
  });
});
