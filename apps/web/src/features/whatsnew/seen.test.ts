import { beforeEach, describe, expect, it } from 'vitest';
import { LAST_USER_KEY } from '../../data/user';
import {
  initWhatsNewSeen,
  isNewSince,
  markWhatsNewSeen,
  shouldShowWhatsNew,
  whatsNewSeenAtStart,
} from './seen';

const lastUser = () =>
  localStorage.setItem(
    LAST_USER_KEY,
    JSON.stringify({ id: 1, email: 'a@b.c' }),
  );

beforeEach(() => localStorage.clear());

describe('«What’s new» card mark (OCT-1195, ADR-0067 §3)', () => {
  it('a fresh install shows no card', () => {
    initWhatsNewSeen('0.9.0');
    expect(shouldShowWhatsNew('0.9.0', false)).toBe(false);
  });

  it('a device signed in before the mark existed shows it', () => {
    lastUser();
    initWhatsNewSeen('0.9.0');
    expect(shouldShowWhatsNew('0.9.0', false)).toBe(true);
  });

  it('opened or dismissed: gone until the next version', () => {
    lastUser();
    initWhatsNewSeen('0.9.0');
    markWhatsNewSeen('0.9.0');
    initWhatsNewSeen('0.9.0');
    expect(shouldShowWhatsNew('0.9.0', false)).toBe(false);
    expect(shouldShowWhatsNew('0.9.1', false)).toBe(true);
  });

  it('skipped versions give one card for the current one', () => {
    markWhatsNewSeen('0.8.1');
    expect(shouldShowWhatsNew('0.10.0', false)).toBe(true);
    markWhatsNewSeen('0.10.0');
    expect(shouldShowWhatsNew('0.10.0', false)).toBe(false);
  });

  it('never in the demo', () => {
    lastUser();
    initWhatsNewSeen('0.9.0');
    expect(shouldShowWhatsNew('0.9.0', true)).toBe(false);
  });
});

describe('«New» tags on the What’s new screen (OCT-1200)', () => {
  it('keeps the mark read at launch after the card moves it', () => {
    markWhatsNewSeen('0.8.0');
    initWhatsNewSeen('0.9.0');
    markWhatsNewSeen('0.9.0');
    expect(whatsNewSeenAtStart('0.9.0', false)).toBe('0.8.0');
  });

  it('a fresh install and the demo count as the current version', () => {
    initWhatsNewSeen('0.9.0');
    expect(whatsNewSeenAtStart('0.9.0', false)).toBe('0.9.0');
    markWhatsNewSeen('0.8.0');
    initWhatsNewSeen('0.9.0');
    expect(whatsNewSeenAtStart('0.9.0', true)).toBe('0.9.0');
  });

  it('updated from before «What’s new»: mark 0', () => {
    lastUser();
    initWhatsNewSeen('0.9.0');
    expect(whatsNewSeenAtStart('0.9.0', false)).toBe('0');
  });

  it('tags versions after the mark; mark 0 tags only the current one', () => {
    const vs = ['0.9.0', '0.8.1', '0.8.0', '0.7.1'];
    expect(vs.filter((v) => isNewSince(v, '0.8.0', '0.9.0'))).toEqual([
      '0.9.0',
      '0.8.1',
    ]);
    expect(vs.filter((v) => isNewSince(v, '0.9.0', '0.9.0'))).toEqual([]);
    expect(vs.filter((v) => isNewSince(v, '0', '0.9.0'))).toEqual(['0.9.0']);
  });
});
