import { useLayoutEffect, type ReactNode } from 'react';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

/** Root font at `size`, as with large text in the browser; reset on leaving the story. */
function LargeText({ size, children }: { size: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = size;
    return () => {
      root.style.fontSize = '';
    };
  }, [size]);
  return children;
}

/** Story decorator: large text at `size` on the narrowest phone. */
export const textAt = (size: string) => (Story: () => ReactNode) => (
  <LargeText size={size}>{Story()}</LargeText>
);

/** 150 % (OCT-1082). */
export const largeText = textAt('150%');
/** 175 % (OCT-1179). */
export const largerText = textAt('175%');
/** 200 % (OCT-1368). */
export const largestText = textAt('200%');

/** Story decorator for `layout: 'fullscreen'`: the sides of a screen in the app, the same with any text size (OCT-1504). */
export const screenSides = (Story: () => ReactNode) => (
  <div style={{ paddingInline: 'var(--screen-gutter)' }}>{Story()}</div>
);

/** Story decorator: «AI provider» lets its texts break at any letter, and so squeezes its buttons (OCT-1504). */
export const providerText = (Story: () => ReactNode) => (
  <div style={{ overflowWrap: 'anywhere' }}>{Story()}</div>
);

/** Lines the word "Tracker" in `selector` spans: 1 when the product name breaks only at its U+200B (OCT-1180). */
export const trackerLines = (root: HTMLElement, selector: string) => {
  const text = root.querySelector(selector)!.firstChild!;
  const at = text.textContent!.indexOf('Tracker');
  const range = document.createRange();
  range.setStart(text, at);
  range.setEnd(text, at + 'Tracker'.length);
  return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
    .size;
};

/** What runs past the window: the page's sideways scroll and `selector` matches ending outside it (OCT-1181). */
export const pastWindow = (root: HTMLElement, selector: string) => {
  const out = [...root.querySelectorAll(selector)]
    .filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5)
    .map(
      (el) =>
        `${el.getAttribute('class') ?? el.tagName} ${Math.round(el.getBoundingClientRect().right - innerWidth)}px`,
    );
  const scroll = document.documentElement.scrollWidth - innerWidth;
  return scroll ? [`page scrolls ${scroll}px`, ...out] : out;
};

/** What inside each `box` sticks out of its left or right edge, text included: the window's edge is further off (OCT-1292). */
export const pastBox = (root: HTMLElement, box: string) =>
  [...root.querySelectorAll(box)].flatMap((outer) => {
    const edge = outer.getBoundingClientRect();
    return [outer, ...outer.querySelectorAll('*')].flatMap((el) => {
      const rects = [el.getBoundingClientRect()];
      // Text cut with an ellipsis does not show past its own box.
      if (getComputedStyle(el).textOverflow !== 'ellipsis')
        for (const text of el.childNodes) {
          if (text.nodeType !== Node.TEXT_NODE) continue;
          const content = document.createRange();
          content.selectNodeContents(text);
          rects.push(...content.getClientRects());
        }
      const past = Math.max(
        ...rects
          .filter((r) => r.width > 0)
          .map((r) => Math.max(edge.left - r.left, r.right - edge.right)),
      );
      return past > 0.5
        ? [`${el.getAttribute('class') ?? el.tagName} ${Math.round(past)}px`]
        : [];
    });
  });

/** Texts of the shown `selector` matches wider than their own box: cut with an ellipsis or spilling out (OCT-1551). */
export const wideTexts = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)]
    .filter((el) => el.scrollWidth > el.clientWidth)
    .map((el) => el.textContent);

/** Texts of the `selector` matches cut by a clipping parent, e.g. past its line clamp (OCT-1521). */
export const clippedTexts = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)]
    .filter((el) => {
      const text = textRect(el);
      for (let box = el.parentElement; box; box = box.parentElement) {
        if (getComputedStyle(box).overflowY === 'visible') continue;
        const { top, bottom } = box.getBoundingClientRect();
        // A line's text box may be a little taller than the line itself.
        if (text.top < top - 2 || text.bottom > bottom + 2) return true;
      }
      return false;
    })
    .map((el) => el.textContent);

/** Children of the `grid` in its first row (OCT-1557). */
export const inFirstRow = (root: HTMLElement, grid: string) => {
  const tops = [...root.querySelector(grid)!.children].map((el) =>
    Math.round(el.getBoundingClientRect().top),
  );
  return tops.filter((top) => top === tops[0]).length;
};

/** Words of `el`'s text that break across lines, e.g. a title squeezed letter by letter (OCT-1181). */
export const brokenWords = (el: Element) => {
  // An icon may come first, as in a button.
  const texts = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
  if (!texts.length) throw new Error(`No text in ${el.className}`);
  const broken: string[] = [];
  for (const text of texts)
    for (const m of text.textContent!.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(text, m.index);
      range.setEnd(text, m.index + m[0].length);
      const tops = new Set(
        [...range.getClientRects()].map((r) => Math.round(r.top)),
      );
      if (tops.size > 1) broken.push(m[0]);
    }
  return broken;
};

/** At 100, 125, 150 and 200 % text: the words of every `words` match are whole (40 characters without a space
    may break), nothing sticks out of a `box`, no sideways scroll. For a story with `largestText`, which resets the size on leaving (OCT-1500). */
export const checkWords = async (
  root: HTMLElement,
  words: string,
  box: string,
  also: (size: string) => Promise<void> = async () => {},
) => {
  await waitFor(() => expect(root.querySelector(words)).not.toBeNull());
  for (const size of ['100%', '125%', '150%', '200%']) {
    document.documentElement.style.fontSize = size;
    const broken = [...root.querySelectorAll(words)]
      .flatMap(brokenWords)
      .filter((word) => word.length < 40);
    await expect({ size, broken }).toEqual({ size, broken: [] });
    await expect({ size, past: pastBox(root, box) }).toEqual({
      size,
      past: [],
    });
    for (const el of [
      document.documentElement,
      ...root.querySelectorAll('.sheet__body'),
    ])
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    await also(size);
  }
};

/** Words of `el` that break though they fit in a line of the `line` width. */
export const brokenShortWords = (el: HTMLElement, line: number) => {
  const width = (word: string) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position: absolute; white-space: nowrap';
    probe.textContent = word;
    el.append(probe);
    const { width } = probe.getBoundingClientRect();
    probe.remove();
    return width;
  };
  return brokenWords(el).filter((word) => width(word) <= line);
};

/** A word of `el` breaks only when it is wider than the whole line, and with a hyphen;
    English breaks at any letter, WebKit lets it run past the edge otherwise (OCT-1503). */
export const checkWideWords = async (el: HTMLElement) => {
  const line = el.getBoundingClientRect().width;
  await expect(brokenShortWords(el, line)).toEqual([]);
  // The style itself too: a browser without a hyphenation dictionary passes otherwise.
  await expect(getComputedStyle(el).hyphens).toBe(
    brokenWords(el).length && document.documentElement.lang === 'ru'
      ? 'auto'
      : 'manual',
  );
};

/** The `count` text buttons in `root` are under their rows, which take the whole width of the card;
    at 390 px with the default text size they stay beside (OCT-1486). */
export const checkUnderText = async (root: HTMLElement, count: number) => {
  const buttons = root.querySelectorAll('.list-row__under');
  await expect(buttons).toHaveLength(count);
  const beside = innerWidth >= 390 && !document.documentElement.style.fontSize;
  for (const button of buttons) {
    const card = button.parentElement!.getBoundingClientRect();
    const row = button.previousElementSibling!.getBoundingClientRect();
    const { top } = button.getBoundingClientRect();
    if (beside) await expect(top).toBeLessThan(row.bottom);
    else {
      await expect(top).toBeGreaterThanOrEqual(row.bottom - 0.5);
      await expect(row.width).toBeCloseTo(card.width, 0);
    }
  }
};

/** Numbers in `el` torn across lines, from their unit too: «20|27 г.», «0,2|кг» (OCT-1368). */
export const brokenNumbers = (el: Element) => {
  const broken: string[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    // Split at plain spaces only: a no-break space holds its parts together.
    for (const m of text.textContent!.matchAll(/[^ ]*\d[^ ]*/g)) {
      const range = document.createRange();
      range.setStart(text, m.index);
      range.setEnd(text, m.index + m[0].length);
      const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
      if (new Set(tops).size > 1) broken.push(m[0]);
    }
  }
  return broken;
};

/** Whether the icon of the banner in `root` is above its text or beside it (OCT-1368). */
export const bannerIcon = (root: HTMLElement) =>
  root.querySelector('.banner__icon')!.getBoundingClientRect().bottom <=
  root.querySelector('.banner__text')!.getBoundingClientRect().top
    ? 'above'
    : 'beside';

/** The burned line of `root`: its source ends the line or starts one under the values, and it is centred between the edges a person sees (OCT-1371). */
export const checkBurnedLine = async (
  root: HTMLElement,
  source: 'beside' | 'below' | 'either' = 'either',
) => {
  const line = root.querySelector<HTMLElement>('.burned-line')!;
  const box = (selector: string) =>
    line.querySelector(selector)!.getBoundingClientRect();
  const text = box('.burned-line__text');
  const small = box('small');
  const below = small.top >= box('.burned-line__values').bottom - 0.5;
  if (source !== 'either')
    await expect(below ? 'below' : 'beside').toBe(source);
  if (below) await expect(small.left).toBeCloseTo(text.left, 0);
  else await expect(small.right).toBeCloseTo(text.right, 0);

  let next = line.nextElementSibling;
  if (next?.tagName === 'DIALOG') next = next.nextElementSibling;
  const row = line.getBoundingClientRect();
  const bottom = next
    ? next.getBoundingClientRect().top
    : line.parentElement!.getBoundingClientRect().bottom;
  // No gap to the next line or the card's edge.
  await expect(row.bottom).toBeCloseTo(bottom, 0);
  const middle = (row.top + line.clientTop + bottom) / 2;
  for (const { top, height } of [
    text,
    ...[...line.querySelectorAll(':scope > svg')].map((icon) =>
      icon.getBoundingClientRect(),
    ),
  ])
    await expect(Math.abs(top + height / 2 - middle)).toBeLessThanOrEqual(1);
};

/** Texts of the `selector` matches that take more than one line, e.g. grams torn from their unit (OCT-1295). */
export const wrapped = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)]
    .filter((el) => {
      const { top, bottom } = textRect(el);
      return bottom - top >= parseFloat(getComputedStyle(el).fontSize) * 2;
    })
    .map((el) => el.textContent);

/** The box of `el`'s text, without the visually hidden `hidden` (OCT-1268). */
export const textRect = (el: Element, hidden = '.micros-sr') => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const rects: DOMRect[] = [];
  while (walker.nextNode()) {
    if (walker.currentNode.parentElement!.closest(hidden)) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    rects.push(...range.getClientRects());
  }
  return {
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
};

/** Pairs of `selector` matches whose texts overlap: a text may run out of its own box (OCT-1506). */
export const overlappingTexts = (root: HTMLElement, selector: string) => {
  const texts = [...root.querySelectorAll(selector)]
    .filter((el) => el.textContent)
    .map((el) => ({ name: el.textContent, r: textRect(el) }));
  return texts.flatMap((a, i) =>
    texts
      .slice(i + 1)
      .filter(
        ({ r }) =>
          Math.min(a.r.right, r.right) - Math.max(a.r.left, r.left) > 0.5 &&
          Math.min(a.r.bottom, r.bottom) - Math.max(a.r.top, r.top) > 0.5,
      )
      .map((b) => `${a.name} / ${b.name}`),
  );
};

/** Swipes `row` left by touch: it opens by the whole width of `action`, whose label isn't cut. Returns that width (OCT-1399). */
export const swipeOpen = async (row: HTMLElement, action: string) => {
  const button = row.querySelector<HTMLElement>(action)!;
  const width = button.offsetWidth;
  const at = (clientX: number) => ({ pointerType: 'touch', clientX });
  fireEvent.pointerDown(row, at(300));
  fireEvent.pointerMove(row, at(300 - width * 0.75));
  fireEvent.pointerUp(row, at(300 - width * 0.75));
  await waitFor(() =>
    expect(row.style.getPropertyValue('--swipe-offset')).toBe(`-${width}px`),
  );
  await expect(pastBox(row, action)).toEqual([]);
  // Past 60 % of the row a swipe deletes at once: the button must open before that.
  await expect(width).toBeLessThan(row.offsetWidth * 0.6);
  return width;
};

/** Pairs of `selector` matches whose boxes overlap: a tap there may hit the wrong one (OCT-1437).
    What is scrolled out of a sheet's body is hidden under its header or footer, so only the visible part counts. */
export const overlapping = (root: HTMLElement, selector: string) => {
  const boxes = [...root.querySelectorAll(selector)].map((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const body = el.closest('.sheet__body')?.getBoundingClientRect();
    return {
      name: el.getAttribute('aria-label') ?? el.className,
      r: {
        left,
        right,
        top: Math.max(top, body?.top ?? top),
        bottom: Math.min(bottom, body?.bottom ?? bottom),
      },
    };
  });
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b) => {
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      return x > 0.5 && y > 0.5
        ? [`${a.name} / ${b.name} ${Math.round(x)}px`]
        : [];
    }),
  );
};

/** Values of the `selector` fields that do not fit in them: the field cuts them silently (OCT-1438). */
export const cutValues = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll<HTMLInputElement>(selector)].flatMap((field) => {
    const { font, fontVariantNumeric, letterSpacing } = getComputedStyle(field);
    const probe = document.createElement('span');
    Object.assign(probe.style, { font, fontVariantNumeric, letterSpacing });
    probe.style.position = 'absolute';
    probe.style.whiteSpace = 'pre';
    probe.textContent = field.value;
    document.body.append(probe);
    const past = probe.getBoundingClientRect().width - field.clientWidth;
    probe.remove();
    return past > 0.5 ? [`${field.value} ${Math.ceil(past)}px`] : [];
  });

/** The form in `root` fits: no sideways scroll, no label or button past its field, no cut number, no buttons on each other (OCT-1446). */
export const checkFields = async (root: HTMLElement, field = '.field') => {
  for (const el of [
    document.documentElement,
    ...root.querySelectorAll('.sheet__body'),
  ])
    await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
  await expect(pastBox(root, field)).toEqual([]);
  await expect(cutValues(root, `${field} input[inputmode]`)).toEqual([]);
  await expect(overlapping(root, 'button')).toEqual([]);
};

/** The segments in `root`: no option on another or past the edge, no word broken, no sideways scroll (OCT-1482). */
export const checkSegments = async (root: HTMLElement) => {
  const options = root.querySelectorAll('.segment__option');
  await expect(options.length).toBeGreaterThan(1);
  for (const segment of root.querySelectorAll('.segment')) {
    // What a sheet has scrolled out does not count as overlapping.
    segment.scrollIntoView({ block: 'center' });
    await expect(overlapping(root, '.segment__option')).toEqual([]);
  }
  await expect(pastBox(root, '.segment')).toEqual([]);
  await expect([...options].flatMap(brokenWords)).toEqual([]);
  for (const el of [
    document.documentElement,
    ...root.querySelectorAll('.sheet__body'),
  ])
    await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
};

/** Selecting each option in turn never moves an option to another place (OCT-1482). */
export const checkSteadySegment = async (root: HTMLElement) => {
  const options = [...root.querySelectorAll<HTMLElement>('.segment__option')];
  const tops = () => options.map((o) => Math.round(o.offsetTop));
  const before = tops();
  for (const option of options) {
    await userEvent.click(option);
    await waitFor(() => expect(option).toHaveAttribute('aria-checked', 'true'));
    await expect(tops()).toEqual(before);
  }
};

/** Each state's icon is at the first line of its text, which does not reach under the chevron;
    the state takes the room up to the chevron, and its words are whole with the default text size (OCT-1488). */
export const checkStates = async (root: HTMLElement) => {
  const states = [
    ...root.querySelectorAll('.settings__status > .integration-status'),
  ];
  await expect(states).not.toEqual([]);
  for (const state of states) {
    const icon = state.firstElementChild!.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(state.lastChild!);
    const lines = [...text.getClientRects()];
    const middle = icon.top + icon.height / 2;
    await expect(middle).toBeGreaterThan(lines[0]!.top);
    await expect(middle).toBeLessThan(lines[0]!.bottom);
    await expect(icon.right).toBeLessThanOrEqual(lines[0]!.left);
    const chevron = state
      .closest('.list-row')!
      .querySelector('.list-row__chevron')!
      .getBoundingClientRect();
    await expect(
      Math.max(...lines.map((line) => line.right)),
    ).toBeLessThanOrEqual(chevron.left + 0.5);
    // Whether «Выключено» fits with large text depends on the machine's font, the room it gets does not.
    await expect(state.getBoundingClientRect().right).toBeCloseTo(
      chevron.left,
      0,
    );
    if (!document.documentElement.style.fontSize)
      await expect(brokenWords(state)).toEqual([]);
  }
};
