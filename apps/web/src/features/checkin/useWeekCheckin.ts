import { useMemo } from 'react';
import { weekCheckin } from '@oct/shared';
import {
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
  return useMemo(
    () =>
      days && weighings && settings && profile && norm !== undefined
        ? weekCheckin({
            days,
            weighings,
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
    [days, weighings, settings, profile, norm, today],
  );
}
