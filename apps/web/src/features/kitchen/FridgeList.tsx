import { useState } from 'react';
import {
  Camera,
  Ellipsis,
  History,
  Refrigerator,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type { FridgeItem } from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import './FridgeList.css';

/** «At home» shows this many rows, then «N more items» (OCT-791 §1). */
const SHORT = 6;

type Props = {
  items: FridgeItem[];
  /** Offline: from the local copy, rows don't open, nothing is changed (OCT-791 D). */
  online: boolean;
  onAdd: () => void;
  /** «Photograph the groceries» in the empty state; none: no AI, no button (OCT-791 C). */
  onPhoto?: () => void;
  onOpen: (item: FridgeItem) => void;
  onDelete: (item: FridgeItem) => void;
  /** «Cooking, last 7 days» at the bottom (OCT-791 M); none: no row. */
  onHistory?: () => void;
  /** «Ideas from what I have» → the ideas sheet; none: no AI, no button (OCT-791 B, D). */
  ideas?: { onOpen: () => void; offline: boolean };
  /** Last successful sync (kv `pulledAt`): the offline banner says how fresh the copy is. */
  syncedAt?: number;
};

/** «Needs internet» under «Ideas from what I have»: one fridge list per screen. */
export const IDEAS_WHY_ID = 'fridge-ideas-why';

/** «12:40», or «6 Dec, 12:40» when the copy is not from today (OCT-872). */
export function cacheTime(locale: string, at: number) {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(locale, {
    ...(today ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** The «Fridge» tab of the kitchen (OCT-791 B–D): what is at home, then what ran out. */
export function FridgeList({
  items,
  online,
  onAdd,
  onPhoto,
  onOpen,
  onDelete,
  onHistory,
  ideas,
  syncedAt,
}: Props) {
  const { t, locale } = useT();
  const [all, setAll] = useState(false);
  const [menu, setMenu] = useState<FridgeItem | null>(null);
  const home = items.filter((i) => i.qty > 0);
  const out = items.filter((i) => i.qty === 0);
  const shown = all || home.length <= SHORT + 1 ? home : home.slice(0, SHORT);
  const offline = !online && (
    <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
      {syncedAt
        ? t('fridge.offline_at', { time: cacheTime(locale, syncedAt) })
        : t('fridge.offline')}
    </Banner>
  );
  const row = (item: FridgeItem) => (
    <FridgeRow
      key={item.id}
      item={item}
      online={online}
      onOpen={() => onOpen(item)}
      onMenu={() => setMenu(item)}
      onDelete={() => onDelete(item)}
    />
  );

  if (!items.length)
    return (
      <>
        {offline}
        <ScreenState
          icon={<Refrigerator aria-hidden="true" />}
          title={t('fridge.empty.title')}
          action={
            <>
              <Button disabled={!online} onClick={onAdd}>
                {t('fridge.add')}
              </Button>
              {onPhoto && (
                <Button variant="tonal" disabled={!online} onClick={onPhoto}>
                  <Camera aria-hidden="true" />
                  {t('fridge.photo.action')}
                </Button>
              )}
            </>
          }
        >
          {t('fridge.empty.body')}
        </ScreenState>
        <p className="fridge__note">{t('fridge.no_effect')}</p>
      </>
    );
  return (
    <>
      {offline}
      {ideas && (
        <div className="fridge__ideas">
          {/* Desktop: a compact button right of the title instead (KitchenView, OCT-791 §6). */}
          <div className="fridge__touch">
            <Button
              variant="tonal"
              disabled={ideas.offline}
              aria-describedby={ideas.offline ? IDEAS_WHY_ID : undefined}
              onClick={ideas.onOpen}
            >
              <Sparkles aria-hidden="true" />
              {t('fridge.invent')}
            </Button>
          </div>
          {ideas.offline && (
            <p id={IDEAS_WHY_ID} className="fridge__note">
              {t('today.ideas_offline')}
            </p>
          )}
        </div>
      )}
      <div className="fridge">
        {!!home.length && (
          <List title={t('fridge.at_home', { n: home.length })}>
            {shown.map(row)}
            {shown.length < home.length && (
              <ListRow expanded={false} onClick={() => setAll(true)}>
                {t('fridge.more', { count: home.length - shown.length })}
              </ListRow>
            )}
          </List>
        )}
        <List
          title={out.length ? t('fridge.out') : undefined}
          footer={
            online ? (
              // No swipe on the desktop: just the note (OCT-791 §6).
              <>
                <span className="fridge__touch">{t('fridge.swipe_note')}</span>
                <span className="fridge__desk">{t('fridge.no_effect')}</span>
              </>
            ) : (
              t('fridge.no_effect')
            )
          }
        >
          {out.map(row)}
        </List>
        {onHistory && (
          <List>
            <ListRow
              icon={<History />}
              disabled={!online}
              // Offline: greyed, the banner above says why.
              onClick={online ? onHistory : undefined}
            >
              {t('fridge.history.row')}
            </ListRow>
          </List>
        )}
      </div>
      <Sheet
        open={!!menu}
        title={menu?.name ?? ''}
        onClose={() => setMenu(null)}
      >
        <List>
          <ListRow
            icon={<Trash2 />}
            danger
            onClick={() => {
              setMenu(null);
              if (menu) onDelete(menu);
            }}
          >
            {t('fridge.item.delete')}
          </ListRow>
        </List>
      </Sheet>
    </>
  );
}

/** «600 g», «6 pcs». */
export function useQtyText() {
  const { t, num } = useT();
  return (item: Pick<FridgeItem, 'qty' | 'unit'>) =>
    `${num(item.qty)}\u00a0${t(`fridge.unit.${item.unit}`)}`;
}

function FridgeRow({
  item,
  online,
  onOpen,
  onMenu,
  onDelete,
}: {
  item: FridgeItem;
  online: boolean;
  onOpen: () => void;
  onMenu: () => void;
  onDelete: () => void;
}) {
  const { t, num } = useT();
  const qtyText = useQtyText();
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(
    online ? onDelete : undefined,
  );
  const kcal = item.per100 && Math.round(item.per100.kcal);
  const qty = qtyText(item);
  const label = [
    item.name,
    qty,
    kcal != null && t('fridge.kcal_a11y', { k: num(kcal) }),
    !item.qty && t('fridge.ran_out'),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <li className="list__item">
      <div
        className={`fridge-row${item.qty ? '' : ' fridge-row--out'}${dragging ? ' fridge-row--dragging' : ''}${offset ? ' fridge-row--shifted' : ''}${online ? '' : ' fridge-row--offline'}`}
        {...bind}
      >
        <div className="fridge-row__front">
          <button
            type="button"
            className="list-row list-row--interactive fridge-row__main"
            aria-label={label}
            aria-disabled={!online || undefined}
            // Offline rows don't open: the banner above says why (OCT-791 D).
            onClick={online ? onOpen : undefined}
          >
            <span className="list-row__label">
              {item.name}
              {kcal != null && (
                <span className="list-row__description">
                  {t('recipes.per100', { k: num(kcal) })}
                </span>
              )}
            </span>
            <span className="list-row__value">{qty}</span>
          </button>
          {online && (
            // Desktop: no swipe, «⋯» on hover (OCT-791 §6).
            <button
              type="button"
              className="fridge-row__more"
              aria-label={t('fridge.actions', { name: item.name })}
              onClick={onMenu}
            >
              <Ellipsis aria-hidden="true" />
            </button>
          )}
        </div>
        {online && (
          // Swipe only: on the phone «Delete item» in the item sheet is the keyboard path.
          <button
            ref={remove}
            type="button"
            className="fridge-row__delete"
            aria-hidden="true"
            tabIndex={-1}
            onClick={confirm}
          >
            <Trash2 aria-hidden="true" />
            {t('fridge.delete_short')}
          </button>
        )}
      </div>
    </li>
  );
}
