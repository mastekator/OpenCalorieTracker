import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type MouseEvent,
} from 'react';
import type { BarcodePhoto } from '../../ui/BarcodeField/BarcodeField';
import { flushSync } from 'react-dom';
import { Redirect, useLocation, useSearch } from 'wouter';
import {
  Ban,
  Barcode,
  Bookmark,
  Calendar,
  Camera,
  ChartPie,
  ChefHat,
  Copy,
  Clock,
  Droplet,
  Ellipsis,
  ImageOff,
  Plus,
  RefreshCw,
  Repeat,
  Sparkle,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import { z } from 'zod';
import {
  amountGrams,
  drinkFromRecognized,
  findOwnDrink,
  defaultAmount,
  entryDay,
  matchIllustration,
  mealTypeAt,
  scaleItem,
  groupDishes,
  normalizeParts,
  resolveParts,
  splitItems,
  sumDay,
  nameKey,
  per100,
  recipePortion,
  round1,
  pickReady,
  readyLeftG,
  relatedSplits,
  type Drink,
  type DrinkInput,
  type Meal,
  type MealInput,
  type MealItemInput,
  type DishItemInput,
  type QuickItemInput,
  type Recipe,
  type MealPatch,
  type DayChoice,
  type IllustrationId,
  type MealType,
  type AiQuestion,
  type WholeQuestion,
  type PreviousWhole,
  MEAL_ITEMS_MAX,
  type RecognitionStatus,
  type Units,
  type Product,
  type Amount,
  type PhotoBarcodesResponse,
  type AiSource,
  type Person,
  type Split,
  type SplitInput,
  type AnsweredBy,
  barcodeLookupSchema,
  uuid,
} from '@oct/shared';
import type { ReadyDishPatch } from '@oct/shared';
import { ReadyBlock } from '../diary/ReadyBlock';
import { useChosenFridge } from '../kitchen/useChosenFridge';
import { api, ApiError, type ClientErrorCode } from '../../api/client';
import { AI_SETTINGS_PATH } from '../settings/AiScreen';
import { createSplit } from '../../api/splits';
import { searchFoods, searchOff } from '../../api/foods';
import {
  findHistoryDishes,
  useAiStatus,
  useDb,
  useIllustrationChoices,
  useMeal,
  useMealError,
  useMealSharing,
  useProducts,
  saveReadyDish,
  useOtherRecipes,
  useReadyDishes,
  useRecipes,
  useSettings,
  type HistoryDish,
  type OtherRecipe,
  type ReadyLeft,
} from '../../data/DataContext';
import {
  keepProduct,
  lookupProduct,
  type BarcodeResult,
} from '../../data/products';
import type { Choices } from '../../data/db';
import {
  createDrinkEntries,
  createMeal,
  deleteDrinkEntry,
  flush,
  patchMeal,
  patchSettings,
  putIllustrationChoice,
} from '../../data/outbox';
import { withSplit } from '../../data/splits';
import { useT } from '../../i18n';
import { useWeight, weightIn } from '../../ui/weightUnits';
import { DishGroupSheet } from '../../ui/DishGroupSheet/DishGroupSheet';
import { useBarVariant } from '../../app/connection';
import { useSession } from '../../app/SessionContext';
import { useDirty } from '../../app/dirty';
import { opensBack } from '../../app/sourcesReturn';
import { requestDialogClose } from '../../ui/useModalDialog';
import { AiQuestion as Question } from '../../ui/AiQuestion/AiQuestion';
import { Badge } from '../../ui/Badge/Badge';
import { BarcodeConsentSheet } from '../../ui/BarcodeConsentSheet/BarcodeConsentSheet';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import type { Pack } from '../../ui/AmountPicker/AmountPicker';
import { DishGroupHint } from '../../ui/DishGroupHint/DishGroupHint';
import { DishGroupRow } from '../../ui/DishGroupRow/DishGroupRow';
import { DishRow } from '../../ui/DishRow/DishRow';
import { MayContainDisclaimer } from '../../ui/MayContainLine/MayContainLine';
import { DishSheet, type Replaced } from '../../ui/DishSheet/DishSheet';
import { mergePack, packAt, type Pack100 } from '../micros/pack';
import { usePackRead } from '../micros/usePackRead';
import { HistoryHint } from '../../ui/HistoryHint/HistoryHint';
import { List, ListRow } from '../../ui/List/List';
import { IllustrationPicker } from '../../ui/IllustrationPicker/IllustrationPicker';
import {
  ManualDishSheet,
  type ManualDish,
} from '../../ui/ManualDishSheet/ManualDishSheet';
import type {
  SearchFoods,
  SearchOff,
} from '../../ui/ManualDishSheet/FoodSearch';
import { NoKcalHint } from '../../ui/NoKcalHint/NoKcalHint';
import { OffSuggestCard } from '../../ui/OffSuggestCard/OffSuggestCard';
import { MealTypeSegment } from '../../ui/MealTypeSegment/MealTypeSegment';
import { NavBar } from '../../ui/NavBar/NavBar';
import { justClosed } from '../../ui/useModalDialog';
import { OfflineBar, useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { QuickKcalSheet } from '../../ui/QuickKcalSheet/QuickKcalSheet';
import { ReadySwitch, useCookedWhen } from '../../ui/ReadySwitch/ReadySwitch';
import { RecipeHint } from '../../ui/RecipeHint/RecipeHint';
import { RefineBar } from '../../ui/RefineBar/RefineBar';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Segment } from '../../ui/Segment/Segment';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDismissToast, useToast } from '../../ui/Toast/Toast';
import { bottomBar } from '../../ui/Toast/bottomBar';
import { PhotoViewer, ViewerMark } from '../../ui/PhotoViewer/PhotoViewer';
import { unitOf } from '../../ui/weightUnits';
import { diaryDay, localToday } from '../diary/day';
import { NEW_RECIPE_PATH } from '../kitchen/KitchenScreen';
import { recipeFor } from '../kitchen/matchRecipes';
import type { RecipeEditorState } from '../kitchen/RecipeEditor';
import { recipeFromMeal } from '../kitchen/recipeFromMeal';
import {
  useBarcodePhoto,
  useIngredientPhoto,
} from '../kitchen/IngredientPhotoSheet';
import { PEOPLE_PATH, type PeopleState } from '../people/joinCode';
import type { TodayState } from '../diary/TodayScreen';
import { UNDO_MS, useUndoDelete } from '../diary/undoDelete';
import { MEAL_NEW_PATH, useCapture } from './CaptureContext';
import { CopyMeal } from './CopyMeal';
import { copyToastKey } from './useCopy';
import { SplitFrom } from '../../ui/SplitList/SplitFrom';
import { SplitList } from '../../ui/SplitList/SplitList';
import { SplitSheet, type SendBlock } from '../../ui/SplitSheet/SplitSheet';
import { splitActions, useSendBlock } from './splitActions';
import { HideDialog } from './HideDialog';
import { SplitAgainDialog } from './SplitAgainDialog';
import { useShare, type Sharing } from './useShare';
import { RecognitionScreen, type MealEditState } from './RecognitionScreen';
import { ImageDecodeError, prepareImage } from './prepareImage';
import { showOffSuggest } from './offSuggest';
import {
  answer,
  answerWhole,
  applyAgain,
  applyRefine,
  dishFields,
  dishWeight,
  drinkOf,
  forAi,
  itemOf,
  previousRows,
  previousSchema,
  previousWholeResponse,
  remembers,
  requestDishes,
  shownOptions,
  shownQuestion,
  relink,
  toRequest,
  quickRow,
  toRow,
  takeReady,
  leaveReady,
  portionOf,
  type KnownRecipe,
  toRows,
  aiPackAmount,
  aiPackProduct,
  unlink,
  weighDish,
  withFixed,
  type Applied,
  type DishWeight,
  type OwnDrink,
  type PhotoDrink,
  type Recognized,
  type Previous,
  type Row,
  type RowEdible,
  type ShownQuestion,
} from './refine';
import { usePackages } from './usePackages';
import { useRefine, type RefineInput } from './useRefine';
import './MealEditScreen.css';
import { thumbUrl, usePhotoSrc } from '../../data/thumbs';
import { CustomDrinkSheet } from '../water/CustomDrinkSheet';
import { SaveDrinkButton } from '../water/SaveDrinkButton';
import { useOwnDrinks } from '../water/useOwnDrinks';

/** Why the manual sheet opened (MealEditState); set: no AI dishes came. */
type ManualReason = Extract<MealEditState, { manual: unknown }>['manual'];

/** `history.state` of MEAL_EDIT_PATH: rows to start from, and where «Back» goes (OCT-783 K). */
export type MealDraftState = MealEditState & {
  draft?: Row[];
  mealType?: MealType;
  back?: string;
  /** «Log» on a meal idea: its name for the draft notice (OCT-783 K). */
  idea?: string;
};

/** Dishes to compare. Without `confidence`: any edit drops it, and putting the edit back does not return it (OCT-1578). */
const keyOfItems = (items: MealItemInput[]) =>
  JSON.stringify(items, (key, value: unknown) =>
    key === 'confidence' ? undefined : value,
  );
/** The saved dishes in the form the screen compares its own with. */
const keyOf = (meal: Meal) =>
  keyOfItems(normalizeParts(meal.items.map(savedRow).map(itemOf)));

/** The unsaved edits of a saved meal, kept across its recalculation (5.6). */
export type Draft = {
  rows: Row[];
  mealType: MealType;
  when: string;
  /** Ids of the rows whose history lookup had no answer yet. */
  waiting?: string[];
};
/**
 * `history.state` of /meal/:clientId and its /recalc: the draft before the recalculation,
 * and once the AI answered its dishes.
 */
export type RecalcState = {
  draft: Draft;
  dishes?: Recognized[];
  questions?: AiQuestion[];
  wholeQuestions?: WholeQuestion[];
};

const photoSchema = z.object({ photoId: z.string() });
/** Delay after a name typed by hand before looking it up (AC-11.6). */
export const LOOKUP_DELAY_MS = 300;

type Lookup = { id: string; name: string; kcalPer100?: number };
const lookupOf = (row: Row): Lookup => ({
  id: row.id,
  name: row.original.name,
  ...(row.original.grams > 0 && {
    kcalPer100: (row.original.kcal / row.original.grams) * 100,
  }),
});

/** Default time of a meal added to a past day (AC-2.12). */
const MEAL_TIME: Record<MealType, string> = {
  breakfast: '08:00',
  lunch: '13:00',
  dinner: '19:00',
  snack: '16:00',
};

/** East-positive offset of the device at `at`, as the API takes it. */
const offsetAt = (at: Date) => -at.getTimezoneOffset();

/** `YYYY-MM-DDTHH:mm` of `at` on the device clock, as `<input type="datetime-local">` takes it. */
const localInput = (at: Date) =>
  new Date(at.getTime() - at.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);

/** Only an AI dish is saved with its mark; on any other it would vanish after saving. */
const markOf = (row: Row) =>
  row.source === 'ai' ? row.original.mayContain : undefined;

/** «Same as last time» would change nothing: weight, unit and kcal as the hint rounds them (OCT-836). */
const sameAsPrevious = (row: Row, prev: Previous) => {
  const grams = row.grams ?? row.shown;
  return (
    Math.round(prev.grams) === Math.round(grams) &&
    // A drink keeps its ml when applied, so its unit is not compared.
    (row.drink === true || (prev.unit ?? 'g') === (row.original.unit ?? 'g')) &&
    Math.round(prev.kcal) === Math.round(scaleItem(row.original, grams).kcal)
  );
};

/** Hides the split's «Undo»: a later edit or a delete must not be undone with it. */
const splitToastKey = (clientId: string) => `split:${clientId}`;

/** A saved dish as the screen edits it: its stored values are the base for recalculation (AC-2.8). */
const savedRow = (item: Meal['items'][number]): Row =>
  item.source === 'quick'
    ? quickRow(item)
    : {
        ...toRow(
          {
            name: item.name,
            grams: item.grams ?? 0,
            ...unitOf(item.unit ?? 'g'),
            kcal: item.kcal,
            proteinG: item.proteinG,
            fatG: item.fatG,
            carbsG: item.carbsG,
            confidence: item.confidence ?? undefined,
            ...(item.aiGrams != null && { aiGrams: item.aiGrams }),
            ...(item.mayContain && { mayContain: item.mayContain }),
            ...(item.micros && { micros: item.micros }),
            ...(item.illustrationManual &&
              item.illustration !== 'quick' && {
                illustration: item.illustration,
              }),
            ...(item.barcode && { barcode: item.barcode }),
          },
          item.source,
        ),
        // A part of a split dish may be under 1 g (ADR-0073): valid until edited.
        grams: item.grams,
        ...(item.recipeId && { recipeId: item.recipeId }),
        ...(item.readyDishId && { readyDishId: item.readyDishId }),
        ...(item.givenG && { givenG: item.givenG }),
        ...(item.foodId && { foodId: item.foodId }),
        ...(item.partOf && {
          partOf: {
            id: item.partOf.id,
            name: item.partOf.name,
            ...(item.partOf.illustrationManual && {
              illustration: item.partOf.illustration,
            }),
          },
        }),
      };

type Props = {
  /** Recognized dishes; empty for manual entry. */
  dishes: Recognized[];
  /** The AI's questions about `dishes` (ADR-0020 §4). */
  questions?: AiQuestion[];
  /** «What is it?» about dishes with parts, by `partOf.id` (ADR-0084 §4). */
  wholeQuestions?: WholeQuestion[];
  /** Set: the manual sheet opens at once; other than 'user', a banner says why (5.3). */
  manual?: ManualReason;
  photoId?: string;
  /** A photo taken without AI, not uploaded yet: saved with the meal through the queue. */
  photoBlob?: Blob;
  units: Units;
  /**
   * Writes the meal; a rejection keeps the edits and offers «Try again» (E-4.3).
   * `photo`: added from the photo slot while its upload failed, queued with the meal.
   * It and `photoId` belong to the drinks when `items` is empty (ADR-0091 §4).
   */
  onSave: (
    input: MealInput,
    photo?: Blob,
    drinks?: (PhotoDrink | OwnDrink)[],
  ) => Promise<void>;
  /** «Save to my drinks» on a drink row (OCT-660), which is then linked to the new drink. */
  onSaveDrink?: (input: DrinkInput) => Promise<Drink>;
  /** The user's live own drinks: for «In my drinks», and their names are taken (ADR-0062 §3a). */
  ownDrinks?: readonly Drink[];
  /**
   * The water module is on: a drink row gets the «Drink ↔ Food» chip and is passed to `onSave`
   * in `drinks`, not in the meal; no food, no meal (ADR-0028 §6).
   */
  waterEnabled?: boolean;
  /** The micros module is on: the dish sheet shows its micros, manual entry its fiber field (ADR-0053 §8). */
  microsEnabled?: boolean;
  onClose: () => void;
  /** A past day (`YYYY-MM-DD`) from «Add an entry for this day» (AC-2.11); none: now. */
  date?: string;
  /** The clock: read on open and again on Save, the time eaten (E-1.4). */
  now?: () => Date;
  /** Editing a saved meal: its own dishes are not «last time» (OCT-53 grooming). */
  mealId?: number;
  /** Remembered illustration per dish nameKey (useIllustrationChoices). */
  choices?: Choices;
  /** A pick in the «Dish picture» sheet, remembered for the name; null: back to automatic (AC-4.4). */
  onChoice?: (name: string, illustration: IllustrationId | null) => void;
  /**
   * A saved meal (OCT-19 §3.1): its dishes, type and time; `onSave` is not used.
   * `onPatch` gets only what changed, null when nothing did; `onDelete` deletes it.
   */
  meal?: Meal;
  /** A draft from a meal idea: a notice with its name above the total (OCT-783 K). */
  idea?: string;
  /** Who recognized the new meal's photo (ADR-0052 §5): a fallback gets a note under the dishes. */
  answeredBy?: AnsweredBy;
  onPatch?: (patch: Omit<MealPatch, 'editedAt'> | null) => Promise<void>;
  /** A saved meal: «Split» saves my share and stays here; resolves with the meal as stored (ADR-0073 §1). */
  onSplit?: (patch: Omit<MealPatch, 'editedAt'>) => Promise<Meal | undefined>;
  /** A saved meal: sending a part to a person, and the offers sent (ADR-0073 §3, §5). */
  sharing?: Sharing;
  onDelete?: () => void;
  /** The code the server refused the saved meal with (OCT-206): a banner says what to fix. */
  refused?: string | null;
  /** Coming back from a recalculation: the draft, and the AI's dishes in place of the rows. */
  recalc?: RecalcState;
  /** Set only while the meal can be recalculated: full photo, online, AI ready (AC-10.7). */
  onRecalc?: (draft: Draft) => void;
  /** «Not now» on the «AI is back» banner. */
  onDismissRecalc?: () => void;
  /** GET /api/ai/status: «What should I fix?» shows unless AI is not set up (ADR-0020 §5). */
  recognition?: RecognitionStatus;
  /** The user's recipes: in the manual sheet and for «Your recipe» (ADR-0023 §5, §6). */
  recipes?: Recipe[];
  /** Opened by others: only as options of the AI's questions (ADR-0096 §7). */
  otherRecipes?: OtherRecipe[];
  /** A saved meal: «⋯» → «Save as recipe» opens the editor with this draft (AC-6.2). */
  onRecipe?: (state: RecipeEditorState) => void;
  /** A saved meal: «⋯» → «Copy to…» (OCT-592 4.1). */
  onCopy?: () => void;
  /** Barcode lookup in the manual sheet (OCT-313 §3); none: no «Barcode» field. */
  onBarcode?: (code: string) => Promise<BarcodeResult>;
  /** The camera in the manual sheet's «Barcode» (useBarcodePhoto). */
  barcodePhoto?: BarcodePhoto;
  /** Read from the photo without AI and not found: the manual sheet opens with it (OCT-313 3.4). */
  photoBarcode?: { code: string; admin: boolean };
  /** Products on this device by code: an own one, its serving and save date (OCT-313 2.6). */
  products?: Map<string, Product>;
  /** The photo's codes as looked up: label hints for those without kcal (OCT-313 2.4). */
  codes?: PhotoBarcodesResponse['codes'];
  /** Show «Turn on Open Food Facts» (OCT-313 2.5). */
  offSuggest?: boolean;
  /** «Turn on» (true) or «Not now»: writes the settings; turned on, the photo's codes looked up again. */
  onOffHint?: (enable: boolean) => Promise<PhotoBarcodesResponse['codes']>;
  /** Rows kept in `history.state` while the label camera was open (the page may be unloaded). */
  draft?: Row[];
  /** A new meal's type chosen in «What to eat?» (OCT-783 K). */
  defaultMealType?: MealType;
  /** Set: the manual sheet opens as a search with «Product database» (OCT-601). */
  foods?: SearchFoods;
  /** Set: Open Food Facts by name under the database (OCT-603); only when the user turned OFF on. */
  off?: SearchOff;
  /** «Earlier» in the manual sheet's search. */
  history?: (q: string) => Promise<HistoryDish[]>;
  /** «Cooked at home» first in the manual sheet's search (OCT-629 §2). */
  ready?: ReadyLeft[];
  /** The same without the portions of the saved meal being edited; none: `ready` (ADR-0095). */
  pots?: ReadyLeft[];
  /** PATCH /api/ready-dishes/:id: «Change» and «Throw out» from that group. */
  onSaveReady?: (
    id: number,
    patch: ReadyDishPatch,
    person?: number,
  ) => Promise<unknown>;
  /** Whose fridge that group shows, none: the user's own (AC-C.3); `ready` is from all of them. */
  fridge?: number;
};

/** `ref` of the window: the on-screen keyboard leaves it so little height that the field scrolls with
 * the dishes, and would be left under the edge until the first letter (OCT-1474). */
function keepFocusInView(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === 'undefined') return;
  let height = el.clientHeight;
  const ro = new ResizeObserver(() => {
    if (el.clientHeight < height)
      el.querySelector(
        ':is(.meal-edit__body, .meal-edit__footer) :focus',
      )?.scrollIntoView({ block: 'nearest' });
    height = el.clientHeight;
  });
  ro.observe(el);
  return () => ro.disconnect();
}

/** Screen 4 (design OCT-16 §3, E.2): dishes, weights with live totals, meal type, save. */
export function MealEditScreen({
  dishes,
  questions,
  wholeQuestions,
  manual,
  photoId,
  photoBlob,
  units,
  onSave,
  onClose,
  date,
  now = () => new Date(),
  meal,
  idea,
  answeredBy,
  mealId = meal?.id,
  choices,
  onChoice,
  onPatch,
  onSplit,
  sharing,
  onDelete,
  refused,
  recalc,
  onRecalc,
  onDismissRecalc,
  recognition,
  recipes = [],
  otherRecipes = [],
  onRecipe,
  onCopy,
  onBarcode,
  barcodePhoto,
  photoBarcode,
  products,
  codes = [],
  offSuggest,
  onOffHint,
  draft,
  defaultMealType,
  waterEnabled = false,
  microsEnabled = false,
  foods,
  off,
  history,
  ready,
  pots = ready ?? [],
  onSaveReady,
  fridge,
  onSaveDrink,
  ownDrinks = [],
}: Props) {
  const { t, num, locale } = useT();
  const volume = useWeight(units, 'ml');
  const online = useOnline();
  const offered = ready?.filter((r) => r.person === fridge);
  const [opened] = useState(now);
  // The row whose «Save to my drinks» sheet is open.
  const [toDrink, setToDrink] = useState<Row | null>(null);
  // 00:00-03:59: the two choices give different days, a late snack goes to yesterday (AC-0.1a).
  const late =
    !date &&
    !meal &&
    entryDay(opened, offsetAt(opened), 'yesterday') !==
      entryDay(opened, offsetAt(opened), 'today');
  const [day, setDay] = useState<DayChoice>('yesterday');
  // The idempotency key lives as long as the screen: «Try again» resends the same meal (4.8).
  const [clientId] = useState(uuid);
  const [rows, setRows] = useState(
    () =>
      draft ??
      (recalc?.dishes
        ? toRows(recalc.dishes, recalc.questions, recalc.wholeQuestions)
        : (recalc?.draft.rows ??
          (meal
            ? meal.items.map(savedRow)
            : toRows(dishes, questions, wholeQuestions)))),
  );
  // The AI's dishes replace the entry's: saved with the offer cleared, «Restore my numbers» undoes it.
  const [recalced, setRecalced] = useState(!!recalc?.dishes);
  // The dishes were read off the photo again, so they are the whole, not a part (ADR-0073 §2); a text «Refine» is not that.
  const [rescanned, setRescanned] = useState(!!recalc?.dishes);
  const [mealType, setMealType] = useState<MealType>(
    () =>
      recalc?.draft.mealType ??
      meal?.mealType ??
      defaultMealType ??
      (date ? 'lunch' : mealTypeAt(opened.getHours())),
  );
  // A saved meal: date and time on the device clock, never in the future (AC-2.9).
  const maxWhen = localInput(opened);
  const savedWhen = meal ? localInput(new Date(meal.eatenAt)) : '';
  const [when, setWhen] = useState(recalc?.draft.when ?? savedWhen);
  // A past day: the time follows the meal type until edited by hand (AC-2.12).
  const [time, setTime] = useState<string | null>(null);
  const eatenTime = time ?? MEAL_TIME[mealType];
  const [hh, mm] = eatenTime.split(':').map(Number);
  const [y, m, d] = (date ?? '').split('-').map(Number);
  /** The time eaten on a past day, local. */
  const pastAt = () => new Date(y!, m! - 1, d, hh, mm);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // Row whose «Dish picture» sheet is open (OCT-33 4.1).
  const [picking, setPicking] = useState<string | null>(null);
  // The row whose sheet took the photo: a failed upload reopens it with the error (OCT-318).
  const photoRow = useRef<string | null>(null);
  const [photoError, setPhotoError] = useState(false);
  const [adding, setAdding] = useState(manual !== undefined); // AC-5.5, 5.3
  // Only the sheet that opens on arrival carries the photo's barcode.
  const [photoCode, setPhotoCode] = useState(photoBarcode);
  useEffect(() => {
    if (!adding) setPhotoCode(undefined);
  }, [adding]);
  // A recipe tapped in the manual sheet: its portion sheet (OCT-160 3.4).
  // A recipe, or a serving from cooked leftovers (OCT-629 §2).
  const [portion, setPortion] = useState<{
    recipe?: Recipe;
    ready?: ReadyLeft;
  } | null>(null);
  // «Just kcal» from the manual sheet: the label it starts with; null: closed.
  const [quick, setQuick] = useState<string | null>(null);
  // Recognized, uploaded from the slot, or kept on the device when the upload failed.
  const [photo, setPhoto] = useState<
    { id: string } | { blob: Blob; url: string } | null
  >(() =>
    meal?.photo
      ? { id: meal.photo.id }
      : photoId
        ? { id: photoId }
        : photoBlob
          ? { blob: photoBlob, url: URL.createObjectURL(photoBlob) }
          : null,
  );
  const [uploading, setUploading] = useState(false);
  const [viewer, setViewer] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  // The url that failed to load: a new photo shows again without a reset.
  const [brokenUrl, setBrokenUrl] = useState<string>();
  const cameraInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  // Row whose pencil gets focus after a delete or «Undo», so it never drops to <body> (WCAG 2.4.3).
  const focusRow = useRef<string | null>(null);
  const toast = useToast();
  const capture = useCapture();
  // Pending history lookups by key; a new one with the same key cancels the old (AC-11.6).
  const lookups = useRef(new Map<string, AbortController>());
  // Names still looked up in the history, by row id.
  const waiting = useRef(new Map<string, string>());
  // «Refine» / «Recognize again» (ADR-0020 §9); «Undo» brings back the list and both marks.
  const refine = useRefine<{
    rows: Row[];
    recalced: boolean;
    rescanned: boolean;
  }>();
  const [refineText, setRefineText] = useState('');
  /** Save was pressed with text still in Refine (OCT-776). */
  const [unsent, setUnsent] = useState(false);
  // Dishes shown with their parts, by `partOf.id`: folded at first, not an edit (AC-B.1).
  const [openDishes, setOpenDishes] = useState<ReadonlySet<string>>(new Set());
  // Weights set for whole dishes, by `partOf.id`: going back brings the same numbers (AC-C.1).
  const [dishWeights, setDishWeights] = useState<Record<string, DishWeight>>(
    {},
  );
  // The last step's marks, «Removed» and kcal shift; gone with the next edit (OCT-234 C.2).
  // `answered`: the step was an answer chip, not a request (OCT-234 H.2).
  const [applied, setApplied] = useState<
    (Applied & { answered?: boolean; byRecipe?: boolean }) | null
  >(null);
  // Where focus goes once rendered: the field after «Other…» (H.6), the restored chip or the field after «Undo» (WCAG 2.4.3).
  const [focusOn, setFocusOn] = useState<{
    selector: string;
    /** Shows the whole dish row, not only the focused control. */
    row?: true;
  } | null>(null);
  const answeredRow = useRef<string | null>(null);
  // The answer was about the whole dish of that row.
  const answeredDish = useRef(false);
  // «Same as last time» for whole dishes by `nameKey`; null: nothing found, none yet: asking.
  const [wholes, setWholes] = useState<
    ReadonlyMap<string, PreviousWhole | null>
  >(new Map());
  // `lastKey` of the dishes whose strip was used or closed.
  const [lastDone, setLastDone] = useState<ReadonlySet<string>>(new Set());
  // Dishes whose parts show their hints: a new name being looked up must not hide them.
  const partsHinted = useRef(new Map<string, boolean>());
  const lastRefine = useRef<RefineInput>(null);
  const [photoGone, setPhotoGone] = useState(!!meal?.photo && !meal.photo.full);
  const [noVision, setNoVision] = useState(false);
  const refineError =
    refine.state.status === 'error' ? refine.state.code : null;
  useEffect(() => {
    if (refineError === 'photo_expired') setPhotoGone(true);
    if (refineError === 'ai_no_vision') setNoVision(true);
  }, [refineError]);
  const working =
    refine.state.status === 'busy' || refine.state.status === 'slow';
  const packages = usePackages({
    codes,
    offSuggest,
    onOffHint,
    rows,
    setRows,
    onReplace: () => setApplied(null),
  });
  // A label or Open Food Facts answer replaces rows: an edit or a save meanwhile would be lost.
  const locked = working || packages.reading || packages.offLoading;

  /** Hints are not edits: a new or closed one also changes the lists «Undo» brings back. */
  const setHints = (change: (row: Row) => Row) => {
    setRows((rs) => rs.map(change));
    refine.patch((s) => ({ ...s, rows: s.rows.map(change) }));
  };

  /** The hint is optional (AC-11.3): errors and offline show nothing. */
  function findPrevious(key: string, wanted: Lookup[], ms = 0) {
    lookups.current.get(key)?.abort();
    const ctl = new AbortController();
    lookups.current.set(key, ctl);
    for (const { id, name } of wanted) waiting.current.set(id, name);
    const timer = setTimeout(() => {
      api('/api/dishes/previous', previousSchema, {
        method: 'POST',
        body: {
          dishes: wanted.map(({ name, kcalPer100 }) => ({ name, kcalPer100 })),
        },
        signal: ctl.signal,
      }).then(
        (found) => {
          for (const { id, name } of wanted)
            if (waiting.current.get(id) === name) waiting.current.delete(id);
          // Rendered at once: a tap before the render would write the rows back without the hints.
          flushSync(() =>
            setHints((r) => {
              const i = wanted.findIndex((w) => w.id === r.id);
              const prev = found[i];
              // A renamed row waits for its own answer.
              return prev &&
                prev.mealId !== mealId &&
                r.original.name === wanted[i]!.name
                ? { ...r, previous: prev }
                : r;
            }),
          );
        },
        () => {},
      );
    }, ms);
    ctl.signal.addEventListener('abort', () => clearTimeout(timer));
  }

  /** «Your recipe» goes first: a dish named like a recipe gets no history lookup (ADR-0023 §6). */
  function findHints(key: string, wanted: Row[], ms = 0) {
    const found = new Map<string, Recipe>();
    for (const r of wanted) {
      const recipe = recipeFor(recipes, r.original.name);
      if (recipe) found.set(r.id, recipe);
    }
    if (found.size)
      setRows((rs) =>
        rs.map((r) =>
          found.has(r.id)
            ? { ...r, recipe: found.get(r.id), previous: undefined }
            : r,
        ),
      );
    const rest = wanted.filter((r) => !found.has(r.id));
    if (rest.length) findPrevious(key, rest.map(lookupOf), ms);
    else lookups.current.get(key)?.abort();
  }

  // One request for all recognized dishes, by the AI's kcal per 100 g; a recipe portion needs none.
  useEffect(() => {
    const pending = lookups.current;
    const wanted = rows
      .filter((r) => r.source !== 'recipe' && forAi(r))
      .slice(0, 20);
    if (wanted.length) findHints('ai', wanted);
    return () => pending.forEach((c) => c.abort());
  }, []);

  const items = normalizeParts(rows.map(itemOf));
  // A saved meal stays a meal: its dishes cannot leave it as drink entries.
  const chip = (r: Row) => waterEnabled && !meal && r.drink !== undefined;
  const cookedWhen = useCookedWhen();
  const isDrink = (r: Row) => chip(r) && r.drink === true;
  /** The own drink a drink row is linked to; none once it is deleted. */
  const linkedDrink = (r: Row) =>
    isDrink(r) ? ownDrinks.find((d) => d.id === r.drinkId) : undefined;
  // Follows the name live (AC-3.6, AC-4.5): hand-picked, then the own drink's, then remembered for the name, then matched.
  const illustrationOf = (r: Row) => {
    const { name, illustration } = r.original;
    return (
      illustration ??
      linkedDrink(r)?.illustration ??
      choices?.[nameKey(name)] ??
      matchIllustration(name)
    );
  };
  const total = (k: 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
    items.reduce((s, i) => s + i[k], 0);
  // The list as shown: ordinary rows and dishes with parts; `at` — indexes into `rows`.
  const groups = groupDishes(
    resolveParts(
      rows.map((row, i) => ({
        source: row.source,
        kcal: items[i]!.kcal,
        illustration: illustrationOf(row),
        partOf: row.partOf && {
          ...row.partOf,
          remembered: choices?.[nameKey(row.partOf.name)],
        },
      })),
    ),
  );
  type Group = (typeof groups)[number];
  const openDish = (id: string) => setOpenDishes((s) => new Set(s).add(id));
  const groupOf = (id: string | null) =>
    id ? groups.find((g) => g.partOf?.id === id) : undefined;
  const weightOf = (g: Group) =>
    dishWeight(
      g.at.map((i) => rows[i]!),
      dishWeights[g.partOf!.id],
    );
  const wholeNames = new Map(
    groups.flatMap((g) =>
      g.partOf ? [[nameKey(g.partOf.name), g.partOf.name] as const] : [],
    ),
  );
  // Like the hints of rows: errors, offline and an older server (404) show nothing.
  useEffect(() => {
    const unknown = [...wholeNames].filter(([key]) => !wholes.has(key));
    if (!unknown.length) return;
    const ctl = new AbortController();
    // The API takes 20 names; dishes past that get no hint.
    const names = unknown.slice(0, 20).map(([, name]) => name);
    void api('/api/dishes/previous-whole', previousWholeResponse, {
      method: 'POST',
      body: { names },
      signal: ctl.signal,
    })
      .catch(() => [])
      .then((found) => {
        if (ctl.signal.aborted) return;
        setWholes((all) => {
          const next = new Map(all);
          unknown.forEach(([key], i) => {
            const prev = found[i];
            next.set(key, prev && prev.mealId !== mealId ? prev : null);
          });
          return next;
        });
      });
    return () => ctl.abort();
  }, [[...wholeNames.keys()].join('\n')]);
  const lastKey = (g: Group) => `${g.partOf!.id} ${nameKey(g.partOf!.name)}`;
  /** The strip «Same as last time» of a dish, by its name as it is now. */
  const lastOf = (g: Group) => {
    const prev = g.partOf && wholes.get(nameKey(g.partOf.name));
    // The whole's weight in a part would count the given food twice (OCT-1356).
    if (!prev || isPart || lastDone.has(lastKey(g))) return null;
    if (rows.length - g.at.length + prev.items.length > MEAL_ITEMS_MAX)
      return null;
    const grams = prev.items.reduce((s, i) => s + (i.grams ?? 0), 0);
    const kcal = prev.items.reduce((s, i) => s + i.kcal, 0);
    const same =
      Math.round(grams) === Math.round(weightOf(g).now) &&
      Math.round(kcal) === Math.round(sumDay(g.at.map((i) => items[i]!)).kcal);
    return same ? null : { prev, grams, kcal };
  };
  /** The parts have their own hints only when the dish has none (AC-D.4). */
  const hintsParts = (g: Group) =>
    wholes.has(nameKey(g.partOf!.name))
      ? !lastOf(g)
      : (partsHinted.current.get(g.partOf!.id) ?? false);
  useEffect(() => {
    for (const g of groups)
      if (g.partOf) partsHinted.current.set(g.partOf.id, hintsParts(g));
  });
  // An invalid weight blocks «Save»: its dish opens, or the reason would be hidden.
  const invalidIn = (g: Group) => {
    const part = g.at.find((i) => rows[i]!.grams === null);
    if (part !== undefined) return `[data-row="${rows[part]!.id}"]`;
    return g.partOf && weightOf(g).grams === null
      ? `[data-dish~="${rows[g.at[0]!]!.id}"] .dish-group`
      : undefined;
  };
  const stuck = groups.find(
    (g) =>
      g.partOf && !openDishes.has(g.partOf.id) && invalidIn(g) !== undefined,
  );
  if (stuck) openDish(stuck.partOf!.id);
  const valid =
    rows.length > 0 &&
    rows.every((r) => r.grams !== null || !forAi(r)) &&
    groups.every((g) => !g.partOf || weightOf(g).grams !== null) &&
    (!meal || !!when);
  // What a saved meal compares against: the screen is dirty once any of it differs (AC-2.10).
  const itemsKey = keyOfItems(items);
  // Against the saved meal, not a draft brought back from a recalculation.
  const [initial, setInitial] = useState(() =>
    meal
      ? {
          itemsKey: keyOf(meal),
          mealType: meal.mealType,
          when: savedWhen,
        }
      : { itemsKey, mealType, when },
  );
  const changed = {
    // An invalid weight is an edit too: leaving must not drop it silently (E-0.4).
    items: recalced || itemsKey !== initial.itemsKey || !valid,
    mealType: mealType !== initial.mealType,
    when: when !== initial.when,
    // Uploaded to a saved meal without a photo; attached by PATCH on save (OCT-126).
    photoId: !!meal && !meal.photo && photo && 'id' in photo ? photo.id : null,
  };
  const dirty =
    changed.items || changed.mealType || changed.when || !!changed.photoId;

  // In the «Split» sheet: the whole meal, a row by its id, or a dish with parts by `partOf.id`.
  const [splitting, setSplitting] = useState<string | null>(null);
  // «Withdraw» waiting for an answer: keep my part or bring the whole back (AC-D.3).
  const [recallAsk, setRecallAsk] = useState<Split | null>(null);
  // «Remove» waiting for an answer; `block` as it was when the request started.
  const [hideAsk, setHideAsk] = useState<{
    split: Split;
    block?: SendBlock;
  } | null>(null);
  // «Take back what you gave first?» before a new split. The dish by its place in the meal: rows get
  // new ids when what came back is a row of its own. The offers as they were at the press.
  const [againAsk, setAgainAsk] = useState<{
    dish: SplitInput['dish'];
    splits: Split[];
    block?: SendBlock;
  } | null>(null);
  // «Recalculate» waiting for an answer: the photo shows the whole, the entry is a part (AC-I.3).
  const [wholeAsk, setWholeAsk] = useState<(() => void) | null>(null);
  const isPart = !!meal?.split && !rescanned;
  /** Accepted from another person: «Split» is in «⋯», quiet in the dishes' sheets (OCT-1534 §3). */
  const accepted = !!meal?.from;
  const splitButton = accepted
    ? '.meal-edit .navbar__end .navbar__action'
    : '.meal-edit__split button';
  const ifWhole = (run: () => void) =>
    isPart ? setWholeAsk(() => run) : run();
  const splitGroup = groupOf(splitting)?.partOf;
  const toSplit =
    splitting === 'meal'
      ? rows
      : rows.filter((r) =>
          splitGroup ? r.partOf?.id === splitGroup.id : r.id === splitting,
        );
  // For what runs after a request, when the rows of its own render are old.
  const shownRows = useRef(rows);
  useLayoutEffect(() => {
    shownRows.current = rows;
  }, [rows]);
  /**
   * Shows the dishes as stored; the rows keep their ids, so focus and an open sheet stay,
   * and what the history found, so an undone split has its hint again.
   */
  const showSaved = (saved: Meal) => {
    const next = saved.items.map(savedRow);
    setRows((rs) =>
      next.length === rs.length
        ? next.map((r, i) => {
            const { id, original, previous } = rs[i]!;
            return original.name === r.original.name
              ? { ...r, id, previous }
              : { ...r, id };
          })
        : next,
    );
    setInitial({ itemsKey: keyOf(saved), mealType, when });
  };
  // The dishes changed under an unedited screen: the split's «Undo», or another device.
  // Before paint: the old weights without the split mark would flash the history hint.
  useLayoutEffect(() => {
    if (meal && !dirty && keyOf(meal) !== initial.itemsKey) showSaved(meal);
  }, [meal]);
  const dismissToast = useDismissToast();
  useEffect(() => {
    if (meal && dirty) dismissToast(splitToastKey(meal.clientId));
  }, [dirty]);

  /** A drink entry has no link to a ready dish. */
  const takesReady = (r: Row) => r.source === 'recipe' && !isDrink(r);
  /** What is left for the row: without it, `own` and the saved meal, but minus the other rows here. */
  const potsFor = (row: Row, own: string[] = []) => {
    const others = rows
      .filter((r) => takesReady(r) && r.id !== row.id && !own.includes(r.id))
      .map(({ readyDishId, shown, givenG }) => ({
        readyDishId,
        grams: shown,
        givenG,
      }));
    return pots.map((p) => ({
      ...p,
      leftG: readyLeftG({ id: p.dish.id, poolG: p.leftG }, others),
    }));
  };
  const pickPot = (row: Row, left: ReadyLeft[], recipeId: number) =>
    pickReady(left, {
      recipeId,
      grams: row.shown + (row.givenG ?? 0),
      // Noon of the day it is saved on.
      at: new Date(
        `${
          meal
            ? changed.when
              ? when.slice(0, 10)
              : meal.localDate
            : (date ?? entryDay(opened, offsetAt(opened), day))
        }T12:00`,
      ),
      person: fridge,
    });
  const known: KnownRecipe[] = [...recipes, ...otherRecipes];
  /**
   * A new portion of a recipe comes from a ready dish when there is one (ADR-0095 §1);
   * another person's `recipe` is not in the row.
   */
  const link = (
    row: Row,
    recipe: Recipe | undefined = recipes.find((r) => r.id === row.recipeId),
    own?: string[],
  ) => {
    if (!recipe || !takesReady(row)) return row;
    const pot = pickPot(row, potsFor(row, own), recipe.id);
    return pot ? takeReady(row, pot.dish) : row;
  };
  /** The «From cooked» switch of a row; none without a dish to take from. `recipe`: to go back to, if visible. */
  const switchOf = (row: Row) => {
    if (!takesReady(row)) return null;
    const left = potsFor(row);
    const on = row.readyDishId !== undefined;
    const last = left.find(
      (p) => p.dish.id === (row.readyDishId ?? row.readyOff),
    );
    const recipeId = row.recipeId ?? last?.dish.recipeId;
    const recipe = known.find((r) => r.id === recipeId);
    const pot =
      on || (last && last.leftG > 0)
        ? last
        : recipe && pickPot(row, left, recipe.id);
    return pot ? { recipe, on, pot } : null;
  };

  /** A typed weight puts a product dish into «Grams» (AC-3.6). */
  const setGrams = (index: number, grams: number | null, amount?: Amount) => {
    setApplied(null);
    setRows((rs) =>
      rs.map((r, i) =>
        i === index
          ? {
              ...unlink(r),
              grams,
              shown: grams ?? r.shown,
              amount: amount ?? { mode: 'weight', value: grams ?? r.shown },
              fixed: withFixed(r.fixed, 'grams'),
              byDish: undefined,
              // While the field is invalid `shown` is what it was.
              byHand: grams === null ? r.byHand : true,
            }
          : r,
      ),
    );
  };

  const weigh = (id: string, grams: number | null) =>
    weighDish(rows, id, grams, dishWeights[id], (a, b) => {
      const { us, show } = weightIn(units);
      return us ? show(a) === show(b) : Math.round(a) === Math.round(b);
    });
  /** The weight of a whole dish; returns the rows for what else changes with it. */
  const setDishGrams = (id: string, grams: number | null) => {
    const next = weigh(id, grams);
    setApplied(null);
    setRows(next.rows);
    setDishWeights((all) => ({ ...all, [id]: next.set }));
    return next.rows;
  };

  /** «Done» in the sheet of a dish with parts: the parts take its name, not their own (AC-C.3). */
  const applyDishSheet = (g: Group, name: string, grams: number) => {
    const { id } = g.partOf!;
    setEditing(null);
    const next = weightOf(g).grams === grams ? rows : setDishGrams(id, grams);
    setApplied(null);
    setRows(
      next.map((r) =>
        r.partOf?.id === id
          ? {
              ...r,
              partOf: { ...r.partOf, name },
              ...(name !== r.partOf.name && { dishNamed: true as const }),
              // Named by hand: «What is it?» is answered (E-10.a).
              whole: name === r.partOf.name ? r.whole : undefined,
            }
          : r,
      ),
    );
  };

  /** Other rows in place of a whole dish; «Undo» puts back this dish only. */
  const replaceDish = (g: Group, next: Row[], text: string) => {
    const gone = g.at.map((at) => ({ row: rows[at]!, at }));
    const { id } = g.partOf!;
    const weight = dishWeights[id];
    const key = lastKey(g);
    const [first] = next;
    if (first!.readyDishId)
      setFocusOn({
        selector: `[data-row="${first!.id}"] .ready-switch .switch`,
      });
    else focusRow.current = first!.id;
    setApplied(null);
    setLastDone((s) => new Set(s).add(key));
    setRows((rs) =>
      rs.flatMap((r) =>
        r.id === gone[0]!.row.id
          ? next
          : gone.some(({ row }) => row.id === r.id)
            ? []
            : [r],
      ),
    );
    toast({
      text,
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () => {
          focusRow.current = gone[0]!.row.id;
          setLastDone((s) => new Set([...s].filter((k) => k !== key)));
          if (weight) setDishWeights((all) => ({ ...all, [id]: weight }));
          setRows((rs) => {
            const back = rs.filter((r) => !next.some((n) => n.id === r.id));
            for (const { row, at } of gone) back.splice(at, 0, row);
            return back;
          });
        },
      },
    });
  };

  /** Every part becomes a row of its own (AC-C.5); «Undo» puts back only the grouping. */
  const ungroup = (g: Group, grams: number) => {
    const ids = g.at.map((i) => rows[i]!.id);
    const { partOf } = rows[g.at[0]!]!;
    setEditing(null);
    const next =
      weightOf(g).grams === grams ? rows : setDishGrams(partOf!.id, grams);
    const group = (rs: Row[], to: Row['partOf']) =>
      rs.map((r) => (ids.includes(r.id) ? { ...r, partOf: to } : r));
    focusRow.current = ids[0]!;
    setApplied(null);
    setRows(group(next, undefined));
    toast({
      text: t('edit.group.ungrouped'),
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () => {
          focusRow.current = ids[0]!;
          setRows((rs) => group(rs, partOf));
        },
      },
    });
  };

  // Removed and put back in place by «Undo» (4.5); after leaving the screen «Undo» does nothing.
  // `dish`: the name of a dish removed with all its parts.
  const remove = (ids: string[], dish?: string) => {
    const gone = rows.flatMap((row, at) =>
      ids.includes(row.id) ? [{ row, at }] : [],
    );
    if (!gone.length) return;
    const { row, at: index } = gone[0]!;
    const from = groups.find((g) => g.at.includes(index))!;
    // Next row on screen, else the previous one; with none left the empty state takes focus.
    const order = groups.flatMap((g) => g.at);
    const at = order.indexOf(index);
    focusRow.current =
      rows[order[at + gone.length] ?? order[at - 1] ?? -1]?.id ?? null;
    setApplied(null);
    setRows((rs) => rs.filter((r) => !ids.includes(r.id)));
    toast({
      text:
        !dish && from.partOf && from.at.length === 2
          ? t('edit.group.single')
          : t('edit.deleted', { dish: dish ?? row.original.name }),
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () => {
          focusRow.current = row.id;
          if (row.partOf && !dish) openDish(row.partOf.id);
          setRows((rs) => {
            const next = [...rs];
            // The dish may have a new name or picture by now; with no part left the rows keep theirs.
            const dish = dishFields(rs, row.partOf?.id);
            for (const { row, at } of gone)
              next.splice(at, 0, dish.partOf ? { ...row, ...dish } : row);
            return next;
          });
        },
      },
    });
  };

  const applySheet = (
    id: string,
    name: string,
    grams: number,
    replaced?: Replaced,
    amount?: Amount,
    pack?: Pack,
    edible?: RowEdible,
    micros100?: Pack100,
  ) => {
    setEditing(null);
    if (replaced && 'swap' in replaced) {
      // «Find in database»: another dish at the same weight; the first row is kept for «Undo» (ADR-0042 §7).
      const { swap } = replaced;
      const { kcal, proteinG, fatG, carbsG, micros } = scaleItem(
        { ...swap, grams: 100 },
        grams,
      );
      setApplied(null);
      setRows((rs) =>
        rs.map((r) =>
          r.id === id
            ? link({
                ...toRow(
                  {
                    name,
                    grams,
                    unit: swap.unit,
                    kcal,
                    proteinG,
                    fatG,
                    carbsG,
                    ...(micros && { micros }),
                    ...(swap.barcode && { barcode: swap.barcode }),
                  },
                  swap.source,
                ),
                id,
                recipeId: swap.recipeId,
                foodId: swap.foodId,
                ...dishFields(rs, r.partOf?.id),
                givenG: r.givenG,
                byHand: grams !== r.grams || r.byHand,
                before: r.before ?? r,
              })
            : r,
        ),
      );
      return;
    }
    // «From the package»: the filled keys over the dish's micros at its own weight (ADR-0064 §6).
    const packed = <T extends Pick<Row['original'], 'micros' | 'grams'>>(
      o: T,
    ): T =>
      micros100
        ? { ...o, micros: mergePack(o.micros, packAt(micros100, o.grams)) }
        : o;
    const row = rows.find((r) => r.id === id);
    const renamed =
      !!row && name !== (replaced?.dish?.name ?? row.original.name);
    // «Replace» with a product: another dish, as if its code had been found first (AC-3).
    const other = renamed || !!replaced?.dish;
    setApplied(null);
    setRows((rs) =>
      rs.map((r) =>
        r.id === id
          ? {
              // The share from the sheet; otherwise grams typed there are the user's, not the share.
              ...(edible
                ? { ...r, edible }
                : grams !== r.grams
                  ? unlink(r)
                  : r),
              original: packed(
                replaced
                  ? {
                      ...r.original,
                      ...(replaced.dish && {
                        ...replaced.dish,
                        // A product without micros must not keep the old dish's.
                        micros: replaced.dish.micros,
                        check: undefined,
                      }),
                      name,
                      barcode: replaced.barcode,
                      alt: undefined,
                      // The mark was about the recognized dish, not the one typed (ADR-0049 §4).
                      ...(renamed && { mayContain: undefined }),
                    }
                  : {
                      ...r.original,
                      name,
                      ...(renamed && { mayContain: undefined }),
                    },
              ),
              ...(replaced?.dish && {
                source: 'barcode' as const,
                edible: undefined,
              }),
              // Another product: the share was the old one's, it must not be saved under its key.
              ...(renamed && { edible: undefined }),
              grams,
              shown: grams,
              ...(grams !== r.grams && {
                byDish: undefined,
                byHand: edible ? undefined : true,
              }),
              amount,
              // Another product after «Replace»: what was typed was about the old one.
              pack: replaced?.dish ? pack : { ...r.pack, ...pack },
              fixed: [
                ...(renamed ? ['name' as const] : []),
                ...(grams !== r.grams ? ['grams' as const] : []),
              ].reduce(withFixed, r.fixed),
              previous: other ? undefined : r.previous,
              recipe: other ? undefined : r.recipe,
              // Another dish now: the server refuses a recipe link on a non-recipe dish.
              ...(renamed &&
                r.source === 'recipe' && {
                  source: 'manual' as const,
                  recipeId: undefined,
                  readyDishId: undefined,
                  readyOff: undefined,
                }),
              // A question about another dish (E-10.a).
              question: other ? undefined : r.question,
              drinkId: other ? undefined : r.drinkId,
            }
          : r,
      ),
    );
    if (row && renamed)
      findHints(
        id,
        [{ ...row, original: { ...row.original, name } }],
        LOOKUP_DELAY_MS,
      );
  };

  // Picked: on this dish and for its name; null: both go and the name matches again (AC-4.4, 4.7).
  const pickIllustration = (row: Row, illustration: IllustrationId | null) => {
    setPicking(null);
    setRows((rs) =>
      rs.map((r) =>
        r.id === row.id
          ? {
              ...r,
              original: {
                ...r.original,
                illustration: illustration ?? undefined,
              },
            }
          : r,
      ),
    );
    onChoice?.(row.original.name, illustration);
  };
  const pickDishIllustration = (
    { id, name }: { id: string; name: string },
    illustration: IllustrationId | null,
  ) => {
    setPicking(null);
    const partOf = { id, name, ...(illustration && { illustration }) };
    setRows((rs) =>
      rs.map((r) => (r.partOf?.id === id ? { ...r, partOf } : r)),
    );
    onChoice?.(name, illustration);
  };

  // `product` is read back from the products on this device (shareOf).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const addManual = ({ amount, pack, product, ...dish }: ManualDish) => {
    setAdding(false);
    // A found product's amount and typed package go with the meal, as from the dish sheet (OCT-417).
    const row = {
      ...toRow(dish, dish.foodId ? 'food' : 'manual'),
      amount,
      pack,
      byHand: true as const,
      ...(dish.foodId && { foodId: dish.foodId }),
    };
    focusRow.current = row.id;
    setApplied(null);
    setRows((rs) => [...rs, row]);
    findHints(row.id, [row], LOOKUP_DELAY_MS);
  };

  const addQuick = (item: QuickItemInput) => {
    setQuick(null);
    const row = quickRow(item);
    focusRow.current = row.id;
    setApplied(null);
    setRows((rs) => [...rs, row]);
  };

  const addRecipe = (item: DishItemInput) => {
    setPortion(null);
    const { name, grams, kcal, proteinG, fatG, carbsG, micros, recipeId } =
      item;
    const row: Row = {
      ...toRow(
        {
          name,
          grams,
          kcal,
          proteinG,
          fatG,
          carbsG,
          ...(micros && { micros }),
        },
        'recipe',
      ),
      recipeId,
      ...(item.readyDishId && { readyDishId: item.readyDishId }),
    };
    focusRow.current = row.id;
    setApplied(null);
    setRows((rs) => [...rs, row]);
  };

  // The hint unmounts with the focused button, so focus goes back to the dish row.
  const keepEstimate = (id: string) => {
    focusRow.current = id;
    setHints((r) =>
      r.id === id ? { ...r, previous: undefined, recipe: undefined } : r,
    );
  };

  // «Same as last time»: weight recalculation now starts from the previous values (AC-11.5).
  const applyPrevious = (row: Row, prev: Previous) => {
    const { grams, unit, kcal, proteinG, fatG, carbsG, micros } = prev;
    focusRow.current = row.id;
    setApplied(null);
    setRows((rs) =>
      rs.map((r) =>
        r.id === row.id
          ? {
              ...r,
              original: {
                name: r.original.name,
                grams,
                // A drink stays in ml; only the numbers come from last time (OCT-593).
                ...unitOf(r.drink === true ? r.original.unit : unit),
                kcal,
                proteinG,
                fatG,
                carbsG,
                // At `grams` like the rest: recalculation scales them with the weight.
                ...(micros && { micros }),
              },
              source: 'history',
              recipeId: undefined,
              readyDishId: undefined,
              readyOff: undefined,
              edible: undefined,
              grams,
              shown: grams,
              byHand: undefined,
              fixed: [],
              previous: undefined,
              question: undefined,
            }
          : r,
      ),
    );
    undoToast(row, 'edit.history.applied');
  };

  // «Use the recipe»: the estimated weight stays, kcal and macros come from the recipe per 100 g.
  const applyRecipe = (row: Row, recipe: Recipe) => {
    const { kcal, proteinG, fatG, carbsG, micros } = recipePortion(
      recipe,
      row.shown,
    );
    const portion = {
      ...row,
      original: {
        name: row.original.name,
        grams: row.shown,
        kcal,
        proteinG,
        fatG,
        carbsG,
        ...(micros && { micros }),
      },
      source: 'recipe' as const,
      recipeId: recipe.id,
      readyDishId: undefined,
      readyOff: undefined,
      drinkId: undefined,
      edible: undefined,
      fixed: [],
      recipe: undefined,
      question: undefined,
    };
    const next = link(portion, recipe);
    // The button goes: focus to what it turned on, else to the dish.
    if (next.readyDishId)
      setFocusOn({ selector: `[data-row="${row.id}"] .ready-switch .switch` });
    else focusRow.current = row.id;
    setApplied(null);
    setRows((rs) => rs.map((r) => (r.id === row.id ? next : r)));
    undoToast(row, 'edit.recipe.applied');
  };

  const undoToast = (
    row: Row,
    text: 'edit.history.applied' | 'edit.recipe.applied',
  ) =>
    toast({
      text: t(text),
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () =>
          setRows((rs) => rs.map((r) => (r.id === row.id ? row : r))),
      },
    });

  // The slot photo never goes to the AI (AC-5.7).
  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    let blob: Blob | undefined;
    try {
      blob = await prepareImage(file);
      const { photoId: id } = await api('/api/photos', photoSchema, {
        method: 'POST',
        body: blob,
      });
      setPhoto({ id });
    } catch (err) {
      const failed = err instanceof ImageDecodeError || err instanceof ApiError;
      if (blob && !meal && err instanceof ApiError && err.status === 0)
        // No network: the outbox uploads it with the new meal (ADR-0008); a saved one is online only.
        setPhoto({ blob, url: URL.createObjectURL(blob) });
      else if (meal && failed) {
        // No toast over «Save»: the sheet comes back with the error and the retry (OCT-318).
        setPicking(photoRow.current);
        setPhotoError(true);
      } else if (
        err instanceof ImageDecodeError ||
        (err instanceof ApiError &&
          (err.code === 'photo_invalid' || err.code === 'photo_too_large'))
      )
        toast({ text: t('capture.err.open.title') });
      else if (err instanceof ApiError)
        toast({ text: t('capture.upload_failed') });
      else throw err;
    } finally {
      setUploading(false);
    }
  };
  // Only the kept photo's URL: usePhotoSrc revokes its own (ADR-0048 §1).
  const keptUrl = photo && 'blob' in photo ? photo.url : undefined;
  useEffect(
    () => () => {
      if (keptUrl) URL.revokeObjectURL(keptUrl);
    },
    [keptUrl],
  );
  const serverId = photo && 'id' in photo ? photo.id : undefined;
  const previewSrc = usePhotoSrc(serverId, 'preview');
  const photoUrl = keptUrl ?? previewSrc;

  async function sendRefine(input: RefineInput) {
    lastRefine.current = input;
    setApplied(null);
    // Its «Undo» would put the whole back under the answer about the part.
    if (meal) dismissToast(splitToastKey(meal.clientId));
    const res = await refine.run(input, { rows, recalced, rescanned });
    if (!res) return;
    // The list as sent, with the hints that came meanwhile.
    const before = refine.asked.current!.rows;
    const answered = [
      before,
      res.dishes,
      res.questions,
      res.wholeQuestions,
    ] as const;
    const next =
      input.mode === 'again'
        ? applyAgain(...answered)
        : applyRefine(...answered, input.text, ownDrinks);
    setRows(next.rows);
    setApplied(next);
    // Saved with the current model on its AI dishes, like a recalculation (AC-4.3).
    setRecalced(true);
    if (input.mode === 'again') setRescanned(true);
    setRefineText('');
    // Hints work for the dishes the AI added or changed too (AC-3.5); an own drink has its numbers.
    const fresh = next.rows
      .filter(
        (r) =>
          next.marks[r.id] &&
          r.drinkId === undefined &&
          // Only taken out of its dish: the row itself is the same.
          !before.some((b) => b.id === r.id),
      )
      .slice(0, 20);
    if (fresh.length) findHints('refine', fresh);
  }
  // Local, no request: works offline and costs no refinement (ADR-0020 §4).
  const answerRow = (row: Row, shown: ShownQuestion, option: number) => {
    refine.remember({ rows, recalced, rescanned });
    answeredRow.current = row.id;
    answeredDish.current = false;
    const { recipe, pot } = shown.options[option]!;
    const next = answer(
      rows,
      row.id,
      shown.at[option]!,
      recipe,
      (r) => link(r, recipe),
      pot?.dish,
    );
    setRows(next.rows);
    setApplied({ ...next, answered: true, byRecipe: !!recipe && !pot });
  };
  /** A name renames the dish; a recipe or a cooked dish replaces it with one row of its weight (AC-B.8). */
  const answerDish = (
    g: Group,
    shown: Omit<ShownQuestion, 'text'>,
    option: number,
  ) => {
    const { recipe, pot } = shown.options[option]!;
    if (recipe || pot) {
      const parts = g.at.map((i) => rows[i]!);
      const givenG = round1(parts.reduce((s, r) => s + (r.givenG ?? 0), 0));
      const portion = portionOf(weightOf(g).now, recipe, pot?.dish);
      const row: Row = {
        ...toRow(portion.original, 'recipe'),
        ...portion,
        ...(givenG && { givenG }),
      };
      const own = parts.map((r) => r.id);
      return replaceDish(
        g,
        [pot ? row : link(row, recipe, own)],
        t(pot ? 'edit.recipe.applied_cooked' : 'edit.recipe.applied'),
      );
    }
    refine.remember({ rows, recalced, rescanned });
    answeredRow.current = rows[g.at[0]!]!.id;
    answeredDish.current = true;
    const next = answerWhole(rows, g.partOf!.id, shown.at[option]!);
    setRows(next);
    setApplied({
      rows: next,
      marks: {},
      removed: [],
      kcalDelta: 0,
      answered: true,
    });
  };
  const other = (name: string) => {
    const prefix = `${name}: `;
    setRefineText((v) => (v.startsWith(prefix) ? v : prefix + v));
    setFocusOn({ selector: '.refine__input' });
  };
  useEffect(() => {
    if (!focusOn) return;
    const el = document.querySelector<HTMLElement>(focusOn.selector);
    el?.focus();
    // Not in jsdom.
    if (focusOn.row)
      el?.closest('[data-row]')?.scrollIntoView?.({ block: 'nearest' });
    if (el instanceof HTMLTextAreaElement)
      el.setSelectionRange(el.value.length, el.value.length);
  }, [focusOn]);
  const undoRefine = () => {
    const before = refine.undo();
    if (!before) return;
    const part =
      applied?.answered &&
      !answeredDish.current &&
      before.rows.find((r) => r.id === answeredRow.current)?.partOf;
    if (part) openDish(part.id);
    // The «Undo» bar goes away: focus lands where the step was taken.
    setFocusOn({
      selector: applied?.answered
        ? `${answeredDish.current ? `[data-dish~="${answeredRow.current}"] > .dish-row__extra` : `[data-row="${answeredRow.current}"]`} [role="radio"][aria-checked="true"]`
        : '.refine__input',
    });
    setRows(before.rows);
    setRecalced(before.recalced);
    setRescanned(before.rescanned);
    setApplied(null);
  };

  /** Only what changed; nothing changed: null, and nothing is queued. */
  function patchOf(): Omit<MealPatch, 'editedAt'> | null {
    if (!dirty) return null;
    // Parsed as local time; the offset is the one at that moment, not now (DST).
    const at = new Date(when);
    return {
      ...(changed.mealType && { mealType }),
      ...(changed.items && { items }),
      // The server then records the current model on the AI dishes (AC-10.10).
      ...(recalced && {
        recalcOffer: false,
        refineSessionId: refine.sessionId,
      }),
      ...(rescanned && meal?.split && { split: false }),
      ...(changed.photoId && { photoId: changed.photoId }),
      ...(changed.when && {
        eatenAt: at.toISOString(),
        tzOffsetMin: offsetAt(at),
        localDate: entryDay(at, offsetAt(at), 'today'),
      }),
    };
  }

  /** Resolves true once saved; false when invalid, already saving or failed (the screen shows why). */
  async function save() {
    if (saving.current || !valid) return false; // a second tap sends nothing (E-4.2)
    // A saved entry would lose the photo being uploaded.
    if (meal && uploading) {
      toast({ text: t('capture.uploading') });
      return false;
    }
    saving.current = true;
    setStatus('saving');
    const at = date ? pastAt() : now();
    try {
      if (meal) {
        await onPatch?.(patchOf());
        return true;
      }
      const food = items.filter((_, i) => !isDrink(rows[i]!));
      await onSave(
        {
          clientId,
          eatenAt: at.toISOString(),
          tzOffsetMin: offsetAt(at),
          localDate: date ?? entryDay(at, offsetAt(at), day),
          mealType,
          ...(photo && 'id' in photo && { photoId: photo.id }),
          // Entered by hand because of the AI, with a photo: recalculable later (5.6).
          ...(manual &&
            manual !== 'user' &&
            manual !== 'demo' &&
            photo && { recalcOffer: true }),
          // The server records the model that answered the refine (a fallback, say).
          ...(recalced && { refineSessionId: refine.sessionId }),
          // The moment of «Save»; the queue sends this very value later (ADR-0032 §2).
          loggedAt: now().toISOString(),
          items: food,
        },
        photo && 'blob' in photo ? photo.blob : undefined,
        rows.flatMap((r, i) => {
          const item = items[i]!;
          // A quick dish is never a drink: it has no volume.
          if (!isDrink(r) || item.source === 'quick') return [];
          const own = linkedDrink(r);
          const { photo, ...d } = drinkOf(
            item,
            illustrationOf(r),
            own ? !own.countsWater : r.alcohol,
          );
          return [
            r.drinkId
              ? { ...d, drinkKey: `custom:${r.drinkId}`, snapshot: photo }
              : { ...d, photo },
          ];
        }),
      );
      return true;
    } catch {
      saving.current = false;
      setStatus('error');
      return false;
    }
  }

  /** Where focus goes after «Split»: its button or «⋯», the row's pencil, or the dish with parts. */
  const splitOpener = (target: string) => {
    const part = shownRows.current.find((r) => r.partOf?.id === target);
    return {
      selector:
        target === 'meal'
          ? splitButton
          : part
            ? `[data-dish~="${part.id}"] .dish-group__toggle`
            : `[data-row="${target}"] .dish-row__edit`,
    };
  };

  /** A target of `splitting` as the server knows it, and back. */
  const dishOf = (target: string): SplitInput['dish'] =>
    target === 'meal'
      ? undefined
      : groupOf(target)
        ? { partOfId: target }
        : rows.findIndex((r) => r.id === target);
  const targetOf = (dish: SplitInput['dish']) =>
    dish === undefined
      ? 'meal'
      : typeof dish === 'object'
        ? dish.partOfId
        : shownRows.current[dish]?.id;

  const openSheet = (target: string) => {
    share.setOpen(true);
    setSplitting(target);
  };
  const openSplit = (target: string) => {
    const dish = dishOf(target);
    // Recognized again from the photo, the entry is the whole: taking back would count the part twice.
    const splits =
      meal && sharing && isPart
        ? relatedSplits(
            sharing.splits,
            { clientId: meal.clientId, items: rows.map(itemOf) },
            dish,
            Date.now(),
          )
        : [];
    if (splits.length) setAgainAsk({ dish, splits });
    else openSheet(target);
  };
  const againRows = againAsk
    ? againAsk.dish === undefined
      ? rows
      : rows.filter((r, i) =>
          typeof againAsk.dish === 'object'
            ? r.partOf?.id === againAsk.dish.partOfId
            : i === againAsk.dish,
        )
    : [];
  /** The question closed without a sheet: the focus where «Split» was pressed. */
  const focusAgain = (dish: SplitInput['dish']) =>
    setFocusOn(splitOpener(targetOf(dish) ?? 'meal'));
  async function takeBackAndSplit({
    dish,
    splits,
  }: NonNullable<typeof againAsk>) {
    const added = await share.restoreAll(splits, (saved) =>
      flushSync(() => {
        if (saved) showStored(saved);
        setAgainAsk(null);
      }),
    );
    const target = targetOf(dish);
    // The given part of this dish is another row now: a split would share only what was left.
    const apart = added && dish !== undefined;
    if (apart) toast({ text: t('split.restored_dish_pick') });
    if (added === undefined || apart || !target) focusAgain(dish);
    else openSheet(target);
  }
  const closeSplit = () => {
    share.setOpen(false);
    setFocusOn(splitOpener(splitting!));
    setSplitting(null);
  };

  /** The meal as stored in place of the screen's own state, which was saved or undone. */
  const showStored = (saved: Meal) => {
    showSaved(saved);
    // An older «Undo» would bring the whole back into an entry marked as a part.
    refine.undo();
    setApplied(null);
    setRecalced(false);
    setRescanned(false);
    setStatus('idle');
  };

  const share = useShare({
    sharing,
    saving,
    saveEdits: async () => {
      const patch = patchOf();
      const saved = patch && (await onSplit?.(patch));
      if (saved) flushSync(() => showStored(saved));
    },
    show: (saved) => flushSync(() => showStored(saved)),
    close: (saved) => {
      flushSync(() => {
        if (saved) showStored(saved);
        setSplitting(null);
      });
      if (splitting) setFocusOn(splitOpener(splitting));
    },
    focusSplit: (id) => setFocusOn({ selector: `[data-split="${id}"]` }),
    focusAfter: (ids) => {
      const row = ids
        .map((id) => `[data-split="${id}"]`)
        .find((s) => document.querySelector(s));
      setFocusOn({ selector: row ?? splitButton });
    },
    toastKey: meal ? splitToastKey(meal.clientId) : '',
  });

  /** «Keep my share»: saved at once with the screen's other edits; «Undo» brings the dishes back (AC-C.2). */
  async function keepShare(parts: number, mine: number) {
    const target = splitting;
    const kept = splitItems(toSplit.map(itemOf), parts, mine);
    if (!kept || !target || !onSplit || saving.current) return;
    // A try without an answer went through after all, or the meal was edited elsewhere: not twice.
    const { attempt } = share.frozen ?? {};
    if (attempt && meal?.editRev !== attempt.baseRev) return share.changed();
    const mineOf = new Map(toSplit.map((r, i) => [r.id, kept.mine[i]!]));
    const before = { items, split: isPart };
    saving.current = true;
    try {
      const patch = patchOf();
      // Recognized again: the server learns of the whole first, then of its part (ADR-0093 §7).
      const apart = patch?.split === false;
      if (apart && !(await onSplit(patch))) return;
      const saved = await onSplit({
        ...(!apart && patch),
        items: rows.map((r, i) => mineOf.get(r.id) ?? items[i]!),
        split: true,
      });
      if (!saved) return;
      // The sheet closes first, or the toast lands in it and goes with it.
      flushSync(() => {
        showStored(saved);
        setSplitting(null);
      });
      toast({
        text: t('split.done'),
        key: splitToastKey(saved.clientId),
        ms: UNDO_MS,
        action: {
          label: t('common.undo'),
          onClick: () => {
            const part = rows.find((r) => r.id === target)?.partOf;
            if (part) openDish(part.id);
            setFocusOn(splitOpener(target));
            // Rejects only when the database is closed by a sign-out or user switch.
            onSplit(before).catch(() => {});
          },
        },
      });
    } catch {
      setStatus('error');
    } finally {
      saving.current = false;
      setSplitting(null);
      setFocusOn(splitOpener(target));
    }
  }

  const canRefine = !!recognition && recognition !== 'not_configured';
  // Refine can't run now: Save stays primary and the dialog says why (OCT-776 1.4).
  const refineWaits = !online || refine.limitReached;
  const unsentText = canRefine && !working && !!refineText.trim();
  // A new meal asks while there are dishes, edited or not (4.7, AC-3.12); a saved one only after
  // edits (6.8) or with text typed in Refine and not sent (OCT-1577).
  useDirty(
    meal ? dirty || unsentText : rows.length > 0,
    async () => {
      const ok = await save();
      // Dropped, as the dialog said: nothing is left to ask about.
      if (ok) setRefineText('');
      return ok;
    },
    meal
      ? dirty
        ? {
            title: t('edit.leave_existing.title'),
            body: t(
              unsentText
                ? 'edit.leave_existing.body_text'
                : 'edit.leave_existing.body',
            ),
          }
        : {
            title: t(
              refineWaits
                ? 'edit.refine.unsent.blocked_title'
                : 'edit.refine.unsent.title',
            ),
            body: t(
              !online
                ? 'edit.refine.unsent.close_offline'
                : refine.limitReached
                  ? 'edit.refine.unsent.close_limit'
                  : 'edit.refine.unsent.close_body',
            ),
            unsent: {
              quote: refineText.trim(),
              leave: t('edit.refine.unsent.close'),
              send: refineWaits
                ? undefined
                : { label: t('edit.refine.refine'), run: () => sendText() },
              stay: () => setFocusOn({ selector: '.refine__input' }),
            },
          }
      : {
          title: t('edit.leave.title'),
          body: t(dishes.length ? 'edit.leave.body' : 'edit.leave.body_manual'),
        },
  );

  // Once per recalculation: StrictMode runs effects twice, the ref outlives that.
  const recalcToast = useRef(false);
  useEffect(() => {
    if (!recalc?.dishes || recalcToast.current) return;
    recalcToast.current = true;
    toast({
      text: t('recalc.done'),
      ms: 5000,
      action: {
        label: t('recalc.undo'),
        // Back to the draft right before the recalculation, edits included (OCT-62 design).
        onClick: () => {
          const { rows: before, waiting: ids } = recalc.draft;
          setRows(before);
          // Leaving for the recalculation dropped their lookup.
          const unasked = before.filter((r) => ids?.includes(r.id));
          if (unasked.length) findHints('ai', unasked);
          setRecalced(false);
          setRescanned(false);
        },
      },
    });
  }, []);

  // Runs after the sheet's cleanup, which returns focus to its (possibly deleted) opener.
  useEffect(() => {
    const id = focusRow.current;
    const el =
      id &&
      // A part of a folded dish: the dish itself.
      (document.querySelector<HTMLElement>(
        `[data-row="${id}"] .dish-row__edit`,
      ) ??
        document.querySelector<HTMLElement>(
          `[data-dish~="${id}"] .dish-group__toggle`,
        ));
    // A late history answer's effect can run between «Undo» and its render: keep the target until the row is there.
    if (!el) return;
    focusRow.current = null;
    el.focus();
  }, [rows]);

  const busy = status === 'saving' || share.busy;
  // Without anything to send a saved meal has «Done» in place of Save (OCT-1577). A refused one is
  // sent again even unchanged.
  const saves = !meal || dirty || !!refused || busy || uploading;
  // «Cancel» goes together with Save: focus must not go with it.
  const cancelBox = useRef<HTMLSpanElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!saves && cancelBox.current?.contains(document.activeElement))
      mainButton.current?.focus();
  }, [saves]);
  // Said once when an edit brings Save or takes it away. Not after a split or a sync, which change
  // `initial`: those have their own toast.
  const [said, setSaid] = useState<'unsaved' | 'clean' | null>(null);
  const before = useRef({ dirty, initial });
  useEffect(() => {
    const was = before.current;
    before.current = { dirty, initial };
    if (was.dirty === dirty) return;
    setSaid(was.initial !== initial ? null : dirty ? 'unsaved' : 'clean');
  }, [dirty, initial]);

  // Save from the button or ⌘/Ctrl+Enter must not drop unsent Refine text (OCT-776);
  // the leave guard's Save keeps calling save() directly.
  function trySave() {
    if (canRefine && !working && refineText.trim()) setUnsent(true);
    else void save();
  }
  const onEnter = saves ? trySave : () => void (locked || onClose());
  const keys = useRef({ onEnter, onClose });
  keys.current = { onEnter, onClose };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        keys.current.onEnter();
      } else if (e.key === 'Escape' && !e.defaultPrevented) {
        // The leave guard asks (4.7); the same press would close its question at once.
        e.preventDefault();
        keys.current.onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const openPicker = (event: MouseEvent<HTMLInputElement>) => {
    try {
      event.currentTarget.showPicker(); // desktop Chrome: a click alone only focuses
    } catch {
      // No showPicker, or no user activation: the native behaviour stays.
    }
  };
  const timeOf = (at: Date) =>
    new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(at);
  const dateOf = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  const yesterday = entryDay(opened, offsetAt(opened), 'yesterday');
  const title = meal
    ? t('edit.title_existing', {
        meal: t(`meal.type.${mealType}`),
        date: dateOf((when || initial.when).slice(0, 10), {
          day: 'numeric',
          month: 'short',
        }),
      })
    : date
      ? t('edit.title', {
          day: dateOf(date, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }),
          time: timeOf(pastAt()),
        })
      : t('edit.title', {
          // The real day: which day the snack counts toward is the segment's job (OCT-166).
          day: t('day.today'),
          time: timeOf(opened),
        });
  const editingRow = rows.find((r) => r.id === editing);
  const editingDish = groupOf(editing);
  const editingPart = groups.some(
    (g) => g.partOf && g.at.some((i) => rows[i] === editingRow),
  );
  const offer = !!meal?.recalcOffer && !!onRecalc && !recalced;
  // A photo the server keeps: a slot photo too (AC-4.1); a queued one is not there yet.
  const serverPhoto =
    photo && 'id' in photo && !photoGone ? photo.id : undefined;
  const queued = !!photo && 'blob' in photo;
  const vision = recognition === 'ready' && !noVision;
  const packRead = usePackRead();
  const canAgain = canRefine && vision && !!serverPhoto;
  const aiRows = rows.some((r) => r.source === 'ai');
  // Package numbers: where they come from (OCT-313 §2).
  const packageOf = (row: Row) => {
    if (row.source !== 'barcode' && row.source !== 'label') return undefined;
    const code = row.original.barcode ?? null;
    const product = code ? products?.get(code) : undefined;
    const mine =
      row.source === 'barcode' &&
      (row.original.from === 'mine' || !!product?.savedAt);
    return {
      kind: mine ? ('mine' as const) : row.source,
      code,
      servingG: product?.servingG,
      savedAt: product?.savedAt,
    };
  };
  const mixed = aiRows && rows.some((r) => packageOf(r));
  // A found product, with what was typed in the sheet: counted in shares (OCT-380 1.1, 3.2).
  const shareOf = (row: Row) => {
    const onTheFly = aiPackProduct(row);
    if (onTheFly)
      return {
        product: onTheFly,
        amount: row.amount ?? aiPackAmount(onTheFly, row.grams ?? row.shown),
      };
    if (row.source !== 'barcode' && row.source !== 'manual') return undefined;
    const found = row.original.barcode
      ? products?.get(row.original.barcode)
      : undefined;
    if (!found) return undefined;
    const product = { ...found, ...row.pack };
    const d = defaultAmount(product);
    // Not stored with the meal (AC-3.7): grams equal to the default read as it.
    const amount: Amount =
      row.amount ??
      (row.grams === amountGrams(product, d)
        ? d
        : { mode: 'weight', value: row.grams ?? row.shown });
    return { product, amount };
  };
  // Reading a label needs a vision model (AC-4.7): without one, no label button.
  const orphanCode =
    vision &&
    codes.find(
      (c) =>
        c.result.product?.kcal100 === null &&
        !rows.some((r) => r.original.barcode === c.code),
    )?.code;
  const remembered = items.filter(remembers);
  // ADR-0052 §5: only a fallback is named; a saved meal by its source and its dishes' model.
  const by = meal
    ? {
        source: meal.aiSource,
        model: meal.items.find((i) => i.aiModel)?.aiModel,
      }
    : answeredBy;
  const aiNote =
    by?.model &&
    (by.source === 'server_fallback'
      ? t('edit.ai_fallback', { model: by.model })
      : by.source === 'server_for_own'
        ? t('edit.ai_server_backup', { model: by.model })
        : null);
  const refineOff = !online || locked || refine.limitReached;
  // An answer of the AI on its way would overwrite the split dishes; an invalid weight has no share.
  const splitOff = locked || uploading || busy;
  /** From a dish's sheet, which replaces that dish's own invalid weight. */
  const splitOffFor = (...own: Row[]) =>
    splitOff ||
    !when ||
    rows.some((r) => !own.includes(r) && r.grams === null && forAi(r)) ||
    groups.some(
      (g) =>
        g.partOf &&
        weightOf(g).grams === null &&
        !g.at.some((i) => own.includes(rows[i]!)),
    );
  // A question with a deleted recipe may be gone: shown ones only (E-2.b).
  // A drink entry takes nothing from cooked.
  const shown = rows.map((r) =>
    shownQuestion(r, known, isDrink(r) ? [] : pots),
  );
  const unanswered = (i: number) => !!shown[i] && shown[i].chosen === undefined;
  const wholeOf = (g: Group) => {
    const q = g.partOf && g.at.map((i) => rows[i]!.whole).find(Boolean);
    return q ? shownOptions(q, known, pots) : null;
  };
  const wholeAsked = (g: Group) => {
    const q = wholeOf(g);
    return !!q && q.chosen === undefined;
  };
  const asked =
    rows.filter((_, i) => unanswered(i)).length +
    groups.filter(wholeAsked).length;
  const chips = (options: ShownQuestion['options']) =>
    options.map(({ label, recipe, pot, drink, ml }) => {
      if (pot) {
        const when = cookedWhen(pot.dish.cookedAt, opened);
        const who = pot.person === undefined ? undefined : pot.whose;
        return {
          label,
          icon: 'pot' as const,
          hint: t('edit.question.cooked', { when }),
          ...(who
            ? {
                whose: t('fridge.history.whose', { name: who }),
                spoken: t('edit.question.cooked_whose_label', {
                  name: label,
                  when,
                  who,
                }),
              }
            : {
                spoken: t('edit.question.cooked_label', { name: label, when }),
              }),
        };
      }
      if (recipe) {
        const k = t('recipes.per100', { k: num(per100(recipe).kcal) });
        const who = recipe.author;
        return {
          label,
          icon: 'recipe' as const,
          ...(who === undefined
            ? {
                hint: t('edit.question.recipe', { per100: k }),
                spoken: t('edit.question.recipe_label', {
                  name: label,
                  per100: k,
                }),
              }
            : {
                hint: t('edit.question.author', { who, per100: k }),
                spoken: t('edit.question.author_label', {
                  name: label,
                  who,
                  per100: k,
                }),
              }),
        };
      }
      if (!drink) return { label };
      if (ml === undefined)
        return {
          label,
          hint: t('edit.question.photo_only'),
          spoken: t('edit.question.photo_only_label', { name: label }),
        };
      const amount = volume.text(ml);
      return {
        label,
        hint: t(`edit.question.${drink}`, { amount }),
        spoken: t(`edit.question.${drink}_label`, { name: label, amount }),
        ...(drink === 'own' && { icon: 'own' as const }),
      };
    });

  /** A dish as the sum of its parts; ml count as grams (E-3). */
  const groupDish = ({ partOf, at }: Group) => {
    const parts = at.map((i) => items[i]!);
    return {
      name: partOf!.name,
      illustration: partOf!.illustration,
      grams: at.reduce((s, i) => s + rows[i]!.shown, 0),
      ...sumDay(parts),
      // The least sure part speaks for the dish; another barcode read on a package is «check» too.
      confidence: Math.min(
        ...at.map((i) => {
          const item = items[i]!;
          if (rows[i]!.original.alt) return 0;
          return 'confidence' in item ? (item.confidence ?? 1) : 1;
        }),
      ),
    };
  };
  const mayContainOf = (at: number[]) => {
    const marks = at.flatMap((i) => markOf(rows[i]!) ?? []);
    return marks.length
      ? {
          items: [...new Set(marks.flatMap((m) => m.items))],
          allergy: marks.some((m) => m.allergy),
        }
      : undefined;
  };
  const groupMark = (at: number[]) => {
    const marks = at.map((i) => applied?.marks[rows[i]!.id]?.kind);
    if (marks.every((k) => k === 'new')) return 'new';
    return marks.some(Boolean) ? 'changed' : undefined;
  };
  const toggleDish = (g: Group) => {
    const id = g.partOf!.id;
    if (!openDishes.has(id)) return openDish(id);
    const invalid = invalidIn(g);
    if (invalid !== undefined)
      return setFocusOn({
        selector: `${invalid} [aria-invalid="true"]`,
      });
    setOpenDishes((s) => new Set([...s].filter((o) => o !== id)));
  };
  /** Opens the dish at the first part without an answer, on the checked option (AC-B.4). */
  const showQuestions = (g: Group) => {
    openDish(g.partOf!.id);
    setFocusOn({
      selector: `[data-row="${rows[g.at.find(unanswered)!]!.id}"] [role="radio"][aria-checked="true"]`,
      row: true,
    });
  };
  // «Other…» needs a request: offline or at the limit it says why (OCT-234 H.8).
  const otherOff = !online
    ? t('edit.refine.offline')
    : refine.limitReached
      ? t('edit.refine.limit')
      : refineError === 'ai_quota_exceeded' ||
          refineError === 'too_many_attempts'
        ? t('edit.refine.err.quota.title')
        : undefined;
  const sendText = () =>
    void sendRefine({
      mode: 'refine',
      ...(vision && serverPhoto && { photoId: serverPhoto }),
      text: refineText.trim(),
      dishes: toRequest(rows),
    });
  const closeUnsent = () => {
    setUnsent(false);
    setFocusOn({ selector: '.refine__input' });
  };
  const again = () =>
    ifWhole(
      () =>
        void sendRefine({
          mode: 'again',
          photoId: serverPhoto,
          text: refineText.trim(),
          dishes: requestDishes('again', rows),
        }),
    );
  const refineErrorBanner = refineError && (
    <RefineError
      code={refineError}
      source={
        refine.state.status === 'error' ? refine.state.aiSource : undefined
      }
      keyRejected={refine.state.status === 'error' && refine.state.keyRejected}
      // The list may have changed since: send it as it is now, `ref` points into it.
      onRetry={() =>
        lastRefine.current &&
        void sendRefine({
          ...lastRefine.current,
          dishes: requestDishes(lastRefine.current.mode, rows),
        })
      }
    />
  );
  const startRecalc = () =>
    ifWhole(() => {
      onRecalc?.({
        rows,
        mealType,
        when,
        waiting: rows
          .filter((r) => waiting.current.get(r.id) === r.original.name)
          .map((r) => r.id),
      });
    });
  const pickingRow = rows.find((r) => r.id === picking);
  const pickingDish = groupOf(picking)?.partOf;
  /** Under a dish with parts, folded or open: its question and «Same as last time». */
  const dishQuestion = (g: Group) => {
    const q = wholeOf(g);
    return (
      q && (
        <Question
          text={t('edit.group.what')}
          options={chips(q.options)}
          keys={q.at}
          guess={q.guess}
          chosen={q.chosen}
          onChoose={(o) => answerDish(g, q, o)}
          onOther={() => other(g.partOf!.name)}
          otherOff={otherOff}
        />
      )
    );
  };
  const dishHint = (g: Group) => {
    const last = lastOf(g);
    if (!last) return null;
    const date = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
    })
      .format(new Date(last.prev.eatenAt))
      .replace(' ', '\u00a0');
    return (
      <DishGroupHint
        date={date}
        grams={last.grams}
        kcal={last.kcal}
        units={units}
        onApply={() =>
          replaceDish(
            g,
            previousRows(last.prev, rows[g.at[0]!]!.partOf),
            t('edit.group.last_applied', { date }),
          )
        }
        onKeep={() => {
          // The strip unmounts with the focused button, so focus goes back to the dish.
          document
            .querySelector<HTMLElement>(
              `[data-dish~="${rows[g.at[0]!]!.id}"] .dish-group__toggle`,
            )
            ?.focus();
          setLastDone((s) => new Set(s).add(lastKey(g)));
        }}
      />
    );
  };
  /** An ordinary row or a part: the same row either way (AC-B.3). */
  const dishRow = (i: number, hints = true) => {
    const row = rows[i]!;
    const item = items[i]!;
    const share = shareOf(row);
    const fromReady = switchOf(row);
    return (
      <li key={row.id} data-row={row.id}>
        <DishRow
          dish={{
            ...item,
            readySwitch: !!fromReady,
            grams: row.grams,
            ...(item.source !== 'quick' && {
              confidence: item.confidence,
            }),
            mine: packageOf(row)?.kind === 'mine',
            check: !!row.original.alt,
            illustration: illustrationOf(row),
          }}
          mayContain={markOf(row)}
          units={units}
          onGramsChange={(g) => setGrams(i, g)}
          edible={row.edible}
          onRelink={() => {
            setApplied(null);
            setRows((rs) => rs.map((r) => (r.id === row.id ? relink(r) : r)));
          }}
          share={
            share && {
              ...share,
              onChange: (a) => setGrams(i, amountGrams(share.product, a), a),
            }
          }
          onEdit={() => setEditing(row.id)}
          onDelete={() => remove([row.id])}
          onIllustration={() => {
            setPhotoError(false);
            setPicking(row.id);
          }}
          mark={applied?.marks[row.id]}
          kind={
            chip(row)
              ? {
                  drink: row.drink === true,
                  onToggle: () =>
                    setRows((rs) =>
                      rs.map((r) =>
                        r.id === row.id ? { ...r, drink: !r.drink } : r,
                      ),
                    ),
                }
              : undefined
          }
        >
          {onSaveDrink && isDrink(row) && row.source !== 'quick' && (
            <SaveDrinkButton
              saved={
                !!linkedDrink(row) ||
                !!findOwnDrink(row.original.name, ownDrinks)
              }
              name={row.original.name}
              onClick={() => setToDrink(row)}
            />
          )}
          {shown[i] && (
            <Question
              text={shown[i].text}
              options={chips(shown[i].options)}
              keys={shown[i].at}
              guess={shown[i].guess}
              chosen={shown[i].chosen}
              onChoose={(o) => answerRow(row, shown[i]!, o)}
              app={shown[i].app}
              onOther={() => other(row.original.name)}
              otherOff={otherOff}
            />
          )}
          {fromReady && (
            <ReadySwitch
              ready={fromReady.pot}
              on={fromReady.on}
              name={row.original.name}
              grams={row.shown}
              givenG={row.givenG}
              saved={meal?.items.some(
                (i) =>
                  i.readyDishId === row.readyDishId &&
                  i.name === row.original.name &&
                  i.grams === row.shown &&
                  (i.givenG ?? 0) === (row.givenG ?? 0),
              )}
              unit={row.original.unit}
              units={units}
              now={opened}
              onChange={(on) => {
                setApplied(null);
                setRows((rs) =>
                  rs.map((r) =>
                    r.id !== row.id
                      ? r
                      : on
                        ? takeReady(r, fromReady.pot.dish)
                        : leaveReady(r, fromReady.recipe),
                  ),
                );
              }}
            />
          )}
        </DishRow>
        {row.recipe ? (
          <RecipeHint
            recipe={row.recipe}
            onApply={() => applyRecipe(row, row.recipe!)}
            onKeep={() => keepEstimate(row.id)}
          />
        ) : (
          // The whole's weight in a part would count the given food twice.
          !isPart &&
          hints &&
          row.previous &&
          !sameAsPrevious(row, row.previous) && (
            <HistoryHint
              eatenAt={row.previous.eatenAt}
              grams={row.previous.grams}
              unit={row.previous.unit}
              kcal={row.previous.kcal}
              illustration={row.previous.illustration}
              units={units}
              onApply={() => applyPrevious(row, row.previous!)}
              onKeep={() => keepEstimate(row.id)}
            />
          )
        )}
        {vision && row.original.check && row.original.barcode && (
          <NoKcalHint
            busy={packages.reading}
            onShoot={() => packages.shootLabel(row.original.barcode!)}
          />
        )}
      </li>
    );
  };

  // A meal with a photo has one (AC-4.3); a saved one takes it online only (OCT-126).
  const photoActions = !photo && !uploading && (!meal || online);
  const takePhoto = (input: typeof photoInput) => () => {
    photoRow.current = picking;
    setPhotoError(false);
    setPicking(null);
    input.current?.click();
  };

  return (
    <div className="meal-edit">
      <OfflineBar variant={useBarVariant()} />
      <div className="meal-edit__window" ref={keepFocusInView}>
        {meal && (onRecipe || onCopy || (accepted && onSplit)) ? (
          // OCT-160 3.6: «⋯» on the right, so «×» moves to the left.
          <NavBar
            title={title}
            start={{ icon: X, label: t('common.close'), onClick: onClose }}
            action={{
              icon: Ellipsis,
              label: t('meal.menu'),
              onClick: () => setMenu(true),
            }}
          />
        ) : (
          <NavBar
            title={title}
            action={{ icon: X, label: t('common.close'), onClick: onClose }}
          />
        )}
        <Sheet open={menu} title={title} onClose={() => setMenu(false)}>
          <List>
            {onRecipe && (
              <ListRow
                icon={<ChefHat />}
                // An empty meal has nothing to make a recipe of.
                disabled={!items.length}
                onClick={() => {
                  if (!items.length) return;
                  setMenu(false);
                  // From the dishes on screen, edits included; the leave guard asks about them.
                  onRecipe(
                    recipeFromMeal({
                      mealType,
                      localDate: (when || initial.when).slice(0, 10),
                      items: items.map((i) =>
                        i.source === 'quick' ? { ...i, grams: null } : i,
                      ),
                    }),
                  );
                }}
              >
                {t('meal.save_as_recipe')}
              </ListRow>
            )}
            {onCopy && (
              <ListRow
                icon={<Copy />}
                description={t('meal.copy_sub')}
                chevron
                onClick={() => {
                  setMenu(false);
                  onCopy();
                }}
              >
                {t('meal.copy_to')}
              </ListRow>
            )}
            {accepted && onSplit && (
              <ListRow
                icon={<ChartPie />}
                chevron
                disabled={splitOff || !valid}
                onClick={() => {
                  if (splitOff || !valid) return;
                  setMenu(false);
                  openSplit('meal');
                }}
              >
                {t('split.action')}
              </ListRow>
            )}
          </List>
        </Sheet>
        {idea && (
          <div className="meal-edit__error">
            <Banner tone="accent">
              {t('ideas.draft_note', { name: idea })}
            </Banner>
          </div>
        )}
        {manual === 'demo' && (
          <div className="meal-edit__error">
            <Banner tone="notice" title={t('demo.own_photo.title')}>
              {t('demo.own_photo.body')}
            </Banner>
          </div>
        )}
        {manual && manual !== 'user' && manual !== 'demo' && (
          <div className="meal-edit__error">
            <Banner tone="notice">
              {t(
                manual === 'ai_down' || manual === 'offline'
                  ? `manual_dish.${manual}`
                  : `recog.${manual}`,
              )}
            </Banner>
          </div>
        )}
        {offer && (
          <div className="meal-edit__error">
            <Banner
              tone="accent"
              title={t('recalc.banner.title')}
              actions={
                <>
                  <button type="button" onClick={startRecalc} disabled={busy}>
                    {t('recalc.action')}
                  </button>
                  <button type="button" onClick={onDismissRecalc}>
                    {t('recalc.dismiss')}
                  </button>
                </>
              }
            >
              {t('recalc.banner.body')}
            </Banner>
          </div>
        )}
        {refused && (
          <div className="meal-edit__error">
            <Banner tone="danger" title={t('edit.refused.title')}>
              {t(
                // Only the photo upload is refused with a photo_* code.
                refused.startsWith('photo_')
                  ? 'edit.refused.photo'
                  : 'edit.refused.body',
              )}
            </Banner>
          </div>
        )}
        {status === 'error' && (
          <div className="meal-edit__error">
            <Banner tone="danger" title={t('edit.save_err.title')}>
              {t('edit.save_err.body')}
            </Banner>
          </div>
        )}
        {/* An edit made while an offer changes the meal would be lost under the answer: all but
            the offers, whose pressed button keeps the focus, is inert. */}
        <div className="meal-edit__body">
          <aside
            inert={share.busy}
            className={`meal-edit__summary${!meal || photo || uploading ? ' meal-edit__summary--photo' : ''}`}
          >
            {photo ? (
              !photoUrl ? null : brokenUrl === photoUrl ? (
                <div
                  className="meal-edit__thumb meal-edit__thumb--broken"
                  role="img"
                  aria-label={t('edit.photo.unavailable')}
                >
                  <ImageOff aria-hidden="true" />
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="meal-edit__thumb viewer-open"
                    aria-label={t('photoViewer.open')}
                    aria-haspopup="dialog"
                    onClick={() => setViewer(true)}
                  >
                    <img
                      src={photoUrl}
                      alt=""
                      onError={() => setBrokenUrl(photoUrl)}
                    />
                    <ViewerMark />
                  </button>
                  <PhotoViewer
                    open={viewer}
                    onClose={() => setViewer(false)}
                    preview={photoUrl}
                    full={
                      // A queued photo is the original itself; nothing on the server yet.
                      keptUrl ??
                      (photoGone || !serverId
                        ? null
                        : thumbUrl(serverId, 'full'))
                    }
                    title={title}
                    alt={t('photoViewer.alt', { title })}
                  />
                </>
              )
            ) : meal && !uploading ? null : (
              <button
                type="button"
                className="meal-edit__thumb meal-edit__photo-add"
                disabled={uploading}
                aria-busy={uploading || undefined}
                aria-label={t('edit.photo.add_label')}
                onClick={() => photoInput.current?.click()}
              >
                {uploading ? (
                  // Button's spinner, the same on every waiting action.
                  <span className="button__spinner" aria-hidden="true" />
                ) : (
                  <Camera aria-hidden="true" />
                )}
                {t('edit.photo.add')}
              </button>
            )}
            <div className="meal-edit__total tabular-nums">
              <p className="meal-edit__kcal">
                {num(total('kcal'))}{' '}
                <span className="meal-edit__unit">{t('today.kcal')}</span>
                {applied && Math.round(applied.kcalDelta) !== 0 && (
                  <span className="meal-edit__delta">
                    <Badge tone="ok">
                      {applied.kcalDelta > 0 ? '+' : '−'}
                      {num(Math.abs(applied.kcalDelta))}
                    </Badge>
                  </span>
                )}
              </p>
              <p className="meal-edit__macros">
                {(
                  [
                    ['protein', 'proteinG'],
                    ['fat', 'fatG'],
                    ['carbs', 'carbsG'],
                  ] as const
                ).map(([macro, key]) => (
                  <span key={macro}>
                    <i
                      className={`meal-edit__dot meal-edit__dot--${macro}`}
                      aria-hidden="true"
                    />
                    {t(`macro.${macro}`)} {num(total(key))} {t('macro.g')}
                  </span>
                ))}
              </p>
            </div>
            {((onSplit && !accepted) || (onRecalc && !offer && !canAgain)) && (
              <div className="meal-edit__sum-actions">
                {onSplit && !accepted && (
                  <span className="meal-edit__split">
                    <Button
                      variant="tonal"
                      small
                      disabled={splitOff || !valid}
                      onClick={() => openSplit('meal')}
                    >
                      <ChartPie aria-hidden="true" />
                      {t('split.action')}
                    </Button>
                  </span>
                )}
                {onRecalc && !offer && !canAgain && (
                  <span>
                    <Button
                      variant="plain"
                      small
                      onClick={startRecalc}
                      disabled={busy}
                    >
                      {t('recalc.action_photo')}
                    </Button>
                  </span>
                )}
              </div>
            )}
          </aside>
          <div className="meal-edit__main">
            {meal?.from && <SplitFrom name={meal.from.name} />}
            {!!sharing?.splits.length && (
              <SplitList
                splits={sharing.splits}
                mealType={mealType}
                whole={!isPart}
                block={share.busy ? undefined : sharing.block}
                disabled={splitOff || !valid}
                pending={share.pending}
                onRecall={(s) =>
                  isPart && !s.whole ? setRecallAsk(s) : void share.keepMine(s)
                }
                onRestore={(s) => void share.restore(s)}
                onHide={(s) => {
                  if (s.restored || (s.whole && s.status !== 'accepted'))
                    void share.hide(s, false, () => {});
                  else if (isPart || s.status === 'accepted')
                    setHideAsk({ split: s });
                  // Saves the new dishes first: undone later, they would leave a part with no way back.
                  else void share.hide(s, true, () => {});
                }}
              />
            )}
            <div className="meal-edit__rest" inert={share.busy}>
              <MealTypeSegment value={mealType} onChange={setMealType} />
              {late && (
                <div className="meal-edit__day">
                  <Segment
                    label={t('edit.late.label')}
                    options={(['yesterday', 'today'] as const).map((v) => ({
                      value: v,
                      label: t(`edit.late.${v}`),
                    }))}
                    value={day}
                    onChange={setDay}
                  />
                  {day === 'yesterday' && (
                    <p className="meal-edit__note">
                      {t('edit.late.hint', {
                        time: timeOf(opened),
                        // Keep "14 November" on one line.
                        date: dateOf(yesterday, {
                          day: 'numeric',
                          month: 'long',
                        }).replace(' ', '\u00a0'),
                      })}
                    </p>
                  )}
                </div>
              )}
              {(aiRows || canAgain) && (
                // A.1: one line under the meal type, the estimate and «Recognize again» side by side.
                <div className="meal-edit__estimate-row">
                  {aiRows && (
                    <p className="meal-edit__estimate">
                      {mixed && !asked ? (
                        <Barcode aria-hidden="true" />
                      ) : (
                        <Sparkle aria-hidden="true" />
                      )}
                      {asked
                        ? t('edit.question.count', { count: asked })
                        : mixed
                          ? t('edit.package_caption')
                          : t(
                              items.some(
                                (i) => i.source !== 'quick' && i.unit === 'ml',
                              )
                                ? 'edit.estimate_ml'
                                : 'edit.estimate',
                            )}
                    </p>
                  )}
                  {canAgain && (
                    // One tap, no hint needed; the hint goes along when typed.
                    <span className="meal-edit__again">
                      <Button
                        variant="tonal"
                        small
                        disabled={refineOff}
                        onClick={again}
                      >
                        <RefreshCw aria-hidden="true" />
                        {t('edit.refine.again')}
                      </Button>
                    </span>
                  )}
                </div>
              )}
              {meal && (
                // OCT-19 §3.1: the value in the app's language; the native picker covers it transparently.
                <label className="meal-edit__when picker-cover">
                  <Calendar aria-hidden="true" />
                  <span aria-hidden="true">
                    {new Intl.DateTimeFormat(locale, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })
                      .format(new Date(when))
                      // Whole parts stay together; with large text the line breaks only after a comma.
                      .replace(/ /g, '\u00a0')
                      .replace(/,\u00a0/g, ', ')}
                  </span>
                  <input
                    type="datetime-local"
                    aria-label={t('edit.when')}
                    required
                    value={when}
                    max={maxWhen}
                    onClick={openPicker}
                    // A typed future time is pulled back to now (AC-2.9); a cleared field keeps the value.
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v) setWhen(v > maxWhen ? maxWhen : v);
                    }}
                  />
                </label>
              )}
              {meal?.byAssistant && (
                // AC-2.13: only in the opened meal, not in diary lists.
                <p className="meal-edit__by">{t('edit.by_assistant')}</p>
              )}
              {date && (
                // The same trick as a saved meal: the time as in the title, the native picker on top.
                <label className="meal-edit__when picker-cover">
                  <Clock aria-hidden="true" />
                  <span aria-hidden="true">
                    {timeOf(pastAt()).replace(/ /g, '\u00a0')}
                  </span>
                  <input
                    type="time"
                    aria-label={t('edit.time')}
                    required
                    value={eatenTime}
                    onClick={openPicker}
                    // A cleared field keeps the value.
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v) setTime(v);
                    }}
                  />
                </label>
              )}
              {packages.suggest && onOffHint && (
                <OffSuggestCard
                  onEnable={packages.askConsent}
                  onLater={packages.offLater}
                />
              )}
              {orphanCode && (
                // A package without kcal and no dish for it: the label adds one.
                <NoKcalHint
                  busy={packages.reading}
                  onShoot={() => packages.shootLabel(orphanCode)}
                />
              )}
              {rows.some(markOf) && <MayContainDisclaimer />}
              {rows.length > 0 ? (
                // Locked while the AI works: its answer would overwrite an edit (AC-5.2).
                <ul
                  className="meal-edit__list"
                  inert={locked}
                  aria-busy={locked || undefined}
                >
                  {groups.map((g) =>
                    g.partOf ? (
                      <li
                        key={g.partOf.id}
                        // Every part's row id: focus finds the dish of a folded part.
                        data-dish={g.at.map((i) => rows[i]!.id).join(' ')}
                      >
                        <DishGroupRow
                          dish={groupDish(g)}
                          parts={g.at.length}
                          questions={g.at.filter(unanswered).length}
                          more={wholeAsked(g)}
                          question={dishQuestion(g)}
                          hint={dishHint(g)}
                          mayContain={mayContainOf(g.at)}
                          mark={groupMark(g.at)}
                          change={applied?.dishMarks?.[g.partOf.id]}
                          units={units}
                          weight={weightOf(g)}
                          onGramsChange={(grams) =>
                            setDishGrams(g.partOf!.id, grams)
                          }
                          onEdit={() => setEditing(g.partOf!.id)}
                          onDelete={() =>
                            remove(
                              g.at.map((i) => rows[i]!.id),
                              g.partOf!.name,
                            )
                          }
                          onIllustration={() => {
                            setPhotoError(false);
                            setPicking(g.partOf!.id);
                          }}
                          open={openDishes.has(g.partOf.id)}
                          onToggle={() => toggleDish(g)}
                          onQuestions={() => showQuestions(g)}
                        >
                          {g.at.map((i) => dishRow(i, hintsParts(g)))}
                        </DishGroupRow>
                      </li>
                    ) : (
                      dishRow(g.at[0]!)
                    ),
                  )}
                </ul>
              ) : dishes.length > 0 && !meal ? (
                // 4.6: every recognized dish deleted.
                <ScreenState
                  icon={<UtensilsCrossed />}
                  title={t('edit.empty.title')}
                  focusTitle
                  action={
                    <>
                      <Button variant="tonal" onClick={() => setAdding(true)}>
                        {t('edit.add_manual')}
                      </Button>
                      <Button variant="plain" onClick={capture.camera}>
                        {t('common.retake')}
                      </Button>
                    </>
                  }
                >
                  {t('edit.empty.body')}
                </ScreenState>
              ) : (
                <p className="meal-edit__empty">{t('edit.empty_manual')}</p>
              )}
              {aiNote && (
                <p className="meal-edit__estimate">
                  <Repeat aria-hidden="true" />
                  {aiNote}
                </p>
              )}
              {remembered.map((item, i) => (
                // AC-4.5: saved with its barcode, found at once next time.
                <p key={i} className="meal-edit__estimate">
                  <Bookmark aria-hidden="true" />
                  {t('edit.remember', { name: item.name })}
                </p>
              ))}
              {(rows.length > 0 || dishes.length === 0) && (
                <Button
                  variant="plain"
                  disabled={locked}
                  onClick={() => setAdding(true)}
                >
                  <Plus aria-hidden="true" className="meal-edit__add-icon" />
                  {t('edit.add_manual')}
                </Button>
              )}
            </div>
          </div>
        </div>
        <footer className="meal-edit__footer" ref={bottomBar}>
          {meal && (
            <p className="sr-only" role="status">
              {said && t(`edit.status.${said}`)}
            </p>
          )}
          {canRefine && (
            <RefineBar
              value={refineText}
              onChange={(v) => {
                setRefineText(v);
                // D.5: the banner goes once the text is edited.
                if (refineError) refine.cancel();
              }}
              textOnly={!serverPhoto}
              onRefine={sendText}
              onAgain={canAgain ? again : undefined}
              busy={
                working ? (refine.state.status as 'busy' | 'slow') : undefined
              }
              mode={lastRefine.current?.mode}
              onCancel={refine.cancel}
              disabled={!online || refine.limitReached}
              note={
                !online ? (
                  queued ? (
                    <>
                      <Clock aria-hidden="true" />
                      {t('edit.refine.queued')}
                    </>
                  ) : (
                    <>
                      <WifiOff aria-hidden="true" />
                      {t('edit.refine.offline_save')}
                    </>
                  )
                ) : refine.limitReached ? (
                  <span className="refine__note-status" role="status">
                    <Ban aria-hidden="true" />
                    {t('edit.refine.limit')}
                  </span>
                ) : photoGone ? (
                  <>
                    <ImageOff aria-hidden="true" />
                    {t('edit.refine.gone')}
                  </>
                ) : undefined
              }
              error={refineErrorBanner}
              result={
                applied && refine.canUndo
                  ? {
                      kcalDelta: applied.kcalDelta,
                      removed: applied.removed,
                      onUndo: undoRefine,
                      answered: applied.answered,
                      byRecipe: applied.byRecipe,
                      byOwn: applied.byOwn,
                    }
                  : undefined
              }
            />
          )}
          {/* With the refine field its note already says it (OCT-283). */}
          {!online && !canRefine && (
            <p className="meal-edit__note">{t('edit.offline_note')}</p>
          )}
          <div className="meal-edit__actions button-row">
            <span className="meal-edit__cancel" ref={cancelBox} hidden={!saves}>
              <Button variant="plain" onClick={onClose}>
                {t('common.cancel')}
              </Button>
            </span>
            {meal && rows.length === 0 ? (
              // Every dish deleted: the entry itself goes (E-2.3).
              <Button variant="danger" onClick={onDelete}>
                {t('edit.delete_entry')}
              </Button>
            ) : (
              <Button
                ref={mainButton}
                variant={
                  !saves || (unsentText && !refineWaits) ? 'tonal' : undefined
                }
                onClick={
                  saves
                    ? trySave
                    : () => {
                        // The second tap on a sheet's button must not close the screen.
                        if (!justClosed()) onClose();
                      }
                }
                disabled={!valid || locked}
                loading={busy || (!!meal && uploading)}
              >
                {t(
                  busy
                    ? 'edit.saving'
                    : !saves
                      ? 'common.done'
                      : status === 'error'
                        ? 'common.retry'
                        : 'edit.save',
                )}
              </Button>
            )}
            {meal && rows.length > 0 && (
              <span className="meal-edit__delete">
                <Button variant="danger-plain" onClick={onDelete}>
                  {t('edit.delete_entry')}
                </Button>
              </span>
            )}
          </div>
        </footer>
      </div>
      <ConfirmDialog
        open={!!wholeAsk}
        tone="primary"
        title={t('recalc.whole.title')}
        body={t('recalc.whole.body')}
        confirmLabel={t('recalc.action')}
        onConfirm={() => {
          setWholeAsk(null);
          wholeAsk?.();
        }}
        onCancel={() => setWholeAsk(null)}
      />
      {toSplit.length > 0 && (
        <SplitSheet
          subject={
            splitting === 'meal'
              ? t(`meal.type.${mealType}`)
              : (splitGroup?.name ?? toSplit[0]!.original.name) ||
                t('quick.untitled')
          }
          items={share.frozen?.items ?? toSplit.map(itemOf)}
          units={units}
          onKeep={(parts, mine) => void keepShare(parts, mine)}
          sending={
            sharing && {
              people: sharing.people,
              connected: sharing.connected,
              notListed: sharing.notListed,
              block: share.busy ? undefined : sharing.block,
              photo: serverId ? { src: previewSrc } : undefined,
              partial: toSplit.length < rows.length,
              busy: share.busy,
              error: share.error,
              onSend: (choice) =>
                void share.send(
                  choice,
                  toSplit.map(itemOf),
                  dishOf(splitting!),
                ),
              onPeople: (add) => {
                closeSplit();
                sharing.onPeople(add);
              },
            }
          }
          onClose={closeSplit}
        />
      )}
      {againAsk && (
        <SplitAgainDialog
          splits={againAsk.splits}
          dish={againAsk.dish !== undefined}
          restKcal={sumDay(againRows.map(itemOf)).kcal}
          block={share.busy ? againAsk.block : sharing?.block}
          pending={share.busy}
          onRestore={() => {
            setAgainAsk({ ...againAsk, block: sharing?.block });
            void takeBackAndSplit(againAsk);
          }}
          onRest={() => {
            const target = targetOf(againAsk.dish);
            setAgainAsk(null);
            if (target) openSheet(target);
          }}
          onCancel={() => {
            setAgainAsk(null);
            focusAgain(againAsk.dish);
          }}
        />
      )}
      {recallAsk && (
        <ConfirmDialog
          open
          tone="primary"
          title={t('split.ask.title')}
          cancelLabel={t('split.ask.cancel')}
          onCancel={() => setRecallAsk(null)}
          {...(sharing?.block && sharing.block !== 'demo'
            ? {
                // The whole cannot come back into an entry the server does not have as it is here.
                stack: true,
                body: t(`split.later.${sharing.block}`),
                confirmLabel: t('split.ask.keep'),
                onConfirm: () => {
                  setRecallAsk(null);
                  void share.keepMine(recallAsk);
                },
              }
            : {
                body: t('split.ask.body'),
                confirmLabel: t('split.restore'),
                onConfirm: () => {
                  setRecallAsk(null);
                  void share.restore(recallAsk);
                },
                secondaryVariant: 'tonal' as const,
                secondaryLabel: t('split.ask.keep'),
                onSecondary: () => {
                  setRecallAsk(null);
                  void share.keepMine(recallAsk);
                },
              })}
        />
      )}
      {hideAsk && (
        <HideDialog
          split={hideAsk.split}
          block={share.busy ? hideAsk.block : sharing?.block}
          pending={share.pending?.action}
          onHide={(takeBack) => {
            setHideAsk({ ...hideAsk, block: sharing?.block });
            void share.hide(hideAsk.split, takeBack, () =>
              flushSync(() => setHideAsk(null)),
            );
          }}
          onCancel={() => {
            setHideAsk(null);
            setFocusOn({ selector: `[data-split="${hideAsk.split.id}"]` });
          }}
        />
      )}
      <ConfirmDialog
        open={unsent}
        tone="primary"
        stack
        quote={refineText.trim()}
        {...(refineWaits
          ? {
              title: t('edit.refine.unsent.blocked_title'),
              body: t(
                online
                  ? 'edit.refine.unsent.limit'
                  : 'edit.refine.unsent.offline',
              ),
              confirmLabel: t('edit.refine.unsent.save_as_is'),
              onConfirm: () => {
                setUnsent(false);
                void save();
              },
            }
          : {
              title: t('edit.refine.unsent.title'),
              body: t('edit.refine.unsent.body'),
              // Only sends: the person sees the result before saving.
              confirmLabel: t('edit.refine.refine'),
              onConfirm: () => {
                setUnsent(false);
                sendText();
              },
              secondaryLabel: t('edit.refine.unsent.save'),
              secondaryVariant: 'tonal' as const,
              onSecondary: () => {
                setUnsent(false);
                void save();
              },
            })}
        onCancel={closeUnsent}
      />
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        data-testid="edit-photo"
        onChange={(e) => void onPhoto(e)}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="edit-camera"
        onChange={(e) => void onPhoto(e)}
      />
      <input
        ref={packages.labelInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="edit-label"
        onChange={(e) => void packages.onLabel(e)}
      />
      <BarcodeConsentSheet
        open={packages.consent}
        onEnable={() => void packages.offEnable()}
        onClose={packages.offLater}
      />
      {toDrink && onSaveDrink && (
        <SaveDrinkSheet
          row={toDrink}
          illustration={illustrationOf(toDrink)}
          shot={photoUrl}
          online={online}
          own={ownDrinks}
          onSave={async (input) => {
            const drink = await onSaveDrink(input);
            const id = toDrink.id;
            // The button that opened the sheet is gone.
            focusRow.current = id;
            // The toast must not land in the closing sheet.
            flushSync(() => {
              setToDrink(null);
              setRows((rs) =>
                rs.map((r) => (r.id === id ? { ...r, drinkId: drink.id } : r)),
              );
            });
            toast({ text: t('water.saved_drink_toast'), ms: 4000 });
          }}
          onClose={() => setToDrink(null)}
        />
      )}
      {(pickingRow || pickingDish) && (
        <IllustrationPicker
          open
          {...(pickingRow
            ? {
                name: pickingRow.original.name,
                current: illustrationOf(pickingRow),
                manual:
                  !!pickingRow.original.illustration ||
                  !!choices?.[nameKey(pickingRow.original.name)],
                onPick: (id) => pickIllustration(pickingRow, id),
                onReset: () => pickIllustration(pickingRow, null),
              }
            : {
                name: pickingDish!.name,
                current: pickingDish!.illustration,
                manual:
                  pickingDish!.illustrationManual ||
                  !!choices?.[nameKey(pickingDish!.name)],
                onPick: (id) => pickDishIllustration(pickingDish!, id),
                onReset: () => pickDishIllustration(pickingDish!, null),
              })}
          onClose={() => {
            setPicking(null);
            photoRow.current = null;
          }}
          {...(photoActions && {
            onCamera: takePhoto(cameraInput),
            onGallery: takePhoto(photoInput),
            photoError,
          })}
          offline={!!meal && !online && !photo && !uploading}
        />
      )}
      {adding && (
        <ManualDishSheet
          units={units}
          microsEnabled={microsEnabled}
          onAdd={addManual}
          lookup={onBarcode}
          barcodePhoto={barcodePhoto}
          barcode={photoCode?.code}
          photoNotFound={photoCode && (photoCode.admin ? 'admin' : 'user')}
          onClose={() => setAdding(false)}
          foods={foods}
          off={off}
          history={history}
          cooked={
            offered?.length && onSaveReady
              ? (name) => (
                  <ReadyBlock
                    ready={offered.filter((r) =>
                      r.dish.name
                        .toLocaleLowerCase()
                        .includes(name.trim().toLocaleLowerCase()),
                    )}
                    title={t('ready.block_today')}
                    recipes={recipes}
                    today={localToday()}
                    units={units}
                    online={online}
                    onSave={onSaveReady}
                    onOpen={(r) => {
                      setAdding(false);
                      setPortion({ ready: r });
                    }}
                  />
                )
              : undefined
          }
          products={products && [...products.values()]}
          recipes={recipes}
          onRecipe={(recipe) => {
            setAdding(false);
            setPortion({ recipe });
          }}
          onQuick={(name) => {
            setAdding(false);
            setQuick(name);
          }}
        />
      )}
      {quick !== null && (
        <QuickKcalSheet
          label={quick}
          onAdd={addQuick}
          onClose={() => setQuick(null)}
        />
      )}
      {portion && (
        <PortionSheet
          open
          recipe={
            portion.recipe ??
            recipes.find((r) => r.id === portion.ready?.dish.recipeId)
          }
          ready={portion.ready}
          online={online}
          units={units}
          onAdd={addRecipe}
          onClose={() => setPortion(null)}
        />
      )}
      {editingDish && (
        <DishGroupSheet
          name={editingDish.partOf!.name}
          grams={weightOf(editingDish).grams ?? weightOf(editingDish).now}
          limits={weightOf(editingDish).limits}
          units={units}
          numbersAt={(grams) =>
            sumDay(
              weigh(editingDish.partOf!.id, grams)
                .rows.filter((r) => r.partOf?.id === editingDish.partOf!.id)
                .map(itemOf),
            )
          }
          onDone={(name, grams) => applyDishSheet(editingDish, name, grams)}
          onSplit={onSplit && (() => openSplit(editingDish.partOf!.id))}
          splitQuiet={accepted}
          splitDisabled={splitOffFor(...editingDish.at.map((i) => rows[i]!))}
          onUngroup={(grams) => ungroup(editingDish, grams)}
          onDelete={() => {
            setEditing(null);
            remove(
              editingDish.at.map((i) => rows[i]!.id),
              editingDish.partOf!.name,
            );
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {editingRow?.source === 'quick' && (
        <QuickKcalSheet
          initial={itemOf(editingRow) as QuickItemInput}
          onAdd={(item) => {
            setEditing(null);
            setApplied(null);
            setRows((rs) =>
              rs.map((r) =>
                r.id === editingRow.id
                  ? { ...r, original: quickRow(item).original }
                  : r,
              ),
            );
          }}
          onSplit={
            onSplit &&
            (() => {
              setEditing(null);
              openSplit(editingRow.id);
            })
          }
          splitQuiet={accepted}
          splitDisabled={splitOffFor(editingRow)}
          onDelete={() => {
            setEditing(null);
            remove([editingRow.id]);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {editingRow && editingRow.source !== 'quick' && (
        <DishSheet
          {...(editingPart && {
            title: t('edit.group.part_title'),
            splitLabel: t('edit.group.part_split'),
            deleteLabel: t('edit.group.part_delete'),
          })}
          original={editingRow.original}
          grams={editingRow.grams ?? editingRow.shown}
          units={units}
          source={
            packageOf(editingRow) ??
            (editingRow.original.alt && {
              kind: 'code',
              code: editingRow.original.barcode ?? null,
            })
          }
          alt={editingRow.original.alt}
          lookup={onBarcode}
          product={shareOf(editingRow)?.product}
          amount={shareOf(editingRow)?.amount}
          edible={editingRow.edible}
          microsSource={microsEnabled ? editingRow.source : undefined}
          find={
            editingRow.source !== 'food' &&
            editingRow.source !== 'barcode' &&
            !editingRow.before
              ? {
                  foods,
                  history,
                  products: products ? [...products.values()] : [],
                  recipes,
                }
              : undefined
          }
          revert={
            editingRow.before && {
              kcal: scaleItem(
                editingRow.before.original,
                editingRow.grams ?? editingRow.shown,
              ).kcal,
              onRevert: () => {
                const { before } = editingRow;
                setEditing(null);
                setApplied(null);
                setRows((rs) =>
                  rs.map((r) =>
                    r.id === editingRow.id
                      ? { ...before!, ...dishFields(rs, r.partOf?.id) }
                      : r,
                  ),
                );
              },
            }
          }
          packMicros={
            microsEnabled ? { read: vision ? packRead : undefined } : undefined
          }
          onDone={(name, grams, replaced, amount, pack, edible, micros100) =>
            applySheet(
              editingRow.id,
              name,
              grams,
              replaced,
              amount,
              pack,
              edible,
              micros100,
            )
          }
          onSplit={
            onSplit &&
            (() => {
              setEditing(null);
              openSplit(editingRow.id);
            })
          }
          splitQuiet={accepted}
          splitDisabled={splitOffFor(editingRow)}
          onDelete={() => {
            setEditing(null);
            remove([editingRow.id]);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** OCT-627 1b–1c: the own-drink sheet filled from a recognised drink row. */
function SaveDrinkSheet({
  row,
  illustration,
  ...rest
}: { row: Row; illustration: IllustrationId } & Omit<
  ComponentProps<typeof CustomDrinkSheet>,
  'draft' | 'recognised'
>) {
  const item = itemOf(row);
  // A drink's grams are its ml (1 ml = 1 g); none: E-2, the totals as recognised.
  const ml = ('grams' in item && item.grams) || null;
  const { kcal, proteinG, fatG, carbsG } = ml ? item : row.original;
  const recognised = { kcal, proteinG, fatG, carbsG, ml };
  return (
    <CustomDrinkSheet
      {...rest}
      draft={
        drinkFromRecognized({
          ...recognised,
          name: item.name,
          illustration,
          countsWater: !row.alcohol,
        }) ?? {
          name: item.name.trim().slice(0, 40),
        }
      }
      recognised={recognised}
    />
  );
}

/** Errors of POST /api/ai/refine (product OCT-232 §6): the list and the text stay. */
function RefineError({
  code,
  source,
  keyRejected,
  onRetry,
}: {
  code: ClientErrorCode;
  source?: AiSource;
  keyRejected: boolean;
  onRetry: () => void;
}) {
  const { t } = useT();
  const [, navigate] = useLocation();
  if (keyRejected)
    return (
      <Banner
        tone="danger"
        title={t('edit.refine.err.key_bad.title')}
        actions={
          <button type="button" onClick={() => navigate(AI_SETTINGS_PATH)}>
            {t('recog.err.ai_settings')}
          </button>
        }
      >
        {t('edit.refine.err.key_bad.body')}
      </Banner>
    );
  if (source === 'own_key' && code === 'ai_quota_exceeded')
    return <Banner tone="warning" title={t('edit.refine.err.key_quota')} />;
  switch (code) {
    case 'ai_quota_exceeded':
    case 'too_many_attempts':
      return (
        <Banner tone="warning" title={t('edit.refine.err.quota.title')}>
          {t('edit.refine.err.quota.body')}
        </Banner>
      );
    case 'ai_invalid_response':
      return <Banner tone="warning" title={t('edit.refine.err.invalid')} />;
    case 'ai_empty_result':
      return <Banner tone="warning" title={t('edit.refine.err.empty')} />;
    case 'ai_no_vision':
      return <Banner title={t('edit.refine.err.no_vision')} />;
    case 'photo_expired':
      return <Banner title={t('edit.refine.gone')} />;
    default:
      return (
        <Banner
          tone="danger"
          title={t(
            source === 'server'
              ? 'edit.refine.err.server_down'
              : 'edit.refine.err.unavailable.title',
          )}
          actions={
            <button type="button" onClick={onRetry}>
              {t('common.retry')}
            </button>
          }
        >
          {t('edit.refine.err.unavailable.body')}
        </Banner>
      );
  }
}

/**
 * MEAL_EDIT_PATH: dishes come in `history.state` from the recognition screen. After a
 * reload the state is gone: recognize the same photo again, the server answers from cache.
 */
export function MealEditRoute() {
  const db = useDb();
  const findHistory = useCallback(
    (q: string) => findHistoryDishes(db, q),
    [db],
  );
  const ready = useReadyDishes();
  const otherRecipes = useOtherRecipes();
  const { person } = useChosenFridge();
  const settings = useSettings();
  const barcodePhoto = useBarcodePhoto(useIngredientPhoto(false));
  const choices = useIllustrationChoices();
  const ownDrinks = useOwnDrinks();
  const { user } = useSession();
  const [, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const photoId = params.get('photo') ?? undefined;
  // Checked like the diary's address: a real past day, else today (AC-2.3).
  const today = localToday();
  const day = diaryDay(params.get('date') ?? today, today);
  const date = day === today ? undefined : day;
  const [state] = useState(() => history.state as MealDraftState | null);
  const codes = (state && 'codes' in state && state.codes) || [];
  // Read once on open, like the hints: «Not now» hides it until the next photo anyway.
  const [offSuggest] = useState(() =>
    showOffSuggest(codes, settings?.offHintAt, new Date()),
  );
  const ai = useAiStatus();
  const recipes = useRecipes();
  const products = useProducts();
  const { t, num } = useT();
  const toast = useToast();
  const written = useRef<{
    mealLost?: boolean;
    drinks?: Awaited<ReturnType<typeof createDrinkEntries>>;
  }>({});
  if (!state && photoId)
    return <Redirect to={`${MEAL_NEW_PATH}?${search}`} replace />;
  // Read once on open: hints are matched then (the local copy answers within a frame).
  if (!recipes) return null;
  return (
    <MealEditScreen
      recipes={recipes}
      otherRecipes={otherRecipes}
      products={products}
      onBarcode={(code) => lookupProduct(db, code)}
      barcodePhoto={barcodePhoto}
      foods={searchFoods}
      off={settings?.offEnabled ? searchOff : undefined}
      history={findHistory}
      ready={ready}
      fridge={person}
      onSaveReady={(id, patch, from) => saveReadyDish(db, patch, id, from)}
      dishes={state && 'dishes' in state ? state.dishes : []}
      answeredBy={state && 'dishes' in state ? state.answeredBy : undefined}
      draft={state?.draft}
      idea={state?.idea}
      defaultMealType={state?.mealType}
      codes={codes}
      offSuggest={offSuggest}
      onOffHint={async (enable) => {
        const offHintAt = new Date().toISOString();
        await patchSettings(
          db,
          enable ? { offEnabled: true, offHintAt } : { offHintAt },
        );
        if (!enable) return [];
        // The server looks up only once the switch got there.
        await flush(db).catch(() => {});
        const unique = [...new Set(codes.map((c) => c.code))];
        return Promise.all(
          unique.map(async (code) => {
            const result = await api(
              `/api/barcodes/${code}`,
              barcodeLookupSchema,
            ).catch(() => null);
            if (result?.product)
              await keepProduct(db, result.product).catch(() => {});
            return result && { code, result };
          }),
        ).then((found) => found.filter((f) => f !== null));
      }}
      questions={state && 'dishes' in state ? state.questions : undefined}
      wholeQuestions={
        state && 'dishes' in state ? state.wholeQuestions : undefined
      }
      manual={state && 'manual' in state ? state.manual : undefined}
      photoBarcode={
        state && 'barcode' in state && state.barcode
          ? { code: state.barcode, admin: user?.role === 'admin' }
          : undefined
      }
      photoId={photoId}
      photoBlob={state && 'manual' in state ? state.photo : undefined}
      recognition={ai.status?.recognition}
      date={date}
      units={settings?.units ?? user?.units ?? 'metric'}
      microsEnabled={settings?.microsEnabled ?? false}
      choices={choices}
      onChoice={(name, id) => void putIllustrationChoice(db, name, id)}
      waterEnabled={settings?.waterEnabled ?? false}
      onSaveDrink={(input) => ownDrinks.save(input)}
      ownDrinks={ownDrinks.own}
      onSave={async (input, photo, drinks = []) => {
        const meal = input.items.length > 0;
        // A retry after a failed step writes only what is not stored yet (OCT-573).
        const done = written.current;
        if (meal && done.mealLost === undefined)
          done.mealLost = (await createMeal(db, input, photo)) === 'noPhoto';
        if (drinks.length && !done.drinks) {
          // The photo is the meal's when there is one, or was when this is a retry (ADR-0091 §4).
          const mine = done.mealLost === undefined;
          const { photoId } = input;
          done.drinks = await createDrinkEntries(
            db,
            drinks.map((d) => ({
              ...d,
              date: input.localDate,
              takenAt: input.eatenAt,
              ...(mine && photoId && { photoId }),
            })),
            mine ? photo : undefined,
          );
        }
        const lost = done.mealLost || done.drinks?.noPhoto;
        const ids = done.drinks?.ids ?? [];
        const undo = {
          label: t('water.undo'),
          onClick: () => {
            for (const id of ids) void deleteDrinkEntry(db, id);
          },
        };
        // A new meal only: an edit of a saved one says nothing (AC-4.5).
        const names = input.items.filter(remembers).map((i) => i.name);
        if (date) navigate(`/diary/${date}`, { replace: true });
        else
          navigate('/', {
            replace: true,
            ...(meal && {
              state: { saved: input.clientId } satisfies TodayState,
            }),
          });
        if (lost)
          toast({
            text: t('today.saved_no_photo'),
            // Drinks only: nothing else on the screen takes them back.
            ...(!meal && { ms: 5000, action: undo }),
          });
        else if (names.length)
          toast({ text: t('today.remembered', { name: names.join(', ') }) });
        // Drinks only: nothing new in the list says where they went (OCT-147 4.5).
        else if (!meal) {
          // What the diary got: the numbers that were on the screen.
          let kcal = 0;
          for (const id of ids)
            kcal += (await db.get('drinkEntries', id))?.kcal ?? 0;
          toast({
            text: t('water.saved_drinks', {
              count: ids.length,
              kcal: num(kcal),
            }),
            icon: <Droplet aria-hidden="true" />,
            ms: 5000,
            action: undo,
          });
        }
      }}
      onClose={() => navigate(state?.back ?? '/')}
    />
  );
}

/**
 * /meal/:clientId — a saved meal from the local copy (ADR-0011); the edit and the delete
 * go through the queue. Back to the meal's own day; a move says where it went (6.7).
 */
export function MealEditExisting({ clientId }: { clientId: string }) {
  const { t, locale } = useT();
  const db = useDb();
  const barcodePhoto = useBarcodePhoto(useIngredientPhoto(false));
  const findHistory = useCallback(
    (q: string) => findHistoryDishes(db, q),
    [db],
  );
  const ready = useReadyDishes();
  const pots = useReadyDishes(undefined, clientId);
  const otherRecipes = useOtherRecipes();
  const { person } = useChosenFridge();
  const settings = useSettings();
  const choices = useIllustrationChoices();
  const { user } = useSession();
  const meal = useMeal(clientId);
  const refused = useMealError(clientId);
  const undo = useUndoDelete();
  const toast = useToast();
  const [, navigate] = useLocation();
  // «What should I fix?» works without a photo too (AC-4.2).
  const ai = useAiStatus();
  const online = useOnline();
  const [recalc] = useState(() => recalcState());
  const recipes = useRecipes();
  const ownDrinks = useOwnDrinks();
  const products = useProducts();
  const [copying, setCopying] = useState(false);
  const dismissToast = useDismissToast();
  const sharing = useSharing(clientId, meal?.from?.personId);
  // The local copy answers within a frame.
  if (meal === undefined || recipes === undefined || !sharing) return null;
  if (!meal || undo.hidden.has(clientId)) return <Redirect to="/" replace />;
  const from = meal.localDate;
  const back = from === localToday() ? '/' : `/diary/${from}`;
  // A fresh «ready» only: the stored answer may be stale (AC-10.7).
  const canRecalc =
    !!meal.photo?.full &&
    online &&
    !ai.loading &&
    ai.status?.recognition === 'ready';
  return (
    <>
      <CopyMeal meal={meal} open={copying} onClose={() => setCopying(false)} />
      <MealEditScreen
        key={meal.clientId}
        meal={meal}
        recipes={recipes}
        ownDrinks={ownDrinks.own}
        products={products}
        onBarcode={(code) => lookupProduct(db, code)}
        barcodePhoto={barcodePhoto}
        foods={searchFoods}
        off={settings?.offEnabled ? searchOff : undefined}
        history={findHistory}
        ready={ready}
        pots={pots}
        otherRecipes={otherRecipes}
        fridge={person}
        onSaveReady={(id, patch, from) => saveReadyDish(db, patch, id, from)}
        refused={refused}
        recalc={recalc}
        recognition={ai.status?.recognition}
        onRecalc={
          canRecalc
            ? (draft) =>
                // Replace: the leave guard lets it pass, the draft rides along (OCT-62 grooming).
                navigate(`/meal/${clientId}/recalc`, {
                  replace: true,
                  state: { draft } satisfies RecalcState,
                })
            : undefined
        }
        onDismissRecalc={() =>
          void patchMeal(db, clientId, { recalcOffer: false })
        }
        dishes={[]}
        units={settings?.units ?? user?.units ?? 'metric'}
        microsEnabled={settings?.microsEnabled ?? false}
        choices={choices}
        onChoice={(name, id) => void putIllustrationChoice(db, name, id)}
        onSave={async () => {}}
        onSplit={async (patch) => {
          dismissToast(copyToastKey(clientId));
          await patchMeal(db, clientId, patch);
          // The whole read off the photo before the split must not come back on a reload.
          if (recalcState()) history.replaceState(null, '');
          return db.get('meals', clientId);
        }}
        sharing={sharing}
        onPatch={async (patch) => {
          if (patch) dismissToast(splitToastKey(clientId));
          // An edited copy is the user's now: «Undo» would take the edit with it.
          if (patch) dismissToast(copyToastKey(clientId));
          // A refused meal is sent again even unchanged: the server may take it now.
          if (patch || refused) await patchMeal(db, clientId, patch ?? {});
          navigate(back, { replace: true });
          const to =
            patch && 'localDate' in patch ? patch.localDate : undefined;
          if (to && to !== from)
            toast({
              text: t('edit.moved', {
                date: new Intl.DateTimeFormat(locale, {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                }).format(new Date(`${to}T00:00:00Z`)),
              }),
              ms: UNDO_MS,
              action: {
                label: t('edit.open'),
                onClick: () => {
                  // The list of sources may have opened again over the first day.
                  requestDialogClose();
                  navigate(`/diary/${to}`);
                },
              },
            });
        }}
        onDelete={() => {
          dismissToast(copyToastKey(clientId));
          dismissToast(splitToastKey(clientId));
          navigate(back, { replace: true });
          undo.remove(meal);
        }}
        // From a list of sources: a real «Back», which opens the list again.
        onClose={() => (opensBack() ? history.back() : navigate(back))}
        onRecipe={(state) => navigate(NEW_RECIPE_PATH, { state })}
        onCopy={() => setCopying(true)}
      />
    </>
  );
}

/** What the meal's screen needs to share it; the requests go around the queue, online only. */
function useSharing(
  clientId: string,
  /** Who the meal was accepted from: not offered their own food back (ADR-0094 §6). */
  senderId?: number | null,
): Sharing | undefined {
  const db = useDb();
  const [, navigate] = useLocation();
  const block = useSendBlock(clientId);
  const local = useMealSharing(clientId);
  if (!local) return undefined;
  const sender = local.people.find((p) => p.id === senderId);
  const linked = local.people.filter((p) => p !== sender);
  const at = (p: Person) => (p.lastSharedAt ? Date.parse(p.lastSharedAt) : 0);
  return {
    people: linked.filter((p) => p.shares.dishes).sort((a, b) => at(b) - at(a)),
    connected: linked.length > 0,
    notListed: !!sender?.shares.dishes,
    splits: local.splits,
    block,
    ...splitActions(db, clientId),
    create: (input) =>
      withSplit(db, createSplit({ ...input, mealClientId: clientId })),
    onPeople: (add) =>
      navigate(PEOPLE_PATH, {
        state: add ? ({ add } satisfies PeopleState) : null,
      }),
  };
}

const recalcState = () => {
  const state = history.state as RecalcState | null;
  return state && typeof state === 'object' && 'draft' in state
    ? state
    : undefined;
};

/** /meal/:clientId/recalc — screen 3 on the saved meal's photo; every way out goes back to it. */
export function MealRecalc({ clientId }: { clientId: string }) {
  const meal = useMeal(clientId);
  const [, navigate] = useLocation();
  const [state] = useState(() => recalcState());
  if (meal === undefined) return null;
  const to = `/meal/${clientId}`;
  // Reloaded without the draft, or no photo to read: back to the entry.
  if (!meal?.photo || !state) return <Redirect to={to} replace />;
  const go = (
    dishes?: Recognized[],
    questions?: AiQuestion[],
    wholeQuestions?: WholeQuestion[],
  ) =>
    navigate(to, {
      replace: true,
      state: {
        draft: state.draft,
        dishes,
        questions,
        wholeQuestions,
      } satisfies RecalcState,
    });
  return (
    <RecognitionScreen
      photoId={meal.photo.id}
      recalc={{ onDishes: go, onBack: () => go() }}
    />
  );
}
