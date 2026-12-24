import { useLayoutEffect, useRef, useState } from 'react';
import { COOKED_G_MAX, readyDishSchema, type Units } from '@oct/shared';
import { ApiError } from '../../api/client';
import type { ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { FormRow, InlineNumber } from '../../ui/FormList/FormList';
import { List } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useWeight } from '../../ui/weightUnits';
import { useLeftText } from '../kitchen/FinishSheet';
import { useWeightFormat } from '../weight/format';
import { SEP } from '../../i18n/translate';

type Props = {
  ready: ReadyLeft;
  /** `YYYY-MM-DD`, for «today» / «yesterday». */
  today: string;
  units?: Units;
  onClose: () => void;
  /** Whole grams, 0 included, and the pool they were typed over; throws on failure (online only). */
  onSave: (leftG: number, basePoolG: number) => Promise<void>;
};

/** «How much is left» (OCT-629 4.2–4.3): others ate some; nothing goes to the diary. */
export function ReadyLeftSheet({
  ready,
  today,
  units,
  onClose,
  onSave,
}: Props) {
  const { t } = useT();
  const w = useWeight(units);
  const leftText = useLeftText(units);
  const { when } = useWeightFormat('metric');
  const [grams, setGrams] = useState<number | null>(ready.leftG);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The pool as opened, not as synced since; after a conflict, the server's.
  const [basePoolG, setBasePoolG] = useState(ready.dish.poolG);
  /** What is left by the server's pool when someone changed it meanwhile. */
  const [nowG, setNowG] = useState<number | null>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  // Above the field: in a scrolled sheet «Save» would seem to do nothing.
  useLayoutEffect(() => {
    if (nowG !== null)
      conflictRef.current?.scrollIntoView?.({ block: 'start' });
  }, [nowG]);
  const valid = grams !== null && grams >= 0 && grams <= COOKED_G_MAX;
  const { name, cookedAt, servingG } = ready.dish;

  const save = () => {
    if (!valid || busy) return;
    setBusy(true);
    setFailed(false);
    setNowG(null);
    onSave(Math.round(grams), basePoolG).catch((err: unknown) => {
      setBusy(false);
      const now =
        err instanceof ApiError && err.code === 'fridge_conflict'
          ? readyDishSchema.safeParse(err.details).data
          : undefined;
      if (!now) return setFailed(true);
      setBasePoolG(now.poolG);
      // The pool is without the user's own portions, unsent ones included.
      setNowG(Math.max(0, now.poolG - (ready.dish.poolG - ready.leftG)));
    });
  };

  let footer = t('ready.edit.zero');
  if (failed) footer = t('ready.error');
  else if (!valid) footer = t('ready.edit.invalid');
  else if (grams > 0) footer = leftText(grams, servingG);

  return (
    <Sheet
      open
      title={t('ready.edit.title')}
      onClose={onClose}
      footer={
        <Button disabled={!valid} loading={busy} onClick={save}>
          {t('ready.edit.save')}
        </Button>
      }
    >
      {nowG !== null && (
        <div ref={conflictRef}>
          <Banner tone="warning" title={t('errors.fridge_conflict')}>
            {t('ready.edit.conflict_now', { left: leftText(nowG, servingG) })}
          </Banner>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <List footer={footer}>
          <FormRow
            label={t('ready.edit.left')}
            description={`${name}${SEP}${when(new Date(cookedAt).toLocaleDateString('sv'), today)}`}
          >
            <InlineNumber
              label={t('ready.edit.left')}
              value={grams === null ? null : w.show(grams)}
              onChange={(v) => setGrams(v === null ? null : w.toG(v))}
              unit={w.u}
              decimals={w.us ? 1 : 0}
              error={!valid || failed}
            />
          </FormRow>
        </List>
      </form>
      <Banner>{t('ready.edit.note')}</Banner>
    </Sheet>
  );
}
