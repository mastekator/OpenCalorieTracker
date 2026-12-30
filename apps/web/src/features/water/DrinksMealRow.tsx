import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { DrinkEntry, Units } from '@oct/shared';
import type { StoredDrinkEntry } from '../../data/db';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import { DrinkThumb } from '../../ui/DrinkThumb/DrinkThumb';
import { useVolume } from './format';
import '../diary/MealRow.css';
import './DrinksMealRow.css';

/** Drinks with kcal go into the day list as one row; 0 kcal ones stay in the water entries (OCT-147 4.3). */
export const kcalDrinks = (entries: readonly DrinkEntry[]) =>
  entries
    .filter((e) => !e.deleted && e.kcal > 0)
    .sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt));

type Props = {
  /** `kcalDrinks` of the day, newest first; not empty. */
  entries: readonly StoredDrinkEntry[];
  units: Units;
  /** A tap on an entry: the edit sheet; absent with the water module off (OCT-793 E-1.3). */
  onEdit?: (entry: DrinkEntry) => void;
};

/** «Drinks · until HH:MM · N kcal» among the meals; opens in place (AC-3.5). */
export function DrinksMealRow({ entries, units, onEdit }: Props) {
  const { t, num, locale } = useT();
  const volume = useVolume(units);
  const [open, setOpen] = useState(false);
  const time = (e: DrinkEntry) =>
    new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
      new Date(e.takenAt),
    );
  const name = (e: DrinkEntry) =>
    e.name ?? t(`drinks.${e.drinkKey}` as 'drinks.water');
  const last = entries[0]!;
  const kcal = entries.reduce((s, e) => s + e.kcal, 0);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className="list__item">
      <button
        type="button"
        className="list-row list-row--interactive meal-row__open drinks-row"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <DrinkThumb
          drinkKey={last.drinkKey}
          illustration={last.illustration}
          size="var(--meal-thumb-size)"
          entry={last}
        />
        <span className="meal-row__main">
          <span className="meal-row__title">
            {t('water.drinks')}
            <span className="meal-row__time">
              {t('water.until', { time: time(last) })}
            </span>
          </span>
          <span className="meal-row__dishes">
            {[...new Set(entries.map(name))].join(', ')}
          </span>
        </span>
        <span className="meal-row__kcal drinks-row__kcal">
          {t('meal.kcal', { n: num(kcal) })}
          <Chevron aria-hidden="true" />
        </span>
      </button>
      {open && (
        <ul className="drinks-row__entries">
          {entries.map((e) => {
            const line = (
              <>
                {(e.photo || e.photoKey) && (
                  <span className="drinks-row__shot">
                    <DrinkThumb
                      drinkKey={e.drinkKey}
                      illustration={e.illustration}
                      size="var(--space-8)"
                      entry={e}
                    />
                  </span>
                )}
                <span className="drinks-row__name">{name(e)}</span>
                <span className="drinks-row__entry-kcal">
                  {t('meal.kcal', { n: num(e.kcal) })}
                </span>
                <span className="drinks-row__sub">
                  {time(e)}
                  {SEP}
                  {volume(e.ml)}
                </span>
              </>
            );
            return onEdit ? (
              <li key={e.clientId}>
                <button
                  type="button"
                  className="drinks-row__entry drinks-row__edit"
                  aria-label={t('water.edit_row', {
                    name: name(e),
                    time: time(e),
                    amount: volume(e.ml),
                  })}
                  onClick={() => onEdit(e)}
                >
                  {line}
                </button>
              </li>
            ) : (
              <li key={e.clientId} className="drinks-row__entry">
                {line}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
