import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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
import { RecipeGone, RETRY_MS, type ReadyLeft } from '../../data/DataContext';
import { ApiError } from '../../api/client';
import { useT } from '../../i18n';
import {
  Check,
  CookingPot,
  Package,
  Refrigerator,
  WifiOff,
} from 'lucide-react';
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
import { FridgeChoiceStep } from './FridgeChoiceStep';
import { FridgeWait, useQtyText } from './FridgeList';
import { useAlreadyUsed } from './useAlreadyUsed';
import { isGone, type CookFridge, type CookFridges } from './useChosenFridge';
import {
  type Edits,
  MatchStep,
  planWithPicks,
  recheckPlan,
  type RowNotes,
  WriteOffStep,
} from './WriteOffStep';

/** The list is read again before «Use up», but a slow answer must not hold it. */
const REFRESH_MS = 5000;

/** «≈ 6 servings · 2 100 g», «< ½ serving · 120 g» or just the weight without servings (ADR-0047 §5). */
export function useLeftText(units?: Units, unit: DishUnit = 'g') {
  const { t, locale } = useT();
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
    // `num` is for whole numbers: 5.5 would read «6».
    return t('ready.left_servings', {
      count: n,
      n: new Intl.NumberFormat(locale).format(n),
      ...g,
    });
  };
}

/** `notes`: a line per item that came out otherwise than asked (AC-C.16, C.19). */
type Done = { id: number; n: number; person?: number; notes: string[] };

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
  /**
   * PUT /api/recipes/:id with the new cooked weight; throws on failure. None: another person's recipe,
   * the weight counts for this cooking only.
   */
  onSave?: (cookedG: number) => Promise<void>;
  /** Another person's recipe is no longer open: only a serving can be logged (AC-B.10). */
  gone?: boolean;
  /**
   * «Log a serving»; `readyDishId` when the leftovers were kept, the serving comes from them.
   * `cookedG`: the weight of this cooking, only without `onSave`.
   */
  onLog?: (readyDishId?: number, cookedG?: number) => void;
  /** POST /api/ready-dishes, `person`: into whose fridge; throws on failure. Absent: no «Keep leftovers». */
  onKeep?: (cookedG: number, person?: number) => Promise<ReadyDish>;
  /** «Undo» on «kept»: PATCH discarded, in the fridge it was put in. */
  onDiscard?: (id: number, person?: number) => Promise<unknown>;
  /** What is at home; the «Fridge» group shows when some fridge isn't empty and `onCook` is there. */
  fridge?: CookFridges;
  /** POST /api/cooks, `person`: from whose fridge; throws on failure. */
  onCook?: (input: CookInput, person?: number) => Promise<Cook>;
  /** «Undo» of a write-off; never touches the kept dish. */
  onUndoCook?: (id: number, person?: number) => Promise<unknown>;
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
  gone = false,
  onLog,
  onKeep,
  onDiscard,
  fridge,
  onCook,
  onUndoCook,
}: Props) {
  const { t, num, locale } = useT();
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
  const list = fridge?.list ?? [];
  const same = (a: CookFridge) => (b: CookFridge) => a.person === b.person;
  const chosen = list.find((f) => f.person === fridge?.person) ?? list[0];
  /** «Keep leftovers» as the user set it; null: not touched, the default. */
  const [keepSet, setKeep] = useState<boolean | null>(null);
  /**
   * Whose fridge this opening is about, for both using up and keeping. Once its access is closed,
   * nothing may go into another one without a choice.
   */
  const [to, setTo] = useState<CookFridge>(chosen ?? {});
  /** The user did something here: `to` no longer follows the chosen fridge. */
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  // The local copy changed (saved here or synced): start from the new weight.
  useEffect(() => {
    // Nothing to conflict with in this cooking: the author's edit does not replace what was typed.
    if (onSave || !pinned) setCookedG(recipe.cookedG);
  }, [recipe.cookedG]);
  const qtyText = useQtyText();
  /** 'main', 'writeoff', the choice of a fridge or the ingredient index being matched. */
  const [step, setStep] = useState<'main' | 'writeoff' | 'fridge' | number>(
    'main',
  );
  /** Where the choice of a fridge was opened from. */
  const [choosing, setChoosing] = useState<'main' | 'writeoff'>('writeoff');
  const [times, setTimes] = useState(1);
  const [picks, setPicks] = useState<Map<number, FridgeItem | null>>(
    () => new Map(),
  );
  const [edits, setEdits] = useState<Edits>(() => new Map());
  /** The write-off done in this opening: «Used up N items · Undo», and how many it had to skip. */
  const [done, setDone] = useState<Done | null>(null);
  const undone = useRef(new Set<number>());
  /**
   * The fridge the list was made from, as it was then: a sync must not change the amounts under the
   * user's hands, and once its access is closed nothing may go into another one.
   */
  const [from, setFrom] = useState<CookFridge | null>(null);
  const [notes, setNotes] = useState<RowNotes>(() => new Map());
  /** Grows each time the list turned out to be out of date. */
  const [changes, setChanges] = useState(0);
  /** A request whose answer was lost: the same one goes again as it was. */
  const lost = useRef<{ key: string; at: number } | null>(null);
  const [losses, setLosses] = useState(0);
  /** Another opening or another fridge: a «Use up» still reading the old list is dropped. */
  const run = useRef(0);
  const top = useRef<HTMLDivElement>(null);
  const whose = useRef<HTMLButtonElement>(null);
  const start = (next: CookFridge | null) => {
    run.current++;
    setFrom(next);
    setPicks(new Map());
    setEdits(new Map());
    setNotes(new Map());
    setChanges(0);
    lost.current = null;
  };
  // Each opening starts with «Keep leftovers» as by default (OCT-629 1.1) and on the first step.
  useEffect(() => {
    if (!open) return;
    setKeep(null);
    setTo(chosen ?? {});
    // Another cooking starts from the author's weight; back from the steps it is the same one.
    if (cooked && !onSave) setCookedG(recipe.cookedG);
    setPinned(false);
    setStep('main');
    setTimes(1);
    start(null);
    setDone(null);
    return () => {
      run.current++;
    };
  }, [open]);
  /** `to` as it is now; none: its access was closed. */
  const target = list.find(same(to));
  // Opened before the first sync: the chosen fridge may become known only now.
  if (!pinned && target && chosen && !same(chosen)(to)) setTo(chosen);
  /** `from` as it is now; none: its access was closed. */
  const live = from && list.find(same(from));
  // Another person's fridge chosen before it was loaded.
  const loaded = from && !from.items && live?.items ? live : null;
  useEffect(() => {
    if (loaded) setFrom(loaded);
  }, [loaded]);
  const items = from?.items ?? [];
  // The tapped row is gone with its step: the focus must not fall out of the sheet.
  const shownStep = useRef(step);
  useEffect(() => {
    const before = shownStep.current;
    shownStep.current = step;
    if (before === step) return;
    const title = document.querySelector<HTMLElement>(
      'dialog[open] [data-autofocus]',
    );
    const now = document.activeElement;
    if (now === document.body || now === title)
      (before === 'fridge' && whose.current ? whose.current : title)?.focus();
  }, [step]);
  useEffect(() => {
    if (changes) top.current?.focus();
  }, [changes]);
  const already = useAlreadyUsed({
    recipeId: recipe.id,
    person: from?.person,
    load: open && online && step === 'writeoff' ? fridge?.cooks : undefined,
    again: losses,
    skip: undone.current,
  });
  const valid =
    cookedG !== null &&
    recipeInputSchema.shape.cookedG.safeParse(cookedG).success;
  const changed = cookedG !== recipe.cookedG;
  const { rawG } = recipeTotals(recipe.ingredients);
  const warn = valid && weightWarning({ ...recipe, cookedG });
  const ratio =
    valid && rawG ? Math.max(cookedG, rawG) / Math.min(cookedG, rawG) : 0;
  const shared = !!(target ?? to).shared;
  // Others would see the name of a hidden recipe: only by the user's own choice (AC-C.31).
  const keep = keepSet ?? !(recipe.hidden && shared);
  const keeping = !!onKeep && online && !gone && keep;
  const prev = ready.at(-1);

  const errorText = (
    err: unknown,
    person: number | undefined,
    other: 'ready.error' | 'fridge.writeoff.error',
  ) => {
    if (err instanceof RecipeGone) return t('recipe.gone_banner');
    return t(person !== undefined && isGone(err) ? 'fridge.closed' : other);
  };

  /** True once the weight is saved. */
  const save = async () => {
    if (!valid || !onSave) return false;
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
    setPinned(true);
    if (onSave && changed && !(await save())) return null;
    setBusy(true);
    try {
      return await onKeep(cookedG, to.person);
    } catch (err) {
      toast({ text: errorText(err, to.person, 'ready.error') });
      return null;
    } finally {
      setBusy(false);
    }
  };

  // A serving is counted from the saved weight: save an edited one first.
  const log = async () => {
    if (keeping) {
      const dish = await keepNow();
      if (dish && onSave) onLog?.(dish.id);
      else if (dish) onLog?.(dish.id, cookedG!);
      return;
    }
    if (!onSave) return onLog?.(undefined, valid ? cookedG : undefined);
    if (online && changed && valid && !(await save())) return;
    onLog?.();
  };

  const saveClose = async () => {
    const { person } = to;
    const dish = await keepNow();
    if (!dish) return;
    // The toast must not land in the closing sheet.
    flushSync(onExit);
    toast({
      text: t('ready.kept', { name: recipe.name }),
      ms: 5000,
      action: {
        label: t('common.undo'),
        onClick: () =>
          void onDiscard?.(dish.id, person).catch((err) =>
            toast({
              text: t(
                person !== undefined && isGone(err)
                  ? 'fridge.closed'
                  : 'ready.undo_error',
              ),
            }),
          ),
      },
    });
  };

  const plan = planWithPicks(recipe, times, items, picks, edits);
  const n = plan.writeoffs.length;
  // Nothing to write off (only staples or 0 g): no «Use up ingredients» row (OCT-992).
  const withFridge =
    !!onCook &&
    list.some((f) => (f.items ? f.items.length : f.person !== undefined)) &&
    plan.rows.length > 0;

  const undoCook = (cook: Done) => {
    const { id } = cook;
    // The toast and the row both undo: only the first one goes out.
    if (undone.current.has(id)) return;
    undone.current.add(id);
    setDone((d) => (d?.id === id ? null : d));
    void Promise.resolve(onUndoCook?.(id, cook.person)).catch((err) => {
      undone.current.delete(id);
      // Failed: bring the row back so the undo can be tried again.
      setDone((d) => d ?? cook);
      const closed = cook.person !== undefined && isGone(err);
      toast({
        text: t(closed ? 'fridge.closed' : 'fridge.writeoff.undo_error'),
      });
    });
  };

  /** The fridge as it is now; none: not read in time, the server has the last word. */
  const refresh = async (person?: number) => {
    let timer: number | undefined;
    try {
      return await Promise.race([
        fridge?.refresh?.(person),
        new Promise<undefined>((resolve) => {
          timer = window.setTimeout(resolve, REFRESH_MS);
        }),
      ]);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  /** True when the plan no longer holds: the list on screen is the new one then. */
  const recheck = (now: readonly FridgeItem[]) => {
    const next = recheckPlan(recipe, times, items, picks, edits, now);
    if (!next.changed) return false;
    setFrom((f) => f && { ...f, items: next.items });
    setPicks(next.picks);
    setEdits(next.edits);
    setNotes(next.notes);
    setChanges((c) => c + 1);
    return true;
  };

  /** The amounts start over; an item in a new unit still waits for its own (E-9). */
  const asking = (): Edits =>
    new Map(
      [...notes].flatMap(([i, note]) =>
        note === 'unit' ? [[i, 'ask'] as const] : [],
      ),
    );

  const writeOff = async () => {
    if (!onCook || !from || !n || plan.invalid || busy || !online || gone)
      return;
    const { person } = from;
    const input = { recipeId: recipe.id, times, writeoffs: plan.writeoffs };
    const key = JSON.stringify(input);
    const mine = run.current;
    setBusy(true);
    try {
      // The lost one may have been done: the fridge it left would look like someone's change.
      const retry =
        lost.current?.key === key && Date.now() - lost.current.at < RETRY_MS;
      if (!retry) {
        const now = await refresh(person);
        if (run.current !== mine || (now && recheck(now))) return;
      }
      const cook = await onCook(input, person);
      lost.current = null;
      // A server without the result by rows refuses the whole cook instead of skipping any.
      const used = cook.items
        ? cook.items.filter((i) => i.status === 'done').length
        : n;
      if (!used) {
        const now = await refresh(person);
        if (run.current !== mine || (now && recheck(now))) return;
        // The fridge is not what the list was made from: start it over.
        setPicks(new Map());
        setEdits(asking());
        toast({ text: t('fridge.writeoff.error') });
        return;
      }
      const result: Done = {
        id: cook.id,
        n: used,
        person,
        notes: [
          ...plan.writeoffs.flatMap((w, i) => {
            const got = cook.items?.[i];
            const item = plan.rows.find(
              (r) => r.item?.id === w.fridgeItemId,
            )!.item!;
            const { name } = item;
            if (got?.status === 'gone')
              return t('fridge.writeoff.res_gone', { name });
            if (got?.status === 'unit_changed')
              return t('fridge.writeoff.res_unit', { name });
            if (got && got.qty < w.qty)
              return t('fridge.writeoff.res_less', {
                name,
                q: qtyText({ qty: got.qty, unit: item.unit }),
              });
            return [];
          }),
          ...plan.rows.flatMap((r) =>
            r.asks
              ? [t('fridge.writeoff.res_empty', { name: r.item!.name })]
              : [],
          ),
        ],
      };
      setDone(result);
      start(null);
      setStep('main');
      toast({
        text: [
          t('fridge.writeoff.done', { count: used }),
          ...(used < n
            ? [t('fridge.writeoff.skipped', { count: n - used })]
            : []),
        ].join('. '),
        ms: 6000,
        action: {
          label: t('fridge.writeoff.undo'),
          onClick: () => undoCook(result),
        },
      });
    } catch (err) {
      const refused =
        err instanceof RecipeGone ||
        (err instanceof ApiError && err.status >= 400 && err.status < 500);
      lost.current = refused ? null : { key, at: Date.now() };
      // It may have been done after all: «already used up» will tell.
      setLosses((l) => l + 1);
      toast({ text: errorText(err, person, 'fridge.writeoff.error') });
    } finally {
      setBusy(false);
    }
  };

  const whoseRow = (at: 'main' | 'writeoff') =>
    (list.length > 1 || to.person !== undefined) && (
      <ListRow
        ref={whose}
        icon={<Refrigerator aria-hidden="true" />}
        description={to.name ?? t('fridge.mine')}
        onClick={() => {
          setChoosing(at);
          setStep('fridge');
        }}
      >
        {t('fridge.writeoff.fridge')}
      </ListRow>
    );

  const goneBanner = gone && (
    <Banner title={t('recipe.gone_banner')}>{t('recipe.gone_log')}</Banner>
  );

  if (step !== 'main') {
    const alreadyBy =
      already?.by === 'me'
        ? t('fridge.writeoff.you')
        : fridge?.names?.get(already?.by ?? -1);
    const at = new Date(already?.cookedAt ?? 0);
    const alreadyAt = t('fridge.writeoff.at', {
      day: when(at.toLocaleDateString('sv'), today),
      time: at.toLocaleTimeString(locale, {
        hour: 'numeric',
        minute: '2-digit',
      }),
    });
    const matching = typeof step === 'number';
    const row = matching ? plan.rows.find((r) => r.index === step) : null;
    return (
      <Sheet
        open={open}
        title={t(
          matching
            ? 'fridge.writeoff.match.title'
            : step === 'fridge'
              ? 'fridge.writeoff.which'
              : 'fridge.writeoff.row',
        )}
        onClose={onClose}
        back={{
          label: t('fridge.writeoff.back'),
          onClick: () =>
            setStep(
              step === 'writeoff'
                ? 'main'
                : step === 'fridge'
                  ? choosing
                  : 'writeoff',
            ),
        }}
        footer={
          step === 'writeoff' &&
          from?.items && (
            <Button
              type="submit"
              form="writeoff-form"
              disabled={!n || plan.invalid || !online || gone}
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
            fridge={live?.items ?? items}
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
              setNotes((n) => {
                const next = new Map(n);
                next.delete(step);
                return next;
              });
              setStep('writeoff');
            }}
          />
        ) : step === 'fridge' ? (
          <FridgeChoiceStep
            list={list}
            person={to.person}
            closed={!target}
            onPick={(next) => {
              setPinned(true);
              if (!target || !same(next)(target)) {
                start(choosing === 'writeoff' ? next : null);
                setTo(next);
                setKeep(null);
                fridge?.onChoose?.(next.person ?? 'mine');
              }
              setStep(choosing);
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
            {(gone || !online || changes > 0 || already) && (
              <div ref={top} tabIndex={-1} className="writeoff__top">
                {goneBanner}
                {!online && (
                  <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
                    {t('fridge.writeoff.offline')}
                  </Banner>
                )}
                {changes > 0 && <Banner>{t('fridge.writeoff.changed')}</Banner>}
                {already && (
                  <Banner tone="warning">
                    {t(
                      !alreadyBy
                        ? 'fridge.writeoff.repeat_unnamed'
                        : 'fridge.writeoff.repeat',
                      { who: alreadyBy ?? '', when: alreadyAt },
                    )}
                  </Banner>
                )}
              </div>
            )}
            {whoseRow('writeoff') && <List>{whoseRow('writeoff')}</List>}
            {from?.items ? (
              <WriteOffStep
                notes={notes}
                recipe={recipe}
                times={times}
                onTimes={(x) => {
                  // × ½ recounts every row, typed amounts too (OCT-874 AC-6).
                  setTimes(x);
                  setEdits(asking());
                }}
                rows={plan.rows}
                onRow={setStep}
                onQty={(i, q) => setEdits((e) => new Map(e).set(i, q))}
              />
            ) : (
              <FridgeWait
                online={online}
                failed={live?.failed}
                onRetry={fridge?.onRetry}
              />
            )}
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
          done.notes.length
            ? done.notes.map((note, i) => (
                <span key={i} className="writeoff__result">
                  {note}
                </span>
              ))
            : t('fridge.writeoff.done_sub')
        }
        action={
          <button
            type="button"
            className="list-row__action list-row__under"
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
    const now = target ?? to;
    const all = now.items && writeOffPlan(recipe, 1, now.items);
    writeOffRow = (
      <ListRow
        icon={<Package aria-hidden="true" />}
        description={
          all &&
          t('fridge.writeoff.sub', { a: num(all.have), b: num(all.total) })
        }
        onClick={() => {
          setPinned(true);
          if (!from) start(now);
          setStep('writeoff');
        }}
      >
        {t('fridge.writeoff.row')}
      </ListRow>
    );
  }

  let note = t(drink ? 'cook.finish.measure' : 'cook.finish.weigh');
  if (!online && onSave)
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
  else if (!onSave && changed) note = t('cook.finish.only_now');

  let keepSub = t(onSave ? 'ready.keep_off_sub' : 'ready.keep_off_theirs');
  if (!online) keepSub = t('ready.keep_offline');
  else if (recipe.hidden && shared) keepSub = t('ready.keep_hidden');
  else if (keep && shared) keepSub = t('ready.keep_shared');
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
            {onSave && online && changed && (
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
      {goneBanner}
      <List
        footer={
          <span
            className={
              warn && (online || !onSave) ? 'cook__note--warn' : undefined
            }
          >
            {note}
          </span>
        }
      >
        <FormRow label={t(drink ? 'cook.finish.volume' : 'cook.finish.weight')}>
          <InlineNumber
            label={t(drink ? 'cook.finish.volume' : 'cook.finish.weight')}
            value={cookedG === null ? null : w.show(cookedG)}
            // Untouched ounces keep the saved grams, so «Save weight» doesn't appear by itself.
            onChange={(v) => {
              setPinned(true);
              setCookedG(
                v === null
                  ? null
                  : recipe.cookedG !== null && v === w.show(recipe.cookedG)
                    ? recipe.cookedG
                    : w.toG(v),
              );
            }}
            unit={u}
            decimals={w.us ? 1 : 0}
            error={changed && cookedG !== null && !valid}
            readOnly={!online && !!onSave}
          />
        </FormRow>
      </List>
      {/* What was used up can be undone after the recipe is gone. */}
      {(gone ? done : withFridge || (onKeep && whoseRow('main'))) && (
        <div className="writeoff__group">
          {/* The row with the choice names the group itself. */}
          <List
            title={
              !gone && whoseRow('main') ? undefined : t('fridge.writeoff.group')
            }
          >
            {!gone && whoseRow('main')}
            {(done || withFridge) && writeOffRow}
          </List>
        </div>
      )}
      {onKeep && !gone && (
        <List>
          <ListRow
            description={keepSub}
            value={
              <Switch
                checked={keeping}
                onChange={(on) => {
                  setPinned(true);
                  setKeep(on);
                }}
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
