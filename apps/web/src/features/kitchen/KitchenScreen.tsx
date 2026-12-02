import { useState, type ReactNode } from 'react';
import { History, Pencil, Plus, Sparkle } from 'lucide-react';
import { useLocation } from 'wouter';
import { addDays, type Meal, type Recipe } from '@oct/shared';
import {
  saveReadyDish,
  useAiStatus,
  useDb,
  usePeriod,
  useReadyDishes,
  useRecipes,
  useSettings,
} from '../../data/DataContext';
import { deleteMeal } from '../../data/outbox';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { List, ListRow } from '../../ui/List/List';
import { MealPickerSheet } from '../../ui/MealPickerSheet/MealPickerSheet';
import { NavBar } from '../../ui/NavBar/NavBar';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { RecipeRow } from '../../ui/RecipeRow/RecipeRow';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { ReadyBlock } from '../diary/ReadyBlock';
import { useToday } from '../diary/useToday';
import { logPortion } from './portion';
import { recipeFromMeal } from './recipeFromMeal';
import './KitchenScreen.css';

export const NEW_RECIPE_PATH = '/kitchen/new';
export const PASTE_PATH = '/kitchen/paste';

/** /kitchen: recipes from the local copy, works offline (ADR-0023 §4). */
export function KitchenScreen() {
  const ai = useAiStatus();
  const today = useToday();
  const period = usePeriod(addDays(today, -29), today);
  const db = useDb();
  const online = useOnline();
  const recipes = useRecipes();
  const ready = useReadyDishes();
  const units = useSettings()?.units;
  const { t } = useT();
  return (
    <KitchenView
      recipes={recipes}
      ready={
        !!ready?.length && (
          <ReadyBlock
            ready={ready}
            title={t('ready.block_kitchen')}
            recipes={recipes}
            today={today}
            units={units}
            online={online}
            onSave={(id, patch) => saveReadyDish(db, patch, id)}
            onLog={(item, when, photoId) => logPortion(db, item, when, photoId)}
            onUndoLog={(clientId) => deleteMeal(db, clientId)}
          />
        )
      }
      ai={!!ai.status && ai.status.recognition !== 'not_configured'}
      // «From a meal»: the last 20 meals with dishes, newest first (OCT-160 1.5).
      meals={period
        ?.filter((m) => m.items.length)
        .reverse()
        .slice(0, 20)}
    />
  );
}

/**
 * The recipe list (OCT-160 1.2, 1.4), recently logged first. Wave 1: no fridge, no filter;
 * «+» offers «Enter manually», «From a meal» and, with AI set up, «Recipe from text».
 */
export function KitchenView({
  recipes,
  ai = false,
  meals = [],
  ready,
}: {
  recipes: Recipe[] | undefined;
  /** «Cooked» above the recipes (OCT-629 §2). */
  ready?: ReactNode;
  /** An AI provider is set up: the AI ways to add a recipe (OCT-160 §9). */
  ai?: boolean;
  /** Recent meals for «From a meal», newest first. */
  meals?: Meal[];
}) {
  const { t } = useT();
  const [, navigate] = useLocation();
  const [add, setAdd] = useState(false);
  const [pick, setPick] = useState(false);
  const fromMeal = () => {
    setAdd(false);
    setPick(true);
  };
  return (
    <div className="screen screen--wide">
      {/* No tab: a row in the profile; on desktop a sidebar item (OCT-160 §1). */}
      <NavBar
        large
        title={t('kitchen.title')}
        back={{ href: '/profile', label: t('nav.profile'), mobileOnly: true }}
        action={{
          icon: Plus,
          label: t('recipes.add'),
          onClick: () => setAdd(true),
        }}
      />
      <main className="screen__body kitchen">
        {ready}
        {recipes && !recipes.length && (
          <ScreenState
            icon={
              <DishIllustration
                id="soup"
                size="calc(var(--space-12) + var(--space-2))"
              />
            }
            title={t('recipes.empty.title')}
            action={
              <>
                <Button onClick={() => navigate(NEW_RECIPE_PATH)}>
                  {t('recipes.new')}
                </Button>
                {ai && (
                  <Button variant="tonal" onClick={() => navigate(PASTE_PATH)}>
                    <Sparkle aria-hidden="true" />
                    {t('recipes.paste')}
                  </Button>
                )}
                <Button variant="tonal" onClick={fromMeal}>
                  {t('recipes.from_meal')}
                </Button>
              </>
            }
          >
            {t('recipes.empty.body')}
          </ScreenState>
        )}
        {!!recipes?.length && (
          <List
            // Under «Cooked» the recipes need their own heading (OCT-629 §2).
            title={ready ? t('recipes.title') : undefined}
            footer={t('recipes.sort_note')}
          >
            {recipes.map((r) => (
              <RecipeRow key={r.id} recipe={r} href={`/kitchen/${r.id}`} />
            ))}
          </List>
        )}
      </main>
      <Sheet open={add} title={t('recipes.add')} onClose={() => setAdd(false)}>
        <List>
          <ListRow icon={<Pencil />} href={NEW_RECIPE_PATH}>
            {t('recipes.manual')}
          </ListRow>
          {ai && (
            <ListRow
              icon={<Sparkle />}
              href={PASTE_PATH}
              description={t('recipes.paste_desc')}
            >
              {t('recipes.paste')}
            </ListRow>
          )}
          <ListRow icon={<History />} onClick={fromMeal}>
            {t('recipes.from_meal')}
          </ListRow>
        </List>
      </Sheet>
      <MealPickerSheet
        open={pick}
        meals={meals}
        onClose={() => setPick(false)}
        onPick={(m) => navigate(NEW_RECIPE_PATH, { state: recipeFromMeal(m) })}
      />
    </div>
  );
}
