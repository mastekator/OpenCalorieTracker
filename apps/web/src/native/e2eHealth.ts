import type { SampleType } from '@oct/health';
import { healthChanged, healthPlugin } from './health';

/**
 * Test samples for the native e2e flows (ADR-0066 §7), by days before today:
 * `weighings` three weigh-ins, two with body fat; `manual` one for today, where the flow typed its
 * own; `profile` a height of 181 cm today; `steps` 8 420 steps today; `water` 300 ml from another app today; `clear` none. Each set first deletes every earlier test sample.
 */
export const E2E_SEEDS = [
  'weighings',
  'manual',
  'profile',
  'steps',
  'water',
  'clear',
] as const;
export type E2eSeed = (typeof E2E_SEEDS)[number];

const SETS: Record<
  E2eSeed,
  Partial<Record<SampleType | 'steps', [number, number][]>>
> = {
  weighings: {
    weight: [
      [3, 80.4],
      [2, 80.1],
      [1, 79.8],
    ],
    bodyFat: [
      [3, 22.1],
      [2, 21.9],
    ],
  },
  manual: { weight: [[0, 90.2]] },
  profile: { height: [[0, 181]] },
  steps: { steps: [[0, 8420]] },
  water: { water: [[0, 300]] },
  clear: {},
};

/** Noon of a past day; today a minute ago, as a pass reads Health only up to now. */
export function seedTime(daysAgo: number, now: Date) {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(12, 0, 0, 0);
  return daysAgo
    ? d.toISOString()
    : new Date(now.getTime() - 60_000).toISOString();
}

/**
 * False where Health or the debug methods are missing: a release build answers «not implemented».
 * Another refusal, such as no access yet, still opens the screen, where the flow asks for it.
 */
export async function seedE2eHealth(seed: E2eSeed, now = new Date()) {
  const plugin = (await healthPlugin())?.plugin;
  if (!plugin) return false;
  try {
    await plugin.clearTestSamples();
    for (const [type, items] of Object.entries(SETS[seed]))
      await plugin.seedTestSamples({
        type: type as SampleType | 'steps',
        items: items.map(([days, value]) => ({
          time: seedTime(days, now),
          value,
        })),
      });
  } catch (err) {
    if ((err as { code?: string }).code === 'UNIMPLEMENTED') return false;
  }
  healthChanged();
  return true;
}
