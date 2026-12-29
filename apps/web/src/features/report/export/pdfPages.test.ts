import { describe, expect, it } from 'vitest';
import type { DayState, ReportData } from '@oct/shared';
import { en } from '../../../i18n/locales/en';
import { translate, type Key, type Params } from '../../../i18n/translate';
import { BY_WEIGHT, NO_NORM, REVIEW_V2, WEEK } from '../fixtures';
import { exportDoc, type Block, type ExportFormat } from './exportDoc';
import { drawBlock, type Theme } from './layout';
import { A4 } from './pdf';
import { BODY, drawPage, pdfPages, TOP, type Page } from './pdfPages';

/** Every character is half of the font size wide. */
function fakeContext() {
  const target: Record<string, unknown> = {
    font: '',
    measureText(s: string) {
      const size = Number(/([\d.]+)px/.exec(ctx.font)![1]);
      return { width: [...s].length * size * 0.5 };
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
  weight: (kg) => `${kg.toFixed(1)} kg`,
  signed: (kg) => `${kg.toFixed(1)} kg`,
  weightChange: (w) => `${(w?.change ?? 0).toFixed(1)} kg`,
  units: 'metric',
  title: 'October 2026',
  mode: 'month',
};
const { slower } = BY_WEIGHT;
const doc = (data: ReportData, personal = true) =>
  exportDoc(data, REVIEW_V2, { personal }, f);
const names = (page: Page) =>
  page.blocks.map((b) =>
    b.type === 'columns'
      ? b.blocks.map((x) => (x.type === 'table' ? x.id : x.type)).join('+')
      : b.type === 'table'
        ? b.id
        : b.type,
  );
const draw = (blocks: Block[]) => {
  const ctx = fakeContext();
  const pages = pdfPages(ctx, blocks, theme, f);
  return {
    pages,
    texts: pages.map((p, i) => drawPage(ctx, p, i + 1, pages.length, theme, f)),
  };
};
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    ...slower.days[0]!,
    date: new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10),
    state: 'above' as DayState,
  }));

describe('pdfPages (OCT-925 §7)', () => {
  it('the first page is the cover, the calendar and the weight', () => {
    const { pages, texts } = draw(doc(slower));
    expect(names(pages[0]!).slice(0, 3)).toEqual([
      'head',
      'takeaway',
      'calendar+why',
    ]);
    const all = pages.flatMap(names);
    expect(all).toContain('kcal+macros');
    expect(all.at(-1)).toBe('note');
    texts.forEach((t, i) => {
      expect(t.at(-2)!.text).toBe('October 2026');
      expect(t.at(-1)!.text).toBe(`${i + 1} / ${pages.length}`);
      expect(t.filter((x) => x.text === 'OpenCalorieTracker')).toHaveLength(1);
    });
    // The calendar is found too.
    expect(texts[0]!.map((x) => x.text)).toEqual(
      expect.arrayContaining(['Mon', '31']),
    );
  });

  it('without the weight and the profile nothing speaks of them', () => {
    const { pages, texts } = draw(doc(slower, false));
    const all = pages.flatMap(names);
    expect(all).toContain('calendar');
    expect(all).toContain('meals');
    const said = texts
      .flat()
      .map((x) => x.text)
      .join(' ');
    expect(said).not.toMatch(/Male|\bkg\b|weigh/i);
  });

  it('a week, no norm and an old report make pages', () => {
    for (const data of [
      WEEK,
      NO_NORM,
      {
        ...slower,
        v: 1,
        macros: { ...slower.macros, skewed: [] },
      } as ReportData,
    ])
      expect(draw(doc(data)).pages.length).toBeGreaterThan(0);
  });

  it('92 days above the target are all there, and a long calendar too', () => {
    const long = {
      ...slower,
      from: '2026-07-01',
      to: '2026-09-30',
      days: days(92),
    };
    const { pages, texts } = draw(doc(long));
    const rows = pages.flatMap((p) =>
      p.blocks.flatMap((b) =>
        b.type === 'table' && b.id === 'above' ? b.rows : [],
      ),
    );
    expect(new Set(rows.map(([day]) => day)).size).toBe(92);
    for (const t of texts)
      for (const x of t)
        expect(x.y + x.size).toBeLessThanOrEqual(A4.height - 20);
  });

  it.each([true, false])(
    '92 days: the calendar is whole on the first page, personal: %s',
    (personal) => {
      const states: DayState[] = ['above', 'below', 'in', 'above', 'none'];
      const long = {
        ...slower,
        from: '2026-08-01',
        to: '2026-10-31',
        days: days(92).map((d, i) => ({ ...d, state: states[i % 5]! })),
      };
      const blocks = doc(long, personal);
      const { pages } = draw(blocks);
      expect(names(pages[0]!)).toEqual(['head', 'takeaway', 'calendar']);
      const calendars = pages
        .flatMap((p) => p.blocks)
        .filter((b) => b.type === 'calendar');
      const whole = blocks.find((b) => b.type === 'calendar')!;
      expect(calendars).toEqual([{ ...whole, compact: true }]);
      expect(pages[1]!.blocks[0]!.type === 'why').toBe(personal);
    },
  );

  it('a block longer than the page leaves the first one, the calendar follows it', () => {
    const blocks = doc({ ...slower, days: days(92) }).map((b): Block =>
      b.type === 'why' ? { ...b, text: 'word '.repeat(700) } : b,
    );
    const first = names(draw(blocks).pages[0]!);
    expect(first).toContain('head');
    expect(first).not.toContain('calendar+why');
  });

  it('every page fits its height', () => {
    const { pages } = draw(doc(slower));
    for (const { blocks, zoom } of pages) {
      const inner = (A4.width - 80) / zoom;
      const used = blocks.reduce(
        (sum, b) =>
          sum + 14 + drawBlock(fakeContext(), b, theme, f, 0, 0, inner).height,
        -14,
      );
      expect(used * zoom).toBeLessThanOrEqual(BODY);
    }
    expect(TOP + BODY).toBeLessThan(A4.height - 32);
  });

  it('the longest texts stay in their column, whole', () => {
    const word = 'a'.repeat(40);
    const long = `Mushrooms with sour cream and herbs, baked potatoes and a very large salad today ${word}`;
    const table = (id: 'kcal' | 'macros'): Block => ({
      type: 'table',
      id,
      title: long,
      rows: [[long, long]],
      note: long,
    });
    const { texts } = draw([
      { type: 'head', title: long, meta: long, personal: null },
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
        items: [{ title: long, likelihood: 'high', text: long, own: false }],
        step: long,
      },
      table('kcal'),
      table('macros'),
    ]);
    const half = A4.width / 2;
    for (const x of texts.flat()) {
      expect(x.x).toBeGreaterThanOrEqual(40);
      expect(x.x + x.width).toBeLessThanOrEqual(A4.width - 40 + 0.01);
    }
    // In the columns nothing crosses the middle: only the full-width head and footers may.
    const start = texts[0]!.findIndex((x) => x.text === 'Mon');
    for (const x of texts[0]!.slice(start, -2))
      expect(x.x >= half || x.x + x.width <= half).toBe(true);
  });
});
