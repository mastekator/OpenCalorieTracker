import {
  useCallback,
  useEffect,
  useMemo,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { BarcodePhoto } from '../../ui/BarcodeField/BarcodeField';
import {
  CircleCheck,
  History,
  Pencil,
  Plus,
  Sparkle,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useLocation } from 'wouter';
import {
  FRIDGE_ITEMS_LIMIT,
  canCook,
  addDays,
  sumDay,
  type FridgeItem,
  type FridgeItemInput,
  type Meal,
  photoToFridge,
  type Cook,
  type Recipe,
  type Units,
} from '@oct/shared';
import {
  addFridgeItems,
  deleteFridgeItem,
  findHistoryDishes,
  listCooks,
  saveFridgeItem,
  saveReadyDish,
  undoCook,
  useAiStatus,
  useDb,
  useDrinkEntries,
  useFridge,
  useNorm,
  usePeriod,
  useReadyDishes,
  useRecipes,
  useSettings,
  type HistoryDish,
} from '../../data/DataContext';
import { deleteMeal } from '../../data/outbox';
import { lookupProduct, type BarcodeResult } from '../../data/products';
import { searchFoods, searchOff } from '../../api/foods';
import type {
  SearchFoods,
  SearchOff,
} from '../../ui/ManualDishSheet/FoodSearch';
import { useT } from '../../i18n';
import { isLimitError } from '../supplements/LimitBanner';
import { Button } from '../../ui/Button/Button';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { IngredientPickerSheet } from '../../ui/IngredientPickerSheet/IngredientPickerSheet';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { List, ListRow } from '../../ui/List/List';
import { MealPickerSheet } from '../../ui/MealPickerSheet/MealPickerSheet';
import { NavBar } from '../../ui/NavBar/NavBar';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { RecipeRow } from '../../ui/RecipeRow/RecipeRow';
import { Segment } from '../../ui/Segment/Segment';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import { ReadyBlock } from '../diary/ReadyBlock';
import { useToday } from '../diary/useToday';
import { useIdeas } from '../ideas/useIdeas';
import {
  FridgeItemSheet,
  type SaveFridgeItem,
  fromFood,
  fromHistory,
  fromProduct,
  type FridgeDraft,
} from './FridgeItemSheet';
import { CookHistory } from './CookHistory';
import { FridgeList, IDEAS_WHY_ID } from './FridgeList';
import {
  IngredientPhotoSheet,
  useBarcodePhoto,
  useIngredientPhoto,
} from './IngredientPhotoSheet';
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
  const settings = useSettings();
  const units = settings?.units;
  const fridgeItems = useFridge();
  const [syncedAt, setSyncedAt] = useState<number>();
  // Read when the connection drops: the offline banner says how fresh the copy is (OCT-872).
  useEffect(() => {
    if (!online)
      void (db.get('kv', 'pulledAt') as Promise<number | undefined>).then(
        setSyncedAt,
      );
  }, [db, online]);
  const toast = useToast();
  const { t } = useT();
  // «Fit today's budget» in the ideas sheet: today's totals from the local copy, no request.
  const drinks = useDrinkEntries(today, today);
  const meals = period?.filter((m) => m.localDate === today);
  const ideas = useIdeas(
    useNorm(today),
    meals && drinks && sumDay([...meals, ...drinks]),
    'kitchen',
  );
  const search = useCallback((q: string) => findHistoryDishes(db, q), [db]);
  const photo = useIngredientPhoto();
  const barcodePhoto = useBarcodePhoto(photo);
  return (
    <KitchenView
      recipes={recipes}
      fridge={{
        items: fridgeItems,
        online,
        syncedAt,
        units: units ?? 'metric',
        search,
        foods: searchFoods,
        off: settings?.offEnabled ? searchOff : undefined,
        lookup: (code) => lookupProduct(db, code),
        photo,
        barcodePhoto,
        onSave: (...a) => saveFridgeItem(db, ...a),
        onAddMany: (creates, adds) => addFridgeItems(db, creates, adds),
        onDelete: (id) =>
          deleteFridgeItem(db, id).catch(() =>
            toast({ text: t('fridge.delete_error') }),
          ),
        cooks: () => listCooks(),
        onUndoCook: (id) => undoCook(db, id),
      }}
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
      ideas={ideas}
      // «From a meal»: the last 20 meals with dishes, newest first (OCT-160 1.5).
      meals={period
        ?.filter((m) => m.items.length)
        .reverse()
        .slice(0, 20)}
    />
  );
}

/** The fridge from the local copy; changes are online only (ADR-0055 §4). */
export type FridgeData = {
  items: FridgeItem[] | undefined;
  online: boolean;
  /** Last successful sync (kv `pulledAt`), shown in the offline banner. */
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
  onDelete: (id: number) => Promise<unknown>;
  /** «Cooking, last 7 days» (OCT-791 M); none: no row. */
  cooks?: () => Promise<Cook[]>;
  onUndoCook?: (id: number) => Promise<Cook>;
};

type Tab = 'recipes' | 'fridge';
type Filter = 'all' | 'can';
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

/**
 * The recipe list (OCT-160 1.2, 1.4), recently logged first, and the fridge (OCT-791 A–D).
 * «+» on «Recipes» offers «Enter manually», «From a meal» and, with AI set up, «Recipe from
 * text»; on «Fridge» it opens the item picker, then the «Item» sheet.
 */
export function KitchenView({
  recipes,
  ai = false,
  meals = [],
  ready,
  fridge,
  ideas,
}: {
  recipes: Recipe[] | undefined;
  /** None: no «Recipes / Fridge» segment. */
  fridge?: FridgeData;
  /** «Cooked» above the recipes (OCT-629 §2). */
  ready?: ReactNode;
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
  const { t } = useT();
  const toast = useToast();
  const [, navigate] = useLocation();
  const [add, setAdd] = useState(false);
  const [photo, setPhoto] = useState<{ file: File; n: number } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const pickPhoto = () => photoInput.current?.click();
  const [pick, setPick] = useState(false);
  const [cooks, setCooks] = useState(false);
  const [tab, setTab] = useState(savedTab);
  const [picker, setPicker] = useState(false);
  const [edit, setEdit] = useState<{
    item?: FridgeItem;
    draft?: FridgeDraft;
  } | null>(null);
  const onFridge = tab === 'fridge' && fridge;
  const changeTab = (next: Tab) => {
    setTab(next);
    remember({ kitchenTab: next });
  };
  const [filter, setFilter] = useState(savedFilter);
  const filterId = useId();
  const items = fridge?.items;
  const home = useMemo(
    () => items?.filter((i) => !i.deletedAt && i.qty > 0) ?? [],
    [items],
  );
  // «Can cook» only with something at home (ADR-0055 §4); ready dishes canCook skips.
  // Memoized: the recipe filter re-renders on every keystroke.
  const found = useMemo(
    () => (recipes?.length && home.length ? canCook(recipes, home) : undefined),
    [recipes, home],
  );
  const canCount = found ? found.all.length + found.almost.length : 0;
  // K = 0 would be a dead end: no chips, and a saved «can» shows everything.
  const cook = canCount ? found : undefined;
  const addItem = () => setPicker(true);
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
                disabled: !fridge.online,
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
              <Button small disabled={!fridge.online} onClick={addItem}>
                <Plus aria-hidden="true" />
                {t('fridge.add')}
              </Button>
            </span>
          )
        }
      />
      <main className="screen__body kitchen">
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
        {onFridge ? (
          fridge.items && (
            <FridgeList
              items={fridge.items}
              online={fridge.online}
              onAdd={addItem}
              onPhoto={ai ? pickPhoto : undefined}
              onOpen={(item) => setEdit({ item })}
              onDelete={(item) => void fridge.onDelete(item.id)}
              onHistory={fridge.cooks && (() => setCooks(true))}
              ideas={ideas?.card}
              syncedAt={fridge.syncedAt}
            />
          )
        ) : (
          <>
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
            {cook && (
              <>
                <span id={filterId} hidden>
                  {t('kitchen.filter.label')}
                </span>
                <ChoiceChips
                  labelledBy={filterId}
                  options={[
                    {
                      value: 'all' as Filter,
                      label: t('kitchen.filter.all', { n: recipes!.length }),
                    },
                    {
                      value: 'can' as Filter,
                      label: t('kitchen.filter.can', { n: canCount }),
                    },
                  ]}
                  value={filter}
                  onChange={(next) => {
                    setFilter(next);
                    remember({ kitchenFilter: next });
                  }}
                />
              </>
            )}
            {cook && filter === 'can' ? (
              <>
                {!!cook.all.length && (
                  <List
                    title={
                      <span className="kitchen__cook-title">
                        <CircleCheck
                          className="kitchen__ok"
                          aria-hidden="true"
                        />
                        {t('kitchen.all_home')}
                      </span>
                    }
                    footer={!cook.almost.length && t('kitchen.cook_note')}
                  >
                    {cook.all.map((r) => (
                      <RecipeRow
                        key={r.id}
                        recipe={r}
                        href={`/kitchen/${r.id}`}
                      />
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
                        {t('kitchen.almost')}
                      </span>
                    }
                    footer={t('kitchen.cook_note')}
                  >
                    {cook.almost.map(({ recipe: r, missing }) => (
                      <RecipeRow
                        key={r.id}
                        recipe={r}
                        href={`/kitchen/${r.id}`}
                        note={t('kitchen.missing', {
                          list: missing.map((i) => i.name).join(', '),
                        })}
                      />
                    ))}
                  </List>
                )}
              </>
            ) : (
              !!recipes?.length && (
                <List
                  // Under «Cooked» the recipes need their own heading (OCT-629 §2).
                  title={ready ? t('recipes.title') : undefined}
                  footer={t('recipes.sort_note')}
                >
                  {recipes.map((r) => (
                    <RecipeRow
                      key={r.id}
                      recipe={r}
                      href={`/kitchen/${r.id}`}
                    />
                  ))}
                </List>
              )
            )}
          </>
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
      {photo && fridge && (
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
            items: fridge.items ?? [],
            onAdd: (rows) => {
              setPhoto(null);
              const { creates, adds } = photoToFridge(rows, fridge.items ?? []);
              const count = rows.filter((r) => !r.skip).length;
              // Saved rows land in the list as they go; a failure leaves them (ADR-0055 §4).
              fridge.onAddMany(creates, adds).then(
                () => toast({ text: t('fridge.photo.added', { count }) }),
                (err) =>
                  toast({
                    text: isLimitError(err)
                      ? t('fridge.item.limit', { max: FRIDGE_ITEMS_LIMIT })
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
      {fridge?.cooks && fridge.onUndoCook && (
        <CookHistory
          open={cooks}
          onClose={() => setCooks(false)}
          load={fridge.cooks}
          onUndo={fridge.onUndoCook}
        />
      )}
      {edit && fridge && (
        <FridgeItemSheet
          item={edit.item}
          draft={edit.draft}
          online={fridge.online}
          syncedAt={fridge.syncedAt}
          onSave={async (...a) => {
            await fridge.onSave(...a);
            setEdit(null);
          }}
          onDelete={
            edit.item &&
            (() => {
              setEdit(null);
              void fridge.onDelete(edit.item!.id);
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
