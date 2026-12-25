import { useState } from 'react';
import { COOKED_G_MAX, type Units } from '@oct/shared';
import { readyConflict, type ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { FormRow, InlineNumber } from '../../ui/FormList/FormList';
import { List } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useWeight } from '../../ui/weightUnits';
import { ChangedSheet } from '../kitchen/ChangedSheet';
import { useLeftText } from '../kitchen/FinishSheet';
import { isGone } from '../kitchen/useChosenFridge';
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
  const [failed, setFailed] = useState<string | null>(null);
  // The pool as opened, not as synced since; after a conflict, the server's.
  const [basePoolG, setBasePoolG] = useState(ready.dish.poolG);
  /** What is left by the server's pool when someone changed it meanwhile. */
  const [nowG, setNowG] = useState<number | null>(null);
  const valid = grams !== null && grams >= 0 && grams <= COOKED_G_MAX;
  const { name, cookedAt, servingG } = ready.dish;

  const save = () => {
    if (!valid || busy) return;
    setBusy(true);
    setFailed(null);
    onSave(Math.round(grams), basePoolG).catch((err: unknown) => {
      setBusy(false);
      const now = readyConflict(err);
      if (!now)
        return setFailed(
          t(
            ready.person !== undefined && isGone(err)
              ? 'fridge.closed'
              : 'ready.error',
          ),
        );
      setBasePoolG(now.poolG);
      // The pool is without the user's own portions, unsent ones included.
      setNowG(Math.max(0, now.poolG - (ready.dish.poolG - ready.leftG)));
    });
  };

  let footer = t('ready.edit.zero');
  if (failed) footer = failed;
  else if (!valid) footer = t('ready.edit.invalid');
  else if (grams > 0) footer = leftText(grams, servingG);

  if (nowG !== null)
    return (
      <ChangedSheet
        // Changed once more: the new value is chosen again.
        key={basePoolG}
        amount
        name={name}
        now={[w.text(nowG)]}
        mine={[w.text(grams!)]}
        error={failed ?? undefined}
        busy={busy}
        onKeep={(side) => (side === 'now' ? onClose() : save())}
        onBack={() => {
          setFailed(null);
          setNowG(null);
        }}
      />
    );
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
              error={!valid || !!failed}
            />
          </FormRow>
        </List>
      </form>
      <Banner>{t('ready.edit.note')}</Banner>
    </Sheet>
  );
}
