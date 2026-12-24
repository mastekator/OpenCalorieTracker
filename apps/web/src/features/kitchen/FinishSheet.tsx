import { useEffect, useRef, useState } from 'react';
import {
  readyServings,
  recipeInputSchema,
  recipeTotals,
  servingG,
  weightWarning,
  writeOffPlan,
  type Cook,
  type CookInput,
  type DishUnit,
  type FridgeItem,
  type ReadyDish,
  type Recipe,
  type Units,
} from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Check, CookingPot, Package } from 'lucide-react';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { FormRow, InlineNumber } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { useWeight } from '../../ui/weightUnits';
import { useToday } from '../diary/useToday';
import { useWeightFormat } from '../weight/format';
import { MatchStep, planWithPicks, WriteOffStep } from './WriteOffStep';

/** «≈ 6 servings · 2 100 g», «< ½ serving · 120 g» or just the weight without servings (ADR-0047 §5). */
export function useLeftText(units?: Units, unit: DishUnit = 'g') {
  const { t, num } = useT();
  const w = useWeight(units, unit);
  /** `servings` overrides the count, e.g. summed per cooking for several dishes. */
  return (
    leftG: number,
    serving: number | null,
    servings = readyServings(leftG, serving),
  ) => {
    const g = { w: w.fmt(leftG), u: w.u };
    const n = servings;
    if (n === null) return `${g.w}\u00a0${g.u}`;
    if (n < 0.5) return t('ready.left_lt_half', g);
    return t('ready.left_servings', { count: n, n: num(n), ...g });
  };
}

type Done = { id: number; n: number; skipped: number };

type Props = {
  open: boolean;
  recipe: Recipe;
  online: boolean;
  units?: Units;
  /** «Cooked» on the recipe card: the same sheet outside cooking mode. */
  cooked?: boolean;
  /** The recipe's visible leftovers, for «left from the last time». */
  ready?: ReadyLeft[];
  /** «×», Esc, scrim: back to the last step. */
  onClose: () => void;
  /** «Just close» / «Save and close»: out of the mode. */
  onExit: () => void;
  /** PUT /api/recipes/:id with the new cooked weight; throws on failure. */
  onSave: (cookedG: number) => Promise<void>;
  /** «Log a serving»; `readyDishId` when the leftovers were kept, the serving comes from them. */
  onLog?: (readyDishId?: number) => void;
  /** POST /api/ready-dishes; throws on failure. Absent: no «Keep leftovers». */
  onKeep?: (cookedG: number) => Promise<ReadyDish>;
  /** «Undo» on «kept»: PATCH discarded. */
  onDiscard?: (id: number) => Promise<unknown>;
  /** What is at home; the «Fridge» group shows when it isn't empty and `onCook` is there. */
  fridge?: readonly FridgeItem[];
  /** POST /api/cooks; throws on failure. */
  onCook?: (input: CookInput) => Promise<Cook>;
  /** «Undo» of a write-off; never touches the kept dish. */
  onUndoCook?: (id: number) => Promise<unknown>;
};

/**
 * «Done!» (OCT-160 4.2, OCT-629 1.1–1.3): refine the cooked weight, keep the leftovers
 * (online only), log a serving or just close. With a fridge: «Use up ingredients» as a second step
 * (OCT-791 H–L), independent of the kept dish.
 */
export function FinishSheet({
  open,
  recipe,
  online,
  units,
  cooked = false,
  ready = [],
  onClose,
  onExit,
  onSave,
  onLog,
  onKeep,
  onDiscard,
  fridge = [],
  onCook,
  onUndoCook,
}: Props) {
  const { t, num } = useT();
  // A drink recipe counts its yield in ml (1 ml = 1 g, ADR-0038).
  const drink = !!recipe.isDrink;
  const unit = drink ? 'ml' : 'g';
  const w = useWeight(units, unit);
  const { u } = w;
  const toast = useToast();
  const leftText = useLeftText(units, unit);
  const today = useToday();
  const { when } = useWeightFormat('metric');
  const [cookedG, setCookedG] = useState(recipe.cookedG);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  // The local copy changed (saved here or synced): start from the new weight.
  useEffect(() => setCookedG(recipe.cookedG), [recipe.cookedG]);
  /** 'main', 'writeoff' or the ingredient index being matched. */
  const [step, setStep] = useState<'main' | 'writeoff' | number>('main');
  const [times, setTimes] = useState(1);
  const [picks, setPicks] = useState<Map<number, FridgeItem | null>>(
    () => new Map(),
  );
  const [edits, setEdits] = useState<Map<number, number | null>>(
    () => new Map(),
  );
  /** The write-off done in this opening: «Used up N items · Undo», and how many it had to skip. */
  const [done, setDone] = useState<Done | null>(null);
  const undone = useRef(new Set<number>());
  // Each opening starts with «Keep leftovers» on (OCT-629 1.1) and on the first step.
  useEffect(() => {
    if (!open) return;
    setKeep(true);
    setStep('main');
    setTimes(1);
    setPicks(new Map());
    setEdits(new Map());
    setDone(null);
  }, [open]);
  const valid =
    cookedG !== null &&
    recipeInputSchema.shape.cookedG.safeParse(cookedG).success;
  const changed = cookedG !== recipe.cookedG;
  const { rawG } = recipeTotals(recipe.ingredients);
  const warn = valid && weightWarning({ ...recipe, cookedG });
  const ratio =
    valid && rawG ? Math.max(cookedG, rawG) / Math.min(cookedG, rawG) : 0;
  const keeping = !!onKeep && online && keep;
  const prev = ready.at(-1);

  /** True once the weight is saved. */
  const save = async () => {
    if (!valid) return false;
    setBusy(true);
    try {
      await onSave(cookedG);
      toast({ text: t('cook.finish.saved') });
      return true;
    } catch {
      toast({ text: t('cook.finish.error') });
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** The kept dish, after saving an edited weight; null on a failure (toasted). */
  const keepNow = async () => {
    if (!valid || !onKeep) return null;
    if (changed && !(await save())) return null;
    setBusy(true);
    try {
      return await onKeep(cookedG);
    } catch {
      toast({ text: t('ready.error') });
      return null;
    } finally {
      setBusy(false);
    }
  };

  // A serving is counted from the saved weight: save an edited one first.
  const log = async () => {
    if (keeping) {
      const dish = await keepNow();
      if (dish) onLog?.(dish.id);
      return;
    }
    if (online && changed && valid && !(await save())) return;
    onLog?.();
  };

  const saveClose = async () => {
    const dish = await keepNow();
    if (!dish) return;
    toast({
      text: t('ready.kept', { name: recipe.name }),
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () =>
          void onDiscard?.(dish.id).catch(() =>
            toast({ text: t('ready.undo_error') }),
          ),
      },
    });
    onExit();
  };

  const plan = planWithPicks(recipe, times, fridge, picks, edits);
  const n = plan.writeoffs.length;
  // Nothing to write off (only staples or 0 g): no «Use up ingredients» row (OCT-992).
  const withFridge = !!onCook && fridge.length > 0 && plan.rows.length > 0;

  const undoCook = (cook: Done) => {
    const { id } = cook;
    // The toast and the row both undo: only the first one goes out.
    if (undone.current.has(id)) return;
    undone.current.add(id);
    setDone((d) => (d?.id === id ? null : d));
    void Promise.resolve(onUndoCook?.(id)).catch(() => {
      undone.current.delete(id);
      // Failed: bring the row back so the undo can be tried again.
      setDone((d) => d ?? cook);
      toast({ text: t('fridge.writeoff.undo_error') });
    });
  };

  const writeOff = async () => {
    if (!onCook || !n || plan.invalid || busy) return;
    setBusy(true);
    try {
      const cook = await onCook({
        recipeId: recipe.id,
        times,
        writeoffs: plan.writeoffs,
      });
      // A server without the result by rows refuses the whole cook instead of skipping any.
      const used = cook.items
        ? cook.items.filter((i) => i.status === 'done').length
        : n;
      if (!used) {
        // The fridge is not what the list was made from: start it over.
        setPicks(new Map());
        setEdits(new Map());
        toast({ text: t('fridge.writeoff.error') });
        return;
      }
      const result = { id: cook.id, n: used, skipped: n - used };
      setDone(result);
      setStep('main');
      toast({
        text: [
          t('fridge.writeoff.done', { count: used }),
          ...(result.skipped
            ? [t('fridge.writeoff.skipped', { count: result.skipped })]
            : []),
        ].join('. '),
        ms: 6000,
        action: {
          label: t('fridge.writeoff.undo'),
          onClick: () => undoCook(result),
        },
      });
    } catch {
      toast({ text: t('fridge.writeoff.error') });
    } finally {
      setBusy(false);
    }
  };

  if (step !== 'main') {
    const matching = typeof step === 'number';
    const row = matching ? plan.rows.find((r) => r.index === step) : null;
    return (
      <Sheet
        open={open}
        title={t(
          matching ? 'fridge.writeoff.match.title' : 'fridge.writeoff.row',
        )}
        onClose={onClose}
        back={{
          label: t('fridge.writeoff.back'),
          onClick: () => setStep(matching ? 'writeoff' : 'main'),
        }}
        footer={
          !matching && (
            <Button
              type="submit"
              form="writeoff-form"
              disabled={!n || plan.invalid || !online}
              loading={busy}
            >
              {t('fridge.writeoff.button', { count: n })}
            </Button>
          )
        }
      >
        {matching ? (
          <MatchStep
            recipe={recipe}
            times={times}
            fridge={fridge}
            index={step}
            current={row?.item ?? null}
            onPick={(item) => {
              setPicks((p) => new Map(p).set(step, item));
              // Another item: the amount goes back to the recipe's (OCT-874 AC-6).
              setEdits((e) => {
                const next = new Map(e);
                next.delete(step);
                return next;
              });
              setStep('writeoff');
            }}
          />
        ) : (
          // A form: Enter on the desktop is «Use up» (OCT-791 6).
          <form
            id="writeoff-form"
            onSubmit={(e) => {
              e.preventDefault();
              void writeOff();
            }}
          >
            <WriteOffStep
              recipe={recipe}
              times={times}
              onTimes={(x) => {
                // × ½ recounts every row, typed amounts too (OCT-874 AC-6).
                setTimes(x);
                setEdits(new Map());
              }}
              rows={plan.rows}
              onRow={setStep}
              onQty={(i, q) => setEdits((e) => new Map(e).set(i, q))}
            />
          </form>
        )}
      </Sheet>
    );
  }

  let writeOffRow;
  if (done)
    writeOffRow = (
      <ListRow
        icon={<Check aria-hidden="true" />}
        description={
          done.skipped
            ? t('fridge.writeoff.skipped', { count: done.skipped })
            : t('fridge.writeoff.done_sub')
        }
        action={
          <button
            type="button"
            className="list-row__action"
            onClick={() => undoCook(done)}
          >
            {t('fridge.writeoff.undo')}
          </button>
        }
      >
        {t('fridge.writeoff.done', { count: done.n })}
      </ListRow>
    );
  else if (!online)
    writeOffRow = (
      <ListRow
        icon={<Package aria-hidden="true" />}
        description={t('fridge.writeoff.offline')}
        disabled
      >
        {t('fridge.writeoff.row')}
      </ListRow>
    );
  else {
    const all = writeOffPlan(recipe, 1, fridge);
    writeOffRow = (
      <ListRow
        icon={<Package aria-hidden="true" />}
        description={t('fridge.writeoff.sub', {
          a: num(all.have),
          b: num(all.total),
        })}
        onClick={() => setStep('writeoff')}
      >
        {t('fridge.writeoff.row')}
      </ListRow>
    );
  }

  let note = t(drink ? 'cook.finish.measure' : 'cook.finish.weigh');
  if (!online)
    note = t(changed ? 'cook.finish.offline_old' : 'cook.finish.offline');
  else if (changed && cookedG !== null && !valid)
    note = t('cook.finish.weight_err', { u });
  else if (warn)
    note = t(
      cookedG > rawG
        ? 'cook.finish.check_weight.heavier'
        : 'cook.finish.check_weight.lighter',
      { x: num(ratio), w: w.fmt(rawG), u },
    );

  let keepSub = t('ready.keep_off_sub');
  if (!online) keepSub = t('ready.keep_offline');
  else if (keep && valid)
    keepSub = t('ready.keep_sub', {
      left: leftText(cookedG, servingG({ ...recipe, cookedG })),
    });
  else if (keep) keepSub = t('ready.keep_sub_empty');

  return (
    <Sheet
      open={open}
      title={t(cooked ? 'ready.cooked_title' : 'cook.finish.title')}
      onClose={onClose}
      footer={
        keeping ? (
          <>
            {onLog && (
              <Button
                disabled={!valid}
                loading={busy}
                onClick={() => void log()}
              >
                {t('cook.finish.log')}
              </Button>
            )}
            <Button
              variant="plain"
              disabled={!valid || busy}
              onClick={() => void saveClose()}
            >
              {t('ready.save_close')}
            </Button>
          </>
        ) : (
          <>
            {online && changed && (
              <Button
                disabled={!valid}
                loading={busy}
                onClick={() => void save()}
              >
                {busy ? t('cook.finish.saving') : t('cook.finish.save')}
              </Button>
            )}
            {onLog && (
              <Button
                variant="tonal"
                disabled={busy}
                onClick={() => void log()}
              >
                {t('cook.finish.log')}
              </Button>
            )}
            <Button variant="plain" onClick={onExit}>
              {t('cook.finish.close')}
            </Button>
          </>
        )
      }
    >
      <List
        footer={
          <span className={warn && online ? 'cook__note--warn' : undefined}>
            {note}
          </span>
        }
      >
        <FormRow label={t(drink ? 'cook.finish.volume' : 'cook.finish.weight')}>
          <InlineNumber
            label={t(drink ? 'cook.finish.volume' : 'cook.finish.weight')}
            value={cookedG === null ? null : w.show(cookedG)}
            // Untouched ounces keep the saved grams, so «Save weight» doesn't appear by itself.
            onChange={(v) =>
              setCookedG(
                v === null
                  ? null
                  : recipe.cookedG !== null && v === w.show(recipe.cookedG)
                    ? recipe.cookedG
                    : w.toG(v),
              )
            }
            unit={u}
            decimals={w.us ? 1 : 0}
            error={changed && cookedG !== null && !valid}
            readOnly={!online}
          />
        </FormRow>
      </List>
      {withFridge && (
        <div className="writeoff__group">
          <List title={t('fridge.writeoff.group')}>{writeOffRow}</List>
        </div>
      )}
      {onKeep && (
        <List>
          <ListRow
            description={keepSub}
            value={
              <Switch
                checked={keeping}
                onChange={setKeep}
                label={t('ready.keep')}
                disabled={!online}
              />
            }
          >
            {t('ready.keep')}
          </ListRow>
        </List>
      )}
      {keeping && prev && (
        <Banner icon={<CookingPot aria-hidden="true" />}>
          {t('ready.prev', {
            when: when(
              new Date(prev.dish.cookedAt).toLocaleDateString('sv'),
              today,
            ),
            left: leftText(prev.leftG, prev.dish.servingG),
          })}
        </Banner>
      )}
    </Sheet>
  );
}
