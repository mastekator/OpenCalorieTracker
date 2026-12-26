import { useCallback, useEffect, useState } from 'react';
import {
  type FoodHit,
  type FridgeItem,
  type Product,
  type Units,
} from '@oct/shared';
import {
  Camera,
  History,
  Info,
  Pencil,
  Refrigerator,
  Search,
} from 'lucide-react';
import { useT } from '../../i18n';
import type { HistoryDish } from '../../data/DataContext';
import type { BarcodeResult } from '../../data/products';
import { BarcodeField, type BarcodePhoto } from '../BarcodeField/BarcodeField';
import { Field } from '../Field/Field';
import { List, ListRow } from '../List/List';
import {
  FoodSearch,
  type SearchFoods,
  type SearchOff,
} from '../ManualDishSheet/FoodSearch';
import { Sheet } from '../Sheet/Sheet';
import { useHeld } from '../useHeld';
import '../ManualDishSheet/ManualDishSheet.css';
import './IngredientPickerSheet.css';

type Props = {
  /** Dishes from the diary matching the query (findHistoryDishes). */
  search: (query: string) => Promise<HistoryDish[]>;
  onPick: (dish: HistoryDish) => void;
  /** «Enter “…” manually»: the typed text becomes the name. */
  onManual: (query: string) => void;
  /**
   * «Take a photo» (OCT-1055): `ai` finds products, packages and barcodes; `barcode` only looks
   * barcodes up. None: neither is on, no row. Offline: greyed out.
   */
  photo?: { kind: 'ai' | 'barcode'; online: boolean; onPick: () => void };
  /** The camera in «Barcode» (BarcodeField `photo`). */
  barcodePhoto?: BarcodePhoto;
  onClose: () => void;
  /** What is at home (ADR-0055 §2): «From the fridge» first; none or empty: no group. */
  fridge?: readonly FridgeItem[];
  onPickFridge?: (item: FridgeItem) => void;
  /** Whose fridge it is, when there is more than one (AC-C.3). */
  fridgeName?: string;
  /** «Product database» (ADR-0055 §4); none: no group. */
  foods?: SearchFoods;
  /** Open Food Facts under the database; only when the user turned OFF on. */
  off?: SearchOff;
  onFood?: (food: FoodHit) => void;
  /** Set: digits typed in the search are looked up as a barcode, as in the meal sheet. */
  lookup?: (code: string) => Promise<BarcodeResult>;
  /** A product from Open Food Facts (`scanned` false) or found by its barcode (true). */
  onProduct?: (product: Product, scanned: boolean) => void;
  units?: Units;
};

/**
 * «+ Ingredient» (OCT-160 2.5): what is at home, the history, or by hand. The
 * editor mounts it while open.
 */
export function IngredientPickerSheet({
  search,
  onPick,
  onManual,
  photo,
  barcodePhoto,
  onClose,
  fridge,
  onPickFridge,
  fridgeName,
  foods,
  off,
  onFood,
  lookup,
  onProduct,
  units = 'metric',
}: Props) {
  const { t, num, locale } = useT();
  const [query, setQuery] = useState('');
  // Set: the barcode step instead of the search; `find` looks it up at once (digits typed in the search).
  const [scan, setScan] = useState<{ code: string; find: boolean } | null>(
    null,
  );
  const [liveFound, setFound] = useState<HistoryDish[]>([]);
  const q = query.trim();
  useEffect(() => {
    let live = true;
    if (!q) setFound([]);
    else
      void search(q).then(
        (r) => live && setFound(r),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [q, search]);
  // The query the database has answered without an exact match (OCT-1391).
  const [liveMiss, setMiss] = useState<string | null>(null);
  const searchBase = useCallback<SearchFoods>(
    async (text, offset, signal) => {
      const r = await foods!(text, offset, signal);
      if (!signal.aborted) setMiss(r.exact === false ? text : null);
      return r;
    },
    [foods],
  );
  const { found, miss } = useHeld(q, { found: liveFound, miss: liveMiss });
  const key = q.toLocaleLowerCase(locale);
  const home = (fridge ?? []).filter(
    (i) =>
      !i.deletedAt &&
      i.qty > 0 &&
      i.name.toLocaleLowerCase(locale).includes(key),
  );

  // The fridge and the history are searched by the typed text as is: what they find is exact.
  const noExact =
    !!q && miss === q && !found.length && !(onPickFridge && home.length);

  const manual = (
    <ListRow accent icon={<Pencil />} onClick={() => onManual(q)}>
      {q ? t('editor.enter_manually', { q }) : t('recipes.manual')}
    </ListRow>
  );
  // Empty search: «Take a photo» and «Enter manually» right under it, above the keyboard (OCT-1055).
  const actions = (
    <List footer={noExact ? undefined : t('editor.picker_note')}>
      {photo && (
        <ListRow
          accent={photo.online}
          disabled={!photo.online}
          icon={<Camera />}
          description={t(
            !photo.online
              ? 'editor.photo_offline'
              : photo.kind === 'ai'
                ? 'editor.photo_row_sub'
                : 'editor.photo_row_barcode_sub',
          )}
          // A disabled row still takes the tap (ListRow keeps it for toasts); offline it does nothing.
          onClick={() => photo.online && photo.onPick()}
        >
          {t(
            photo.online && photo.kind === 'barcode'
              ? 'editor.photo_row_barcode'
              : 'editor.photo_row',
          )}
        </ListRow>
      )}
      {!noExact && manual}
    </List>
  );

  if (scan && lookup && onProduct)
    return (
      <Sheet open onClose={onClose} title={t('editor.ingredient')}>
        <div className="ingredient-picker">
          <BarcodeField
            value={scan.code}
            onChange={(code) => setScan({ code, find: false })}
            lookup={lookup}
            autoFind={scan.find}
            photo={barcodePhoto}
            // Not found: the field says why; «Enter manually» stays in the search.
            onResult={(r) => r.product && onProduct(r.product, true)}
          />
          <List>
            {/* Back to the search with the same query; its field takes the focus again. */}
            <ListRow icon={<Search />} onClick={() => setScan(null)}>
              {t('editor.search_by_name')}
            </ListRow>
          </List>
        </div>
      </Sheet>
    );

  return (
    <Sheet open onClose={onClose} title={t('editor.ingredient')}>
      <div className="ingredient-picker">
        <div>
          <Field
            label={t('editor.search')}
            type="search"
            autoComplete="off"
            maxLength={80}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {/* Always there: a screen reader announces what appears inside. */}
          <div role="status">
            {noExact && (
              <p className="food-search__note ingredient-picker__no-exact">
                <Info aria-hidden="true" />
                {t('editor.no_exact')}
              </p>
            )}
          </div>
        </div>
        {noExact && <List footer={t('editor.picker_note')}>{manual}</List>}
        {!q && actions}
        {onPickFridge && home.length > 0 && (
          <List
            title={
              <span className="ingredient-picker__group">
                <Refrigerator aria-hidden="true" />
                {fridgeName
                  ? t('fridge.history.whose', { name: fridgeName })
                  : t('editor.from_fridge')}
              </span>
            }
          >
            {home.map((i) => {
              const have = `${num(i.qty)}\u00a0${t(`fridge.unit.${i.unit}`)}`;
              return (
                <ListRow
                  key={i.id}
                  description={
                    i.per100
                      ? t('editor.fridge_sub', { have, k: num(i.per100.kcal) })
                      : t('editor.fridge_sub_none', { have })
                  }
                  onClick={() => onPickFridge(i)}
                >
                  {i.name}
                </ListRow>
              );
            })}
          </List>
        )}
        {found.length > 0 && (
          <List
            title={
              <span className="ingredient-picker__group">
                <History aria-hidden="true" />
                {t('editor.from_history')}
              </span>
            }
          >
            {found.map((d) => (
              <ListRow
                key={d.name}
                description={t('editor.history_sub', {
                  k: num((d.kcal / d.grams) * 100),
                  date: new Date(d.eatenAt).toLocaleDateString(locale, {
                    day: 'numeric',
                    month: 'short',
                  }),
                })}
                onClick={() => onPick(d)}
              >
                {d.name}
              </ListRow>
            ))}
          </List>
        )}
        {foods && onFood && onProduct && (
          <FoodSearch
            query={query}
            units={units}
            recipes={[]}
            products={[]}
            foods={searchBase}
            off={off}
            onBarcode={lookup && ((code) => setScan({ code, find: true }))}
            onHistory={() => {}}
            onFood={onFood}
            onProduct={(p) => onProduct(p, false)}
            hint={false}
            none={!noExact}
          />
        )}
        {q && (photo || !noExact) && actions}
      </div>
    </Sheet>
  );
}
