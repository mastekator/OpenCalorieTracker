import { expect } from 'storybook/test';

/** For plays: at every text size the comparison rows keep words whole, apart from each other and inside the card. */
export async function expectRowsReadable(root: HTMLElement) {
  const range = document.createRange();
  const boxes = (node: Node) => {
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => r.width > 0);
  };
  const rows = root.querySelector<HTMLElement>('.weight-why__compare')!;
  for (const size of ['100%', '125%', '150%', '175%', '200%']) {
    document.documentElement.style.fontSize = size;
    const page = document.documentElement;
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
    const edge = rows.getBoundingClientRect().right;
    const parts: { row: string; box: DOMRect }[] = [];
    for (const el of rows.querySelectorAll('dt, dd')) {
      const node = el.lastChild as Text;
      const row = `${size} ${node.data}`;
      for (const box of boxes(node)) {
        await expect(box.right, row).toBeLessThanOrEqual(edge + 0.5);
        for (const other of parts)
          await expect(
            box.left < other.box.right - 0.5 &&
              other.box.left < box.right - 0.5 &&
              box.top < other.box.bottom - 0.5 &&
              other.box.top < box.bottom - 0.5,
            `${row} over ${other.row}`,
          ).toBe(false);
      }
      parts.push(...boxes(node).map((box) => ({ row, box })));
      // A number stays on one line with its unit; a label breaks between words only.
      const whole = el.tagName === 'DD' ? /.+/g : /[\p{L}\p{N}]+/gu;
      for (const word of node.data.matchAll(whole)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const lines = new Set(
          [...range.getClientRects()].map((r) => Math.round(r.top)),
        );
        await expect(lines.size, `${row}: «${word[0]}» in one line`).toBe(1);
      }
    }
  }
}
