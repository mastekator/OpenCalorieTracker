import {
  canCook,
  mealTypeAt,
  remainingOf,
  type IdeaRemaining,
  type Macros,
} from '@oct/shared';
import { useMemo, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import {
  useAiStatus,
  useFrequentDishes,
  useProfile,
  useRecipes,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { MEAL_NEW_PATH } from '../meals/CaptureContext';
import type { MealDraftState } from '../meals/MealEditScreen';
import { toRow, type Row } from '../meals/refine';
import { IdeasSheet, type IdeasForm } from './IdeasSheet';
import { ownIdeas, type OwnDish } from './ownIdeas';
import type { useChosenFridge } from '../kitchen/useChosenFridge';
import { NEW_RECIPE_PATH } from '../kitchen/KitchenScreen';
import type { RecipeEditorState } from '../kitchen/RecipeEditor';
import { ideaRecipe, ideaRows, partRows } from './draft';
import { forgetIdeas, useAiIdeas } from './useAiIdeas';

/** Today with the sheet open: «Back» from a draft lands here and opens it again (OCT-783 K). */
export const IDEAS_PATH = '/?ideas';
/** Where the sheet opens from: Today, or the Kitchen's «Ideas from what I have» (OCT-791 P). */
export type IdeasFrom = 'today' | 'kitchen';
const HOME = { today: '/', kitchen: '/kitchen' };

// The request of the sheet a draft left from; outlives the screen's unmount, not a reload.
let kept: IdeasForm | null = null;
// From the Kitchen: the fridge on, the budget off (OCT-791 P).
const fresh = (from: IdeasFrom): IdeasForm => ({
  mealType: mealTypeAt(new Date().getHours()),
  chips: [],
  wish: '',
  fridge: from === 'kitchen',
  rest: from === 'today',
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
 * «What to eat?» (ADR-0054 §3): the button, with AI set up (from Today also a norm), and the
 * sheet. `eaten`: today's totals; undefined while loading. `chosen`: the screen's own, a second
 * one would read the shared fridge twice. From the Kitchen the sheet offers the recipes cookable
 * from the fridge, `onCanCook` opens that filter.
 */
export function useIdeas(
  norm: Macros | null | undefined,
  eaten: Macros | undefined,
  from: IdeasFrom,
  chosen: ReturnType<typeof useChosenFridge>,
) {
  // No request from Today (one per mount breaks the sign-in flow): the last stored answer.
  const { status } = useAiStatus(false);
  const online = useOnline();
  const { t } = useT();
  const [, navigate] = useLocation();
  const open = new URLSearchParams(useSearch()).has('ideas');
  const [form, setForm] = useState(() => kept ?? fresh(from));
  const dishes = useFrequentDishes();
  const recipes = useRecipes();
  const goal = useProfile()?.profile.goal;
  // ADR-0055 §5: no chip while nothing was ever put in the fridge; N counts what is left at home.
  const { whose } = form;
  // Whose fridge the sheet is about is fixed on opening: once its access is closed, nothing may
  // be asked from another one without a choice.
  if (open && whose === undefined && chosen.own)
    setForm({ ...form, whose: chosen.person ?? 'mine' });
  const person = whose === undefined ? chosen.person : whose;
  const other = chosen.others.find((o) => o.id === person);
  const mine = person === undefined || person === 'mine';
  const closed = !!chosen.own && !mine && !other;
  // Closed too: the way to another fridge.
  const several = chosen.others.length > 0 || closed;
  const stored = mine ? chosen.own : other?.items;
  const fridgeRows = useMemo(
    () => stored?.filter((i) => !i.deletedAt),
    [stored],
  );
  const home = useMemo(
    () => fridgeRows?.filter((i) => i.qty > 0),
    [fridgeRows],
  );
  const fridge =
    fridgeRows && (fridgeRows.length || several) ? home!.length : undefined;
  const kitchen = from === 'kitchen';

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
  const cookable = useMemo(
    () =>
      kitchen && open && recipes && home?.length
        ? canCook(recipes, home).all
        : [],
    [kitchen, open, recipes, home],
  );
  const aiOn = !!status && status.recognition !== 'not_configured';
  // No sheet without AI set up, so no request either (e.g. «/?ideas» after AI was turned off).
  // From the Kitchen a missing norm is fine: the fridge alone is the input.
  const loaded = !!remaining || (kitchen && norm === null);
  const { ai, ideas, asked, stale, retry, more, update, keep } = useAiIdeas(
    open && aiOn && loaded && whose !== undefined,
    form,
    remaining,
    dishes,
  );
  if (!aiOn || (!kitchen && !remaining)) return {};
  const ideasPath = `${HOME[from]}?ideas`;
  const close = () => {
    forgetIdeas();
    navigate(HOME[from], { replace: true });
  };
  const toDraft = (draft: Row[], idea?: string) => {
    kept = form;
    keep();
    navigate(`${MEAL_NEW_PATH}/edit`, {
      state: {
        dishes: [],
        draft,
        mealType: form.mealType,
        back: ideasPath,
        idea,
      } satisfies MealDraftState,
    });
  };

  return {
    card: {
      onOpen: () => {
        kept = null;
        forgetIdeas();
        setForm(fresh(from));
        navigate(ideasPath, { replace: true });
      },
      offline: !online,
    },
    /** `onCanCook`: from the Kitchen, «Your recipes: everything at home» opens «Can cook». */
    sheet: (onCanCook?: () => void) => (
      <IdeasSheet
        open={open}
        onClose={close}
        remaining={remaining}
        fridge={fridge}
        fridges={
          several
            ? {
                list: [
                  { items: chosen.own },
                  ...chosen.others.map(({ id, ...o }) => ({
                    ...o,
                    person: id,
                  })),
                ],
                person: mine ? undefined : person,
                name: mine ? t('fridge.mine') : chosen.names?.get(person),
                closed,
                // Asks nothing by itself, to save the AI limit: «Update ideas» does.
                onChoose: (choice) => {
                  setForm({ ...form, whose: choice });
                  chosen.onChoose(choice);
                },
              }
            : undefined
        }
        own={
          !kitchen && open && dishes && recipes && remaining
            ? ownIdeas(dishes, recipes, form.mealType, remaining, goal)
            : []
        }
        canCook={
          cookable.length && onCanCook
            ? {
                names: cookable.map((r) => r.name),
                onOpen: () => {
                  close();
                  onCanCook();
                },
              }
            : undefined
        }
        form={form}
        onForm={(next) => {
          setForm(next);
          // A source chip asks at once (OCT-791 P3); the other edits wait for «Update ideas».
          if (next.fridge !== form.fridge || next.rest !== form.rest)
            update(next);
        }}
        ai={ai}
        ideas={ideas}
        asked={asked}
        stale={stale}
        onRetry={retry}
        onAddFood={() => {
          forgetIdeas();
          // Replace «?ideas», or «Back» reopens the sheet with the error; the Kitchen reads the tab from history.state.
          navigate(HOME.kitchen, {
            replace: true,
            state: { kitchenTab: 'fridge' },
          });
        }}
        onMore={more}
        onUpdate={() => update()}
        onLog={(o) =>
          toDraft(
            'dish' in o && o.dish.parts ? partRows(o.dish.parts) : [rowOf(o)],
          )
        }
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
