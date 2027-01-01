import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { Droplet, ImagePlus, Pencil, Pill, Utensils, Zap } from 'lucide-react';
import { useLocation } from 'wouter';
import {
  addDays,
  recipeDrinkEntry,
  drinkFromRecognized,
  photoDrinkHint,
  entryDay,
  remainingOf,
  sumDay,
  summarize,
  weekOf,
  type AccountSettingsPatch,
  type Macros,
  type Drink,
  type DrinkEntry,
  type Meal,
  type Supplement,
  type Units,
  waterGoalOn,
  uuid,
  waterOfDay,
  periodDays,
} from '@oct/shared';
import { CopyDay, CopyDayButton } from '../meals/CopyDay';
import { logPortion } from '../kitchen/portion';
import { useChosenFridge, useReadyOf } from '../kitchen/useChosenFridge';
import { ReadyBlock } from './ReadyBlock';
import { useSession } from '../../app/SessionContext';
import {
  saveReadyDish,
  useOtherRecipes,
  useRecipes,
  useDb,
  useDrinkEntries,
  useHasDrinkEntries,
  useNorm,
  usePeriod,
  useProfile,
  useEnergyDay,
  useSettings,
  useSupplements,
  useWaterGoals,
  useWeighings,
} from '../../data/DataContext';
import {
  createDrinkEntry,
  createDose,
  createMeal,
  deleteDose,
  deleteDrinkEntry,
  deleteMeal,
  deleteWeighing,
  patchSettings,
  putWeighing,
} from '../../data/outbox';
import { useDeviceAi } from '../../data/deviceAi';
import { useT } from '../../i18n';
import { useDesktop } from '../../styles/breakpoints';
import { DeviceAiOffNote } from '../../ui/DeviceAiOffNote/DeviceAiOffNote';
import { List } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Delayed, Skeleton } from '../../ui/Skeleton/Skeleton';
import { useToast } from '../../ui/Toast/Toast';
import {
  QuickKcalSheet,
  type QuickEntry,
} from '../../ui/QuickKcalSheet/QuickKcalSheet';
import { useHeld } from '../../ui/useHeld';
import { useCapture } from '../meals/CaptureContext';
import { DropZone } from '../meals/DropZone';
import { AI_SETTINGS_PATH } from '../settings/AiScreen';
import { SyncPull } from '../settings/HealthScreen';
import { DrinksMealRow, kcalDrinks } from '../water/DrinksMealRow';
import { useVolume } from '../water/format';
import { AmountSheet } from '../water/AmountSheet';
import { CustomDrinkSheet } from '../water/CustomDrinkSheet';
import { useDeleteDrink } from '../water/useDeleteDrink';
import { drinkTiles } from '../water/drinkTiles';
import { SplitOffers } from '../people/SplitOffers';
import { useDrinkEdit } from '../water/useDrinkEdit';
import { useOwnDrinks } from '../water/useOwnDrinks';
import { WaterCard, type DrinkTileInfo } from '../water/WaterCard';
import { WaterDaySheet } from '../water/WaterDaySheet';
import { nowOn } from '../supplements/format';
import { SupplementDaySheet } from '../supplements/SupplementDaySheet';
import { SupplementsCard } from '../supplements/SupplementsCard';
import { useAddSupplement } from '../supplements/useAddSupplement';
import { SUPPLEMENTS_PATH } from '../supplements/SupplementsList';
import { TodayCheckin } from '../checkin/CheckinCard';
import { TodayWhatsNew } from '../whatsnew/WhatsNewCard';
import { WeighInSheet } from '../weight/WeighInSheet';
import { useKeptGoal, useMaintenance } from '../weight/NormOffer';
import { WeightCard } from '../weight/WeightCard';
import { MealRow } from './MealRow';
import { useIdeas } from '../ideas/useIdeas';
import { DEMO } from '../../demo/flag';
import { NATIVE } from '../../native/flag';
import { InstallHint } from './InstallHint';
import { NormInvite } from './NormInvite';
import { PendingConflicts } from './PendingConflicts';
import {
  keepReturn,
  useSourcesReturn,
  type SourcesReturn,
} from '../../app/sourcesReturn';
import { useMacroSheet } from './MacroSheet';
import { useMicros } from '../micros/useMicros';
import { BurnedLine, StepsLine } from './BurnedLine';
import { useHealthSteps } from '../../native/health';
import { GOAL_PATH } from '../profile/goalPath';
import { RemainingCard } from './RemainingCard';
import { useToday } from './useToday';
import { useUndoDelete } from './undoDelete';
import './TodayScreen.css';

/**
 * Where a meal opens for editing (screen 4). Not encoded: the router leaves %3A in the parameter,
 * and an imported meal has the number `import:3:1`.
 */
export const mealPath = (clientId: string) => `/meal/${clientId}`;

/** `history.state` after saving a meal: Today flashes that row (OCT-16 A.6). */
export type TodayState = { saved?: string };

type ViewProps = {
  /** The pull-to-refresh indicator of the app build, under the date (OCT-1143). */
  pull?: ReactNode;
  /** `YYYY-MM-DD`, shown as «Saturday, November 14». */
  today: string;
  /** Today's meals in any order; undefined while the local copy loads. */
  meals: Meal[] | undefined;
  /** Today's drink entries: their kcal are in the total even with the water module off. */
  drinks?: DrinkEntry[];
  /** Null: no norm set; undefined: loading. */
  norm: Macros | null | undefined;
  /** kcal left for the week, negative is over; only with a norm. */
  weekRemainingKcal?: number;
  /** clientId of a meal just saved. */
  highlight?: string;
  onOpen: (meal: Meal) => void;
  onSetNorm: () => void;
  /** The weight card: last on the phone, above the drop zone on desktop (OCT-189 §1). */
  weight?: ReactNode;
  /** A dish someone offers the user, right under «Remaining» (OCT-1221 §4). */
  splitOffers?: ReactNode;
  /** The weekly check-in card under «Remaining» (ADR-0057 §3). */
  offer?: ReactNode;
  /** The water card, module on: under the day total on the phone, atop the side column on desktop (OCT-147). */
  water?: ReactNode;
  /** The supplements card, module on: right under the water card (OCT-144 §1, D.1). */
  supplements?: ReactNode;
  /** «Cooked at home» between the tiles and the meals (ADR-0047 §5). */
  ready?: ReactNode;
  /** Water module on: kcal drinks get a row among the meals (OCT-147 4.3). */
  waterOn?: boolean;
  /** A tap on a drink in that row: the edit sheet (OCT-793 AC-1.1). */
  onEditDrink?: (entry: DrinkEntry) => void;
  /** «AI on this device» is off: a line under the date says why photos aren't recognized (OCT-178 4.5). */
  aiOff?: boolean;
  units?: Units;
  /** Opens «Copy day»; the button shows only with meals. */
  onCopyDay?: () => void;
  /** Opens «Just kcal» (OCT-592 §1). */
  onQuick?: () => void;
  /** «What to eat?» in the day total (ADR-0054 §3). */
  ideas?: ComponentProps<typeof RemainingCard>['ideas'];
  /** Micronutrients module on: the line in the day total (OCT-786 B). */
  micros?: ReactNode;
  /** A tap on a macro of the day total: where it came from (OCT-1572). */
  onMacro?: ComponentProps<typeof RemainingCard>['onMacro'];
  /** Today's «Burned» line, when the phone sent a total (ADR-0048 §7). */
  burned?: ReactNode;
};

const newestFirst = (a: Meal, b: Meal) => b.eatenAt.localeCompare(a.eatenAt);

/** The phone's tiles and the desktop's drop zone. */
const CAPTURE_BUTTONS = '.today__capture, .today__drop';

/** Screen 2 «Today» (OCT-19 §2, D.1), states 2.1–2.7. */
export function TodayView(live: ViewProps) {
  // Data that comes while a capture button is pressed must not move it (OCT-1475).
  const {
    pull,
    today,
    meals,
    drinks = [],
    norm,
    weekRemainingKcal,
    highlight,
    onOpen,
    onSetNorm,
    weight,
    splitOffers,
    offer,
    water,
    supplements,
    ready,
    waterOn = false,
    onEditDrink,
    aiOff = false,
    units = 'metric',
    onCopyDay,
    onQuick,
    ideas,
    micros,
    onMacro,
    burned,
  } = useHeld(live.today, live, CAPTURE_BUTTONS);
  const { t, locale } = useT();
  const desktop = useDesktop();
  const capture = useCapture();
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${today}T00:00:00Z`));
  const loading = meals === undefined || norm === undefined;
  const drinkRow = waterOn ? kcalDrinks(drinks) : [];
  const drinksRow = drinkRow.length > 0 && (
    <DrinksMealRow
      key="drinks"
      entries={drinkRow}
      units={units}
      onEdit={onEditDrink}
    />
  );

  // 2.6: the card above the capture buttons, rows below them, so the buttons don't move.
  let summary;
  if (loading)
    summary = (
      <div className="today__loading">
        <Delayed>
          <Skeleton height="100%" radius="var(--radius-lg)" />
        </Delayed>
      </div>
    );
  else {
    const eaten = sumDay([...meals, ...drinks]);
    summary = (
      <>
        {/* No install from the demo (AC-4.5) or from inside the app. */}
        {!DEMO && !NATIVE && <InstallHint />}
        {norm === null && <NormInvite onSet={onSetNorm} />}
        <PendingConflicts />
        <RemainingCard
          eaten={eaten}
          norm={norm}
          remaining={norm && remainingOf(norm, eaten)}
          weekRemainingKcal={norm ? weekRemainingKcal : undefined}
          ideas={ideas}
          burned={burned}
          micros={micros}
          onMacro={onMacro}
        />
        {splitOffers}
        {offer}
        {!desktop && water}
        {!desktop && supplements}
      </>
    );
  }

  let list;
  if (loading)
    list = (
      <Delayed>
        <div className="today__skeleton">
          <Skeleton height="calc(var(--space-12) + var(--space-4))" />
          <Skeleton height="calc(var(--space-12) + var(--space-4))" />
        </div>
      </Delayed>
    );
  else if (meals.length || drinksRow) {
    const rows = [...meals]
      .sort(newestFirst)
      .map((meal) => (
        <MealRow
          key={meal.clientId}
          meal={meal}
          onOpen={() => onOpen(meal)}
          highlight={meal.clientId === highlight}
        />
      ));
    // By the time of the last drink, among the meals newest first.
    if (drinksRow) {
      const last = Date.parse(drinkRow[0]!.takenAt);
      rows.splice(
        meals.filter((m) => Date.parse(m.eatenAt) > last).length,
        0,
        drinksRow,
      );
    }
    list = (
      <List
        title={t('today.meals')}
        action={
          meals.length > 0 && onCopyDay && <CopyDayButton onClick={onCopyDay} />
        }
      >
        {rows}
      </List>
    );
  } else
    list = (
      <div className="today__empty">
        <ScreenState icon={<Utensils />} title={t('today.empty.title')}>
          {t('today.empty.body')}
        </ScreenState>
      </div>
    );

  return (
    <div className="today">
      <div className="today__main">
        <p className="today__date">{date}</p>
        {/* Under the date, so the title and the date stay together (OCT-1143). */}
        {pull}
        {aiOff && <DeviceAiOffNote href={AI_SETTINGS_PATH} />}
        {summary}
        <div className="today__capture">
          <button type="button" className="today__tile" onClick={capture.pick}>
            <ImagePlus aria-hidden="true" />
            {t('capture.gallery')}
          </button>
          <button
            type="button"
            className="today__tile"
            onClick={capture.manual}
          >
            <Pencil aria-hidden="true" />
            {t('capture.manual')}
          </button>
          <button type="button" className="today__tile" onClick={onQuick}>
            <Zap aria-hidden="true" />
            {t('capture.quick')}
          </button>
        </div>
        {ready}
        {list}
      </div>
      <div className="today__side">
        {desktop && water}
        {desktop && supplements}
        {weight}
        <div className="today__drop">
          <DropZone />
        </div>
      </div>
    </div>
  );
}

/** Today from the local copy (ADR-0011, ADR-0014 §5). */
export function TodayScreen() {
  const today = useToday();
  const week = weekOf(today);
  // A meal deleted from the edit screen is gone at once, «Undo» brings it back.
  const { hidden } = useUndoDelete();
  const weekMeals = usePeriod(week.from, week.to)?.filter(
    (m) => !hidden.has(m.clientId),
  );
  const weekDrinks = useDrinkEntries(week.from, week.to)?.filter(
    (e) => !hidden.has(e.clientId),
  );
  // The week is counted against today's norm (summarize takes one).
  const norm = useNorm(today);
  const [, navigate] = useLocation();
  const db = useDb();
  const { t, num } = useT();
  const toast = useToast();
  const maintenance = useMaintenance(today);
  const keptGoal = useKeptGoal();
  const online = useOnline();
  const { user } = useSession();
  const [deviceAi] = useDeviceAi(user?.id);
  const settings = useSettings();
  const units = settings?.units ?? user?.units ?? 'metric';
  const chosen = useChosenFridge();
  const readyDishes = useReadyOf(chosen);
  const allRecipes = useRecipes();
  const otherRecipes = useOtherRecipes();
  const profile = useProfile();
  const weighings = useWeighings();
  const energy = useEnergyDay(today);
  const steps = useHealthSteps(user?.id, today);
  const [weighIn, setWeighIn] = useState(false);
  const [copyDay, setCopyDay] = useState(false);
  const [quick, setQuick] = useState(false);
  const editDrink = useDrinkEdit(units);
  const water = useWater(today, units, editDrink.open);
  const supplements = useSupplementsCard(today);
  // Read once: a reload or coming back later doesn't flash again.
  const [highlight, setHighlight] = useState(
    () => (history.state as TodayState | null)?.saved,
  );
  useEffect(() => {
    if (highlight) history.replaceState(null, '');
  }, [highlight]);

  let weekRemainingKcal;
  if (weekMeals && weekDrinks && norm)
    weekRemainingKcal = summarize(
      periodDays(weekMeals, week.from, week.to, weekDrinks),
      norm,
      today,
    ).remaining?.kcal;

  const meals = weekDrinks && weekMeals?.filter((m) => m.localDate === today);
  const drinks = weekDrinks?.filter((e) => e.date === today);
  const ideas = useIdeas(
    norm,
    meals && drinks && sumDay([...meals, ...drinks]),
    'today',
    chosen,
  );
  const back = useSourcesReturn(today);
  const openSource = (meal: Meal, row: string, list: SourcesReturn['list']) => {
    const path = mealPath(meal.clientId);
    keepReturn({ date: today, list, row, path });
    navigate(path);
  };
  const macros = useMacroSheet({
    back,
    day: null,
    meals: meals,
    drinks,
    norm,
    units,
    onMeal: openSource,
    onDrink: editDrink.open,
  });
  const micros = useMicros(
    today,
    meals,
    drinks,
    true,
    openSource,
    editDrink.open,
    back,
    norm !== undefined,
  );

  // Through the outbox, so it works offline; no AI (ADR-0044 §1).
  const saveQuick = ({ item, mealType, day }: QuickEntry) => {
    const at = new Date();
    const tzOffsetMin = -at.getTimezoneOffset();
    const clientId = uuid();
    // The toast must not land in the closing sheet.
    flushSync(() => setQuick(false));
    createMeal(db, {
      clientId,
      eatenAt: at.toISOString(),
      tzOffsetMin,
      localDate: entryDay(at, tzOffsetMin, day),
      mealType,
      loggedAt: at.toISOString(),
      items: [item],
    }).then(
      () => {
        setHighlight(clientId);
        toast({
          text: t('quick.saved', { kcal: num(item.kcal) }),
          ms: 5000,
          action: {
            label: t('common.undo'),
            onClick: () => void deleteMeal(db, clientId),
          },
        });
      },
      () => toast({ text: t('save.error') }),
    );
  };

  return (
    <>
      <TodayView
        pull={NATIVE && <SyncPull />}
        today={today}
        meals={meals}
        onCopyDay={() => setCopyDay(true)}
        onQuick={() => setQuick(true)}
        drinks={drinks}
        ideas={ideas.card}
        micros={micros.line}
        onMacro={macros.onMacro}
        burned={
          energy ? (
            <BurnedLine
              kcal={energy.activeKcal}
              updatedAt={energy.updatedAt}
              adaptive={!!profile?.manual?.adaptiveAt}
              steps={steps}
            />
          ) : (
            steps !== undefined && <StepsLine steps={steps} />
          )
        }
        norm={norm}
        weekRemainingKcal={weekRemainingKcal}
        highlight={highlight}
        onOpen={(meal) => navigate(mealPath(meal.clientId))}
        onSetNorm={() => navigate('/profile')}
        water={water}
        supplements={supplements}
        ready={
          readyDishes && (
            <ReadyBlock
              ready={readyDishes}
              title={t('ready.block_today')}
              recipes={allRecipes}
              others={otherRecipes}
              today={today}
              units={units}
              online={online}
              onSave={(id, patch, person) =>
                saveReadyDish(db, patch, id, person)
              }
              onLog={(item, when, photoId) =>
                logPortion(db, item, when, photoId)
              }
              onUndoLog={(clientId) => deleteMeal(db, clientId)}
            />
          )
        }
        splitOffers={
          <SplitOffers today={today} units={units} hidden={hidden} />
        }
        offer={
          <>
            <TodayCheckin today={today} />
            <TodayWhatsNew />
          </>
        }
        waterOn={settings?.waterEnabled ?? false}
        onEditDrink={editDrink.open}
        aiOff={!deviceAi}
        units={units}
        weight={
          <>
            <WeightCard
              today={today}
              units={units}
              weighings={weighings}
              profile={profile}
              online={online}
              onAdd={() => setWeighIn(true)}
              onOpen={() => navigate('/weight')}
              onSetGoal={() => navigate(GOAL_PATH)}
              maintenance={maintenance}
              keptGoal={keptGoal}
              onRetry={(w) =>
                void putWeighing(
                  db,
                  w.date,
                  w.weightKg,
                  w.bodyFatPct ?? undefined,
                )
              }
            />
            {profile && weighings && (
              <WeighInSheet
                open={weighIn}
                onClose={() => setWeighIn(false)}
                today={today}
                units={units}
                weighings={weighings}
                profile={profile}
                onPut={(date, kg, fat) => putWeighing(db, date, kg, fat)}
                onDelete={(date) => deleteWeighing(db, date)}
              />
            )}
          </>
        }
      />
      {meals && (
        <CopyDay
          date={today}
          meals={meals}
          open={copyDay}
          onClose={() => setCopyDay(false)}
        />
      )}
      {quick && (
        <QuickKcalSheet onSave={saveQuick} onClose={() => setQuick(false)} />
      )}
      {macros.sheet}
      {editDrink.sheet}
      {ideas.sheet?.()}
      {micros.sheet}
    </>
  );
}

/** `favoriteDrinks` takes this many keys (favoriteDrinksSchema). */
const MAX_FAVORITES = 20;
/** localStorage flag: the «Save to my drinks?» tip for this name is closed for good (AC-3.3). */
export const tipKey = (name: string) =>
  `oct.drinkHint.${name.trim().toLowerCase()}`;
const sameName = (a: string | undefined, b: string) =>
  a?.trim().toLowerCase() === b.trim().toLowerCase();

/** A second tap on the same supplement within this window is the same tap. */
const DOUBLE_TAP_MS = 600;

/** OCT-144 1.1–1.6: the card while the module is on; a tap logs a dose, «Undo» removes that very one. */
function useSupplementsCard(today: string) {
  const db = useDb();
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const settings = useSettings();
  const data = useSupplements(today);
  // The last tap, so a quick double tap logs one dose (OCT-760).
  const lastTap = useRef({ id: 0, at: 0 });
  // 1.4: the supplement whose doses are open; kept while the sheet closes.
  const [day, setDay] = useState<{ id: number; open: boolean } | null>(null);
  const { add, edit, sheets } = useAddSupplement();
  const [, navigate] = useLocation();
  if (!settings?.supplementsEnabled || !data) return null;
  const mark = async (s: Supplement) => {
    const now = Date.now();
    if (lastTap.current.id === s.id && now - lastTap.current.at < DOUBLE_TAP_MS)
      return;
    lastTap.current = { id: s.id, at: now };
    return createDose(db, {
      supplementId: s.id,
      date: today,
      takenAt: nowOn(today),
    }).then(
      (clientId) =>
        toast({
          text: t('supplements.logged', { name: s.name }),
          icon: <Pill aria-hidden="true" />,
          ms: 5000,
          action: {
            label: t('supplements.undo'),
            onClick: () => void deleteDose(db, clientId),
          },
        }),
      () => toast({ text: t('supplements.log_failed') }),
    );
  };
  const open = day && data.supplements.find((s) => s.id === day.id);
  return (
    <>
      <SupplementsCard
        {...data}
        online={online}
        onMark={mark}
        onOpenDay={(s) => setDay({ id: s.id, open: true })}
        onList={() => navigate(SUPPLEMENTS_PATH)}
        onAdd={add}
      />
      {open && (
        <SupplementDaySheet
          open={day.open}
          onClose={() => setDay({ ...day, open: false })}
          supplement={open}
          doses={data.doses.filter((d) => d.supplementId === open.id)}
          online={online}
          onDelete={(d) => void deleteDose(db, d.clientId)}
          onMark={() => void mark(open)}
          onEdit={() => {
            setDay({ ...day, open: false });
            edit(open);
          }}
        />
      )}
      {sheets}
    </>
  );
}

/** The Water card from the local copy; null with the module off or while it loads (ADR-0028 §5). */
function useWater(
  today: string,
  units: Units,
  onEdit: (entry: DrinkEntry) => void,
) {
  const db = useDb();
  const { t, num } = useT();
  const toast = useToast();
  const volume = useVolume(units);
  const settings = useSettings();
  const profile = useProfile();
  const online = useOnline();
  const { hidden, hide } = useUndoDelete();
  const entries = useDrinkEntries(addDays(today, -29), today)?.filter(
    (e) => !hidden.has(e.clientId),
  );
  // A drink deleted in settings leaves the row while «Undo» is offered.
  const { own: custom, save: saveOwn } = useOwnDrinks();
  // A serving under 10 ml can't be logged (AC-2.4): such a recipe stays out of the row.
  const recipes = useRecipes()?.filter(
    (r) => r.isDrink && recipeDrinkEntry(r, null),
  );
  // The tip's thumbnail: a photo drink is saved with its meal, at the same time (MealEditScreen).
  const meals = usePeriod(addDays(today, -29), today);
  const [, navigate] = useLocation();
  const goals = useWaterGoals();
  const any = useHasDrinkEntries();
  const [other, setOther] = useState<DrinkTileInfo | null>(null);
  const [day, setDay] = useState(false);
  // undefined: closed; null: a new drink (OCT-147 3.4–3.5).
  const [editing, setEditing] = useState<Drink | null | undefined>();
  // A new own drink prefilled from the photo-drink tip (AC-3.3).
  const [draft, setDraft] =
    useState<ComponentProps<typeof CustomDrinkSheet>['draft']>();
  // From an entry in «Water today» (OCT-660): «To my drinks» with its totals.
  const [recognised, setRecognised] =
    useState<ComponentProps<typeof CustomDrinkSheet>['recognised']>();
  const [, setTipClosed] = useState(0);
  const deleteOwn = useDeleteDrink();
  if (!settings?.waterEnabled || !entries || !custom || !recipes || !goals)
    return null;

  const tiles = drinkTiles({ entries, custom, recipes, settings, today }, t);

  // Live favourites in order: a deleted own drink or a hidden built-in frees its slot.
  const starred = tiles.filter((d) => d.favorite).map((d) => d.key);

  // Closed tips drop out before the count, so the next photo drink can show (AC-3.3).
  const tipName = photoDrinkHint(
    entries.filter((e) => !e.name || !localStorage.getItem(tipKey(e.name))),
    custom,
    today,
  );
  const last = !tipName
    ? undefined
    : entries
        .filter((e) => e.drinkKey === null && sameName(e.name, tipName))
        .sort((a, b) => a.takenAt.localeCompare(b.takenAt))
        .at(-1);
  const tip = tipName && {
    name: tipName,
    photoId:
      last &&
      meals?.find(
        (m) => m.photo && Date.parse(m.eatenAt) === Date.parse(last.takenAt),
      )?.photo?.id,
    onSave: () => {
      setDraft(
        (last && drinkFromRecognized({ ...last, name: tipName })) ?? {
          name: tipName,
        },
      );
      setEditing(null);
    },
    onClose: () => {
      localStorage.setItem(tipKey(tipName), '1');
      setTipClosed((n) => n + 1);
    },
  };
  const close = () => {
    setEditing(undefined);
    setDraft(undefined);
    setRecognised(undefined);
  };

  const log = async (key: string, ml: number) => {
    let clientId: string;
    try {
      clientId = await createDrinkEntry(db, {
        drinkKey: key,
        ml,
        date: today,
        takenAt: new Date().toISOString(),
      });
    } catch {
      // An unknown drink after a sync, a full storage: nothing was logged (OCT-573).
      toast({ text: t('water.log_failed') });
      return;
    }
    const entry = await db.get('drinkEntries', clientId);
    const name = tiles.find((d) => d.key === key)!.name;
    const amount = volume(ml);
    toast({
      text: entry?.kcal
        ? t('water.logged_kcal', { amount, name, kcal: num(entry.kcal) })
        : t('water.logged', { amount, name }),
      icon: <Droplet aria-hidden="true" />,
      ms: 5000,
      action: {
        label: t('water.undo'),
        onClick: () => void deleteDrinkEntry(db, clientId),
      },
    });
  };

  const todays = entries.filter((e) => e.date === today);
  const ml = waterOfDay(todays);
  const goalMl = waterGoalOn(goals, today, profile?.profile.sex ?? null);
  return (
    <>
      <WaterCard
        today={today}
        ml={ml}
        goalMl={goalMl}
        units={units}
        drinks={tiles}
        hint={any === false}
        onLog={(key, ml) => void log(key, ml)}
        onOther={(key) => setOther(tiles.find((d) => d.key === key)!)}
        onHide={(key) =>
          void patchSettings(db, {
            // Only hideable keys reach here: built-ins without water (DrinkMenu).
            hiddenDrinks: [...(settings.hiddenDrinks ?? []), key].filter(
              (k) => k !== 'water',
            ) as NonNullable<AccountSettingsPatch['hiddenDrinks']>,
          })
        }
        onEdit={(key) =>
          key.startsWith('recipe:')
            ? navigate(`/kitchen/${key.slice('recipe:'.length)}`)
            : setEditing(custom.find((d) => `custom:${d.id}` === key))
        }
        onAdd={() => setEditing(null)}
        onOpenDay={() => setDay(true)}
        onFavorite={(key) =>
          void patchSettings(db, {
            // Water never reaches here (DrinkMenu); a new star goes last, in the order starred.
            favoriteDrinks: starred.includes(key)
              ? starred.filter((k) => k !== key)
              : [...starred, key],
          })
        }
        favoritesFull={starred.length >= MAX_FAVORITES}
        tip={tip || null}
      />
      {editing !== undefined && (
        <CustomDrinkSheet
          drink={editing ?? undefined}
          draft={draft}
          recognised={recognised}
          online={online}
          own={custom}
          onSave={async (input) => {
            await saveOwn(input, editing ?? undefined);
            const saved = !!recognised;
            // The toast must not land in the closing sheet.
            flushSync(close);
            if (saved) toast({ text: t('water.saved_drink_toast'), ms: 4000 });
          }}
          onDelete={
            editing
              ? () => {
                  close();
                  deleteOwn(editing);
                }
              : undefined
          }
          onClose={close}
        />
      )}
      <AmountSheet
        drink={other}
        units={units}
        onClose={() => setOther(null)}
        onAdd={(ml) => other && void log(other.key, ml)}
      />
      <WaterDaySheet
        open={day}
        onClose={() => setDay(false)}
        entries={todays.filter((e) => !e.deleted)}
        ml={ml}
        goalMl={goalMl}
        units={units}
        online={online}
        onEdit={onEdit}
        own={custom}
        onSaveDrink={(e) => {
          // Not the shot: an entry keeps no photo of its own (ADR-0046, question 2).
          setRecognised(e);
          setDraft(
            drinkFromRecognized({ ...e, name: e.name ?? '' }) ?? {
              name: e.name ?? '',
            },
          );
          setDay(false);
          setEditing(null);
        }}
        onDelete={(e) =>
          hide(
            e.clientId,
            t('water.deleted'),
            // Sent and offline when the window ends: the delete waits in the queue.
            () => deleteDrinkEntry(db, e.clientId),
          )
        }
      />
    </>
  );
}
