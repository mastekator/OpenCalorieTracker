import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Droplet,
  Plus,
  Star,
} from 'lucide-react';
import type { IllustrationId, Macros, Recipe, Units } from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { DrinkThumb } from '../../ui/DrinkThumb/DrinkThumb';
import { Button } from '../../ui/Button/Button';
import { DrinkArt, DrinkMenu } from './DrinkMenu';
import { useVolume } from './format';
import './WaterCard.css';

/** One tap logs this much (AC-3.2). */
export const TAP_ML = 250;
/** `YYYY-MM-DD` the goal sparks last played: once a day (OCT-147 1.4). */
export const SPARKS_KEY = 'oct.water.sparks';
/** Holding a tile this long opens its amount menu (OCT-147 1.2). */
export const HOLD_MS = 500;
/** A hold that moves further is a scroll of the row. */
const HOLD_SLOP_PX = 10;

export type DrinkTileInfo = {
  /** `water`, a built-in key, `custom:<id>` or `recipe:<id>`. */
  key: string;
  name: string;
  illustration: IllustrationId;
  countsWater: boolean;
  per100: Macros;
  /** In `favoriteDrinks`: a star on the tile (OCT-595 AC-3.1). */
  favorite?: boolean;
  /** A drink recipe: its photo on the tile, a tap logs one serving (ADR-0046 §4). */
  recipe?: Recipe;
  /** An own drink's photo on the tile (ADR-0046 §4). */
  photoId?: string | null;
  /** ml a tap logs; TAP_ML when absent. */
  tapMl?: number;
};

type Props = {
  /** Local today, `YYYY-MM-DD`. */
  today: string;
  /** Water drunk today, ml. */
  ml: number;
  goalMl: number;
  units: Units;
  /** The row in `drinkRowOrder`. */
  drinks: readonly DrinkTileInfo[];
  /** No entry in the local copy yet: how to log (OCT-147 1.6). */
  hint: boolean;
  onLog: (key: string, ml: number) => void;
  /** «Other amount…» from the menu (OCT-147 2.1). */
  onOther: (key: string) => void;
  /** «Hide from the row»: built-ins except water only. */
  onHide: (key: string) => void;
  /** «Edit drink» from the menu of an own drink (OCT-147 3.4). */
  onEdit: (key: string) => void;
  /** The «Your drink» tile at the end of the row (OCT-147 3.5). */
  onAdd: () => void;
  /** A tap on the amount: the day's entries (OCT-147 2.3). */
  onOpenDay: () => void;
  /** Toggles the drink in `favoriteDrinks` (OCT-595 AC-3.1). */
  onFavorite: (key: string) => void;
  /** `favoriteDrinks` is at its limit: the menu offers no «Add to favorites». */
  favoritesFull: boolean;
  /** A photo drink logged 3 times: «Save to my drinks?» under the card (AC-3.3). */
  tip?: {
    name: string;
    /** The photo of its last meal: a thumbnail instead of the icon. */
    photoId?: string | null;
    onSave: () => void;
    onClose: () => void;
  } | null;
};

// Glass geometry from the OCT-147 prototype, viewBox 0 0 100 120.
const OUTER = 'M14 10h72l-8.4 98.5q-.6 6.5-7 6.5H29.4q-6.4 0-7-6.5z';
const INNER = 'M18.5 13h63l-7.8 89.5q-.4 3.5-4 3.5H30.3q-3.6 0-4-3.5z';
const BASE =
  'M26.3 102.5q.4 3.5 4 3.5h39.4q3.6 0 4-3.5l-.6 6q-.6 6.5-7 6.5H33q-6.4 0-7-6.5z';
// 30-unit period, so a −30 shift loops seamlessly.
const wave = (amp: number) =>
  `M-30 0q7.5-${amp} 15 0${' t15 0'.repeat(13)}V5H-30z`;
/** Surface y: the inner floor is at 106, 100 % sits a finger below the rim. */
export const levelY = (pct: number) => 106 - Math.min(100, pct) * 0.86;
const BUBBLES = [
  [42, 2.2, 0, -6],
  [55, 1.6, 0.15, 5],
  [48, 1.2, 0.3, -3],
  [60, 2, 0.45, 2],
  [38, 1.4, 0.55, 4],
] as const;

const hasMore = (el: HTMLElement) =>
  el.scrollLeft + el.clientWidth < el.scrollWidth - 1;

/** OCT-147 §1: the «Water» card on Today — glass, amount, and the drinks row. */
export function WaterCard({
  today,
  ml,
  goalMl,
  units,
  drinks,
  hint,
  onLog,
  onOther,
  onHide,
  onEdit,
  onAdd,
  onOpenDay,
  onFavorite,
  favoritesFull,
  tip,
}: Props) {
  const { t } = useT();
  const volume = useVolume(units);
  const id = useId();
  const pct = Math.round((ml / goalMl) * 100);
  const done = ml >= goalMl;
  const y = levelY(pct);
  // «750» large, «ml» small (OCT-147 1.1); the last NBSP, as ru groups digits with one too.
  const shown = volume(ml);
  const cut = shown.lastIndexOf('\u00a0');
  const big = shown.slice(0, cut);
  const unit = shown.slice(cut + 1);

  // A rise replays the pour: drop, slosh and bubbles restart under a new key.
  const prev = useRef(ml);
  const [pour, setPour] = useState(0);
  useEffect(() => {
    if (ml > prev.current) setPour((n) => n + 1);
    prev.current = ml;
  }, [ml]);

  const [sparkle, setSparkle] = useState(false);
  useEffect(() => {
    if (!done || localStorage.getItem(SPARKS_KEY) === today) return;
    localStorage.setItem(SPARKS_KEY, today);
    setSparkle(true);
  }, [done, today]);

  // D.1: the vertical wheel scrolls the row sideways until it hits an edge; the right edge fades while more is left.
  const row = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = row.current!;
    const update = () => setMore(hasMore(el));
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const end = el.scrollWidth - el.clientWidth;
      if (e.deltaY < 0 ? el.scrollLeft <= 1 : el.scrollLeft >= end - 1) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
      update();
    };
    update();
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('scroll', update);
    const ro =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, []);
  // Showing or hiding a drink changes the row's content width but not its box, so ResizeObserver misses it.
  useEffect(() => setMore(hasMore(row.current!)), [drinks]);

  const [menu, setMenu] = useState<{
    drink: DrinkTileInfo;
    anchor: HTMLElement;
  } | null>(null);
  const hold = useRef<{
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  // A hold that opened the menu: the click that ends it logs nothing.
  const held = useRef(false);
  const stop = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => stop, []);
  const openMenu = (drink: DrinkTileInfo, anchor: HTMLElement) => {
    stop();
    held.current = true;
    setMenu({ drink, anchor });
  };
  const tileEvents = (d: DrinkTileInfo) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      held.current = false;
      if (event.button !== 0) return;
      const li = event.currentTarget.parentElement!;
      stop();
      hold.current = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => openMenu(d, li), HOLD_MS),
      };
    },
    onPointerMove: (event: PointerEvent) => {
      const h = hold.current;
      if (
        h &&
        Math.hypot(event.clientX - h.x, event.clientY - h.y) > HOLD_SLOP_PX
      )
        stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      openMenu(d, event.currentTarget.parentElement!);
    },
    // Shift+F10 and the menu key, as a native context menu.
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (
        event.key !== 'ContextMenu' &&
        !(event.shiftKey && event.key === 'F10')
      )
        return;
      event.preventDefault();
      openMenu(d, event.currentTarget.parentElement!);
    },
    onClick: (event: { detail: number }) => {
      // detail 0: Enter or Space, never the end of a hold.
      if (held.current && event.detail !== 0)
        return void (held.current = false);
      onLog(d.key, d.tapMl ?? TAP_ML);
    },
  });

  return (
    <>
      <section className="water-card" aria-label={t('water.title')}>
        <div className="water-card__top">
          <svg
            className="water-glass"
            viewBox="0 0 100 120"
            aria-hidden="true"
            style={{ ['--water-grad' as string]: `url(#${id}g)` }}
          >
            <defs>
              <clipPath id={`${id}c`}>
                <path d={INNER} />
              </clipPath>
              <linearGradient
                id={`${id}g`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="-4"
                x2="0"
                y2="100"
              >
                <stop offset="0" className="water-glass__top" />
                <stop offset="1" className="water-glass__bottom" />
              </linearGradient>
            </defs>
            {done && (
              <g
                className={`water-glass__sparks${sparkle ? ' water-glass__sparks--play' : ''}`}
              >
                <path d="M6 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
                <path d="M93 20l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" />
                <path d="M96 52l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" />
              </g>
            )}
            <path className="water-glass__glass" d={OUTER} />
            <g clipPath={`url(#${id}c)`}>
              <g
                className="water-glass__level"
                data-testid="water-level"
                style={{ transform: `translateY(${y}px)` }}
              >
                <g
                  key={pour}
                  className={`water-glass__crest${pour ? ' water-glass__crest--slosh' : ''}`}
                >
                  <path className="water-glass__wave-back" d={wave(2.5)} />
                  <path
                    className="water-glass__wave-front"
                    d={wave(3)}
                    transform="translate(-12 1)"
                  />
                </g>
                <rect
                  className="water-glass__body"
                  x="0"
                  y="4"
                  width="100"
                  height="120"
                />
              </g>
              {pour > 0 && (
                <g key={pour} className="water-glass__pour">
                  <path
                    className="water-glass__drop"
                    style={{ ['--fall' as string]: `${y + 4}px` }}
                    d="M50 -2q3.4 4.6 3.4 7a3.4 3.4 0 0 1-6.8 0q0-2.4 3.4-7z"
                  />
                  {BUBBLES.map(([cx, r, delay, dx]) => (
                    <circle
                      key={cx}
                      className="water-glass__bubble"
                      cx={cx}
                      cy="102"
                      r={r}
                      style={{
                        ['--rise' as string]: `${y - 98}px`,
                        ['--dx' as string]: `${dx}px`,
                        animationDelay: `calc(var(--duration-fill) * ${delay})`,
                      }}
                    />
                  ))}
                </g>
              )}
            </g>
            <path className="water-glass__base" d={BASE} />
            <ellipse
              className="water-glass__rim"
              cx="50"
              cy="10"
              rx="36"
              ry="2.2"
            />
            <path
              className="water-glass__glint"
              d="M22 18q1.8-1 2.6.4l6 80q0 1.8-1.6 1.6q-1.2-.2-1.4-1.6z"
            />
          </svg>
          <button
            type="button"
            className="water-card__sum"
            aria-haspopup="dialog"
            onClick={onOpenDay}
          >
            <span className="water-card__label">
              <Droplet aria-hidden="true" />
              {t('water.title')}
            </span>
            <span className="water-card__big">
              {big}
              <span className="water-card__unit">{unit}</span>
              <ChevronRight
                className="water-card__chevron"
                aria-hidden="true"
              />
            </span>
            <span className="water-card__of">
              {t('water.of', { goal: volume(goalMl), pct })}
            </span>
            {done && (
              <span className="water-card__done">
                <Check aria-hidden="true" />
                {t('water.done')}
              </span>
            )}
          </button>
        </div>
        <ul
          ref={row}
          className={`water-card__drinks${more ? ' water-card__drinks--more' : ''}`}
          aria-label={t('water.row', { amount: volume(TAP_ML) })}
        >
          {drinks.map((d) => (
            <li key={d.key}>
              <button
                type="button"
                className="drink-tile"
                aria-label={(() => {
                  const name = d.recipe
                    ? t('water.recipe_label', { name: d.name })
                    : d.name;
                  return t(d.countsWater ? 'water.log' : 'water.log_no_water', {
                    name: d.favorite ? t('water.fav_label', { name }) : name,
                    amount: volume(d.tapMl ?? TAP_ML),
                  });
                })()}
                aria-keyshortcuts="Shift+F10"
                aria-description={t('water.hold_hint')}
                {...tileEvents(d)}
              >
                <DrinkArt drink={d} />
                {d.favorite && (
                  <span className="drink-tile__star" aria-hidden="true">
                    <Star />
                  </span>
                )}
                <span className="drink-tile__plus" aria-hidden="true">
                  <Plus />
                </span>
                <span className="drink-tile__name" aria-hidden="true">
                  {d.name}
                </span>
              </button>
              {/* Desktop hover (D.1), visually hidden otherwise so screen readers still reach it; the keyboard has Shift+F10, so no extra Tab stop. */}
              <button
                type="button"
                className="drink-tile__more"
                tabIndex={-1}
                aria-haspopup="menu"
                aria-label={t('water.more', { name: d.name })}
                onClick={(event) =>
                  openMenu(d, event.currentTarget.parentElement!)
                }
              >
                <ChevronDown aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="drink-tile drink-tile--new"
              aria-label={t('water.own_tile_label')}
              onClick={onAdd}
            >
              <span className="drink-tile__add" aria-hidden="true">
                <Plus />
              </span>
              <span className="drink-tile__name" aria-hidden="true">
                {t('water.own_tile')}
              </span>
            </button>
          </li>
        </ul>
        {hint && <p className="water-card__hint">{t('water.hint')}</p>}
        <DrinkMenu
          drink={menu?.drink ?? null}
          anchor={menu?.anchor ?? null}
          units={units}
          onClose={() => setMenu(null)}
          onPick={(ml) => menu && onLog(menu.drink.key, ml)}
          onOther={() => menu && onOther(menu.drink.key)}
          onHide={() => menu && onHide(menu.drink.key)}
          onEdit={() => menu && onEdit(menu.drink.key)}
          onFavorite={() => menu && onFavorite(menu.drink.key)}
          favoritesFull={favoritesFull}
        />
      </section>
      {tip && (
        <Banner
          tone="accent"
          title={t('water.tip_title')}
          icon={
            tip.photoId ? (
              <DrinkThumb
                drinkKey={null}
                photoId={tip.photoId}
                illustration="drinks"
                size="var(--dish-illo-size)"
              />
            ) : undefined
          }
          onClose={tip.onClose}
          closeLabel={t('water.tip_close')}
          actions={
            <Button small onClick={tip.onSave}>
              {t('water.tip_save')}
            </Button>
          }
        >
          {t('water.tip_body', { name: tip.name })}
        </Banner>
      )}
    </>
  );
}
