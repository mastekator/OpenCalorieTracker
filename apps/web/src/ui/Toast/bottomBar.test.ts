import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bottomBar } from './bottomBar';

let notify: () => void;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        notify = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const offset = () =>
  document.documentElement.style.getPropertyValue('--bottom-bar-offset');
/** A block `height` tall; jsdom has no layout, so the window's bottom edge is at 0. */
const bar = (height: number) => {
  const el = document.body.appendChild(document.createElement('div'));
  const rect = vi.spyOn(el, 'getBoundingClientRect');
  const resize = (h: number) => {
    rect.mockReturnValue(new DOMRect(0, -h, 320, h));
    notify?.();
  };
  resize(height);
  return { el, resize };
};

it('follows the height of the block, and lets go when it is hidden or gone', () => {
  const { el, resize } = bar(80);
  const detach = bottomBar(el)!;
  notify();
  expect(offset()).toBe('80px');
  resize(120);
  expect(offset()).toBe('120px');
  resize(0);
  expect(offset()).toBe('');
  resize(90);
  window.dispatchEvent(new Event('scroll'));
  expect(offset()).toBe('90px');
  detach();
  expect(offset()).toBe('');
  expect(document.body.children).toHaveLength(1);
});

it('the old block leaving after the new one came keeps the new offset', () => {
  const first = bottomBar(bar(80).el)!;
  notify();
  const second = bottomBar(bar(140).el)!;
  notify();
  first();
  expect(offset()).toBe('140px');
  second();
  expect(offset()).toBe('');
});
