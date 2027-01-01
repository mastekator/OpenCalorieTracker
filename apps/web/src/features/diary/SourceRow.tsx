import type { DrinkEntry, Units } from '@oct/shared';
import { ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { useT } from '../../i18n';
import { ListRow } from '../../ui/List/List';
import { restore } from '../../ui/useModalDialog';
import { useVolume } from '../water/format';
import type { dishesOf } from '../micros/day';
// .micros-sr
import '../micros/MicrosLine.css';
import './SourceRow.css';

type Dish = ReturnType<typeof dishesOf>[number];
type Source =
  { kind: 'dish'; item: Dish } | { kind: 'drink'; item: DrinkEntry };

/** The same row after an edit: by its name in the meal, and its turn among equal names. */
export const sourceId = (source: Source) => {
  if (source.kind === 'drink') return source.item.clientId;
  const { meal, name, at } = source.item;
  const same = meal.items.slice(0, at).filter((i) => i.name === name);
  return `${meal.clientId}:${same.length}:${name}`;
};

/** A dish or a drink in a list of sources: its name, the dish it is a part of, its meal and amount. */
export function useSourceText(units: Units) {
  const { t, num } = useT();
  const volume = useVolume(units);
  return (source: Source) => {
    if (source.kind === 'drink') {
      const { name, drinkKey, ml } = source.item;
      return {
        name: name ?? t(`drinks.${drinkKey}` as 'drinks.water'),
        description: t('micros.dish_sub', {
          meal: t('water.drinks'),
          grams: volume(ml),
        }),
      };
    }
    const { name, grams, unit, partOf, meal } = source.item;
    const type = t(`meal.type.${meal.mealType}`);
    const sub =
      grams === null
        ? type
        : t('micros.dish_sub', {
            meal: type,
            grams: `${num(grams)}\u00a0${t(`unit.${unit ?? 'g'}`)}`,
          });
    return {
      name,
      description: partOf ? (
        <>
          <span className="source__part">
            {t('sources.part_of', { dish: partOf.name })}
          </span>
          {sub}
        </>
      ) : (
        sub
      ),
    };
  };
}

/** One row of «Top sources», of a macro and of a micronutrient; without `onClick`: «Everything else». */
export function SourceRow({
  name,
  description,
  shown,
  share,
  spoken = shown,
  onClick,
  ref,
}: {
  name: string;
  description?: ReactNode;
  shown: string;
  share: string;
  /** The amount for a screen reader, when a sign in `shown` needs a word. */
  spoken?: string;
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useT();
  return (
    <ListRow
      ref={ref}
      description={description}
      value={
        <>
          {/* Two lines, so a long dish name keeps its width at 320 px (OCT-998 design review). */}
          <span
            className={`source__value${onClick ? '' : ' source__value--rest'}`}
            aria-hidden="true"
          >
            <span>{shown}</span>
            <span>{share}</span>
          </span>
          <span className="micros-sr">
            {t('micros.dish_share', { value: spoken, pct: share })}
          </span>
          {/* The chevron wraps with the value, never alone (OCT-998 design review). */}
          {onClick && (
            <ChevronRight className="list-row__chevron" aria-hidden="true" />
          )}
        </>
      }
      chevron={false}
      onClick={onClick}
    >
      {name}
    </ListRow>
  );
}

/**
 * Focus in a sheet of sources: on the row the user came back from when it opens again, and on the
 * title when the focused row is gone (its drink was deleted). `top` goes on any element of the sheet.
 */
export function useSourceFocus(open: boolean) {
  const top = useRef<HTMLParagraphElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (open && row.current) restore(row.current);
  }, [open]);
  useLayoutEffect(() => {
    if (open && document.activeElement === document.body)
      top.current?.closest('dialog')?.querySelector('h2')?.focus();
  });
  return { top, row };
}

/**
 * Opens a list again after its row's page: once, when the day has loaded. `opener` takes the focus
 * first, so closing the list returns it there.
 */
export function useReopen(ready: boolean, opener: string, open: () => void) {
  const done = useRef(false);
  useLayoutEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    document.querySelector<HTMLElement>(opener)?.focus({ preventScroll: true });
    open();
  }, [ready]);
}

/** «Dec 3», for the title of a past day's sheet. */
export const shortDay = (locale: string, day: string) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
