import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Barcode, ChevronDown, Info, Pencil, WifiOff } from 'lucide-react';
import {
  normalizeGtin,
  per100,
  searchKey,
  type FoodHit,
  type FoodSearchResponse,
  type OffSearchResponse,
  type Product,
  type Recipe,
  type Units,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import type { HistoryDish } from '../../data/DataContext';
import { matchRecipes } from '../../features/kitchen/matchRecipes';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { List, ListRow } from '../List/List';
import { useOnline } from '../OfflineBar/OfflineBar';
import { useWeight } from '../weightUnits';

/** Typing pause before the database is asked; the AbortController drops what is still in flight. */
export const SEARCH_DELAY_MS = 200;

export type SearchFoods = (
  q: string,
  offset: number,
  signal: AbortSignal,
) => Promise<FoodSearchResponse>;

/** Typing pause before Open Food Facts is asked: the server may send it 10 searches a minute. */
export const OFF_DELAY_MS = 500;

export type SearchOff = (
  q: string,
  signal: AbortSignal,
) => Promise<OffSearchResponse>;

/** A click comes a moment after the finger is lifted (iOS); later than this there will be none. */
export const CLICK_WAIT_MS = 350;

/** Under 2 letters nothing is searched, as on the server (E-10.2). */
export const searchable = (q: string) =>
  (searchKey(q).match(/\p{L}/gu)?.length ?? 0) >= 2;

/** 8–14 digits: offered as a barcode lookup, not a name (mockup 3.4). */
const codeOf = (q: string) =>
  /^\d{8,14}$/.test(q.replace(/[\s-]/g, '')) ? normalizeGtin(q) : null;

type Base = {
  q: string;
  foods: FoodHit[];
  more: boolean;
  state: 'done' | 'offline' | 'error';
};

/** The database answer for `q`; an older answer never replaces a newer one (ADR-0042 §4). */
function useBase(q: string, search: SearchFoods | undefined, on: boolean) {
  const [base, setBase] = useState<Base | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const run = (q: string, prev: FoodHit[]) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    search!(q, prev.length, c.signal).then(
      (r) =>
        !c.signal.aborted &&
        setBase({
          q,
          foods: [...prev, ...r.foods],
          more: r.more,
          state: 'done',
        }),
      (e) =>
        !c.signal.aborted &&
        setBase({
          q,
          foods: prev,
          more: false,
          state:
            e instanceof ApiError && e.code === 'network' ? 'offline' : 'error',
        }),
    );
  };
  useEffect(() => {
    if (!on || !search) return;
    const timer = setTimeout(() => run(q, []), SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctl.current?.abort();
    };
  }, [q, search, on]);
  // Checked against the query too: an answer that slipped past the abort is for another text.
  const current = base?.q === q ? base : null;
  return { base: current, more: () => current && run(q, current.foods) };
}

type Off = {
  q: string;
  products: Product[];
  /** none: OFF is off or blocked, or we are offline — no group and no note. */
  state: 'wait' | 'done' | 'down' | 'none';
};

/** Open Food Facts for `q` from 3 letters, after a pause; an answer for an older text is dropped (ADR-0042 §6). */
function useOff(q: string, search: SearchOff | undefined, on: boolean) {
  const [off, setOff] = useState<Off | null>(null);
  useEffect(() => {
    if (!on || !search) return;
    const c = new AbortController();
    const done = (products: Product[], state: Off['state']) =>
      !c.signal.aborted && setOff({ q, products, state });
    done([], 'wait');
    const timer = setTimeout(
      () =>
        search(q, c.signal).then(
          (r) =>
            done(
              r.products,
              r.off === 'found' ? 'done' : r.off === 'down' ? 'down' : 'none',
            ),
          (e) =>
            done(
              [],
              e instanceof ApiError && e.code === 'network' ? 'none' : 'down',
            ),
        ),
      OFF_DELAY_MS,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, search, on]);
  return off?.q === q ? off : null;
}

/** The part of `name` that matches `q`, in bold; typo matches stay plain. */
function Marked({ name, q }: { name: string; q: string }) {
  const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
  const at = fold(name).indexOf(fold(q));
  if (at < 0 || !q) return name;
  return (
    <>
      {name.slice(0, at)}
      <b>{name.slice(at, at + q.length)}</b>
      {name.slice(at + q.length)}
    </>
  );
}

type Props = {
  /** The typed name, as is. */
  query: string;
  units: Units;
  recipes: Recipe[];
  /** Own products on this device (ADR-0034 §7). */
  products: Product[];
  /** Dishes from the diary (findHistoryDishes). */
  history?: (q: string) => Promise<HistoryDish[]>;
  /** None: no database group. */
  foods?: SearchFoods;
  /** None: no Open Food Facts group. */
  off?: SearchOff;
  /** Set: 8–14 digits offer a barcode lookup. */
  onBarcode?: (code: string) => void;
  onRecipe?: (recipe: Recipe) => void;
  onHistory: (dish: HistoryDish) => void;
  onProduct: (product: Product) => void;
  onFood: (food: FoodHit) => void;
  /** «Fill in yourself»: the form with the query as the name; none: no such row (replacing a dish). */
  onManual?: () => void;
  /** Set: calories are shown for this weight, not per 100 (OCT-587 4.2). */
  grams?: number;
  /** False: nothing under an empty query, not «type a name» (the ingredient picker). */
  hint?: boolean;
};

/**
 * Search in the manual sheet (OCT-587 §1, §3): «Earlier» from this device, «Product
 * database» from the server, and «Fill in yourself» last.
 */
export function FoodSearch({
  query,
  units,
  recipes,
  products,
  history,
  foods,
  off: offSearch,
  onBarcode,
  onRecipe,
  onHistory,
  onProduct,
  onFood,
  onManual,
  grams,
  hint = true,
}: Props) {
  const { t, num } = useT();
  const w = useWeight(units);
  const online = useOnline();
  const q = query.trim().slice(0, 100);
  const code = onBarcode ? codeOf(q) : null;
  const active = searchable(q);
  const key = searchKey(q);
  const { base, more } = useBase(q, foods, active && online);
  const off = useOff(
    q,
    offSearch,
    online && !code && (key.match(/\p{L}/gu)?.length ?? 0) >= 3,
  );
  const [past, setPast] = useState<{ q: string; dishes: HistoryDish[] }>();
  useEffect(() => {
    let live = true;
    if (active && history)
      void history(q).then(
        (dishes) => live && setPast({ q, dishes }),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [q, active, history]);

  // While a row is pressed the results stay as they are: an answer that moves or replaces the
  // row before the release would lose the click (OCT-1332).
  const [held, setHeld] = useState<{ q: string; view: ReactNode } | null>(null);
  useEffect(() => {
    if (!held) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const free = () => setHeld(null);
    const lifted = () => {
      clearTimeout(timer);
      timer = setTimeout(free, CLICK_WAIT_MS);
    };
    // On window: the release may be outside the sheet. Bubbling: after the row's own onClick.
    window.addEventListener('click', free);
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', free);
    window.addEventListener('contextmenu', free);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('click', free);
      window.removeEventListener('pointerup', lifted);
      window.removeEventListener('pointercancel', free);
      window.removeEventListener('contextmenu', free);
    };
  }, [held]);

  if (!active && !code)
    return (
      hint && (
        <p className="food-search__note">
          <Info aria-hidden="true" />
          {t('manual_dish.search.hint')}
        </p>
      )
    );

  const kcal = (n: number, per: ReactNode) => (
    <span className="food-search__kcal tabular-nums">
      <span>{t('meal.kcal', { n: num(Math.round(n)) })}</span>
      <span className="food-search__per">{per}</span>
    </span>
  );
  const per100Of = (unit?: 'g' | 'ml') =>
    t(
      unit === 'ml'
        ? 'manual_dish.search.per100_ml'
        : 'manual_dish.search.per100_g',
    );
  // Per 100, or for the dish's weight when replacing it; 1 ml counts as 1 g (ADR-0038).
  const kcalAt = (kcal100: number, unit?: 'g' | 'ml') =>
    grams
      ? kcal(
          (kcal100 * grams) / 100,
          t('manual_dish.search.for', { amount: w.as(unit).text(grams) }),
        )
      : kcal(kcal100, per100Of(unit));

  const earlier = active
    ? [
        ...(onRecipe ? matchRecipes(recipes, q) : []).map((r) => (
          <ListRow
            key={`r${r.id}`}
            description={t('manual_dish.search.src.recipe')}
            value={kcalAt(per100(r).kcal)}
            chevron={false}
            onClick={() => onRecipe?.(r)}
          >
            <Marked name={r.name} q={q} />
          </ListRow>
        )),
        ...(past?.q === q ? past.dishes : []).map((d) => (
          <ListRow
            key={`h${d.name}`}
            description={t('manual_dish.search.src.last')}
            value={
              grams
                ? kcalAt((d.kcal * 100) / d.grams, d.unit)
                : kcal(
                    d.kcal,
                    t('manual_dish.search.for', {
                      amount: w.as(d.unit).text(d.grams),
                    }),
                  )
            }
            chevron={false}
            onClick={() => onHistory(d)}
          >
            <Marked name={d.name} q={q} />
          </ListRow>
        )),
        ...products
          .filter((p) => searchKey(p.name ?? p.brand ?? '').includes(key))
          .map((p) => (
            <ListRow
              key={`p${p.code}`}
              description={t('manual_dish.search.src.barcode')}
              value={p.kcal100 == null ? undefined : kcalAt(p.kcal100, p.per)}
              chevron={false}
              onClick={() => onProduct(p)}
            >
              <Marked name={p.name ?? p.brand ?? p.code} q={q} />
            </ListRow>
          )),
      ]
    : [];
  const offline = !online || base?.state === 'offline';
  const found = base?.state === 'done' ? base.foods : [];
  const offFound = (off?.state === 'done' ? off.products : []).filter(
    (p) => !earlier.some((row) => row.key === `p${p.code}`),
  );
  const nothing =
    !earlier.length &&
    base?.state === 'done' &&
    !found.length &&
    !code &&
    off?.state !== 'wait' &&
    !offFound.length;

  const hold = () => setHeld({ q, view });
  const view = nothing ? (
    <div className="food-search__none" role="status" onPointerDown={hold}>
      <p className="food-search__none-title">{t('manual_dish.search.none')}</p>
      {onManual && (
        <>
          <p>{t('manual_dish.search.none_body')}</p>
          <Button variant="tonal" onClick={onManual}>
            <Pencil aria-hidden="true" />
            {t('manual_dish.search.none_action')}
          </Button>
        </>
      )}
    </div>
  ) : (
    <div className="food-search" onPointerDown={hold}>
      {code && (
        <>
          <List>
            <ListRow
              icon={<Barcode aria-hidden="true" />}
              accent
              onClick={() => onBarcode?.(code)}
            >
              {t('manual_dish.search.barcode', { code })}
            </ListRow>
          </List>
          <p className="food-search__note">
            <Info aria-hidden="true" />
            {t('manual_dish.search.barcode_note')}
          </p>
        </>
      )}
      {earlier.length > 0 && (
        <List title={t('manual_dish.search.earlier')}>{earlier}</List>
      )}
      {active && foods && (
        <>
          {found.length > 0 && (
            <List title={t('manual_dish.search.base')}>
              {found.map((f) => (
                <ListRow
                  key={f.id}
                  description={t('manual_dish.search.src.base')}
                  value={kcalAt(f.kcal100, f.per)}
                  chevron={false}
                  onClick={() => onFood(f)}
                >
                  <Marked name={f.name} q={q} />
                </ListRow>
              ))}
              {base?.more && (
                <ListRow
                  icon={<ChevronDown aria-hidden="true" />}
                  accent
                  onClick={() => more()}
                >
                  {t('manual_dish.search.more')}
                </ListRow>
              )}
            </List>
          )}
          {(offline || base?.state === 'error') && (
            <p className="food-search__note" role="status">
              {offline ? (
                <WifiOff aria-hidden="true" />
              ) : (
                <Info aria-hidden="true" />
              )}
              {t(
                offline
                  ? 'manual_dish.search.offline'
                  : 'manual_dish.search.error',
              )}
            </p>
          )}
        </>
      )}
      {off?.state === 'wait' && (
        <List title={t('manual_dish.search.off')}>
          <ListRow
            icon={<span className="button__spinner" aria-hidden="true" />}
          >
            {t('manual_dish.search.off_wait')}
          </ListRow>
        </List>
      )}
      {offFound.length > 0 && (
        <List title={t('manual_dish.search.off')}>
          {offFound.map((p) => (
            <ListRow
              key={p.code}
              description={
                p.brand
                  ? t('manual_dish.search.src.off', { brand: p.brand })
                  : t('manual_dish.search.off')
              }
              value={kcalAt(p.kcal100 ?? 0, p.per)}
              chevron={false}
              onClick={() => onProduct(p)}
            >
              <Marked name={p.name ?? p.code} q={q} />
            </ListRow>
          ))}
        </List>
      )}
      {off?.state === 'down' && (
        <p className="food-search__note" role="status">
          <Info aria-hidden="true" />
          {t('manual_dish.search.off_down')}
        </p>
      )}
      {active && onManual && (
        <List>
          <ListRow
            icon={<Pencil aria-hidden="true" />}
            accent
            onClick={onManual}
          >
            {t('manual_dish.search.manual', { q })}
          </ListRow>
        </List>
      )}
    </div>
  );

  return held?.q === q ? held.view : view;
}
