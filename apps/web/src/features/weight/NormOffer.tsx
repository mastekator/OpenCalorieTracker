import { useMemo } from 'react';
import {
  actualExpenditure,
  addDays,
  adviceVisible,
  EXPENDITURE_RULES,
  goalProgress,
  nextCheckinDay,
  normAdvice,
  offerVisible,
  type DayTotals,
  type NormSuggestion,
  type Profile,
  type ProfileResponse,
  periodDays,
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
import {
  adaptiveManual,
  maintenancePlan,
  type KeptGoal,
  type MaintenancePlan,
} from '../profile/goalReached';
import { saveProfile } from '../../api/profile';
import { NormWait } from './NormWait';
import { OfferCard } from './OfferCard';

/** Day totals for «Actual expenditure», enough for its longest window; undefined while loading. */
export function useBurnDays(today: string) {
  // actualExpenditure picks its days from these.
  const from = addDays(today, -EXPENDITURE_RULES.loadDays);
  const meals = usePeriod(from, today);
  const drinks = useDrinkEntries(from, today);
  return useMemo(
    () => meals && drinks && periodDays(meals, from, today, drinks),
    [meals, drinks, from, today],
  );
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
      manual: adaptiveManual(s, today),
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
  // The plan comes from the caller, counted once (ADR-0057 §5).
  const maintain = async (plan: MaintenancePlan) => {
    if (profile)
      await save(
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

/** «Actual expenditure» over the window from the local copy; undefined while loading. */
function useExpenditure(today: string, days: readonly DayTotals[] | undefined) {
  const weighings = useWeighings();
  return useMemo(
    () => days && weighings && actualExpenditure(days, weighings, today),
    [days, weighings, today],
  );
}

/** The goal «Not now» on the weight card and the profile form; undefined while settings load. */
export function useKeptGoal(): KeptGoal | undefined {
  const settings = useSettings();
  const db = useDb();
  return (
    settings && {
      keptAtKg: settings.goalKeptAtKg ?? null,
      keep: (targetKg) => void patchSettings(db, { goalKeptAtKg: targetKg }),
    }
  );
}

/**
 * «Switch to maintenance» on the weight card: the same plan and save as the weekly check-in
 * and the profile form (ADR-0057 §5). Undefined while the expenditure loads, null without a plan.
 */
export function useMaintenance(today: string) {
  const profile = useProfile();
  const e = useExpenditure(today, useBurnDays(today));
  const { maintain } = useNormActions(today);
  if (!e || !profile) return undefined;
  const plan = maintenancePlan(profile.profile, e, today);
  return plan && { kcal: plan.kcal, maintain: () => maintain(plan) };
}

/** The norm offer inside BurnCard with its actions (ADR-0045 §3), why to wait (ADR-0087 §4), or nothing. */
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
  const currentKcal = useNorm(today)?.kcal ?? null;
  const weighings = useWeighings();
  const expenditure = useExpenditure(today, days);
  if (
    expenditure?.status !== 'ok' ||
    !days ||
    !weighings ||
    !profile ||
    !settings ||
    currentKcal === null
  )
    return null;
  const advice = normAdvice({
    days,
    weighings,
    expenditure,
    profile: profile.profile,
    currentKcal,
    today,
  });
  const shown = {
    enabled: settings.normSuggestEnabled,
    snoozedUntil: settings.normSnoozedUntil,
    adaptiveAt: profile.manual?.adaptiveAt,
  };
  if (advice.kind === 'wait') {
    // The check-in says «Goal reached» until it is answered.
    const goal = goalProgress(profile.profile, weighings, today);
    const goalAsked = goal?.reached && settings.goalKeptAtKg !== goal.targetKg;
    return goalAsked || !adviceVisible(shown, today) ? null : (
      <NormWait wait={advice} currentKcal={currentKcal} />
    );
  }
  if (
    advice.kind !== 'suggestion' ||
    !offerVisible(advice.suggestion, currentKcal, shown, today)
  )
    return null;
  const s = advice.suggestion;

  const later = () => {
    keep();
    toast({ text: t('adaptive.later_toast') });
  };

  return (
    <OfferCard
      suggestion={s}
      currentKcal={currentKcal}
      burnKcal={expenditure.kcal}
      burnDays={expenditure.days}
      online={online}
      onApply={() => apply(s)}
      onLater={later}
    />
  );
}
