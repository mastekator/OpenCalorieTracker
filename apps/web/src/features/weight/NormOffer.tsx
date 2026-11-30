import { useMemo, useState } from 'react';
import {
  actualExpenditure,
  addDays,
  EXPENDITURE_RULES,
  OFFER_PAUSE_DAYS,
  offerVisible,
  suggestNorm,
  type DayTotals,
} from '@oct/shared';
import { useSession } from '../../app/SessionContext';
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
import { HowItWorksSheet } from './BurnCard';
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
 * The norm offer with its actions (ADR-0045 §3), or nothing when there is none to show.
 * `inBlock`: inside BurnCard, which has its own «How it works» and disclaimer.
 */
export function NormOffer({
  today,
  days,
  inBlock = false,
}: {
  today: string;
  days: readonly DayTotals[] | undefined;
  inBlock?: boolean;
}) {
  const { t, num } = useT();
  const db = useDb();
  const toast = useToast();
  const online = useOnline();
  const { user } = useSession();
  const settings = useSettings();
  const profile = useProfile();
  const weighings = useWeighings();
  const norm = useNorm(today);
  const [how, setHow] = useState(false);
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

  const failed = () => toast({ text: t('save.error') });
  const apply = () => {
    const before = profile;
    const { kcal, proteinPct, fatPct, carbsPct } = s;
    saveProfile(db, {
      profile: before.profile,
      manual: { kcal, proteinPct, fatPct, carbsPct, adaptiveAt: today },
    }).then(
      () =>
        toast({
          text: t('adaptive.applied', { n: num(kcal) }),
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
  };
  const later = () => {
    void patchSettings(db, {
      normSnoozedUntil: addDays(today, OFFER_PAUSE_DAYS),
    });
    toast({ text: t('adaptive.later_toast') });
  };

  return (
    <>
      <OfferCard
        suggestion={s}
        currentKcal={currentKcal!}
        burnKcal={expenditure.kcal}
        online={online}
        onApply={apply}
        onLater={later}
        onHow={inBlock ? undefined : () => setHow(true)}
      />
      {!inBlock && (
        <HowItWorksSheet
          open={how}
          onClose={() => setHow(false)}
          expenditure={expenditure}
          units={settings.units ?? user?.units ?? 'metric'}
        />
      )}
    </>
  );
}
