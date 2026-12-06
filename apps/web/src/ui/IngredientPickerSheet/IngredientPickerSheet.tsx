import { useEffect, useState } from 'react';
import type { FridgeItem } from '@oct/shared';
import { Camera, History, Pencil, Refrigerator } from 'lucide-react';
import { useT } from '../../i18n';
import type { HistoryDish } from '../../data/DataContext';
import { Field } from '../Field/Field';
import { List, ListRow } from '../List/List';
import { Sheet } from '../Sheet/Sheet';
import './IngredientPickerSheet.css';

type Props = {
  /** Dishes from the diary matching the query (findHistoryDishes). */
  search: (query: string) => Promise<HistoryDish[]>;
  onPick: (dish: HistoryDish) => void;
  /** «Enter “…” manually»: the typed text becomes the name. */
  onManual: (query: string) => void;
  /** «Photograph the ingredients» (ADR-0040 §6); none: no AI recognition, no row. Offline: greyed out. */
  photo?: { online: boolean; onPick: () => void };
  onClose: () => void;
  /** What is at home (ADR-0055 §2): «From the fridge» first; none or empty: no group. */
  fridge?: readonly FridgeItem[];
  onPickFridge?: (item: FridgeItem) => void;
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
  onClose,
  fridge,
  onPickFridge,
}: Props) {
  const { t, num, locale } = useT();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<HistoryDish[]>([]);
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
  const key = q.toLocaleLowerCase(locale);
  const home = (fridge ?? []).filter(
    (i) =>
      !i.deletedAt &&
      i.qty > 0 &&
      i.name.toLocaleLowerCase(locale).includes(key),
  );

  return (
    <Sheet open onClose={onClose} title={t('editor.ingredient')}>
      <div className="ingredient-picker">
        <Field
          label={t('editor.search')}
          type="search"
          autoComplete="off"
          maxLength={80}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {onPickFridge && home.length > 0 && (
          <List
            title={
              <span className="ingredient-picker__group">
                <Refrigerator aria-hidden="true" />
                {t('editor.from_fridge')}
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
        <List footer={t('editor.picker_note')}>
          {photo && (
            <ListRow
              accent={photo.online}
              disabled={!photo.online}
              icon={<Camera />}
              description={t(
                photo.online ? 'editor.photo_row_sub' : 'editor.photo_offline',
              )}
              // A disabled row still takes the tap (ListRow keeps it for toasts); offline it does nothing.
              onClick={() => photo.online && photo.onPick()}
            >
              {t('editor.photo_row')}
            </ListRow>
          )}
          <ListRow accent icon={<Pencil />} onClick={() => onManual(q)}>
            {q ? t('editor.enter_manually', { q }) : t('recipes.manual')}
          </ListRow>
        </List>
      </div>
    </Sheet>
  );
}
