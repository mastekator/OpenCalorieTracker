import { useMemo } from 'react';
import {
  ACTIVITY_BASELINE_DAYS,
  addDays,
  weekCheckin,
  weekOf,
} from '@oct/shared';
import {
  useEnergyDays,
  useNorm,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { useBurnDays } from '../weight/NormOffer';

/**
 * The past week's check-in from the local copy (ADR-0057 §3, §4), shared by the screen and
 * the Today card. Undefined while loading, null under 18 (E-7).
 */
export function useWeekCheckin(today: string) {
  const settings = useSettings();
  const profile = useProfile();
  const weighings = useWeighings();
  const norm = useNorm(today);
  const days = useBurnDays(today);
  const { from, to } = weekOf(addDays(today, -7));
  const energy = useEnergyDays(addDays(from, -ACTIVITY_BASELINE_DAYS), to);
  return useMemo(
    () =>
      days && weighings && energy && settings && profile && norm !== undefined
        ? weekCheckin({
            days,
            weighings,
            energy,
            profile: profile.profile,
            norm,
            settings: {
              normSuggestEnabled: settings.normSuggestEnabled,
              normSnoozedUntil: settings.normSnoozedUntil,
              adaptiveAt: profile.manual?.adaptiveAt,
              checkinSeenWeek: settings.checkinSeenWeek,
              goalKeptAtKg: settings.goalKeptAtKg,
            },
            today,
          })
        : undefined,
    [days, weighings, energy, settings, profile, norm, today],
  );
}
