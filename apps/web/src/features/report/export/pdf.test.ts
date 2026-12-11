import { describe, expect, it } from 'vitest';
import { writePdf, type PdfPage } from './pdf';

const page = (...texts: string[]): PdfPage => ({
  jpeg: new Uint8Array([0xff, 0xd8, 0x0a, 0x00, 0xff, 0xd9]),
  width: 1240,
  height: 1754,
  fragments: texts.map((text, i) => ({
    x: 40,
    y: 48 + i * 20,
    size: 12,
    text,
    width: 100,
  })),
});
/** One character a byte, so an index is an offset. */
const read = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => String.fromCharCode(b)).join('');
const make = (...pages: PdfPage[]) =>
  read(writePdf(pages, { title: 'Октябрь 2026', lang: 'ru' }));

/** The text of every line, decoded as a viewer does: the font of a run, its /ToUnicode. */
function textOf(pdf: string) {
  const body = (ref: string) =>
    new RegExp(`\\n${ref} 0 obj\\n([\\s\\S]*?)\\nendobj`).exec(pdf)![1]!;
  const maps = new Map(
    [.../\/Font << (.*?) >>/.exec(pdf)![1]!.matchAll(/\/(F\d+) (\d+)/g)].map(
      ([, name, ref]) => {
        const cmap = body(/\/ToUnicode (\d+)/.exec(body(ref!))![1]!);
        return [
          name!,
          new Map(
            [...cmap.matchAll(/^<(..)> <(.*)>$/gm)].map(([, code, u]) => [
              code!,
              u!.replace(/..../g, (h) => String.fromCharCode(parseInt(h, 16))),
            ]),
          ),
        ] as const;
      },
    ),
  );
  return [...pdf.matchAll(/^.* Tm( .*)$/gm)].map(([, runs]) =>
    [...runs!.matchAll(/\/(F\d+) \S+ Tf <(.*?)> Tj/g)]
      .map(([, font, codes]) =>
        codes!.replace(/../g, (c) => maps.get(font!)!.get(c)!),
      )
      .join(''),
  );
}

describe('writePdf (ADR-0059 §6)', () => {
  it('every offset of xref leads to its object, the streams are as long as they say', () => {
    const pdf = make(page('Отчёт'), page('Report'), page());
    const start = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 5)).toBe('xref\n');
    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(pdf).toContain(`/Size ${offsets.length + 1} `);
    offsets.forEach(([, at], i) =>
      expect(pdf.slice(Number(at)).startsWith(`${i + 1} 0 obj\n`)).toBe(true),
    );
    const streams = [...pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)];
    expect(streams.length).toBe(7); // two a page and the font's map
    for (const m of streams) {
      const end = m.index + m[0].length + Number(m[1]);
      expect(pdf.slice(end, end + 10)).toBe('\nendstream');
    }
  });

  it('has the pages, the language and the period, and no name', () => {
    const pdf = make(page('a'), page('b'));
    expect(pdf).toContain('/Count 2 ');
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(pdf).toContain('/Lang (ru)');
    expect(pdf).not.toMatch(/\/(Author|Creator|Producer)/);
  });

  it('the text reads back: Cyrillic, emoji, a non-breaking space as a plain one', () => {
    const pdf = make(page('Борщ со сметаной', '🍲 80 кг → 79'));
    expect(textOf(pdf)).toEqual(['Борщ со сметаной', '🍲 80 кг → 79']);
  });

  it('more characters than a font holds', () => {
    const many = Array.from({ length: 600 }, (_, i) =>
      String.fromCharCode(0x4e00 + i),
    ).join('');
    const pdf = make(page(many, 'я'));
    expect(textOf(pdf)).toEqual([many, 'я']);
    expect(pdf.match(/\/Type \/Font /g)).toHaveLength(3);
  });

  it('a line is as wide as its picture, on its baseline', () => {
    // 4 characters × 12 pt × 0.5 em = 24 pt, the picture has 100.
    expect(make(page('abcd'))).toContain(
      '416.67 Tz 1 0 0 1 40 784.16 Tm /F0 12 Tf',
    );
  });
});
