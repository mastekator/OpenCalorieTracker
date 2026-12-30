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

it('follows a scroll inside the screen, which does not bubble', () => {
  const { el } = bar(80);
  const detach = bottomBar(el)!;
  notify();
  vi.mocked(el.getBoundingClientRect).mockReturnValue(
    new DOMRect(0, -300, 320, 80),
  );
  el.dispatchEvent(new Event('scroll'));
  expect(offset()).toBe('300px');
  detach();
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

it('counts what a pinned block covers, wherever it is now, and nothing for one in the flow', () => {
  const pinned = () =>
    document.documentElement.style.getPropertyValue('--bottom-bar-pinned');
  const { el, resize } = bar(80);
  el.style.cssText = 'position: sticky; bottom: 49px';
  const detach = bottomBar(el)!;
  notify();
  expect(pinned()).toBe('129px');
  // Back in the flow, 300px above the window's bottom edge.
  vi.mocked(el.getBoundingClientRect).mockReturnValue(
    new DOMRect(0, -300, 320, 80),
  );
  notify();
  expect(offset()).toBe('300px');
  expect(pinned()).toBe('129px');
  el.style.position = 'static';
  notify();
  expect(pinned()).toBe('');
  el.style.position = 'fixed';
  resize(80);
  expect(pinned()).toBe('129px');
  detach();
  expect(pinned()).toBe('');
});
