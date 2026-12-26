import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from 'react';
import { ChevronLeft, ChevronRight, ListOrdered, Sun, X } from 'lucide-react';
import { Redirect, useLocation } from 'wouter';
import { recipeInputSchema, type Recipe, type Units } from '@oct/shared';
import {
  saveRecipe,
  useDb,
  useRecipe,
  type OtherRecipe,
  type ReadyLeft,
} from '../../data/DataContext';
import { usePhotoSrc } from '../../data/thumbs';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { NavBar } from '../../ui/NavBar/NavBar';
import { useBarVariant } from '../../app/connection';
import { OfflineBar, useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import { bottomBar } from '../../ui/Toast/bottomBar';
import { useWeight } from '../../ui/weightUnits';
import { FinishSheet } from './FinishSheet';
import { useChosenReady, useCookFridges } from './useChosenFridge';
import { deleteMeal } from '../../data/outbox';
import { logPortion } from './portion';
import { useUnits } from './units';
import './CookMode.css';

/** Below this a move is still a tap. */
const SWIPE_PX = 48;
/** tan 30°: a steeper move is a scroll, not a swipe (as in useSwipeDelete). */
const MAX_SLOPE = 0.577;

/**
 * Keeps the screen on while mounted (Wake Lock, OCT-160 4.1); true while the lock is held.
 * No API or a refusal: false, and the «screen stays on» line is not shown. The browser drops
 * the lock when the tab is hidden; it is taken again when the tab is back.
 */
export function useWakeLock() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let gone = false;
    const sync = () => {
      if (document.visibilityState !== 'visible') {
        const held = lock;
        lock = null;
        setHeld(false);
        void held?.release();
        return;
      }
      if (lock || asking) return;
      asking = true;
      navigator.wakeLock.request('screen').then(
        (got) => {
          asking = false;
          // Left the mode while the request was pending.
          if (gone) return void got.release();
          lock = got;
          setHeld(true);
          got.addEventListener('release', () => {
            if (lock === got) lock = null;
            setHeld(false);
          });
        },
        () => {
          asking = false;
          setHeld(false);
        },
      );
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', sync);
      void lock?.release();
    };
  }, []);
  return held;
}

/** The PUT body for a refined cooked weight: the saved recipe with only `cookedG` changed. */
export const withCookedG = (recipe: Recipe, cookedG: number | null) =>
  recipeInputSchema.parse({ ...recipe, cookedG });

/** /kitchen/:id/cook from the local copy, so it works offline (AC-3a.4, E-10.5). */
export function CookScreen({ id }: { id: string }) {
  const db = useDb();
  const recipe = useRecipe(Number(id));
  const ready = useChosenReady(Number(id));
  const cooking = useCookFridges(Number(id));
  const card = `/kitchen/${id}`;
  if (recipe === null) return <Redirect to="/kitchen" replace />;
  if (!recipe) return null;
  return (
    <Cooking
      recipe={recipe}
      card={card}
      ready={ready}
      onSaveWeight={async (cookedG) => {
        await saveRecipe(db, withCookedG(recipe, cookedG), recipe);
      }}
      {...cooking}
    />
  );
}

/** Cooking mode with the serving after it; `card`: the address of the recipe. */
export function Cooking({
  recipe,
  card,
  dishes,
  ...cooking
}: {
  recipe: Recipe & Partial<Pick<OtherRecipe, 'personId'>>;
  card: string;
  /** Where the kept dish is looked up, when `ready` does not have it. */
  dishes?: ReadyLeft[];
} & Omit<Props, 'recipe' | 'online' | 'units' | 'awake' | 'onExit' | 'onLog'>) {
  const db = useDb();
  const { ready, gone } = cooking;
  const online = useOnline();
  const awake = useWakeLock();
  const [, navigate] = useLocation();
  const units = useUnits();
  const w = useWeight(units);
  const { t } = useT();
  const toast = useToast();
  // The kept dish the serving comes from, or true for a plain serving.
  const [portion, setPortion] = useState<number | boolean>(false);
  /** Weighed in this cooking of another person's recipe: it is not saved there. */
  const [cookedG, setCookedG] = useState<number>();
  if (recipe.steps.length === 0) return <Redirect to={card} replace />;
  return (
    <>
      <CookMode
        recipe={recipe}
        online={online}
        units={units}
        awake={awake}
        onExit={() => navigate(card, { replace: true })}
        onLog={(readyDishId, cookedG) => {
          setCookedG(cookedG);
          setPortion(readyDishId ?? true);
        }}
        {...cooking}
      />
      {portion && (
        // Over «Done!»: logged, the cooking is over — back to the card.
        <PortionSheet
          open
          recipe={cookedG === undefined ? recipe : { ...recipe, cookedG }}
          units={units}
          log
          ready={(dishes ?? ready)?.find((r) => r.dish.id === portion)}
          online={online}
          gone={gone}
          onClose={() => setPortion(false)}
          onAdd={(item, when) => {
            if (!when) return; // `log` always passes the meal and time
            const readyDishId =
              typeof portion === 'number' ? portion : undefined;
            void logPortion(
              db,
              {
                ...item,
                readyDishId,
                // Another person's recipe is not tied to the diary (ADR-0075 §3).
                ...(recipe.personId !== undefined && { recipeId: undefined }),
              },
              when,
              recipe.photoId,
              recipe.personId,
            ).then(
              (clientId) => {
                const amount = `${w.fmt(item.grams)}\u00a0${w.u}`;
                toast(
                  readyDishId
                    ? {
                        text: t(`ready.logged.${when.mealType}`, {
                          name: item.name,
                          w: amount,
                        }),
                        ms: 5000,
                        action: {
                          label: t('common.undo'),
                          onClick: () =>
                            void deleteMeal(db, clientId).catch(() =>
                              toast({ text: t('ready.undo_error') }),
                            ),
                        },
                      }
                    : {
                        text: t('portion.logged', {
                          name: item.name,
                          w: amount,
                        }),
                      },
                );
                navigate(card, { replace: true });
              },
              () => toast({ text: t('portion.error') }),
            );
          }}
        />
      )}
    </>
  );
}

type Props = {
  recipe: Recipe & Partial<Pick<OtherRecipe, 'personId'>>;
  online: boolean;
  /** The cooked weight in grams or ounces (AC-2.6). */
  units?: Units;
  /** The screen is kept on: shows the `sun` line. */
  awake: boolean;
  /** «×», Esc and «Just close»: back to the recipe card. */
  onExit: () => void;
  /** None: another person's recipe. */
  onSaveWeight?: (cookedG: number) => Promise<void>;
} & Pick<
  ComponentProps<typeof FinishSheet>,
  | 'onLog'
  | 'onKeep'
  | 'onDiscard'
  | 'ready'
  | 'fridge'
  | 'onCook'
  | 'onUndoCook'
  | 'gone'
>;

/** Full screen, one step at a time (OCT-160 4.1, 4.2); desktop: the whole main area, ← / → page. */
export function CookMode({
  recipe,
  online,
  units,
  awake,
  onExit,
  onSaveWeight,
  onLog,
  onKeep,
  onDiscard,
  ready,
  fridge,
  onCook,
  onUndoCook,
  gone,
}: Props) {
  const { t } = useT();
  const [i, setI] = useState(0);
  const [sheet, setSheet] = useState<'steps' | 'done' | null>(null);
  const [broken, setBroken] = useState<Set<number>>(new Set());
  const text = useRef<HTMLParagraphElement>(null);
  const shown = useRef(i);
  const start = useRef<{ x: number; y: number } | null>(null);
  const n = recipe.steps.length;
  const step = recipe.steps[i]!;
  const stepSrc = usePhotoSrc(step.photoId, undefined, recipe.personId);
  const last = i === n - 1;

  const next = () => (last ? setSheet('done') : setI(i + 1));
  const back = () => i > 0 && setI(i - 1);

  // On a step change focus goes to its text, so a screen reader reads it (OCT-160 §11).
  useEffect(() => {
    if (shown.current === i) return;
    shown.current = i;
    text.current?.focus();
  }, [i]);

  // Latest handlers for the window listener, without re-subscribing on every step.
  const keys = useRef({ next, back, onExit, sheet });
  keys.current = { next, back, onExit, sheet };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const k = keys.current;
      // A sheet handles its own Esc; arrows move the caret in a field.
      if (k.sheet || event.defaultPrevented) return;
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, dialog')
      )
        return;
      if (event.key === 'ArrowRight') k.next();
      else if (event.key === 'ArrowLeft') k.back();
      else if (event.key === 'Escape') k.onExit();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const swipe = {
    onPointerDown: (event: PointerEvent) => {
      start.current =
        event.pointerType === 'mouse'
          ? null
          : { x: event.clientX, y: event.clientY };
    },
    onPointerUp: (event: PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = event.clientX - s.x;
      const dy = event.clientY - s.y;
      if (Math.abs(dx) < SWIPE_PX || Math.abs(dy) > Math.abs(dx) * MAX_SLOPE)
        return;
      if (dx < 0) next();
      else back();
    },
    // The browser took the move as a scroll.
    onPointerCancel: () => (start.current = null),
  };

  return (
    <>
      <OfflineBar variant={useBarVariant()} />
      <div className="cook">
        <NavBar
          title={t('cook.step', { i: i + 1, n })}
          start={{ icon: X, label: t('cook.exit'), onClick: onExit }}
          action={{
            icon: ListOrdered,
            label: t('cook.all_steps'),
            onClick: () => setSheet('steps'),
          }}
        />
        <main className="cook__body" {...swipe}>
          <div className="cook__progress" aria-hidden="true">
            {recipe.steps.map((_, k) => (
              <span
                key={k}
                className={`cook__segment${k <= i ? ' cook__segment--on' : ''}`}
              />
            ))}
          </div>
          <section
            className="cook__step"
            aria-label={t('cook.step', { i: i + 1, n })}
          >
            <p className="cook__kicker">{recipe.name}</p>
            <p ref={text} className="cook__text" tabIndex={-1}>
              {step.text}
            </p>
            {stepSrc && !broken.has(i) && (
              <img
                key={step.photoId}
                className="cook__photo"
                src={stepSrc}
                alt=""
                onError={() => setBroken((b) => new Set(b).add(i))}
              />
            )}
          </section>
        </main>
        <footer className="cook__bar" ref={bottomBar}>
          {awake && (
            <p className="cook__awake">
              <Sun aria-hidden="true" />
              {t('cook.awake')}
            </p>
          )}
          <div className="cook__nav">
            <Button variant="tonal" disabled={i === 0} onClick={back}>
              <ChevronLeft aria-hidden="true" />
              {t('cook.back')}
            </Button>
            <Button onClick={next}>
              {last ? (
                t('cook.done')
              ) : (
                <>
                  {t('cook.next')}
                  <ChevronRight aria-hidden="true" />
                </>
              )}
            </Button>
          </div>
        </footer>
        <Sheet
          open={sheet === 'steps'}
          title={t('cook.all_steps')}
          onClose={() => setSheet(null)}
        >
          <List>
            {recipe.steps.map((s, k) => (
              <ListRow
                key={k}
                chevron={false}
                current={k === i ? 'step' : undefined}
                description={t(k === i ? 'cook.step_now' : 'cook.step', {
                  i: k + 1,
                  n,
                })}
                onClick={() => {
                  setSheet(null);
                  setI(k);
                }}
              >
                {s.text}
              </ListRow>
            ))}
          </List>
        </Sheet>
        <FinishSheet
          open={sheet === 'done'}
          recipe={recipe}
          online={online}
          units={units}
          onClose={() => setSheet(null)}
          onExit={onExit}
          onSave={onSaveWeight}
          onLog={onLog}
          onKeep={onKeep}
          onDiscard={onDiscard}
          ready={ready}
          fridge={fridge}
          onCook={onCook}
          onUndoCook={onUndoCook}
          gone={gone}
        />
      </div>
    </>
  );
}
