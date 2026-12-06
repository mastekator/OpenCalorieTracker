import type { Meal } from '@oct/shared';
import { useState } from 'react';
import { useLocation } from 'wouter';
import { useProfile, useSettings } from '../../data/DataContext';
import { MicrosLine } from './MicrosLine';
import { MicrosSheet } from './MicrosSheet';

/**
 * The module's line for a day card and its sheet (ADR-0053 §5, §8); both undefined with the module off.
 * `today` false puts the date in the sheet's title.
 */
export function useMicros(
  date: string,
  meals: readonly Meal[] | undefined,
  today: boolean,
  onMeal: (meal: Meal) => void,
) {
  const settings = useSettings();
  const profile = useProfile()?.profile;
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  if (!settings?.microsEnabled || !meals)
    return { line: undefined, sheet: undefined };
  const who = {
    sex: profile?.sex ?? null,
    birthDate: profile?.birthDate ?? null,
  };
  return {
    line: (
      <MicrosLine
        meals={meals}
        profile={who}
        date={date}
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
        profile={who}
        onProfile={() => navigate('/profile')}
        onMeal={onMeal}
      />
    ),
  };
}
