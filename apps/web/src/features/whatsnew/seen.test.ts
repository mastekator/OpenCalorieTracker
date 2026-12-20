import { beforeEach, describe, expect, it } from 'vitest';
import { LAST_USER_KEY } from '../../data/user';
import { initWhatsNewSeen, markWhatsNewSeen, shouldShowWhatsNew } from './seen';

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
