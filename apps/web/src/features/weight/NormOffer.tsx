import { useMemo } from 'react';
import {
  actualExpenditure,
  addDays,
  calculateNorm,
  EXPENDITURE_RULES,
  nextCheckinDay,
  offerVisible,
  suggestNorm,
  type DayTotals,
  type Expenditure,
  type NormSuggestion,
  type Profile,
  type ProfileResponse,
} from '@oct/shared';
import {
  useDb,
  useDrinkEntries,
  useNorm,
  usePeriod,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { patchSettings } from '../../data/outbox';
import { useT } from '../../i18n';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { useToast } from '../../ui/Toast/Toast';
import { UNDO_MS } from '../diary/undoDelete';
import { saveProfile } from '../profile/ProfileScreen';
import { periodDays } from '../week/period';
import { OfferCard } from './OfferCard';

/** Day totals of the «Actual expenditure» window; undefined while loading. */
export function useBurnDays(today: string) {
  // actualExpenditure picks its days from these.
  const from = addDays(today, -EXPENDITURE_RULES.window);
  const meals = usePeriod(from, today);
  const drinks = useDrinkEntries(from, today);
  return useMemo(
    () => meals && drinks && periodDays(meals, from, today, drinks),
    [meals, drinks, from, today],
  );
}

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
 * «Apply» and «Keep as is» of a norm suggestion, shared by the weight screen and the weekly
 * check-in, so an answer in one place hides the offer in the other (OCT-892 AC-3.4).
 */
export function useNormActions(today: string) {
  const { t, num } = useT();
  const db = useDb();
  const toast = useToast();
  const profile = useProfile();
  const failed = () => toast({ text: t('save.error') });
  // One profile save, then a toast whose Undo puts back the profile and target as they were.
  const save = (
    before: ProfileResponse,
    next: Profile,
    s: NormSuggestion | null,
    text: string,
  ) =>
    saveProfile(db, {
      profile: next,
      manual: s && {
        kcal: s.kcal,
        proteinPct: s.proteinPct,
        fatPct: s.fatPct,
        carbsPct: s.carbsPct,
        adaptiveAt: today,
      },
    }).then(
      () =>
        toast({
          text,
          ms: UNDO_MS,
          action: {
            label: t('diary.undo'),
            // The previous goal as it was: a manual one or none (the formula).
            onClick: () =>
              void saveProfile(db, {
                profile: before.profile,
                manual: before.manual,
              }).catch(failed),
          },
        }),
      failed,
    );
  const apply = (s: NormSuggestion) => {
    if (profile)
      void save(
        profile,
        profile.profile,
        s,
        t('adaptive.applied', { n: num(s.kcal) }),
      );
  };
  const maintain = (e: Expenditure) => {
    if (!profile) return;
    const plan = maintenancePlan(profile.profile, e, today);
    if (plan)
      void save(
        profile,
        plan.profile,
        plan.suggestion,
        t('checkin.goal_done_toast', { n: num(plan.kcal) }),
      );
  };
  const keep = () =>
    void patchSettings(db, { normSnoozedUntil: nextCheckinDay(today) });
  // «Continue as is» on «Goal reached»: asked again only for another goal weight (E-11).
  const keepGoal = (targetKg: number) =>
    void patchSettings(db, { goalKeptAtKg: targetKg });
  return { apply, keep, maintain, keepGoal };
}

/** The norm offer inside BurnCard with its actions (ADR-0045 §3), or nothing to show. */
export function NormOffer({
  today,
  days,
}: {
  today: string;
  days: readonly DayTotals[] | undefined;
}) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const { apply, keep } = useNormActions(today);
  const settings = useSettings();
  const profile = useProfile();
  const weighings = useWeighings();
  const norm = useNorm(today);
  const currentKcal = norm?.kcal ?? null;
  const expenditure = useMemo(
    () => days && weighings && actualExpenditure(days, weighings, today),
    [days, weighings, today],
  );
  if (!expenditure || expenditure.status !== 'ok' || !profile || !settings)
    return null;
  const s = suggestNorm(expenditure, profile.profile, currentKcal, today);
  if (
    !offerVisible(
      s,
      currentKcal,
      {
        enabled: settings.normSuggestEnabled,
        snoozedUntil: settings.normSnoozedUntil,
        adaptiveAt: profile.manual?.adaptiveAt,
      },
      today,
    )
  )
    return null;

  const later = () => {
    keep();
    toast({ text: t('adaptive.later_toast') });
  };

  return (
    <OfferCard
      suggestion={s}
      currentKcal={currentKcal!}
      burnKcal={expenditure.kcal}
      online={online}
      onApply={() => apply(s)}
      onLater={later}
    />
  );
}
