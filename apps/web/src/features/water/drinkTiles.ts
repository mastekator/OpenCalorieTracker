import {
  addDays,
  BUILTIN_DRINKS,
  drinkRowOrder,
  per100,
  recipeDrinkEntry,
  type AccountSettings,
  type Drink,
  type DrinkEntry,
  type Recipe,
} from '@oct/shared';
import {
  useCustomDrinks,
  useDrinkEntries,
  useRecipes,
  useSettings,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { useUndoDelete } from '../diary/undoDelete';
import type { DrinkTileInfo } from './WaterCard';

/** The Water card's drinks row, in its order (`drinkRowOrder`), as tiles. */
export function drinkTiles(
  {
    entries,
    custom,
    recipes,
    settings,
    today,
  }: {
    entries: readonly DrinkEntry[];
    custom: readonly Drink[];
    /** Drink recipes a serving of which can be logged. */
    recipes: readonly Recipe[];
    settings: Pick<AccountSettings, 'hiddenDrinks' | 'favoriteDrinks'>;
    today: string;
  },
  t: ReturnType<typeof useT>['t'],
): DrinkTileInfo[] {
  const favorites = settings.favoriteDrinks ?? [];
  return drinkRowOrder({
    entries: [...entries],
    customDrinks: [...custom],
    recipeDrinks: [...recipes],
    hidden: settings.hiddenDrinks ?? [],
    favorites,
    today,
  }).map((key): DrinkTileInfo => {
    const favorite = favorites.includes(key);
    const own = custom.find((d) => `custom:${d.id}` === key);
    // A tap logs the drink's default amount, else TAP_ML (ADR-0046 §4).
    if (own)
      return {
        key,
        ...own,
        per100: own,
        favorite,
        tapMl: own.defaultMl ?? undefined,
      };
    const recipe = recipes.find((r) => `recipe:${r.id}` === key);
    if (recipe) {
      // A tap logs one serving: the serving in ml, else the last amount, else 250 (AC-2.4).
      const last = entries
        .filter((e) => e.drinkKey === key && !e.deleted)
        .sort((a, b) => a.takenAt.localeCompare(b.takenAt))
        .at(-1);
      const entry = recipeDrinkEntry(recipe, last?.ml ?? null);
      return {
        key,
        name: recipe.name,
        illustration: 'drinks',
        countsWater: true,
        per100: per100(recipe),
        favorite,
        recipe,
        tapMl: entry!.ml,
      };
    }
    const builtin = BUILTIN_DRINKS.find((d) => d.key === key)!;
    return {
      key,
      name: t(`drinks.${builtin.key}`),
      illustration: builtin.illustration,
      countsWater: true,
      per100: builtin.per100,
      favorite,
    };
  });
}

/** `drinkTiles` from the local copy, as on Today; undefined while loading. */
export function useDrinkTiles(today: string) {
  const { t } = useT();
  const { hidden } = useUndoDelete();
  const settings = useSettings();
  const entries = useDrinkEntries(addDays(today, -29), today)?.filter(
    (e) => !hidden.has(e.clientId),
  );
  const custom = useCustomDrinks()?.filter(
    (d) => !hidden.has(`custom:${d.id}`),
  );
  // A serving under 10 ml can't be logged (AC-2.4): such a recipe stays out of the row.
  const recipes = useRecipes()?.filter(
    (r) => r.isDrink && recipeDrinkEntry(r, null),
  );
  if (!settings || !entries || !custom || !recipes) return undefined;
  return drinkTiles({ entries, custom, recipes, settings, today }, t);
}
