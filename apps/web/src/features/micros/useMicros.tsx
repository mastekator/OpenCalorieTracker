import {
  lacksMicros,
  MICRO_KEYS,
  type DrinkEntry,
  type Meal,
  type MicroKey,
} from '@oct/shared';
import { useState } from 'react';
import { useLocation } from 'wouter';
import { ApiError, isDemoOff } from '../../api/client';
import { keepReturn, type SourcesReturn } from '../../app/sourcesReturn';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import {
  estimateDayMicros,
  useAiStatus,
  useDb,
  useProfile,
  useSettings,
  useSupplementList,
  useSupplements,
} from '../../data/DataContext';
import { useReopen } from '../diary/SourceRow';
import { SUPPLEMENTS_PATH } from '../supplements/SupplementsList';
import { useAiConsent } from '../ai/AiConsent';
import type { EstimateState } from './DayEstimate';
import { MicrosLine } from './MicrosLine';
import { MicrosSheet } from './MicrosSheet';

/**
 * The module's line for a day card and its sheet (ADR-0053 §5, §8); both undefined with the module off.
 * `today` false puts the date in the sheet's title; `drinks` are the day's entries, as in its total.
 */
export function useMicros(
  date: string,
  meals: readonly Meal[] | undefined,
  drinks: readonly DrinkEntry[] | undefined,
  today: boolean,
  onMeal: (meal: Meal, row: string, key: MicroKey) => void,
  onDrink: (entry: DrinkEntry) => void,
  /** Back from a row of «Top sources»: opens there again once the day `loaded`. */
  back: SourcesReturn | null = null,
  loaded = true,
) {
  const settings = useSettings();
  const profile = useProfile()?.profile;
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  // Local copy, so an offline mark counts at once and an undone one drops out (ADR-0060 §5).
  const doses = useSupplements(date)?.doses;
  // Every supplement, stopped ones too: a stopped one marked that day still needs its name.
  const list = useSupplementList();
  const db = useDb();
  const online = useOnline();
  const withConsent = useAiConsent();
  const ai = useAiStatus(open && !!settings?.microsEnabled).status;
  // By date: another day of the diary neither shows nor loses this one's.
  const [estimates, setEstimates] = useState<
    Partial<Record<string, EstimateState>>
  >({});
  const key = MICRO_KEYS.find((k) => k === back?.list);
  const supps = !settings?.supplementsEnabled || (!!doses && !!list);
  useReopen(
    !!key &&
      loaded &&
      !!settings?.microsEnabled &&
      !!meals &&
      !!drinks &&
      supps,
    '.micros-line',
    () => setOpen(true),
  );
  if (!settings?.microsEnabled || !meals || !drinks)
    return { line: undefined, sheet: undefined };
  const supplements =
    settings.supplementsEnabled && doses && list ? { doses, list } : undefined;
  const who = {
    sex: profile?.sex ?? null,
    birthDate: profile?.birthDate ?? null,
  };
  const put = (state?: EstimateState) =>
    setEstimates((all) => ({ ...all, [date]: state }));
  const state = estimates[date];
  const count = meals.flatMap((m) => m.items).filter(lacksMicros).length;
  const run = async () => {
    put({ busy: count });
    try {
      const done = await withConsent('day_micros', () =>
        estimateDayMicros(db, date),
      );
      // None left to estimate: another device did it, the pull brought it.
      put(done.total ? { done } : undefined);
    } catch (err) {
      const error = err instanceof ApiError ? err.code : 'internal';
      // «Not now» and the demo's own window: not a failed estimate, the button is back.
      put(
        error === 'ai_consent_required' || isDemoOff(err)
          ? undefined
          : { error },
      );
    }
  };
  const close = () => {
    setOpen(false);
    // Seen: the next opening offers the button again. One that ends later waits for that opening.
    if (state && !('busy' in state)) put();
  };
  const estimate =
    state || (count && ai && ai.recognition !== 'not_configured')
      ? { ...(state ?? { idle: count }), online, onRun: () => void run() }
      : undefined;
  return {
    line: (
      <MicrosLine
        meals={meals}
        drinks={drinks}
        profile={who}
        date={date}
        doses={supplements?.doses}
        onOpen={() => setOpen(true)}
      />
    ),
    sheet: (
      <MicrosSheet
        open={open}
        onClose={close}
        day={today ? null : date}
        date={date}
        meals={meals}
        drinks={drinks}
        units={settings.units}
        profile={who}
        onProfile={() => navigate('/profile')}
        onMeal={onMeal}
        supplements={supplements}
        onSupplement={(id, row, list) => {
          keepReturn({ date, list, row, path: SUPPLEMENTS_PATH });
          navigate(`${SUPPLEMENTS_PATH}?open=${id}`);
        }}
        onDrink={onDrink}
        estimate={estimate}
        start={key && { key, row: back!.row }}
      />
    ),
  };
}
