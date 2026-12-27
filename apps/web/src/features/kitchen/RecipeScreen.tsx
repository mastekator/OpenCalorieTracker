import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import {
  BookOpen,
  Check,
  CookingPot,
  Copy,
  Droplet,
  Ellipsis,
  Eye,
  EyeOff,
  Feather,
  Info,
  Play,
  Plus,
} from 'lucide-react';
import { Link, Redirect, useLocation } from 'wouter';
import {
  addDays,
  checkedNames,
  entryFrom,
  hasDiet,
  looksLikeDrink,
  matchIllustration,
  nameKey,
  per100,
  readyServings,
  recipeCheckState,
  recipeDrinkEntry,
  recipeTotals,
  servingG,
  type Diet,
  type DishItemInput,
  type MealType,
  type Recipe,
  type RecipeCheck as StoredCheck,
  type Units,
} from '@oct/shared';
import {
  checkRecipe,
  copyRecipe,
  deleteRecipe,
  estimateRecipeMicros,
  hideRecipe,
  isRecipeChanged,
  RecipeGone as GoneError,
  saveRecipe,
  useAiStatus,
  useDb,
  useDrinkEntries,
  useOtherRecipe,
  usePeople,
  useProfile,
  useReadyDishes,
  useRecipe,
  useRecipeCheck,
  useRecipes,
  useSettings,
  type OtherRecipe,
  type ReadyLeft,
} from '../../data/DataContext';
import {
  createDrinkEntry,
  deleteDrinkEntry,
  deleteMeal,
} from '../../data/outbox';
import { usePhotoSrc } from '../../data/thumbs';
import { ApiError } from '../../api/client';
import { useT } from '../../i18n';
import { useAiConsent } from '../ai/AiConsent';
import { Badge } from '../../ui/Badge/Badge';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { List, ListRow } from '../../ui/List/List';
import {
  MayContainLine,
  UnclearLine,
} from '../../ui/MayContainLine/MayContainLine';
import { NavBar } from '../../ui/NavBar/NavBar';
import { NutritionCard } from '../../ui/NutritionCard/NutritionCard';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PersonMark } from '../../ui/PersonMark/PersonMark';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { RecipeCheck } from '../../ui/RecipeCheck/RecipeCheck';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { PhotoViewer, ViewerMark } from '../../ui/PhotoViewer/PhotoViewer';
import { useToday } from '../diary/useToday';
import { useVolume } from '../water/format';
import { useWeightFormat } from '../weight/format';
import { useWeight } from '../../ui/weightUnits';
import { Cooking, withCookedG } from './CookMode';
import { FinishSheet, useLeftText } from './FinishSheet';
import { useChosenReady, useCookFridges } from './useChosenFridge';
import { otherRecipePath } from './otherRecipePath';
import { logPortion } from './portion';
import type { RecipeEditorState } from './RecipeEditor';
import { useUnits } from './units';
import './RecipeScreen.css';
import { SEP } from '../../i18n/translate';

/** localStorage flag: «No» on «Is this a drink?» for this recipe (OCT-627 6a). */
export const drinkAskKey = (id: number) => `oct.drinkAsk.${id}`;

/** /kitchen/:id from the local copy; a recipe that is gone (deleted here or elsewhere) goes back to the list. */
export function RecipeScreen({ id }: { id: string }) {
  const db = useDb();
  const recipe = useRecipe(Number(id));
  const online = useOnline();
  const ai = useAiStatus();
  const today = useToday();
  const [, navigate] = useLocation();
  const toast = useToast();
  const { t } = useT();
  const units = useUnits();
  const settings = useSettings();
  const entries = useDrinkEntries(addDays(today, -29), today);
  const ready = useChosenReady(Number(id));
  const cooking = useCookFridges(Number(id));
  const withConsent = useAiConsent();
  const people = usePeople();
  const diet = useProfile()?.diet;
  const stored = useRecipeCheck(Number(id));
  if (recipe === null) return <Redirect to="/kitchen" replace />;
  if (!recipe) return null;
  const key = `recipe:${recipe.id}`;
  // The latest live entry of this recipe: the amount a recipe without servings starts from.
  const lastMl =
    entries
      ?.filter((e) => e.drinkKey === key && !e.deleted)
      .sort((a, b) => a.takenAt.localeCompare(b.takenAt))
      .at(-1)?.ml ?? null;
  const hasAi = !!ai.status && ai.status.recognition !== 'not_configured';
  return (
    <RecipeView
      recipe={recipe}
      check={
        diet && hasDiet(diet) && stored !== undefined
          ? {
              diet,
              stored,
              onCheck: hasAi
                ? () => withConsent('check', () => checkRecipe(db, recipe.id))
                : undefined,
            }
          : undefined
      }
      units={units}
      today={today}
      online={online}
      water={!!settings?.waterEnabled}
      lastMl={lastMl}
      onDrink={async (isDrink) => {
        const r = recipe;
        await saveRecipe(
          db,
          {
            name: r.name,
            cookedG: r.cookedG,
            servings: r.servings,
            note: r.note,
            photoId: r.photoId,
            ingredients: r.ingredients,
            steps: r.steps,
            per100: r.per100,
            servingG: r.servingG,
            isDrink,
          },
          r,
        );
      }}
      onLogDrink={(ml, at) =>
        createDrinkEntry(db, {
          drinkKey: key,
          ml,
          date: at.toLocaleDateString('sv'),
          takenAt: at.toISOString(),
        })
      }
      onUndoDrink={(clientId) => void deleteDrinkEntry(db, clientId)}
      lighter={online && hasAi}
      onMicros={
        settings?.microsEnabled && hasAi && missingFiber(recipe)
          ? () => withConsent('text', () => estimateRecipeMicros(db, recipe.id))
          : undefined
      }
      onLog={(item, when) => logPortion(db, item, when, recipe.photoId)}
      onUndoLog={(clientId) => deleteMeal(db, clientId)}
      ready={ready}
      onSaveWeight={async (cookedG) => {
        await saveRecipe(db, withCookedG(recipe, cookedG), recipe);
      }}
      {...cooking}
      onHide={
        recipe.hidden || people?.some((p) => p.shares.recipes)
          ? (hidden) => hideRecipe(db, recipe.id, hidden)
          : undefined
      }
      onDelete={async () => {
        try {
          await deleteRecipe(db, recipe.id);
          navigate('/kitchen', { replace: true });
        } catch {
          toast({ text: t('recipe.delete.error') });
        }
      }}
    />
  );
}

/**
 * Another person's recipe, by the parts of its address; gone, hidden and closed look the same:
 * no `recipe`, unless it was read before. Mount the screen with a key per address.
 */
function useKeptRecipe(person: string, id: string) {
  const read = useOtherRecipe(Number(person), Number(id));
  const online = useOnline();
  // The last one read: what is being logged or cooked when the recipe goes is not lost (AC-B.10).
  const last = useRef<OtherRecipe>(undefined);
  if (read?.recipe) last.current = read.recipe;
  const kept = last.current;
  if (!read || (!kept && read.loading && online)) return { waiting: true };
  if (read.recipe || !kept) return { recipe: read.recipe, gone: false };
  // Without the access there are no photos either, not even ones on the screen.
  return {
    gone: true,
    recipe: {
      ...kept,
      photoId: null,
      steps: kept.steps.map((s) => ({ ...s, photoId: null })),
    },
  };
}

/** /kitchen/people/:person/:id/cook: the weight and the steps stay when the recipe goes meanwhile. */
export function OtherCookScreen({
  person,
  id,
}: {
  person: string;
  id: string;
}) {
  const { recipe, gone, waiting } = useKeptRecipe(person, id);
  const cooking = useCookFridges(Number(id), Number(person));
  const dishes = useReadyDishes();
  if (waiting) return null;
  if (!recipe) return <RecipeGone />;
  return (
    <Cooking
      recipe={recipe}
      gone={gone}
      card={otherRecipePath(recipe)}
      dishes={dishes}
      {...cooking}
    />
  );
}

/** Another person's recipe from the local copy: cooked, logged and copied, never changed; checked when they allow it. */
export function OtherRecipeScreen({
  person,
  id,
}: {
  person: string;
  id: string;
}) {
  const db = useDb();
  const { recipe, gone, waiting } = useKeptRecipe(person, id);
  const online = useOnline();
  const today = useToday();
  const units = useUnits();
  const cooking = useCookFridges(Number(id), Number(person));
  const dishes = useReadyDishes();
  const copies = useRecipes()?.filter((r) => r.copiedFrom === Number(id));
  const settings = useSettings();
  const diet = useProfile()?.diet;
  const stored = useRecipeCheck(Number(id));
  const withConsent = useAiConsent();
  const ai = useAiStatus();
  const hasAi = !!ai.status && ai.status.recognition !== 'not_configured';
  const allowed = usePeople()?.some(
    (p) => p.id === Number(person) && p.sharesWithMe.recipeChecks,
  );
  // The copies too: «Save to my recipes» must not turn into «You already have a copy» at once.
  if (waiting || !copies || stored === undefined) return null;
  if (!recipe) return <RecipeGone />;
  return (
    <RecipeView
      recipe={recipe}
      gone={gone}
      check={
        diet && hasDiet(diet)
          ? {
              diet,
              stored,
              onCheck:
                hasAi && allowed
                  ? () =>
                      withConsent('check', () =>
                        checkRecipe(db, recipe.id, recipe.personId),
                      )
                  : undefined,
            }
          : undefined
      }
      units={units}
      today={today}
      online={online}
      water={!!settings?.waterEnabled}
      {...cooking}
      dishes={dishes}
      copyId={copies.length ? Math.max(...copies.map((r) => r.id)) : undefined}
      onCopy={(again) => copyRecipe(db, recipe.personId, recipe.id, again)}
      onUndoLog={(clientId) => deleteMeal(db, clientId)}
      onLogDrink={(ml, at, cooked) => {
        // A snapshot without a key: `recipe:<id>` would tie the entry to the author's recipe.
        const { ml: amount, ...photo } = entryFrom(
          { name: recipe.name, illustration: 'drinks', per100: per100(cooked) },
          ml,
        );
        return createDrinkEntry(db, {
          photo: { ...photo, name: recipe.name },
          ml: amount,
          date: at.toLocaleDateString('sv'),
          takenAt: at.toISOString(),
        });
      }}
      onUndoDrink={(clientId) => void deleteDrinkEntry(db, clientId)}
      onLog={(item, when) =>
        logPortion(
          db,
          { ...item, recipeId: undefined },
          when,
          recipe.photoId,
          recipe.personId,
        )
      }
    />
  );
}

/** An old address of another person's recipe: one text for deleted, hidden and closed (AC-D.2). */
export function RecipeGone({ focusTitle }: { focusTitle?: boolean }) {
  const { t } = useT();
  const [, navigate] = useLocation();
  return (
    <div className="screen">
      <NavBar
        title={t('recipes.title')}
        back={{ href: '/kitchen', label: t('kitchen.title') }}
      />
      <main className="screen__body">
        <ScreenState
          icon={<BookOpen />}
          title={t('recipe.gone_title')}
          focusTitle={focusTitle}
          action={
            <Button variant="tonal" onClick={() => navigate('/kitchen')}>
              {t('recipe.gone_back')}
            </Button>
          }
        >
          {t('recipe.gone_body')}
        </ScreenState>
      </main>
    </div>
  );
}

/** ADR-0063 §3: a weighed ingredient without fiber; barcode ones keep the label's data. */
export const missingFiber = (recipe: Recipe) =>
  !recipe.per100 &&
  recipe.ingredients.some(
    (i) =>
      i.grams > 0 && i.source !== 'barcode' && i.micros?.fiberG === undefined,
  );

type Props = {
  /** With `author` it is another person's: read-only, without the menu (OCT-1233 A2). */
  recipe: Recipe & Partial<Pick<OtherRecipe, 'personId' | 'author'>>;
  /** Another person's recipe is no longer open: only a serving or a cooking already started stays. */
  gone?: boolean;
  /** «Check against my restrictions» (ADR-0078): only with restrictions; the button only with `onCheck`. */
  check?: {
    diet: Diet;
    stored: StoredCheck | null;
    onCheck?: () => Promise<StoredCheck>;
  };
  /** `YYYY-MM-DD`, for «logged yesterday». */
  today: string;
  /** Offline the recipe is read-only: delete is disabled, the offline bar says why (OCT-25). */
  online: boolean;
  /** Weights in grams or ounces (AC-2.6). */
  units?: Units;
  /** «Make it lighter» entries: AI is set up and online (OCT-160 §9). */
  lighter?: boolean;
  /** «Estimate fiber and vitamins» (ADR-0063 §3): no link without it; online only. */
  onMicros?: () => Promise<void>;
  onDelete?: () => Promise<void>;
  /** «Hide from others» and back, online only; no menu item without it. */
  onHide?: (hidden: boolean) => Promise<void>;
  /** «Save to my recipes», online only: the id of the copy, none when it is not on the device yet. */
  onCopy?: (again?: boolean) => Promise<number | undefined>;
  /** The user's latest copy of this recipe. */
  copyId?: number;
  /** Water tracking is on: a drink recipe's serving is a drink entry (ADR-0046 §2). */
  water?: boolean;
  /** ml of the latest entry of this recipe, for a drink recipe without servings. */
  lastMl?: number | null;
  /** «It's a drink» changed: saves the recipe, online only. */
  onDrink?: (isDrink: boolean) => Promise<void>;
  /** A drink recipe's serving to Drinks through the outbox; resolves to the entry id. */
  onLogDrink?: (ml: number, at: Date, recipe: Recipe) => Promise<string>;
  onUndoDrink?: (clientId: string) => void;
  /** «Log to {meal}»: a new meal through the outbox, so it works offline; resolves to its id. */
  onLog: (
    item: DishItemInput,
    when: { mealType: MealType; at: Date },
  ) => Promise<string | void>;
  /** «Undo» on the toast of a serving from leftovers: deletes that meal. */
  onUndoLog?: (clientId: string) => Promise<unknown>;
  /** The recipe's visible leftovers, oldest first: the «Left ≈» row. */
  ready?: ReadyLeft[];
  /** Where the kept dish is looked up, when `ready` does not have it. */
  dishes?: ReadyLeft[];
  /** «Cooked»: the «Done!» sheet outside cooking mode; no button without it or `onKeep`. */
  onSaveWeight?: (cookedG: number) => Promise<void>;
  onKeep?: ComponentProps<typeof FinishSheet>['onKeep'];
  onDiscard?: ComponentProps<typeof FinishSheet>['onDiscard'];
  fridge?: ComponentProps<typeof FinishSheet>['fridge'];
  onCook?: ComponentProps<typeof FinishSheet>['onCook'];
  onUndoCook?: ComponentProps<typeof FinishSheet>['onUndoCook'];
};

/** The recipe card (OCT-160 2.1, 2.2, 2.7); desktop: three columns (§10). */
export function RecipeView({
  recipe,
  gone = false,
  check,
  today,
  online,
  units,
  lighter = false,
  onMicros,
  onDelete,
  onHide,
  onCopy,
  copyId,
  onLog,
  onUndoLog,
  water = false,
  lastMl = null,
  onDrink,
  onLogDrink,
  onUndoDrink,
  ready = [],
  dishes = ready,
  onSaveWeight,
  onKeep,
  onDiscard,
  fridge,
  onCook,
  onUndoCook,
}: Props) {
  const { t, num } = useT();
  const isDrink = !!recipe.isDrink;
  const w = useWeight(units, isDrink ? 'ml' : 'g');
  const { u } = w;
  const volume = useVolume(units ?? 'metric');
  const [saving, setSaving] = useState(false);
  const [estimating, setEstimating] = useState(false);
  // The answer before the local copy is read again: no button flashes in between.
  const [answer, setAnswer] = useState<StoredCheck>();
  // Not needed once it is stored: a check dropped with the access must not come back from here.
  if (
    answer &&
    (gone || (check?.stored && check.stored.checkedAt >= answer.checkedAt))
  )
    setAnswer(undefined);
  const lastCheck =
    answer && !(check?.stored && check.stored.checkedAt >= answer.checkedAt)
      ? answer
      : check?.stored;
  const checkState =
    check &&
    lastCheck &&
    recipeCheckState(lastCheck, recipe.ingredients, check.diet);
  const checked =
    checkState === 'fresh'
      ? new Map(lastCheck!.items.map((i) => [nameKey(i.name), i]))
      : null;
  const estimate = () => {
    if (!onMicros) return;
    setEstimating(true);
    onMicros().then(
      () => {
        setEstimating(false);
        toast({ text: t('recipe.micros_done') });
      },
      (err: unknown) => {
        setEstimating(false);
        toast({
          text: t(`errors.${err instanceof ApiError ? err.code : 'internal'}`),
        });
      },
    );
  };
  const [askClosed, setAskClosed] = useState(
    () => !!localStorage.getItem(drinkAskKey(recipe.id)),
  );
  const mlIngredient = recipe.ingredients.find((i) => i.unit === 'ml');
  const ask =
    !isDrink &&
    !askClosed &&
    !!onDrink &&
    !!mlIngredient &&
    looksLikeDrink(recipe.ingredients);
  const setDrink = (on: boolean) => {
    if (!onDrink) return;
    setSaving(true);
    onDrink(on).then(
      () => setSaving(false),
      () => {
        setSaving(false);
        toast({ text: t('recipe.drink_error') });
      },
    );
  };
  const toWater = isDrink && water && !!onLogDrink;
  const [, navigate] = useLocation();
  const toast = useToast();
  // The kept dish the serving comes from, or true for a plain serving.
  const [portion, setPortion] = useState<number | boolean>(false);
  const [cooked, setCooked] = useState(false);
  /** Weighed in this cooking of another person's recipe: it is not saved there. */
  const [cookedG, setCookedG] = useState<number>();
  const portionOf = cookedG === undefined ? recipe : { ...recipe, cookedG };
  const [copying, setCopying] = useState(false);
  const [askCopy, setAskCopy] = useState(false);
  const leftText = useLeftText(units, isDrink ? 'ml' : 'g');
  const { when } = useWeightFormat('metric');
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [brokenHero, setBrokenHero] = useState(false);
  const [viewer, setViewer] = useState(false);
  const { personId, author } = recipe;
  const theirs = author !== undefined;
  const heroSrc = usePhotoSrc(recipe.photoId, undefined, personId);
  // The app build fetches the full photo only once the viewer opens (ADR-0048 §1).
  const fullSrc = usePhotoSrc(viewer ? recipe.photoId : null, 'full', personId);
  const [brokenSteps, setBrokenSteps] = useState<ReadonlySet<number>>(
    new Set(),
  );
  const offlineId = useId();
  const nameRef = useRef<HTMLHeadingElement>(null);
  // 2.2: the navbar shows the name only once the page title is scrolled under it.
  const [nameUnder, setNameUnder] = useState(false);
  useEffect(() => {
    const el = nameRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const bar = el.closest('.screen')?.querySelector('.navbar');
    const top = Math.round(bar?.getBoundingClientRect().bottom ?? 0);
    const io = new IntersectionObserver(
      ([e]) =>
        setNameUnder(
          !e!.isIntersecting &&
            e!.boundingClientRect.top < (e!.rootBounds?.top ?? 0),
        ),
      { rootMargin: `-${top}px 0px 0px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  if (gone && portion === false && !cooked) return <RecipeGone focusTitle />;
  const copy = async (again?: boolean) => {
    if (!onCopy || copying || !online) return;
    setCopying(true);
    try {
      const id = await onCopy(again);
      toast({
        text: t('recipe.copy.done'),
        action:
          id === undefined
            ? undefined
            : {
                label: t('recipe.copy.open'),
                onClick: () => navigate(`/kitchen/${id}`),
              },
      });
    } catch (err) {
      let text = t('recipe.copy.error');
      if (err instanceof GoneError) text = t('recipe.gone_banner');
      else if (isRecipeChanged(err)) text = t('recipe.copy.changed');
      else if (err instanceof ApiError && err.code === 'already_copied')
        text = t('errors.already_copied');
      toast({ text });
    } finally {
      setCopying(false);
    }
  };
  const hide = async (hidden: boolean, undo = false) => {
    try {
      await onHide!(hidden);
      if (undo) return;
      toast({
        text: t(hidden ? 'recipe.hide.done' : 'recipe.hide.shown'),
        ms: 6000,
        action: {
          label: t('common.undo'),
          onClick: () => void hide(!hidden, true),
        },
      });
    } catch {
      toast({ text: t('recipe.hide.error') });
    }
  };
  const serving = servingG(recipe);
  const totalKcal = recipeTotals(recipe.ingredients).kcal;
  const meta = [
    recipe.servings !== null &&
      serving !== null &&
      t('recipe.servings', {
        count: recipe.servings,
        g: w.fmt(serving),
        u,
      }),
    recipe.per100 &&
      serving !== null &&
      t('recipe.serving', { g: w.fmt(serving), u }),
    recipe.cookedG !== null &&
      t('recipe.cooked', { w: w.fmt(recipe.cookedG), u }),
    recipe.lastLoggedAt &&
      t('recipe.logged', {
        when: when(
          new Date(recipe.lastLoggedAt).toLocaleDateString('sv'),
          today,
        ),
      }),
  ]
    .filter(Boolean)
    .join(SEP);
  return (
    <div className="screen screen--wide">
      <NavBar
        title={recipe.name}
        titleHidden={!nameUnder}
        back={{ href: '/kitchen', label: t('kitchen.title') }}
        action={
          theirs && copyId === undefined
            ? undefined
            : {
                icon: Ellipsis,
                label: t('recipe.more'),
                onClick: () => setMenu(true),
              }
        }
      />
      <main className="screen__body recipe">
        <div className="recipe__hero">
          {heroSrc && !brokenHero ? (
            <>
              <button
                type="button"
                className="recipe__photo viewer-open"
                aria-label={t('photoViewer.open')}
                aria-haspopup="dialog"
                onClick={() => setViewer(true)}
              >
                <img
                  src={heroSrc}
                  alt={recipe.name}
                  onError={() => setBrokenHero(true)}
                />
                <ViewerMark />
              </button>
              <PhotoViewer
                open={viewer}
                onClose={() => setViewer(false)}
                preview={heroSrc}
                // Kept as long as the recipe (ADR-0023 §7).
                full={fullSrc}
                title={recipe.name}
                alt={recipe.name}
              />
            </>
          ) : (
            <DishIllustration
              id={matchIllustration(recipe.name)}
              size="calc(var(--recipe-hero-height) * 0.8)"
            />
          )}
        </div>
        <header className="recipe__head">
          <h2 ref={nameRef} className="recipe__name">
            {recipe.name}
          </h2>
          {meta && <p className="recipe__meta">{meta}</p>}
          {recipe.hidden && (
            <div>
              <Badge>
                <EyeOff aria-hidden="true" />
                {t('recipe.hide.badge')}
              </Badge>
            </div>
          )}
          {theirs && (
            <div className="recipe__author">
              <PersonMark name={author} />
              <div>
                <p className="sr-only">
                  {t('recipes.author', { name: author })}
                </p>
                <p aria-hidden="true">{author}</p>
                <p className="recipe__meta">{t('recipe.author_only')}</p>
              </div>
            </div>
          )}
          {ready.length > 0 && (
            <List>
              <ListRow
                icon={<CookingPot aria-hidden="true" />}
                description={when(
                  new Date(ready[0]!.dish.cookedAt).toLocaleDateString('sv'),
                  today,
                )}
              >
                {t('ready.left_line', {
                  // Servings per cooking, rounded each: their sizes may differ.
                  left: leftText(
                    ready.reduce((sum, r) => sum + r.leftG, 0),
                    ready[0]!.dish.servingG,
                    ready[0]!.dish.servingG
                      ? ready.reduce(
                          (sum, r) =>
                            sum +
                            (readyServings(r.leftG, r.dish.servingG) ?? 0),
                          0,
                        )
                      : null,
                  ),
                })}
              </ListRow>
            </List>
          )}
        </header>
        <div className="recipe__nutrition">
          <NutritionCard
            {...recipe}
            units={units}
            unit={isDrink ? 'ml' : 'g'}
          />
          {onMicros && (
            <Button
              variant="plain"
              small
              disabled={!online}
              loading={estimating}
              onClick={estimate}
            >
              {t(estimating ? 'recipe.micros_busy' : 'recipe.micros')}
            </Button>
          )}
        </div>
        {onDrink && (
          <div className="recipe__drink">
            {ask && (
              <Banner
                tone="accent"
                title={t('recipe.drink_ask_title')}
                actions={
                  <>
                    <Button
                      small
                      disabled={!online || saving}
                      onClick={() => setDrink(true)}
                    >
                      {t('recipe.drink_ask_yes')}
                    </Button>
                    <Button
                      small
                      variant="plain"
                      onClick={() => {
                        localStorage.setItem(drinkAskKey(recipe.id), '1');
                        setAskClosed(true);
                      }}
                    >
                      {t('recipe.drink_ask_no')}
                    </Button>
                  </>
                }
              >
                {t('recipe.drink_ask', { ingredient: mlIngredient.name })}
              </Banner>
            )}
            <List footer={online ? undefined : t('drink_form.offline')}>
              <ListRow
                description={t(
                  isDrink ? 'recipe.is_drink_on' : 'recipe.is_drink_off',
                )}
                value={
                  // Offline the recipe is read-only (OCT-25): the offline bar says why.
                  <Switch
                    checked={isDrink}
                    onChange={setDrink}
                    label={t('recipe.is_drink')}
                    disabled={!online || saving}
                  />
                }
              >
                {t('recipe.is_drink')}
              </ListRow>
            </List>
          </div>
        )}
        <div className="recipe__actions">
          {/* With leftovers, the serving comes from the oldest cooking (OCT-629 3). */}
          <Button
            onClick={() => {
              setCookedG(undefined);
              setPortion((!toWater && ready[0]?.dish.id) || true);
            }}
          >
            {t('recipe.log')}
          </Button>
          <div className="recipe__cook">
            {(!theirs || onKeep) && recipe.steps.length > 0 && (
              <Link
                href={`${personId === undefined ? `/kitchen/${recipe.id}` : otherRecipePath({ personId, id: recipe.id })}/cook`}
                className="button button--tonal"
              >
                <Play aria-hidden="true" />
                {t('recipe.cooking')}
              </Link>
            )}
            {(onSaveWeight || onKeep) && (
              <Button
                variant="tonal"
                disabled={theirs && !online}
                aria-describedby={theirs && !online ? offlineId : undefined}
                onClick={() => setCooked(true)}
              >
                <CookingPot aria-hidden="true" />
                {t('recipe.cooked_btn')}
              </Button>
            )}
          </div>
          {theirs && onKeep && !online && (
            <p id={offlineId} className="recipe__meta">
              {t('recipe.cooked_offline')}
            </p>
          )}
        </div>
        {lighter && (
          <div className="recipe__lighter">
            <List>
              {/* AC-1.6: nothing to swap without ingredients; the reason is in the row, no tooltip on a phone. */}
              <ListRow
                icon={<Feather aria-hidden="true" />}
                description={
                  recipe.per100 ? t('lighter.no_ingredients') : t('lighter.sub')
                }
                disabled={!!recipe.per100}
                href={
                  recipe.per100 ? undefined : `/kitchen/${recipe.id}/lighter`
                }
              >
                {t('lighter.title')}
              </ListRow>
            </List>
          </div>
        )}
        {theirs && (onCopy || recipe.note) && (
          <div className="recipe__theirs">
            {onCopy && (
              <List>
                {copyId === undefined ? (
                  <ListRow
                    key="copy"
                    icon={<Copy aria-hidden="true" />}
                    description={t(
                      copying
                        ? 'recipe.copy.busy'
                        : online
                          ? 'recipe.copy.sub'
                          : 'recipe.copy.offline',
                    )}
                    disabled={!online || copying}
                    onClick={() => void copy()}
                  >
                    {t('recipe.copy.save')}
                  </ListRow>
                ) : (
                  // The same button on purpose: the focus stays on it once the copy is saved.
                  <ListRow
                    key="copy"
                    icon={<Check aria-hidden="true" />}
                    description={t('recipe.copy.have_sub')}
                    onClick={() => navigate(`/kitchen/${copyId}`)}
                  >
                    {t('recipe.copy.have')}
                  </ListRow>
                )}
              </List>
            )}
            {recipe.note && (
              // The own one is read in the editor, which another person's recipe does not have.
              <List title={t('editor.note')}>
                <li className="list__item">
                  <p className="list-row recipe__note">{recipe.note}</p>
                </li>
              </List>
            )}
          </div>
        )}
        <div className="recipe__ingredients">
          {theirs && check && !checked && (
            <p className="recipe__unchecked">
              <Info aria-hidden="true" />
              <span>{t('recipe.unchecked')}</span>
            </p>
          )}
          {check && recipe.ingredients.length > 0 && !recipe.per100 && (
            <RecipeCheck
              // The names as they are written now.
              items={
                checked &&
                checkedNames(recipe.ingredients).map((name) => ({
                  ...checked.get(nameKey(name)),
                  name,
                }))
              }
              stale={
                checkState === 'fresh' ? undefined : (checkState ?? undefined)
              }
              diet={check.diet}
              online={online}
              theirs={theirs}
              onCheck={check.onCheck}
              onAnswer={setAnswer}
            />
          )}
          {recipe.per100 ? (
            <List>
              <ListRow
                icon={<BookOpen aria-hidden="true" />}
                description={t('recipe.no_ingredients.body', {
                  k: num(recipe.per100.kcal),
                  p: num(recipe.per100.proteinG),
                  f: num(recipe.per100.fatG),
                  c: num(recipe.per100.carbsG),
                })}
              >
                {t('recipe.no_ingredients.title')}
              </ListRow>
              {!theirs && (
                <ListRow
                  accent
                  icon={<Plus aria-hidden="true" />}
                  onClick={() =>
                    navigate(`/kitchen/${recipe.id}/edit`, {
                      state: { compose: true } satisfies RecipeEditorState,
                    })
                  }
                >
                  {t('recipe.no_ingredients.add')}
                </ListRow>
              )}
            </List>
          ) : (
            <List
              title={
                <span className="recipe__group">
                  <span>
                    {t('recipe.ingredients', { n: recipe.ingredients.length })}
                  </span>
                  <span>{t('meal.kcal', { n: num(totalKcal) })}</span>
                </span>
              }
            >
              {recipe.ingredients.map((i, n) => {
                const item = checked?.get(nameKey(i.name));
                return (
                  <ListRow
                    key={n}
                    description={
                      <>
                        {i.grams === 0
                          ? t('recipe.zero_kcal')
                          : t('meal.kcal', { n: num(i.kcal) })}
                        {item?.mark && <MayContainLine mark={item.mark} />}
                        {item?.unclear && <UnclearLine />}
                      </>
                    }
                    value={w.as(i.unit).text(i.grams)}
                  >
                    {i.name}
                  </ListRow>
                );
              })}
            </List>
          )}
        </div>
        {recipe.steps.length > 0 && (
          <div className="recipe__steps">
            <List title={t('recipe.steps', { n: recipe.steps.length })}>
              {recipe.steps.map((s, i) => (
                <li key={i} className="list__item">
                  <div className="list-row recipe__step">
                    <span
                      className="recipe__step-n"
                      aria-label={t('recipe.step', { i: i + 1 })}
                    >
                      {i + 1}
                    </span>
                    <div className="recipe__step-body">
                      <p>{s.text}</p>
                      {s.photoId && !brokenSteps.has(i) && (
                        <StepPhoto
                          photoId={s.photoId}
                          personId={personId}
                          // A photo that is gone or offline is left out: the step text is enough.
                          onError={() =>
                            setBrokenSteps((b) => new Set(b).add(i))
                          }
                        />
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </List>
          </div>
        )}
      </main>
      <Sheet
        open={menu}
        title={recipe.name}
        onClose={() => setMenu(false)}
        footer={
          theirs ? (
            <>
              <Button
                variant="plain"
                disabled={!online || copying}
                onClick={() => {
                  setMenu(false);
                  setAskCopy(true);
                }}
              >
                {t('recipe.copy.save')}
              </Button>
              <Button variant="plain" onClick={() => setMenu(false)}>
                {t('common.cancel')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="plain"
                onClick={() => {
                  setMenu(false);
                  navigate(`/kitchen/${recipe.id}/edit`);
                }}
              >
                {t('recipe.edit')}
              </Button>
              {lighter && !recipe.per100 && (
                <Button
                  variant="plain"
                  onClick={() => {
                    setMenu(false);
                    navigate(`/kitchen/${recipe.id}/lighter`);
                  }}
                >
                  {t('lighter.title')}
                </Button>
              )}
              {onHide && (
                <Button
                  variant="plain"
                  disabled={!online}
                  onClick={() => {
                    setMenu(false);
                    void hide(!recipe.hidden);
                  }}
                >
                  {recipe.hidden ? (
                    <Eye aria-hidden="true" />
                  ) : (
                    <EyeOff aria-hidden="true" />
                  )}
                  {t(recipe.hidden ? 'recipe.hide.off' : 'recipe.hide.on')}
                </Button>
              )}
              <Button
                variant="danger-plain"
                disabled={!online}
                onClick={() => {
                  setMenu(false);
                  setConfirm(true);
                }}
              >
                {t('recipe.delete.action')}
              </Button>
              <Button variant="plain" onClick={() => setMenu(false)}>
                {t('common.cancel')}
              </Button>
            </>
          )
        }
      >
        {!online && (theirs || onHide) && (
          <p className="recipe__meta">
            {t(theirs ? 'recipe.copy.offline' : 'recipe.hide.offline')}
          </p>
        )}
      </Sheet>
      {(onSaveWeight || onKeep) && (
        <FinishSheet
          open={cooked}
          cooked
          recipe={recipe}
          online={online}
          units={units}
          ready={ready}
          onClose={() => setCooked(false)}
          onExit={() => setCooked(false)}
          onSave={onSaveWeight}
          gone={gone}
          onLog={(readyDishId, cookedG) => {
            setCooked(false);
            setCookedG(cookedG);
            setPortion(readyDishId ?? true);
          }}
          onKeep={onKeep}
          onDiscard={onDiscard}
          fridge={fridge}
          onCook={onCook}
          onUndoCook={onUndoCook}
        />
      )}
      {portion !== false && (
        <PortionSheet
          open
          recipe={portionOf}
          units={units}
          log
          ready={dishes.find((r) => r.dish.id === portion)}
          online={online}
          gone={gone}
          drink={isDrink ? (toWater ? 'water' : 'meal') : undefined}
          startG={
            isDrink
              ? (recipeDrinkEntry(portionOf, lastMl)?.ml ?? 250)
              : undefined
          }
          onClose={() => setPortion(false)}
          onAdd={(item, when) => {
            if (!when) return; // `log` always passes the meal and time
            if (toWater)
              return void onLogDrink!(
                Math.round(item.grams),
                when.at,
                portionOf,
              ).then(
                (clientId) => {
                  setPortion(false);
                  const amount = volume(item.grams);
                  toast({
                    text: item.kcal
                      ? t('water.logged_kcal', {
                          amount,
                          name: item.name,
                          kcal: num(item.kcal),
                        })
                      : t('water.logged', { amount, name: item.name }),
                    icon: <Droplet aria-hidden="true" />,
                    ms: 5000,
                    action: onUndoDrink && {
                      label: t('water.undo'),
                      onClick: () => onUndoDrink(clientId),
                    },
                  });
                },
                () => toast({ text: t('water.log_failed') }),
              );
            const readyDishId =
              typeof portion === 'number' ? portion : undefined;
            void onLog({ ...item, readyDishId }, when).then(
              (clientId) => {
                setPortion(false);
                const amount = `${w.fmt(item.grams)}\u00a0${u}`;
                if (readyDishId && clientId && onUndoLog)
                  return toast({
                    text: t(`ready.logged.${when.mealType}`, {
                      name: item.name,
                      w: amount,
                    }),
                    ms: 5000,
                    action: {
                      label: t('common.undo'),
                      onClick: () =>
                        void onUndoLog(clientId).catch(() =>
                          toast({ text: t('ready.undo_error') }),
                        ),
                    },
                  });
                toast({
                  text: t('portion.logged', { name: item.name, w: amount }),
                });
              },
              () => toast({ text: t('portion.error') }),
            );
          }}
        />
      )}
      <ConfirmDialog
        open={askCopy}
        tone="primary"
        title={t('recipe.copy.ask_title')}
        body={t('recipe.copy.ask')}
        confirmLabel={t('recipe.copy.ask_open')}
        onConfirm={() => navigate(`/kitchen/${copyId}`)}
        secondaryLabel={t('recipe.copy.ask_again')}
        secondaryVariant="tonal"
        onSecondary={() => {
          setAskCopy(false);
          void copy(true);
        }}
        onCancel={() => setAskCopy(false)}
      />
      <ConfirmDialog
        open={confirm}
        title={t('recipe.delete.title', { name: recipe.name })}
        body={t('recipe.delete.body')}
        confirmLabel={t('recipe.delete.ok')}
        onConfirm={() => {
          setConfirm(false);
          void onDelete?.();
        }}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}

/** A step's photo; a component so each photo in the list has its own `usePhotoSrc`. */
function StepPhoto({
  photoId,
  personId,
  onError,
}: {
  photoId: string;
  personId?: number;
  onError: () => void;
}) {
  const src = usePhotoSrc(photoId, undefined, personId);
  return (
    src && (
      <img
        className="recipe__step-photo"
        src={src}
        alt=""
        loading="lazy"
        onError={onError}
      />
    )
  );
}
