import { expect, type Page } from '@playwright/test';

/** Nothing on the screen is wider than the window. The message names the screen, the width, the language and what sticks out. */
export async function expectFitsWidth(
  page: Page,
  {
    screen,
    locale = 'en',
    skip,
  }: {
    screen: string;
    locale?: string;
    /** A selector of what is wider by design; the page itself is still checked. */
    skip?: string;
  },
) {
  const problems = await page.evaluate((skip) => {
    const width = document.documentElement.clientWidth;
    // An element past the edge sits on a fractional pixel at times.
    const TOLERANCE = 1;

    // Only a declared overflow-x is meant to scroll sideways: `overflow-y: auto` alone also computes to overflow-x: auto.
    const sideways: string[] = [];
    const collect = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (
          rule instanceof CSSStyleRule &&
          /^(auto|scroll)$/.test(rule.style.overflowX)
        )
          sideways.push(rule.selectorText);
        if ('cssRules' in rule) collect(rule.cssRules as CSSRuleList);
      }
    };
    for (const sheet of document.styleSheets) collect(sheet.cssRules);
    const scrolls = (el: Element) =>
      /^(auto|scroll)$/.test(getComputedStyle(el).overflowX) &&
      sideways.some((selector) => el.matches(selector));

    const inScroller = (el: Element) => {
      for (let up = el.parentElement; up; up = up.parentElement)
        if (scrolls(up)) return true;
      return false;
    };

    // Text cut with an ellipsis is cut on purpose: what is past the edge is hidden.
    const inEllipsis = (el: Node) => {
      for (let up = el.parentElement; up; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.textOverflow === 'ellipsis' && style.overflowX !== 'visible')
          return true;
      }
      return false;
    };

    const found: { text: string; by: number }[] = [];
    const extra = document.documentElement.scrollWidth - width;
    if (extra > 0)
      found.push({
        text: `the page scrolls sideways by ${extra}px`,
        by: Infinity,
      });
    // scrollWidth misses what a parent with overflow: hidden has cut off.
    for (const el of document.body.querySelectorAll('*')) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const right = box.right + scrollX - width;
      const left = -(box.left + scrollX);
      if (right <= TOLERANCE && left <= TOLERANCE) continue;
      if (
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      if (el.closest('.sr-only') || inScroller(el) || inEllipsis(el)) continue;
      if (skip && el.closest(skip)) continue;
      // Shapes are cut off by their svg, which is checked itself.
      if (el instanceof SVGElement && el.ownerSVGElement) continue;
      const name = [el.tagName.toLowerCase(), ...el.classList].join('.');
      for (const [side, by] of [
        ['right', right],
        ['left', left],
      ] as const)
        if (by > TOLERANCE)
          found.push({
            text: `${name}: ${Math.ceil(by)}px past the ${side} edge`,
            by,
          });
    }
    // Past the edge by under the tolerance, with no size, or a ::before/::after: name the deepest boxes that reach past it.
    if (extra > 0 && found.length === 1) {
      // scrollWidth counts the ::before/::after too, but only of a box that does not clip them.
      const reach = (el: Element) => {
        const box = el.getBoundingClientRect();
        const content =
          getComputedStyle(el).overflowX === 'visible' ? el.scrollWidth : 0;
        return Math.max(box.right, box.left + content) + scrollX - width;
      };
      const past = [...document.body.querySelectorAll('*')].filter(
        (el) =>
          reach(el) > 0 &&
          !(el instanceof SVGElement && el.ownerSVGElement) &&
          !inScroller(el) &&
          !inEllipsis(el) &&
          !(skip && el.closest(skip)),
      );
      for (const el of past)
        if (!past.some((other) => other !== el && el.contains(other))) {
          const pseudo = ['::before', '::after'].filter(
            (p) => getComputedStyle(el, p).content !== 'none',
          );
          found.push({
            text: `${[el.tagName.toLowerCase(), ...el.classList].join('.')}${pseudo.join('')}: reaches ${reach(el).toFixed(2)}px past the right edge`,
            by: reach(el),
          });
        }
    }
    // A label wider than its button spills over its neighbours without widening the page.
    // Only text counts: badges on a tile's corner stick out on purpose.
    for (const button of document.body.querySelectorAll('button')) {
      if (button.closest('.sr-only') || inScroller(button)) continue;
      if (skip && button.closest(skip)) continue;
      const box = button.getBoundingClientRect();
      const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      let by = 0;
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const parent = node.parentElement!;
        if (
          !node.textContent?.trim() ||
          inEllipsis(node) ||
          parent.closest('.sr-only')
        )
          continue;
        // Text in a box that clips it (ellipsis, visually hidden) is cut on purpose.
        let clipped = false;
        for (
          let up: Element | null = parent;
          up && up !== button;
          up = up.parentElement
        )
          if (getComputedStyle(up).overflowX !== 'visible') clipped = true;
        if (clipped) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects())
          by = Math.max(by, line.right - box.right, box.left - line.left);
      }
      if (by <= TOLERANCE || !button.checkVisibility()) continue;
      found.push({
        text: `button "${button.textContent?.trim().slice(0, 30)}": text ${Math.ceil(by)}px past its edge`,
        by,
      });
    }
    // A widened screen moves most of its elements: the farthest ones are enough.
    return found
      .sort((a, b) => b.by - a.by)
      .slice(0, 10)
      .map((f) => f.text);
  }, skip);
  const width = page.viewportSize()?.width;
  expect(
    problems,
    `${screen} at ${width}px (${locale}) fits the window`,
  ).toEqual([]);
}
