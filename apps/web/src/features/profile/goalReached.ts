import { useState } from 'react';
import {
  calculateNorm,
  suggestNorm,
  type Expenditure,
  type NormResult,
  type NormSuggestion,
  type Profile,
} from '@oct/shared';

// «Not now» on «Goal reached» (8.13) lasts until the profile changes.
const LATER_KEY = 'oct.goalReached.laterRev';

/** Profile rev «Not now» was pressed for, shared by the profile form and the weight card. */
export function useReachedLater() {
  const [laterRev, setLaterRev] = useState(() =>
    localStorage.getItem(LATER_KEY),
  );
  const later = (rev: number) => {
    localStorage.setItem(LATER_KEY, String(rev));
    setLaterRev(String(rev));
  };
  return [laterRev, later] as const;
}

/** 8.13: offer «Maintain» once the target is reached, until «Not now» for this profile rev. */
export const offerMaintain = (
  calc: NormResult | null,
  profile: Profile,
  rev: number,
  laterRev: string | null,
) =>
  calc?.status === 'ok' &&
  calc.warnings.includes('goal_reached') &&
  profile.targetWeightKg !== null &&
  laterRev !== String(rev);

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

/** A suggestion as a manual target marked «from expenditure», or none (the formula). */
export const adaptiveManual = (s: NormSuggestion | null, today: string) =>
  s && {
    kcal: s.kcal,
    proteinPct: s.proteinPct,
    fatPct: s.fatPct,
    carbsPct: s.carbsPct,
    adaptiveAt: today,
  };
