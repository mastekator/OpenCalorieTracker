import { afterEach, describe, expect, it, vi } from 'vitest';
import { followTextSize, rootSize } from './textSize';

const bodySize = (px: string) =>
  vi
    .spyOn(window, 'getComputedStyle')
    .mockReturnValue({ fontSize: px } as CSSStyleDeclaration);
const ua = (value: string) =>
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);

afterEach(() => {
  vi.restoreAllMocks();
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
  it('leaves Android alone', () => {
    ua('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36');
    bodySize('30px');
    followTextSize();
    expect(document.documentElement.style.fontSize).toBe('');
  });
});
