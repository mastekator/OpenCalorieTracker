import { useState } from 'react';
import { Info, X } from 'lucide-react';
import {
  per100,
  scaleMicros,
  type DishItemInput,
  type DishUnit,
  type Nutrients,
  type Product,
  type Recipe,
  type Units,
} from '@oct/shared';
import type { HistoryDish } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Field } from '../Field/Field';
import { Sheet } from '../Sheet/Sheet';
import { useWeight } from '../weightUnits';
import { FoodSearch, type SearchFoods } from './FoodSearch';
import './ManualDishSheet.css';

/** The dish picked to replace another: values per 100 and where they come from (ADR-0042 §7). */
export type Swap = Nutrients & {
  name: string;
  unit: DishUnit;
  source: DishItemInput['source'];
  foodId?: string;
  barcode?: string;
  recipeId?: number;
};

/** What «Find in database» searches; the screen passes the same as to the manual sheet. */
export type ReplaceSearch = {
  foods?: SearchFoods;
  history?: (q: string) => Promise<HistoryDish[]>;
  products: Product[];
  recipes: Recipe[];
};

type Props = ReplaceSearch & {
  /** The dish's name: the starting query. */
  name: string;
  /** The dish's weight: it stays, calories are shown for it. */
  grams: number;
  unit?: DishUnit;
  units: Units;
  /** A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2). */
  onPick: (swap: Swap) => void;
  onClose: () => void;
};

const per = (v: Nutrients, grams: number): Nutrients => ({
  kcal: (v.kcal * 100) / grams,
  proteinG: (v.proteinG * 100) / grams,
  fatG: (v.fatG * 100) / grams,
  carbsG: (v.carbsG * 100) / grams,
});

/** Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name. */
export function ReplaceDishSheet({
  name,
  grams,
  unit,
  units,
  foods,
  history,
  products,
  recipes,
  onPick,
  onClose,
}: Props) {
  const { t } = useT();
  const w = useWeight(units, unit);
  const [q, setQ] = useState(name);
  return (
    <Sheet open onClose={onClose} title={t('edit.dish.replace.title')}>
      <div className="manual-dish">
        <Field
          label={t('manual_dish.search.label')}
          type="search"
          maxLength={80}
          value={q}
          // Selected, so typing replaces the dish's name.
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
          action={
            q && (
              <button
                type="button"
                className="field__action"
                aria-label={t('manual_dish.search.clear')}
                onClick={() => setQ('')}
              >
                <X aria-hidden="true" />
              </button>
            )
          }
        />
        <p className="food-search__note">
          <Info aria-hidden="true" />
          {t('edit.dish.replace.note', { w: w.text(grams) })}
        </p>
        <FoodSearch
          query={q}
          units={units}
          grams={grams}
          recipes={recipes}
          products={products.filter((p) => p.savedAt && p.kcal100 != null)}
          history={history}
          foods={foods}
          onRecipe={(r) =>
            onPick({
              name: r.name,
              unit: 'g',
              ...per100(r),
              source: 'recipe',
              recipeId: r.id,
            })
          }
          onHistory={(d) =>
            onPick({
              name: d.name,
              unit: d.unit ?? 'g',
              ...per(d, d.grams),
              ...(d.micros && {
                micros: scaleMicros(d.micros, (v) => (v * 100) / d.grams),
              }),
              ...(d.foodId
                ? { source: 'food', foodId: d.foodId }
                : { source: 'manual' }),
            })
          }
          onProduct={(p) =>
            onPick({
              name: p.name ?? p.brand ?? p.code,
              unit: p.per ?? 'g',
              kcal: p.kcal100!,
              proteinG: p.protein100 ?? 0,
              fatG: p.fat100 ?? 0,
              carbsG: p.carbs100 ?? 0,
              source: 'barcode',
              barcode: p.code,
              ...(p.micros && { micros: p.micros }),
            })
          }
          onFood={(f) =>
            onPick({
              name: f.name,
              unit: f.per,
              kcal: f.kcal100,
              proteinG: f.protein100,
              fatG: f.fat100,
              carbsG: f.carbs100,
              source: 'food',
              foodId: f.id,
              ...(f.micros100 && { micros: f.micros100 }),
            })
          }
        />
      </div>
    </Sheet>
  );
}
