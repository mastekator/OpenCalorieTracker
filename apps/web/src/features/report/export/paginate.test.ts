import { describe, expect, it } from 'vitest';
import type { Block } from './exportDoc';
import { paginate } from './paginate';

const list = (n: number, title = 'List'): Block => ({
  type: 'list',
  kind: 'good',
  title,
  items: Array.from({ length: n }, (_, i) => ({ text: `${i}`, step: null })),
});
const note = (text = '20'): Block => ({ type: 'note', text });
/** A title or a grid is 10 high, a row is 10; a note says its own height. */
const height = (b: Block): number =>
  b.type === 'list'
    ? 10 + b.items.length * 10
    : b.type === 'table'
      ? 10 + b.rows.length * 10 + (b.note ? 10 : 0)
      : b.type === 'calendar'
        ? (b.days.length && 50) + b.series.length * 10
        : b.type === 'why'
          ? 10 + (b.text ? 20 : 0) + b.items.length * 10 + (b.step ? 10 : 0)
          : b.type === 'note'
            ? Number(b.text)
            : 0;
const pages = (blocks: Block[], page = 50, gap = 5) =>
  paginate(blocks, page, gap, height, (s) => `${s} · cont.`);

describe('paginate', () => {
  it('nothing makes no page', () => {
    expect(pages([])).toEqual([]);
    expect(pages([note('0')])).toEqual([]);
  });

  it('a block of exactly the page fits; one more starts the next page', () => {
    expect(pages([list(4)])).toEqual([[list(4)]]);
    expect(pages([note('20'), note('25')])).toEqual([[note('20'), note('25')]]);
    expect(pages([note('20'), note('26')])).toEqual([
      [note('20')],
      [note('26')],
    ]);
  });

  it('a block that fits a page is moved whole, not cut', () => {
    expect(pages([note('30'), list(3)])).toEqual([[note('30')], [list(3)]]);
  });

  it('a block higher than the page is alone on it', () => {
    expect(pages([note(), note('80'), note()])).toEqual([
      [note()],
      [note('80')],
      [note()],
    ]);
  });

  it('a long list goes on by rows under its title; the next block follows the tail', () => {
    const got = pages([list(9), note('10')]);
    expect(
      got.map((page) =>
        page.map((b) =>
          b.type === 'list'
            ? `${b.title}: ${b.items.map((x) => x.text).join('')}`
            : b.type,
        ),
      ),
    ).toEqual([
      ['List: 0123'],
      ['List · cont.: 4567'],
      ['List · cont.: 8', 'note'],
    ]);
  });

  it('the note of a table, the step of «why» and the head of both come once', () => {
    const rows = Array.from({ length: 6 }, (_, i) => [`${i}`, '1'] as const);
    const table = pages([
      {
        type: 'table',
        id: 'above',
        title: 'T',
        rows: [...rows] as never,
        note: 'n',
      },
    ]);
    expect(table.flat().map((b) => b.type === 'table' && b.note)).toEqual([
      null,
      'n',
    ]);
    const item = { title: 'a', likelihood: null, text: 'b', own: false };
    const why = pages([
      {
        type: 'why',
        title: 'W',
        bars: [],
        text: 'x',
        items: Array(5).fill(item),
        step: 's',
      },
    ]).flat();
    expect(
      why.map((b) => b.type === 'why' && [b.text, b.items.length, b.step]),
    ).toEqual([
      ['x', 2, null],
      [null, 3, 's'],
    ]);
  });

  it('a calendar is never cut, its series go on', () => {
    const got = pages([
      {
        type: 'calendar',
        days: [{ date: '2026-10-01', state: 'in' }],
        norm: true,
        series: [1, 2].map((n) => ({ state: 'in', text: `${n}` })),
      },
    ]).flat();
    expect(
      got.map((b) => b.type === 'calendar' && [b.days.length, b.series.length]),
    ).toEqual([
      [1, 0],
      [0, 2],
    ]);
  });
});
