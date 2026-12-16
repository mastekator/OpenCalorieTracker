import type { DrinkEntry, Meal } from '@oct/shared';
import { useState } from 'react';
import { useLocation } from 'wouter';
import {
  useProfile,
  useSettings,
  useSupplementList,
  useSupplements,
} from '../../data/DataContext';
import { SUPPLEMENTS_PATH } from '../supplements/SupplementsList';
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
  onMeal: (meal: Meal) => void,
  onDrink: (entry: DrinkEntry) => void,
) {
  const settings = useSettings();
  const profile = useProfile()?.profile;
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  // Local copy, so an offline mark counts at once and an undone one drops out (ADR-0060 §5).
  const doses = useSupplements(date)?.doses;
  // Every supplement, stopped ones too: a stopped one marked that day still needs its name.
  const list = useSupplementList();
  if (!settings?.microsEnabled || !meals || !drinks)
    return { line: undefined, sheet: undefined };
  const supplements =
    settings.supplementsEnabled && doses && list ? { doses, list } : undefined;
  const who = {
    sex: profile?.sex ?? null,
    birthDate: profile?.birthDate ?? null,
  };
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
        onClose={() => setOpen(false)}
        day={today ? null : date}
        date={date}
        meals={meals}
        drinks={drinks}
        units={settings.units}
        profile={who}
        onProfile={() => navigate('/profile')}
        onMeal={onMeal}
        supplements={supplements}
        onSupplement={(id) => navigate(`${SUPPLEMENTS_PATH}?open=${id}`)}
        onDrink={onDrink}
      />
    ),
  };
}
