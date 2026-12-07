import {
  mealTypeAt,
  remainingOf,
  type IdeaRemaining,
  type Macros,
} from '@oct/shared';
import { useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import {
  useAiStatus,
  useFrequentDishes,
  useFridge,
  useRecipes,
} from '../../data/DataContext';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { MEAL_NEW_PATH } from '../meals/CaptureContext';
import type { MealDraftState } from '../meals/MealEditScreen';
import { toRow, type Row } from '../meals/refine';
import { IdeasSheet, type IdeasForm } from './IdeasSheet';
import { ownIdeas, type OwnDish } from './ownIdeas';
import { NEW_RECIPE_PATH } from '../kitchen/KitchenScreen';
import type { RecipeEditorState } from '../kitchen/RecipeEditor';
import { ideaRecipe, ideaRows } from './draft';
import { forgetIdeas, useAiIdeas } from './useAiIdeas';

/** Today with the sheet open: «Back» from a draft lands here and opens it again (OCT-783 K). */
export const IDEAS_PATH = '/?ideas';

// The request of the sheet a draft left from; outlives Today's unmount, not a reload.
let kept: IdeasForm | null = null;
const fresh = (): IdeasForm => ({
  mealType: mealTypeAt(new Date().getHours()),
  chips: [],
  wish: '',
  fridge: false,
  rest: true,
});

/** The draft row of one of the user's dishes, as the edit screen adds it from its sheets. */
const rowOf = (o: OwnDish): Row => {
  const { kcal, proteinG, fatG, carbsG } = o.totals;
  const base = { name: o.name, grams: o.grams, kcal, proteinG, fatG, carbsG };
  if ('recipe' in o) return { ...toRow(base, 'recipe'), recipeId: o.recipe.id };
  const { unit, foodId } = o.dish;
  return {
    ...toRow({ ...base, ...(unit && { unit }) }, foodId ? 'food' : 'manual'),
    ...(foodId && { foodId }),
  };
};

/**
 * «What to eat?» on Today (ADR-0054 §3): the card's button, for today with a norm and AI set
 * up, and the sheet. `eaten`: today's totals; undefined while loading.
 */
export function useIdeas(norm: Macros | null | undefined, eaten?: Macros) {
  // No request from Today (one per mount breaks the sign-in flow): the last stored answer.
  const { status } = useAiStatus(false);
  const online = useOnline();
  const [, navigate] = useLocation();
  const open = new URLSearchParams(useSearch()).has('ideas');
  const [form, setForm] = useState(() => kept ?? fresh());
  const dishes = useFrequentDishes();
  const recipes = useRecipes();
  // ADR-0055 §5: no chip while nothing was ever put in the fridge; N counts what is left at home.
  const fridgeRows = useFridge()?.filter((i) => !i.deletedAt);
  const fridge = fridgeRows?.length
    ? fridgeRows.filter((i) => i.qty > 0).length
    : undefined;

  const left = norm && eaten && remainingOf(norm, eaten);
  const kcalOnly = norm && !norm.proteinG && !norm.fatG && !norm.carbsG;
  const pos = (n: number) => Math.max(0, n);
  const remaining: IdeaRemaining | undefined = !left
    ? undefined
    : kcalOnly
      ? { kcal: pos(left.kcal) }
      : {
          kcal: pos(left.kcal),
          proteinG: pos(left.proteinG),
          fatG: pos(left.fatG),
          carbsG: pos(left.carbsG),
        };
  const aiOn = !!status && status.recognition !== 'not_configured';
  // No sheet without AI set up, so no request either (e.g. «/?ideas» after AI was turned off).
  const { ai, stale, retry, more, update, keep } = useAiIdeas(
    open && aiOn,
    form,
    remaining,
    dishes,
  );
  if (!remaining || !aiOn) return {};
  const close = () => {
    forgetIdeas();
    navigate('/', { replace: true });
  };
  const toDraft = (draft: Row[], idea?: string) => {
    kept = form;
    keep();
    navigate(`${MEAL_NEW_PATH}/edit`, {
      state: {
        dishes: [],
        draft,
        mealType: form.mealType,
        back: IDEAS_PATH,
        idea,
      } satisfies MealDraftState,
    });
  };

  return {
    card: {
      onOpen: () => {
        kept = null;
        forgetIdeas();
        setForm(fresh());
        navigate(IDEAS_PATH, { replace: true });
      },
      offline: !online,
    },
    sheet: (
      <IdeasSheet
        open={open}
        onClose={close}
        remaining={remaining}
        fridge={fridge}
        own={
          open && dishes && recipes ? ownIdeas(dishes, recipes, remaining) : []
        }
        form={form}
        onForm={(next) => {
          setForm(next);
          // A source chip asks at once (OCT-791 P3); the other edits wait for «Update ideas».
          if (next.fridge !== form.fridge || next.rest !== form.rest)
            update(next);
        }}
        ai={ai}
        stale={stale}
        onRetry={retry}
        onMore={more}
        onUpdate={update}
        onLog={(o) => toDraft([rowOf(o)])}
        onLogIdea={(idea) => toDraft(ideaRows(idea), idea.name)}
        onRecipe={(idea) => {
          kept = form;
          keep();
          navigate(NEW_RECIPE_PATH, {
            state: {
              draft: ideaRecipe(idea),
              idea: true,
            } satisfies RecipeEditorState,
          });
        }}
      />
    ),
  };
}
