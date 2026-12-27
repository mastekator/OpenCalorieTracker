import { useLayoutEffect, useRef, useState } from 'react';
import { CookingPot, Refrigerator } from 'lucide-react';
import { isUnanswered } from '../../api/client';
import { UnsentPortions } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { isGone } from './useChosenFridge';
import './FridgeSheets.css';

/** How many of the user's own items and cooked dishes a transfer takes. */
export type MoveCounts = { items: number; dishes: number };

/** «6 items, 1 cooked dish»; an empty part is left out. */
export function useMoveText() {
  const { t } = useT();
  return ({ items, dishes }: MoveCounts) =>
    [
      items && t('fridge.history.items', { count: items }),
      dishes && t('fridge.move.dishes_n', { count: dishes }),
    ]
      .filter(Boolean)
      .join(', ');
}

type Failed = 'error' | 'lost' | 'unsent' | 'closed';
const reason = (err: unknown): Failed => {
  if (err instanceof UnsentPortions) return 'unsent';
  if (isGone(err)) return 'closed';
  return isUnanswered(err) ? 'lost' : 'error';
};

/** «Move mine here?» (OCT-1233 B, AC-C.10): what goes, what changes; all or nothing. Mounted while open. */
export function MoveSheet({
  name,
  losing,
  counts: live,
  free,
  online,
  onMove,
  onMine,
  onClose,
}: {
  /** Whose fridge it goes to. */
  name: string;
  /** Who else uses the user's own fridge: what is moved goes from them too (OCT-1396). */
  losing: string[];
  counts: MoveCounts;
  /** Places left there. */
  free: number;
  online: boolean;
  /** Resolves when moved, the caller closes the sheet; a rejection keeps it open with the reason. */
  onMove: () => Promise<unknown>;
  /** «Open my fridge», when it does not fit. */
  onMine: () => void;
  onClose: () => void;
}) {
  const { t, num, locale } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Failed | null>(null);
  // As they were on «Move», also while the answer is lost: the own list then empties in parts
  // under the sheet, and a retry is about the same.
  const last = useRef(live);
  const frozen = busy || failed === 'lost';
  if (!frozen && (live.items || live.dishes)) last.current = live;
  const counts = last.current;
  const full = counts.items > free && !frozen && failed !== 'closed';

  const failedRef = useRef<HTMLDivElement>(null);
  // Above the counts: in a scrolled sheet «Move» would seem to do nothing.
  useLayoutEffect(() => {
    if (failed) failedRef.current?.scrollIntoView?.({ block: 'start' });
  }, [failed]);

  const move = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await onMove();
    } catch (err) {
      setFailed(reason(err));
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      title={t('fridge.move.title')}
      onClose={onClose}
      footer={
        <div className="fridge-sheet__actions">
          {!online && (
            <p className="fridge-sheet__note">{t('fridge.move.offline')}</p>
          )}
          {full ? (
            <Button onClick={onMine}>{t('fridge.move.open_mine')}</Button>
          ) : (
            failed !== 'closed' && (
              <Button
                disabled={!online}
                loading={busy}
                onClick={() => void move()}
              >
                {t('fridge.move.ok')}
              </Button>
            )
          )}
          <Button variant="plain" onClick={onClose}>
            {t(failed === 'closed' ? 'common.close' : 'common.cancel')}
          </Button>
        </div>
      }
    >
      <div className="fridge-sheet">
        {failed && !full && (
          <div ref={failedRef}>
            <Banner tone="danger">{t(`fridge.move.${failed}`)}</Banner>
          </div>
        )}
        <p className="fridge-sheet__name">
          {t('fridge.history.whose', { name })}
        </p>
        {full ? (
          <>
            <Banner tone="warning">
              {t('fridge.move.full', {
                free: num(free),
                items: t('fridge.history.items', { count: counts.items }),
              })}
            </Banner>
            <p className="fridge-sheet__note">{t('fridge.move.full_hint')}</p>
          </>
        ) : (
          <>
            {!!losing.length && failed !== 'closed' && (
              <Banner tone="warning">
                {t(
                  losing.length === 1
                    ? 'fridge.move.lose_one'
                    : 'fridge.move.lose_many',
                  { names: new Intl.ListFormat(locale).format(losing) },
                )}
              </Banner>
            )}
            <List title={t('fridge.move.what')}>
              {!!counts.items && (
                <ListRow icon={<Refrigerator />} value={num(counts.items)}>
                  {t('fridge.move.items')}
                </ListRow>
              )}
              {!!counts.dishes && (
                <ListRow icon={<CookingPot />} value={num(counts.dishes)}>
                  {t('fridge.move.dishes')}
                </ListRow>
              )}
            </List>
            <ul className="fridge-sheet__facts">
              <li>{t('fridge.move.fact_empty')}</li>
              <li>{t('fridge.move.fact_edit', { name })}</li>
              <li>{t('fridge.move.fact_same')}</li>
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
