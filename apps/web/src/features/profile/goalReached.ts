import {
  calculateNorm,
  suggestNorm,
  type Expenditure,
  type NormSuggestion,
  type Profile,
} from '@oct/shared';

/** «Not now» / «Continue as is» on «Goal reached» (ADR-0057 §5): the synced `goalKeptAtKg`. */
export type KeptGoal = {
  keptAtKg: number | null;
  keep: (targetKg: number) => void;
};

/**
 * «Switch to maintenance» (ADR-0057 §5): goal «maintain», the target from expenditure without
 * the step limit, or the maintenance formula (manual target dropped) when there is none (E-10).
 */
export function maintenancePlan(
  profile: Profile,
  expenditure: Expenditure,
  today: string,
) {
  const p: Profile = {
    ...profile,
    goal: 'maintain',
    targetWeightKg: null,
    deadline: null,
  };
  const s = suggestNorm(expenditure, p, null, today, { capStep: false });
  const calc = calculateNorm(p, today);
  const kcal = s?.kcal ?? (calc.status === 'ok' ? calc.kcal : null);
  return kcal === null ? null : { profile: p, suggestion: s, kcal };
}

/**
 * A target typed by hand stays: «Switch to maintenance» is offered only over the formula or a
 * target taken from a suggestion (`adaptiveAt`), on every screen (AC-9.12, ADR-0057 §5).
 */
export const canSwitchToMaintenance = (
  manual: { adaptiveAt?: string | null } | null | undefined,
) => !manual || !!manual.adaptiveAt;

export type MaintenancePlan = NonNullable<ReturnType<typeof maintenancePlan>>;

/** A suggestion as a manual target marked «from expenditure», or none (the formula). */
export const adaptiveManual = (s: NormSuggestion | null, today: string) =>
  s && {
    kcal: s.kcal,
    proteinPct: s.proteinPct,
    fatPct: s.fatPct,
    carbsPct: s.carbsPct,
    adaptiveAt: today,
  };
