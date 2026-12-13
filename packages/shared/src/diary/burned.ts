import type { EnergyDay } from '../energy.js';

/**
 * The burned layer of one «Inside the bar» day (ADR-0048 §7) on the chart's axis top `top`;
 * null without data (E-9.9). `inside`: share of the eaten bar in the burned colour; `above`:
 * share of the plot over the bar, the dashed rest when more was burned than eaten.
 */
export function burnedBar(
  eaten: number,
  burned: number | null | undefined,
  top: number,
) {
  if (burned == null) return null;
  const e = Math.min(eaten, top);
  const b = Math.min(burned, top);
  return {
    inside: e > 0 ? Math.min(b, e) / e : 0,
    above: Math.max(0, b - e) / top,
  };
}

/** «Burned on average»: days before `today` with data only, to 10 kcal; null when there are none. */
export function burnedAverage(days: readonly EnergyDay[], today: string) {
  const past = days.filter((d) => d.date < today);
  if (!past.length) return null;
  const sum = past.reduce((s, d) => s + d.activeKcal, 0);
  return { kcal: Math.round(sum / past.length / 10) * 10, days: past.length };
}
