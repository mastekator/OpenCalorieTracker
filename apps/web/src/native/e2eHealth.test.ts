import { afterEach, describe, expect, it, vi } from 'vitest';
import { seedE2eHealth, seedTime } from './e2eHealth';

const health = vi.hoisted(() => ({
  clearTestSamples: vi.fn(),
  seedTestSamples: vi.fn(),
}));
vi.mock('@oct/health', () => ({ Health: health }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('seedTime', () => {
  const now = new Date(2026, 11, 18, 9, 30);
  it('puts past days at local noon and today a minute ago', () => {
    expect(new Date(seedTime(3, now))).toEqual(new Date(2026, 11, 15, 12));
    expect(new Date(seedTime(0, now))).toEqual(new Date(2026, 11, 18, 9, 29));
  });
});

describe('seedE2eHealth', () => {
  it('clears, then seeds weight and body fat', async () => {
    vi.stubEnv('MODE', 'native');
    expect(await seedE2eHealth('weighings')).toBe(true);
    expect(health.clearTestSamples).toHaveBeenCalledOnce();
    expect(
      health.seedTestSamples.mock.calls.map(([o]) => [o.type, o.items.length]),
    ).toEqual([
      ['weight', 3],
      ['bodyFat', 2],
    ]);
  });

  it('leaves no trace where the debug methods are missing', async () => {
    vi.stubEnv('MODE', 'native');
    health.clearTestSamples.mockRejectedValueOnce({ code: 'UNIMPLEMENTED' });
    expect(await seedE2eHealth('clear')).toBe(false);
    vi.stubEnv('MODE', 'production');
    expect(await seedE2eHealth('clear')).toBe(false);
  });

  it('still opens the screen when Health refuses for now', async () => {
    vi.stubEnv('MODE', 'native');
    health.clearTestSamples.mockRejectedValueOnce(new Error('no access'));
    expect(await seedE2eHealth('clear')).toBe(true);
  });
});
