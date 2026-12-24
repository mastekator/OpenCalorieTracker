import { useEffect, useState } from 'react';
import type { Cook } from '@oct/shared';
import { ApiError } from '../../api/client';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import './FridgeList.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** GET /api/cooks?days=7, newest first. */
  load: () => Promise<Cook[]>;
  /** Resolves with the undone cook (undoneAt set). */
  onUndo: (id: number) => Promise<Cook>;
};

/** «Cooking, last 7 days» (OCT-791 M): undo a use-up without a confirmation. */
export function CookHistory({ open, onClose, load, onUndo }: Props) {
  const { t, locale } = useT();
  const toast = useToast();
  // undefined: loading, null: failed.
  const [cooks, setCooks] = useState<Cook[] | null>();
  const [busy, setBusy] = useState<number | null>(null);

  const reload = () => {
    setCooks(undefined);
    load().then(setCooks, () => setCooks(null));
  };
  // Fresh on every open; `load` may be a new function each render.
  useEffect(() => {
    if (open) reload();
  }, [open]);

  const undo = (id: number) => {
    if (busy) return;
    setBusy(id);
    onUndo(id)
      .then(
        (done) => setCooks((cs) => cs?.map((c) => (c.id === id ? done : c))),
        (err: unknown) => {
          const expired =
            err instanceof ApiError && err.code === 'cook_undo_expired';
          toast({
            text: expired
              ? t('errors.cook_undo_expired')
              : t('fridge.writeoff.undo_error'),
          });
          if (expired) reload();
        },
      )
      .finally(() => setBusy(null));
  };

  const when = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  const times = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const name = (c: Cook) => c.name ?? t('fridge.history.unnamed');
  let body;
  if (cooks === undefined) body = <p role="status">{t('common.loading')}</p>;
  else if (cooks === null)
    body = (
      <List footer={t('fridge.history.error')}>
        <ListRow accent onClick={reload}>
          {t('common.retry')}
        </ListRow>
      </List>
    );
  else
    body = (
      <List footer={t('fridge.history.note')}>
        {!cooks.length && <ListRow>{t('fridge.history.empty')}</ListRow>}
        {cooks.map((c) => (
          <ListRow
            key={c.id}
            description={t('fridge.history.sub', {
              n: times.format(c.times),
              when: when.format(new Date(c.cookedAt)),
              items: t('fridge.history.items', { count: c.writeoffs }),
            })}
            value={c.undoneAt ? t('fridge.history.undone') : undefined}
            action={
              !c.undoneAt && (
                <Button
                  variant="plain"
                  small
                  loading={busy === c.id}
                  onClick={() => undo(c.id)}
                >
                  {t('fridge.writeoff.undo')}
                </Button>
              )
            }
          >
            {c.undoneAt ? (
              <span className="fridge-history__undone">{name(c)}</span>
            ) : (
              name(c)
            )}
          </ListRow>
        ))}
      </List>
    );
  return (
    <Sheet open={open} title={t('fridge.history.title')} onClose={onClose}>
      {body}
    </Sheet>
  );
}
