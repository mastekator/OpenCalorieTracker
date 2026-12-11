import type { Fragment } from './layout';

/** A4 in points. */
export const A4 = { width: 595, height: 842 };

export interface PdfPage {
  /** The page as a picture; it covers the whole sheet. */
  jpeg: Uint8Array;
  width: number;
  height: number;
  /** What the picture says, in points from the top left corner. */
  fragments: Fragment[];
}

/** Every glyph of the invisible fonts is half an em wide; `Tz` stretches a line to its picture. */
const GLYPH = 500;
/** The baseline's distance from the top of a line, in font sizes. */
const ASCENT = 0.82;
/** Codes of one font: the space is always 32, other characters take 33–255. */
const FIRST = 33;
const PER_FONT = 256 - FIRST;

const hex = (n: number, digits: number) =>
  n.toString(16).toUpperCase().padStart(digits, '0');
/** UTF-16, as a PDF writes it: a character outside the BMP is a pair. */
const utf16 = (s: string) =>
  Array.from({ length: s.length }, (_, i) => hex(s.charCodeAt(i), 4)).join('');
const num = (n: number) => String(Number(n.toFixed(2)));
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

function toUnicode(chars: string[]) {
  const pairs = [' ', ...chars].map(
    (ch, i) => `<${hex(FIRST - 1 + i, 2)}> <${utf16(ch)}>`,
  );
  const sections: string[] = [];
  // At most 100 pairs in a section.
  for (let i = 0; i < pairs.length; i += 100) {
    const part = pairs.slice(i, i + 100);
    sections.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
${sections.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

/**
 * A PDF of pictures with an invisible text over them, to search and copy (ADR-0059 §6).
 * The text is never painted, so no font is embedded: the codes are told by /ToUnicode.
 */
export function writePdf(
  pages: PdfPage[],
  { title, lang }: { title: string; lang: string },
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const objects: Uint8Array[] = [];
  /** Puts an object and returns its reference. */
  const put = (dict: string, stream?: Uint8Array, at?: number) => {
    const n = at ?? objects.push(new Uint8Array()) - 1;
    objects[n] = stream
      ? concat([
          encoder.encode(
            `${dict.replace(/>>$/, `/Length ${stream.length} >>`)}\nstream\n`,
          ),
          stream,
          encoder.encode('\nendstream'),
        ])
      : encoder.encode(dict);
    return `${n + 1} 0 R`;
  };
  put('', undefined); // 1: the catalog
  put('', undefined); // 2: the pages

  const spaced = (s: string) => [...s.replace(/\s/g, ' ')];
  const chars = [
    ...new Set(
      pages.flatMap((p) => p.fragments.flatMap((x) => spaced(x.text))),
    ),
  ].filter((ch) => ch !== ' ');
  const codeOf = new Map(chars.map((ch, i) => [ch, i]));

  const descriptor = put(
    '<< /Type /FontDescriptor /FontName /Helvetica /Flags 32 /FontBBox [0 -220 500 820] /ItalicAngle 0 /Ascent 820 /Descent -220 /CapHeight 700 /StemV 80 >>',
  );
  const widths = Array(256 - 32)
    .fill(GLYPH)
    .join(' ');
  const fonts: string[] = [];
  for (let i = 0; i === 0 || i < chars.length; i += PER_FONT) {
    const own = chars.slice(i, i + PER_FONT);
    const map = put('<< >>', encoder.encode(toUnicode(own)));
    const names = own.map((ch) => {
      const point = ch.codePointAt(0)!;
      return point > 0xffff ? `/u${hex(point, 5)}` : `/uni${hex(point, 4)}`;
    });
    fonts.push(
      put(
        `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 32 /LastChar 255 /Widths [${widths}] /FontDescriptor ${descriptor} /Encoding << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [32 /space ${names.join(' ')}] >> /ToUnicode ${map} >>`,
      ),
    );
  }
  const fontDict = fonts.map((ref, i) => `/F${i} ${ref}`).join(' ');

  const line = ({ x, y, size, text, width }: Fragment) => {
    const list = spaced(text);
    if (!list.length) return '';
    let out = `${num((width / ((list.length * size * GLYPH) / 1000)) * 100)} Tz 1 0 0 1 ${num(x)} ${num(A4.height - y - size * ASCENT)} Tm`;
    let font = -1;
    let run = '';
    const flush = () => {
      if (run) out += ` /F${font} ${num(size)} Tf <${run}> Tj`;
      run = '';
    };
    for (const ch of list) {
      const i = codeOf.get(ch);
      const own =
        i === undefined ? Math.max(font, 0) : Math.floor(i / PER_FONT);
      if (own !== font) {
        flush();
        font = own;
      }
      run += hex(i === undefined ? 32 : FIRST + (i % PER_FONT), 2);
    }
    flush();
    return out;
  };

  const kids = pages.map((p) => {
    const image = put(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`,
      p.jpeg,
    );
    const content = put(
      '<< >>',
      encoder.encode(
        `q ${A4.width} 0 0 ${A4.height} 0 0 cm /Im0 Do Q\nBT 3 Tr\n${p.fragments.map(line).filter(Boolean).join('\n')}\nET`,
      ),
    );
    return put(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources << /XObject << /Im0 ${image} >> /Font << ${fontDict} >> >> /Contents ${content} >>`,
    );
  });
  const info = put(`<< /Title <FEFF${utf16(title)}> >>`);
  put(`<< /Type /Catalog /Pages 2 0 R /Lang (${lang}) >>`, undefined, 0);
  put(
    `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`,
    undefined,
    1,
  );

  // The comment of high bytes marks the file as binary.
  const parts = [
    encoder.encode('%PDF-1.4\n%'),
    new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]),
  ];
  let offset = parts[0]!.length + parts[1]!.length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    const whole = concat([
      encoder.encode(`${i + 1} 0 obj\n`),
      body,
      encoder.encode('\nendobj\n'),
    ]);
    offsets.push(offset);
    offset += whole.length;
    parts.push(whole);
  });
  parts.push(
    encoder.encode(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} >>\nstartxref\n${offset}\n%%EOF\n`,
    ),
  );
  return concat(parts);
}
