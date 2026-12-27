import {
  useCallback,
  useMemo,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import type { BarcodePhoto } from '../../ui/BarcodeField/BarcodeField';
import {
  CircleCheck,
  History,
  Pencil,
  Plus,
  Sparkle,
  Sparkles,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useLocation } from 'wouter';
import {
  FRIDGE_ITEMS_LIMIT,
  canCook,
  addDays,
  READY_SHARED_MS,
  sumDay,
  type FridgeItem,
  type FridgeItemInput,
  type Meal,
  photoToFridge,
  type Cook,
  type Person,
  type Recipe,
  type Units,
} from '@oct/shared';
import {
  addFridgeItems,
  deleteFridgeItem,
  findHistoryDishes,
  listCooks,
  restoreFridgeItem,
  saveFridgeItem,
  saveReadyDish,
  refreshBoth,
  transferFridge,
  undoTransfer,
  undoCook,
  useAiStatus,
  useDb,
  useDrinkEntries,
  useNorm,
  useOtherRecipes,
  usePeople,
  usePeriod,
  useReadyDishes,
  useRecipes,
  useSettings,
  type FridgeChoice,
  type HistoryDish,
  type OtherFridge,
  type OtherRecipe,
} from '../../data/DataContext';
import { deleteMeal, patchSettings } from '../../data/outbox';
import { answerRecipeChecks } from '../../data/people';
import { lookupProduct, type BarcodeResult } from '../../data/products';
import { searchFoods, searchOff } from '../../api/foods';
import type {
  SearchFoods,
  SearchOff,
} from '../../ui/ManualDishSheet/FoodSearch';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import { isLimitError } from '../supplements/LimitBanner';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { IngredientPickerSheet } from '../../ui/IngredientPickerSheet/IngredientPickerSheet';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { List, ListRow } from '../../ui/List/List';
import { MealPickerSheet } from '../../ui/MealPickerSheet/MealPickerSheet';
import { NavBar } from '../../ui/NavBar/NavBar';
import { RecipeRow } from '../../ui/RecipeRow/RecipeRow';
import { Segment } from '../../ui/Segment/Segment';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { restore } from '../../ui/useModalDialog';
import { useToast } from '../../ui/Toast/Toast';
import { ReadyBlock } from '../diary/ReadyBlock';
import { UNDO_MS } from '../diary/undoDelete';
import { useToday } from '../diary/useToday';
import { useIdeas } from '../ideas/useIdeas';
import { PEOPLE_PATH } from '../people/joinCode';
import { AllowChecksSheet } from '../people/RecipeAccessSheets';
import { codeOf } from '../admin/useAdminList';
import {
  FridgeItemSheet,
  type SaveFridgeItem,
  fromFood,
  fromHistory,
  fromProduct,
  type FridgeDraft,
} from './FridgeItemSheet';
import { CookHistory } from './CookHistory';
import { FridgeList, FridgeWait, IDEAS_WHY_ID } from './FridgeList';
import {
  IngredientPhotoSheet,
  useBarcodePhoto,
  useIngredientPhoto,
} from './IngredientPhotoSheet';
import { MoveSheet, useMoveText, type MoveCounts } from './MoveSheet';
import { logPortion } from './portion';
import { isGone, useChosenFridge } from './useChosenFridge';
import { otherRecipePath } from './otherRecipePath';
import { recipeFromMeal } from './recipeFromMeal';
import './KitchenScreen.css';

export const NEW_RECIPE_PATH = '/kitchen/new';
export const PASTE_PATH = '/kitchen/paste';

/** How long «Undo» of a transfer is offered (AC-C.11). */
const MOVE_UNDO_MS = 6000;

/** /kitchen: recipes from the local copy, works offline (ADR-0023 §4). */
export function KitchenScreen() {
  const ai = useAiStatus();
  const today = useToday();
  const period = usePeriod(addDays(today, -29), today);
  const db = useDb();
  const recipes = useRecipes();
  const others = useOtherRecipes();
  const settings = useSettings();
  const units = settings?.units;
  const people = usePeople();
  const chosen = useChosenFridge();
  const { online, person } = chosen;
  const allReady = useReadyDishes();
  const ready = chosen.own && allReady?.filter((r) => r.person === person);
  const toast = useToast();
  const { t } = useT();
  // «Fit today's budget» in the ideas sheet: today's totals from the local copy, no request.
  const drinks = useDrinkEntries(today, today);
  const meals = period?.filter((m) => m.localDate === today);
  const ideas = useIdeas(
    useNorm(today),
    meals && drinks && sumDay([...meals, ...drinks]),
    'kitchen',
    chosen,
  );
  const search = useCallback((q: string) => findHistoryDishes(db, q), [db]);
  const photo = useIngredientPhoto();
  const barcodePhoto = useBarcodePhoto(photo);
  const remove = async (item: FridgeItem, track: TrackItem) => {
    const failed = track(false);
    try {
      await deleteFridgeItem(db, item.id, person);
    } catch (err) {
      failed();
      const closed = person !== undefined && isGone(err);
      return toast({
        text: t(closed ? 'fridge.closed' : 'fridge.delete_error'),
      });
    }
    toast({
      text: t('fridge.removed', { name: item.name }),
      ms: UNDO_MS,
      action: {
        label: t('common.undo'),
        onClick: () => {
          const failed = track(true);
          void restoreFridgeItem(db, item.id, person).catch((err) => {
            failed();
            toast({
              text: isLimitError(err)
                ? t('fridge.item.limit', { max: FRIDGE_ITEMS_LIMIT })
                : person !== undefined && isGone(err)
                  ? t('fridge.closed')
                  : t('fridge.restore_error'),
            });
          });
        },
      },
    });
  };
  const moveText = useMoveText();
  const undoMove = async (to: number, clientId: string, focus: () => void) => {
    // The pressed button goes away with its message.
    focus();
    try {
      const back = await undoTransfer(db, to, clientId);
      const what = moveText(back);
      toast({
        text: what
          ? t('fridge.move.undone', { what })
          : t('fridge.move.undone_none'),
      });
    } catch (err) {
      if (isLimitError(err)) toast({ text: t('fridge.move.undo_limit') });
      else if (isGone(err)) toast({ text: t('fridge.move.undo_closed') });
      // Again is safe: an undo is done once.
      else
        toast({
          text: t('fridge.move.undo_error'),
          ms: MOVE_UNDO_MS,
          action: {
            label: t('common.retry'),
            onClick: () => void undoMove(to, clientId, focus),
          },
        });
    }
  };
  const move = person !== undefined && {
    items: chosen.own?.length ?? 0,
    // The same dishes as the server takes: older ones stay in the own fridge (ADR-0075 §6).
    dishes:
      allReady?.filter(
        (r) =>
          r.person === undefined &&
          Date.parse(r.dish.cookedAt) >= Date.now() - READY_SHARED_MS,
      ).length ?? 0,
    onOpen: () => void refreshBoth(db, person),
    run: async (close: () => void, focus: () => void) => {
      const { clientId, ...moved } = await transferFridge(db, person);
      // Closed first: a message shown under an open sheet would go with it.
      flushSync(close);
      focus();
      const what = moveText(moved);
      toast({
        text: what
          ? t('fridge.move.done', { what })
          : t('fridge.move.undone_none'),
        ms: MOVE_UNDO_MS,
        action: {
          label: t('fridge.writeoff.undo'),
          onClick: () => void undoMove(person, clientId, focus),
        },
      });
    },
  };
  // Without dishes too: «Change leftovers» may be open when the last one is eaten up.
  const cooked = (dishes: typeof ready, unnamed = false) =>
    dishes && (
      <ReadyBlock
        ready={dishes}
        title={t('ready.block_kitchen')}
        unnamed={unnamed}
        recipes={recipes}
        others={others}
        today={today}
        units={units}
        online={online}
        onSave={(id, patch, from) => saveReadyDish(db, patch, id, from)}
        onLog={(item, when, photoId) => logPortion(db, item, when, photoId)}
        onUndoLog={(clientId) => deleteMeal(db, clientId)}
      />
    );
  return (
    <KitchenView
      // Both at once: the filter must not appear a moment after the list.
      recipes={others && recipes}
      others={others}
      checks={{
        // Whatever the others' restrictions are: it would tell of them (AC-D.2).
        people: online
          ? people?.filter(
              (p) => p.shares.recipes && p.shares.recipeChecks === null,
            )
          : undefined,
        onAnswer: (ids, allow) => answerRecipeChecks(db, ids, allow),
      }}
      fridge={{
        ...chosen,
        units: units ?? 'metric',
        search,
        foods: searchFoods,
        off: settings?.offEnabled ? searchOff : undefined,
        lookup: (code) => lookupProduct(db, code),
        photo,
        barcodePhoto,
        onSave: (...a) =>
          a.length === 2
            ? saveFridgeItem(db, a[0], a[1], person)
            : saveFridgeItem(db, a[0], undefined, person),
        onAddMany: (creates, adds) => addFridgeItems(db, creates, adds, person),
        onDelete: remove,
        cooks: () => listCooks(person),
        onUndoCook: (id) => undoCook(db, id, person),
        move: move || undefined,
        ended: settings?.fridgeEnded,
        onEndedSeen: () => void patchSettings(db, { fridgeEnded: null }),
      }}
      ready={cooked(ready)}
      // A fridge nobody else uses keeps them with the recipes only.
      fridgeReady={cooked(
        ready?.filter((r) => r.shared),
        true,
      )}
      hasReady={!!ready?.length}
      ai={!!ai.status && ai.status.recognition !== 'not_configured'}
      ideas={ideas}
      // «From a meal»: the last 20 meals with dishes, newest first (OCT-160 1.5).
      meals={period
        ?.filter((m) => m.items.length)
        .reverse()
        .slice(0, 20)}
    />
  );
}

/** Focus follows an item being deleted, or brought back (`back`); call the result when that failed. */
type TrackItem = (back: boolean) => () => void;

/** The chosen fridge from the local copy; changes are online only (ADR-0055 §4). */
export type FridgeData = {
  items: FridgeItem[] | undefined;
  /** Whose it is, when not the user's own; its first load is shown until there are `items`. */
  person?: number;
  /** The fridges opened to the user, for the choice; none: no choice (AC-C.2). */
  others?: Pick<OtherFridge, 'id' | 'name'>[];
  onChoose?: (choice: FridgeChoice) => void;
  /** The first load failed. */
  failed?: boolean;
  onRetry?: () => void;
  /** Who else runs the user's own fridge (AC-C.4). */
  together?: { id: number; name: string }[];
  /** The hint for fridges opened to each other, until «Got it» (E-1). */
  mutual?: boolean;
  onMutualSeen?: () => void;
  /** Someone's fridge closed to the user: what was copied here, until «Got it» (AC-C.28). */
  ended?: MoveCounts | null;
  onEndedSeen?: () => void;
  /** «Move mine here» (AC-C.10); `onOpen` brings fresh numbers, `run` closes the sheet when moved; `focus`: to the choice of the fridge. */
  move?: MoveCounts & {
    onOpen: () => void;
    run: (close: () => void, focus: () => void) => Promise<unknown>;
  };
  /** Linked people by id, for «Added by» (AC-C.6). */
  names?: Map<number, string>;
  online: boolean;
  /** When `items` were last read, shown in the offline banner. */
  syncedAt?: number;
  units: Units;
  /** History dishes for the item picker (findHistoryDishes). */
  search: (query: string) => Promise<HistoryDish[]>;
  /** «Product database», Open Food Facts (only when on) and barcode digits in the picker. */
  foods?: SearchFoods;
  off?: SearchOff;
  lookup?: (code: string) => Promise<BarcodeResult>;
  /** «Take a photo» in the item picker (useIngredientPhoto); none: no row. */
  photo?: 'ai' | 'barcode';
  /** The camera in «Barcode» of the item picker (useBarcodePhoto). */
  barcodePhoto?: BarcodePhoto;
  /** Resolves when saved; a rejection keeps the item sheet open with an error. */
  onSave: SaveFridgeItem;
  /** «Add N items» from a photo (addFridgeItems). */
  onAddMany: (
    creates: FridgeItemInput[],
    adds: { id: number; qty: number }[],
  ) => Promise<unknown>;
  onDelete: (item: FridgeItem, track: TrackItem) => Promise<unknown>;
  /** «Cooking, last 7 days» (OCT-791 M); none: no row. */
  cooks?: () => Promise<Cook[]>;
  onUndoCook?: (id: number) => Promise<Cook>;
};

type Tab = 'recipes' | 'fridge';
type Filter = 'all' | 'can' | 'mine' | `person:${number}`;
type Saved = { kitchenTab?: Tab; kitchenFilter?: Filter } | null;
// Kept in the history entry, so «Back» from a recipe returns to the same tab (no URL param).
// «?ideas» is only opened from the fridge tab; the sheet's navigation drops the saved state.
const savedTab = (): Tab =>
  (history.state as Saved)?.kitchenTab ??
  (new URLSearchParams(location.search).has('ideas') ? 'fridge' : 'recipes');
const savedFilter = (): Filter =>
  (history.state as Saved)?.kitchenFilter ?? 'all';
const remember = (patch: Saved) =>
  history.replaceState({ ...(history.state as object | null), ...patch }, '');

const NO_RECIPES: OtherRecipe[] = [];
const hrefOf = (r: Recipe | OtherRecipe) =>
  'personId' in r ? otherRecipePath(r) : `/kitchen/${r.id}`;

/**
 * The recipe list (OCT-160 1.2, 1.4), recently logged first, and the fridge (OCT-791 A–D).
 * «+» on «Recipes» offers «Enter manually», «From a meal» and, with AI set up, «Recipe from
 * text»; on «Fridge» it opens the item picker, then the «Item» sheet.
 */
export function KitchenView({
  recipes,
  others = NO_RECIPES,
  checks,
  ai = false,
  meals = [],
  ready,
  hasReady = !!ready,
  fridgeReady,
  fridge,
  ideas,
}: {
  recipes: Recipe[] | undefined;
  /** Other people's recipes, by author, then by name; none: the screen says nothing of them (AC-B.1). */
  others?: OtherRecipe[];
  /** Who has the recipes open and may not check them, until answered; resolves to whether any may now. */
  checks?: {
    people?: Pick<Person, 'id' | 'name'>[];
    onAnswer: (ids: number[], allow: boolean) => Promise<boolean>;
  };
  /** None: no «Recipes / Fridge» segment. */
  fridge?: FridgeData;
  /** «Cooked» above the recipes (OCT-629 §2). */
  ready?: ReactNode;
  /** The same first on the fridge tab when the fridge is shared; whose it is, the choice above says. */
  fridgeReady?: ReactNode;
  /** The block has dishes: then the recipes get their own heading. */
  hasReady?: boolean;
  /** An AI provider is set up: the AI ways to add a recipe (OCT-160 §9). */
  ai?: boolean;
  /** Recent meals for «From a meal», newest first. */
  meals?: Meal[];
  /** «Ideas from what I have» on the fridge tab and its sheet (useIdeas); none: no AI. */
  ideas?: {
    card?: { onOpen: () => void; offline: boolean };
    sheet?: (onCanCook: () => void) => ReactNode;
  };
}) {
  const { t, num } = useT();
  const toast = useToast();
  const [, navigate] = useLocation();
  const [add, setAdd] = useState(false);
  const [photo, setPhoto] = useState<{ file: File; n: number } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const pickPhoto = () => photoInput.current?.click();
  const [pick, setPick] = useState(false);
  const [cooks, setCooks] = useState(false);
  const [moving, setMoving] = useState(false);
  const moveText = useMoveText();
  const whoseRef = useRef<HTMLDivElement>(null);
  /** For when the pressed button goes away: focus to the chosen fridge, or to «Mine», the first one. */
  const focusWhose = (which = '[aria-checked="true"]') => {
    const chip = whoseRef.current?.querySelector<HTMLElement>(which);
    if (chip) restore(chip, true);
  };
  const mainRef = useRef<HTMLElement>(null);
  /** The same where there may be no choice of a fridge: to the open tab. */
  const focusTop = () => {
    const tab = mainRef.current?.querySelector<HTMLElement>(
      '[role="radio"][aria-checked="true"]',
    );
    if (tab) restore(tab, true);
  };
  /** Who the sheet is about, as it was opened. */
  const [asked, setAsked] = useState<Pick<Person, 'id' | 'name'>[]>();
  const [declining, setDeclining] = useState(false);
  const answerChecks = async (who: { id: number }[], allow: boolean) => {
    const allowed = await checks!.onAnswer(
      who.map((p) => p.id),
      allow,
    );
    flushSync(() => setAsked(undefined)); // else the toast lands in the closing sheet
    // The message goes away with the pressed button.
    focusTop();
    if (allow && allowed) toast({ text: t('people.checks_allowed') });
  };
  /** The title of the fridge list; none: the list is not on the screen. */
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** The change of the list after which focus is lost with the pressed control. */
  const awaited = useRef<
    | { kind: 'gone'; id: number }
    // `title`: where focus waits. Another title may be the first one by then.
    | { kind: 'back'; id: number; title: HTMLElement }
    | { kind: 'loaded' }
    | null
  >(null);
  const trackItem =
    (id: number): TrackItem =>
    (back) => {
      const title = titleRef.current;
      if (back && !title) {
        focusTop();
        return () => {};
      }
      const mine =
        back && title
          ? { kind: 'back' as const, id, title }
          : { kind: 'gone' as const, id };
      awaited.current = mine;
      // «Undo» goes away at once with its message.
      if (back && title) restore(title, true);
      return () => {
        if (awaited.current === mine) awaited.current = null;
      };
    };
  const [tab, setTab] = useState(savedTab);
  const [picker, setPicker] = useState(false);
  const [edit, setEdit] = useState<{
    item?: FridgeItem;
    draft?: FridgeDraft;
  } | null>(null);
  const onFridge = tab === 'fridge' && fridge;
  /** The fridge an add or an edit was started in: closed meanwhile, it must not go into another one. */
  const [started, setStarted] = useState(fridge);
  const target = started?.person === fridge?.person ? fridge : started;
  const start = () => setStarted(fridge);
  const editable = !!fridge?.online && !!fridge.items;
  const addedBy = (item?: FridgeItem) =>
    typeof item?.addedBy === 'number'
      ? fridge?.names?.get(item.addedBy)
      : undefined;
  const changeTab = (next: Tab) => {
    setTab(next);
    remember({ kitchenTab: next });
  };
  const [filter, setFilter] = useState(savedFilter);
  const filterId = useId();
  const whoseId = useId();
  const items = fridge?.items;
  // Another list is on the screen: nothing to wait for. Before the effect that moves focus.
  useLayoutEffect(() => {
    awaited.current = null;
  }, [tab, fridge?.person]);
  useLayoutEffect(() => {
    const next = awaited.current;
    const title = titleRef.current;
    if (!next || !title) return;
    if (
      next.kind !== 'loaded' &&
      !!items?.some((i) => i.id === next.id) !== (next.kind === 'back')
    )
      return;
    awaited.current = null;
    const active = document.activeElement;
    const back = next.kind === 'back';
    // The user has moved focus meanwhile: it stays there.
    if (active !== document.body && !(back && active === next.title)) return;
    // Under «N more items» there is no row: the title.
    const row =
      back &&
      mainRef.current?.querySelector<HTMLElement>(`[data-item="${next.id}"]`);
    restore(row || title, true);
  }, [items]);
  const home = useMemo(
    () => items?.filter((i) => !i.deletedAt && i.qty > 0) ?? [],
    [items],
  );
  /** The own ones in their order, then the others'. */
  const every = useMemo(
    (): (Recipe | OtherRecipe)[] | undefined =>
      recipes && [...recipes, ...others],
    [recipes, others],
  );
  // «Can cook» only with something at home (ADR-0055 §4); ready dishes canCook skips.
  // Memoized: the recipe filter re-renders on every keystroke.
  const found = useMemo(
    () => (every?.length && home.length ? canCook(every, home) : undefined),
    [every, home],
  );
  const canCount = found ? found.all.length + found.almost.length : 0;
  // K = 0 would be a dead end: no chips, and a saved «can» shows everything.
  const cook = canCount ? found : undefined;
  /** Whose fridge «Can cook» is checked against, when not the user's own (OCT-1398). */
  const whose = fridge?.others?.find((o) => o.id === fridge.person)?.name;
  const authors = [...new Map(others.map((r) => [r.personId, r.author]))];
  const ofPerson = (id: number) => others.filter((r) => r.personId === id);
  const filters: {
    value: Filter;
    label: string;
    person?: boolean;
    count?: string;
  }[] = [
    {
      value: 'all',
      label: t('kitchen.filter.all', { n: every?.length ?? 0 }),
    },
    ...(cook
      ? [
          {
            value: 'can' as const,
            label: t('kitchen.filter.can', { n: canCount }),
          },
        ]
      : []),
    ...(others.length
      ? [
          {
            value: 'mine' as const,
            label: t('kitchen.filter.mine', { n: recipes?.length ?? 0 }),
          },
        ]
      : []),
    ...authors.map(([id, name]) => ({
      value: `person:${id}` as const,
      label: name,
      person: true,
      count: num(ofPerson(id).length),
    })),
  ];
  // A person whose recipes are gone leaves no empty list behind.
  const shown = filters.some((f) => f.value === filter) ? filter : 'all';
  const rows =
    shown === 'mine'
      ? recipes
      : shown.startsWith('person:')
        ? ofPerson(Number(shown.slice('person:'.length)))
        : every;
  const addItem = () => {
    start();
    setPicker(true);
  };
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
        action={
          onFridge
            ? {
                icon: Plus,
                label: t('fridge.add'),
                onClick: addItem,
                disabled: !editable,
                mobileOnly: true,
              }
            : {
                icon: Plus,
                label: t('recipes.add'),
                onClick: () => setAdd(true),
              }
        }
        aside={
          // Desktop: a labelled button right of the title (OCT-791 §6).
          onFridge && (
            <span className="kitchen__desk">
              {ideas?.card && !!fridge.items?.length && (
                <Button
                  small
                  variant="tonal"
                  disabled={ideas.card.offline}
                  aria-describedby={
                    ideas.card.offline ? IDEAS_WHY_ID : undefined
                  }
                  onClick={ideas.card.onOpen}
                >
                  <Sparkles aria-hidden="true" />
                  {t('fridge.invent')}
                </Button>
              )}
              <Button small disabled={!editable} onClick={addItem}>
                <Plus aria-hidden="true" />
                {t('fridge.add')}
              </Button>
            </span>
          )
        }
      />
      <main className="screen__body kitchen" ref={mainRef}>
        {fridge && (
          // Always shown: the first item is added through it (OCT-791 §1).
          <Segment
            label={t('kitchen.tab.label')}
            options={[
              { value: 'recipes', label: t('kitchen.tab.recipes') },
              { value: 'fridge', label: t('kitchen.tab.fridge') },
            ]}
            value={tab}
            onChange={changeTab}
          />
        )}
        {onFridge && !!fridge.others?.length && (
          <div ref={whoseRef}>
            <span id={whoseId} hidden>
              {t('fridge.whose')}
            </span>
            <ChoiceChips
              labelledBy={whoseId}
              options={[
                { value: 'mine', label: t('fridge.mine') },
                ...fridge.others.map((o) => ({
                  value: String(o.id),
                  label: o.name,
                  person: true,
                })),
              ]}
              value={String(fridge.person ?? 'mine')}
              onChange={(v) =>
                fridge.onChoose?.(v === 'mine' ? 'mine' : Number(v))
              }
            />
          </div>
        )}
        {onFridge && fridge.person === undefined && fridge.ended && (
          <Banner
            title={t('fridge.ended.title')}
            actions={
              <Button
                small
                variant="plain"
                onClick={() => {
                  focusTop();
                  fridge.onEndedSeen?.();
                }}
              >
                {t('common.got_it')}
              </Button>
            }
          >
            {fridge.ended.dishes
              ? t('fridge.ended.copied_dishes', {
                  what: moveText(fridge.ended),
                })
              : fridge.ended.items
                ? t('fridge.ended.copied', { what: moveText(fridge.ended) })
                : t('fridge.ended.none')}
          </Banner>
        )}
        {onFridge && fridge.person === undefined && fridge.mutual && (
          <Banner
            icon={<Users aria-hidden="true" />}
            actions={
              <Button
                small
                variant="plain"
                onClick={() => {
                  focusWhose();
                  fridge.onMutualSeen?.();
                }}
              >
                {t('common.got_it')}
              </Button>
            }
          >
            {t('fridge.mutual')}
          </Banner>
        )}
        {onFridge &&
          fridge.person === undefined &&
          !!fridge.together?.length && (
            <List>
              <ListRow
                icon={<Users />}
                href={PEOPLE_PATH}
                description={fridge.together.map((p) => p.name).join(', ')}
                descriptionNowrap
              >
                {t('fridge.together')}
              </ListRow>
            </List>
          )}
        {onFridge && fridgeReady}
        {onFridge ? (
          !fridge.items ? (
            fridge.person !== undefined && (
              <FridgeWait
                online={fridge.online}
                failed={fridge.failed}
                onRetry={() => {
                  awaited.current = { kind: 'loaded' };
                  fridge.onRetry?.();
                }}
              />
            )
          ) : (
            <FridgeList
              key={fridge.person ?? 'mine'}
              items={fridge.items}
              theirs={fridge.person !== undefined}
              addedBy={addedBy}
              online={fridge.online}
              onAdd={addItem}
              onPhoto={
                ai
                  ? () => {
                      start();
                      pickPhoto();
                    }
                  : undefined
              }
              onOpen={(item) => {
                start();
                setEdit({ item });
              }}
              titleRef={titleRef}
              onDelete={(item) =>
                void fridge.onDelete(item, trackItem(item.id))
              }
              move={
                fridge.move && (fridge.move.items || fridge.move.dishes)
                  ? {
                      what: moveText(fridge.move),
                      onOpen: () => {
                        start();
                        setMoving(true);
                        fridge.move?.onOpen();
                      },
                    }
                  : undefined
              }
              onHistory={
                fridge.cooks &&
                (() => {
                  start();
                  setCooks(true);
                })
              }
              ideas={ideas?.card}
              syncedAt={fridge.syncedAt}
            />
          )
        ) : (
          <>
            {!!checks?.people?.length && (
              <Banner
                title={t('recipes.checks.title')}
                actions={
                  <>
                    <Button
                      small
                      variant="plain"
                      disabled={declining}
                      onClick={() => setAsked(checks.people)}
                    >
                      {t('recipes.checks.more')}
                    </Button>
                    <Button
                      small
                      variant="plain"
                      loading={declining}
                      onClick={() => {
                        setDeclining(true);
                        answerChecks(checks.people!, false)
                          .catch((err: unknown) =>
                            toast({ text: t(`errors.${codeOf(err)}`) }),
                          )
                          .finally(() => setDeclining(false));
                      }}
                    >
                      {t('people.not_now')}
                    </Button>
                  </>
                }
              >
                {t('recipes.checks.body')}
              </Banner>
            )}
            {ready}
            {filters.length > 1 && (
              <>
                <span id={filterId} hidden>
                  {t('kitchen.filter.label')}
                </span>
                <ChoiceChips
                  labelledBy={filterId}
                  options={filters}
                  value={shown}
                  onChange={(next) => {
                    setFilter(next);
                    remember({ kitchenFilter: next });
                  }}
                />
              </>
            )}
            {recipes &&
              !recipes.length &&
              (shown === 'mine' || !others.length) && (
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
                        <Button
                          variant="tonal"
                          onClick={() => navigate(PASTE_PATH)}
                        >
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
            {cook && shown === 'can' ? (
              <>
                {!!cook.all.length && (
                  <List
                    title={
                      <span className="kitchen__cook-title">
                        <CircleCheck
                          className="kitchen__ok"
                          aria-hidden="true"
                        />
                        {[t('kitchen.all_home'), whose]
                          .filter(Boolean)
                          .join(SEP)}
                      </span>
                    }
                    footer={!cook.almost.length && t('kitchen.cook_note')}
                  >
                    {cook.all.map((r) => (
                      <RecipeRow key={hrefOf(r)} recipe={r} href={hrefOf(r)} />
                    ))}
                  </List>
                )}
                {!!cook.almost.length && (
                  <List
                    title={
                      <span className="kitchen__cook-title">
                        <TriangleAlert
                          className="kitchen__warn"
                          aria-hidden="true"
                        />
                        {[t('kitchen.almost'), whose].filter(Boolean).join(SEP)}
                      </span>
                    }
                    footer={t('kitchen.cook_note')}
                  >
                    {cook.almost.map(({ recipe: r, missing }) => (
                      <RecipeRow
                        key={hrefOf(r)}
                        recipe={r}
                        href={hrefOf(r)}
                        note={t('kitchen.missing', {
                          list: missing.map((i) => i.name).join(', '),
                        })}
                      />
                    ))}
                  </List>
                )}
              </>
            ) : (
              !!rows?.length && (
                <List
                  // Under «Cooked» the recipes need their own heading (OCT-629 §2).
                  title={hasReady ? t('recipes.title') : undefined}
                  footer={
                    !!recipes?.length &&
                    (shown === 'all' || shown === 'mine') &&
                    t('recipes.sort_note')
                  }
                >
                  {rows.map((r) => (
                    <RecipeRow key={hrefOf(r)} recipe={r} href={hrefOf(r)} />
                  ))}
                </List>
              )
            )}
          </>
        )}
      </main>
      {asked && (
        <AllowChecksSheet
          names={asked.map((p) => p.name)}
          onAnswer={(allow) => answerChecks(asked, allow)}
          onClose={() => setAsked(undefined)}
        />
      )}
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
      {picker && fridge && (
        <IngredientPickerSheet
          search={fridge.search}
          photo={
            fridge.photo && {
              kind: fridge.photo,
              online: fridge.online,
              onPick: pickPhoto,
            }
          }
          onPick={(d) => {
            setPicker(false);
            setEdit({ draft: fromHistory(d) });
          }}
          units={fridge.units}
          foods={fridge.foods}
          off={fridge.off}
          lookup={fridge.lookup}
          barcodePhoto={fridge.barcodePhoto}
          onFood={(f) => {
            setPicker(false);
            setEdit({ draft: fromFood(f) });
          }}
          onProduct={(p, scanned) => {
            setPicker(false);
            setEdit({ draft: fromProduct(p, scanned) });
          }}
          onManual={(name) => {
            setPicker(false);
            setEdit({ draft: { name, source: 'manual' } });
          }}
          onClose={() => setPicker(false)}
        />
      )}
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setPicker(false);
          setPhoto((p) => ({ file, n: (p?.n ?? 0) + 1 }));
        }}
      />
      {photo && fridge && target && (
        <IngredientPhotoSheet
          key={photo.n}
          file={photo.file}
          units={fridge.units}
          kind={fridge.photo === 'barcode' ? 'barcode' : 'ai'}
          lookup={fridge.lookup}
          onProduct={(p) => {
            setPhoto(null);
            setEdit({ draft: fromProduct(p, true) });
          }}
          // One product: its form with the amount in the field (the package's weight or the AI's estimate).
          onSingle={(item) => {
            setPhoto(null);
            setEdit({
              draft: item.product
                ? { ...fromProduct(item.product, true), qty: item.grams }
                : {
                    name: item.name,
                    source: 'ai',
                    unit: item.unit ?? 'g',
                    per100: item.per100,
                    qty: item.grams,
                  },
            });
          }}
          fridge={{
            items: target.items ?? [],
            onAdd: (rows) => {
              setPhoto(null);
              const { creates, adds } = photoToFridge(rows, target.items ?? []);
              const count = rows.filter((r) => !r.skip).length;
              // Saved rows land in the list as they go; a failure leaves them (ADR-0055 §4).
              target.onAddMany(creates, adds).then(
                () => toast({ text: t('fridge.photo.added', { count }) }),
                (err) =>
                  toast({
                    text: isLimitError(err)
                      ? t('fridge.item.limit', { max: FRIDGE_ITEMS_LIMIT })
                      : target.person !== undefined && isGone(err)
                        ? t('fridge.gone')
                        : t('fridge.photo.error'),
                  }),
              );
            },
          }}
          onRetake={pickPhoto}
          onManual={() => {
            setPhoto(null);
            setEdit({ draft: { name: '', source: 'manual' } });
          }}
          onClose={() => setPhoto(null)}
        />
      )}
      {target?.cooks && target.onUndoCook && (
        <CookHistory
          open={cooks}
          onClose={() => setCooks(false)}
          whose={target.others?.find((o) => o.id === target.person)?.name}
          names={fridge?.names}
          load={target.cooks}
          onUndo={target.onUndoCook}
        />
      )}
      {moving && fridge && target?.move && (
        <MoveSheet
          name={target.others?.find((o) => o.id === target.person)?.name ?? ''}
          losing={(fridge.together ?? [])
            .filter((p) => p.id !== target.person)
            .map((p) => p.name)}
          counts={target.move}
          free={Math.max(0, FRIDGE_ITEMS_LIMIT - (target.items?.length ?? 0))}
          online={fridge.online}
          onMove={() => target.move!.run(() => setMoving(false), focusWhose)}
          onMine={() => {
            flushSync(() => setMoving(false));
            focusWhose('button');
            fridge.onChoose?.('mine');
          }}
          onClose={() => {
            flushSync(() => setMoving(false));
            // The row that opened it is gone when all was moved or the fridge was closed.
            if (document.activeElement === document.body) focusWhose();
          }}
        />
      )}
      {edit && fridge && target && (
        <FridgeItemSheet
          item={edit.item}
          draft={edit.draft}
          online={fridge.online}
          syncedAt={fridge.syncedAt}
          theirs={target.person !== undefined}
          addedBy={addedBy(edit.item)}
          onSave={async (...a) => {
            await target.onSave(...a);
            setEdit(null);
          }}
          onDelete={
            edit.item &&
            (() => {
              setEdit(null);
              void target.onDelete(edit.item!, trackItem(edit.item!.id));
            })
          }
          onClose={() => setEdit(null)}
        />
      )}
      <MealPickerSheet
        open={pick}
        meals={meals}
        onClose={() => setPick(false)}
        onPick={(m) => navigate(NEW_RECIPE_PATH, { state: recipeFromMeal(m) })}
      />
      {ideas?.sheet?.(() => {
        changeTab('recipes');
        setFilter('can');
        remember({ kitchenFilter: 'can' });
      })}
    </div>
  );
}
