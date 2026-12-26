import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followTextSize, rootSize } from './textSize';

const bodySize = (px: string) =>
  vi
    .spyOn(window, 'getComputedStyle')
    .mockReturnValue({ fontSize: px } as CSSStyleDeclaration);
const ua = (value: string) =>
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);

const resizeTo = (width: number, height = 874) => {
  window.innerWidth = width;
  window.innerHeight = height;
  window.dispatchEvent(new Event('resize'));
};
/** The root sizes the page was laid out with. */
const layouts = () => {
  const sizes: string[] = [];
  vi.spyOn(document.documentElement, 'offsetHeight', 'get').mockImplementation(
    () => {
      sizes.push(document.documentElement.style.fontSize);
      return 0;
    },
  );
  return sizes;
};
const { innerWidth, innerHeight } = window;
const listen = window.addEventListener.bind(window);
let stop = new AbortController();

beforeEach(() => {
  // followTextSize listens for the life of the app; here each test drops its listeners.
  stop = new AbortController();
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) =>
      listen(type, listener, { signal: stop.signal }),
  );
});

afterEach(() => {
  stop.abort();
  vi.restoreAllMocks();
  window.innerWidth = innerWidth;
  window.innerHeight = innerHeight;
  document.documentElement.style.fontSize = '';
});

describe('rootSize', () => {
  it('keeps 16 px at the default size and scales larger ones', () => {
    expect(rootSize(17)).toBe(16);
    expect(rootSize(23)).toBeCloseTo(21.65, 2);
  });
  it('caps at 24 px and never goes below 16 px', () => {
    expect(rootSize(30)).toBe(24);
    expect(rootSize(14)).toBe(16);
  });
});

describe('followTextSize', () => {
  it('sets the root size from the iOS body size, removes the probe, re-measures when visible', () => {
    ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    const size = bodySize('23px');
    followTextSize();
    expect(document.documentElement.style.fontSize).toBe('21.6471px');
    expect(document.body.querySelector('span')).toBeNull();

    size.mockReturnValue({ fontSize: '17px' } as CSSStyleDeclaration);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.style.fontSize).not.toBe('16px');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.style.fontSize).toBe('16px');
  });
  it('lays the page out again when the width changes and keeps the iOS size', () => {
    ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    const size = bodySize('23px');
    resizeTo(80);
    followTextSize();
    const sizes = layouts();
    size.mockReturnValue({ fontSize: '21.6471px' } as CSSStyleDeclaration);
    resizeTo(402);
    expect(sizes).toEqual(['21.6571px']);
    expect(document.documentElement.style.fontSize).toBe('21.6471px');
  });
  it('does nothing when only the height changes', () => {
    ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    bodySize('17px');
    resizeTo(402);
    followTextSize();
    const sizes = layouts();
    resizeTo(402, 500);
    expect(sizes).toEqual([]);
  });
  it('leaves Android alone', () => {
    ua('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36');
    bodySize('30px');
    resizeTo(80);
    followTextSize();
    const sizes = layouts();
    resizeTo(402);
    expect(sizes).toEqual([]);
    expect(document.documentElement.style.fontSize).toBe('');
  });
});
