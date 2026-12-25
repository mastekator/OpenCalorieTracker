import { Check, Minus, Plus, Refrigerator } from 'lucide-react';
import {
  nameKey,
  round1,
  toItemQty,
  writeOffPlan,
  type CookInput,
  type FridgeItem,
  type Recipe,
} from '@oct/shared';
import { useT } from '../../i18n';
import { InlineNumber } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { useQtyText } from './FridgeList';
import '../../ui/WeightStepper/WeightStepper.css';
import './WriteOffStep.css';
import { SEP } from '../../i18n/translate';

/** The user's choice for an ingredient: another fridge item, or null for «Don't use up». */
export type Picks = ReadonlyMap<number, FridgeItem | null>;

/**
 * Amounts typed in a row (OCT-875), by ingredient index; null once the field is cleared,
 * 'ask' while an item in a new unit waits for its first amount (E-9).
 */
export type Edits = ReadonlyMap<number, number | null | 'ask'>;

/**
 * `writeOffPlan` with the user's picks and typed amounts on top, and the `writeoffs` it sends
 * (ADR-0055 §3): rows with an item and a valid amount; a changed item goes with its `ingredientIndex`.
 * Amounts are what the field shows: whole g and ml, pieces to 0.1.
 */
export function planWithPicks(
  recipe: Pick<Recipe, 'ingredients'>,
  times: number,
  fridge: readonly FridgeItem[],
  picks: Picks,
  edits: Edits = new Map(),
) {
  // Rows of one item share what is left of it, after picks and typed amounts (OCT-879).
  const left = new Map<number, number>();
  const rows = writeOffPlan(recipe, times, fridge).rows.map((r) => {
    const picked = picks.has(r.index);
    const item = picked ? picks.get(r.index)! : r.item;
    const edit = edits.get(r.index);
    const edited = edit !== undefined;
    /** Not used up until an amount is typed, the other rows are. */
    const asks = !!item && edit === 'ask';
    let raw: number | null = null;
    if (item)
      raw = edited
        ? edit === 'ask'
          ? null
          : edit
        : picked
          ? toItemQty(recipe.ingredients[r.index]!.grams * times, item)
          : r.qty;
    const step = item?.unit === 'pcs' ? 0.1 : 1;
    let qty = raw === null ? null : step < 1 ? round1(raw) : Math.round(raw);
    // A pinch the rounding makes 0 still goes as the smallest step, not as an error.
    if (!edited && raw !== null && raw > 0 && qty === 0) qty = step;
    /** Empty, 0 or less: «Use up» waits for a fix (OCT-874 AC-3). */
    const invalid = !!item && !asks && (qty === null ? edited : qty <= 0);
    const have = item ? (left.get(item.id) ?? item.qty) : 0;
    if (item && qty !== null && !invalid)
      left.set(item.id, Math.max(0, have - qty));
    return {
      ...(picked ? { index: r.index, by: null, unmatched: !item } : r),
      item,
      qty,
      picked,
      less: !!item && qty !== null && qty > have + 1e-9,
      invalid,
      asks,
    };
  });
  const writeoffs: CookInput['writeoffs'] = rows.flatMap((r) =>
    r.item && r.qty !== null && !r.invalid
      ? [
          {
            fridgeItemId: r.item.id,
            qty: r.qty,
            unit: r.item.unit,
            ...(r.picked && { ingredientIndex: r.index }),
          },
        ]
      : [],
  );
  return { rows, writeoffs, invalid: rows.some((r) => r.invalid) };
}

export type WriteOffRows = ReturnType<typeof planWithPicks>['rows'];

/** What happened to a row's item while the list was open. */
export type RowNotes = ReadonlyMap<number, 'gone' | 'unit'>;

/**
 * The plan on screen against the fridge as it is now. `changed`: something in the plan would be used
 * up otherwise than shown, so the user checks the list once more: a removed item is not used up
 * (AC-C.19), one counted in another unit waits for its amount (E-9). New items never join by themselves.
 */
export function recheckPlan(
  recipe: Pick<Recipe, 'ingredients'>,
  times: number,
  /** The items the plan was made from. */
  known: readonly FridgeItem[],
  picks: Picks,
  edits: Edits,
  now: readonly FridgeItem[],
) {
  const { rows } = planWithPicks(recipe, times, known, picks, edits);
  const live = new Map(now.filter((i) => !i.deletedAt).map((i) => [i.id, i]));
  const items = known.flatMap((i) => live.get(i.id) ?? []);
  const next = { picks: new Map(picks), edits: new Map(edits) };
  const notes = new Map<number, 'gone' | 'unit'>();
  for (const r of rows) {
    const item = r.item && live.get(r.item.id);
    if (!item?.qty) {
      next.picks.set(r.index, null);
      next.edits.delete(r.index);
      if (r.item && !item) notes.set(r.index, 'gone');
      continue;
    }
    if (r.picked) next.picks.set(r.index, item);
    if (r.asks || item.unit !== r.item!.unit) {
      next.edits.set(r.index, 'ask');
      notes.set(r.index, 'unit');
    }
  }
  const after = planWithPicks(recipe, times, items, next.picks, next.edits);
  const changed = after.rows.some((n, i) => {
    const r = rows[i]!;
    return (
      (r.qty !== null || n.qty !== null) &&
      (n.item?.id !== r.item?.id ||
        n.item?.unit !== r.item?.unit ||
        n.qty !== r.qty ||
        (n.less && !r.less))
    );
  });
  return { ...next, items, notes, changed };
}

type Props = {
  recipe: Recipe;
  times: number;
  onTimes: (times: number) => void;
  rows: WriteOffRows;
  notes?: RowNotes;
  /** A tap on a row: change its item. */
  onRow: (index: number) => void;
  /** A typed amount, in the item's unit. */
  onQty: (index: number, qty: number | null) => void;
};

/** «Use up ingredients», the second step of «Done!» (OCT-791 I): × recipe, then a row per ingredient. */
export function WriteOffStep({
  recipe,
  times,
  onTimes,
  rows,
  notes,
  onRow,
  onQty,
}: Props) {
  const { t, locale } = useT();
  // × ½ and pieces need a decimal.
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    .format;
  const qtyText = useQtyText();
  const unitText = (u: FridgeItem['unit']) => t(`fridge.unit.${u}`);
  const stepButton = (dir: 1 | -1) => (
    <button
      type="button"
      className="stepper__button"
      aria-label={t(dir < 0 ? 'fridge.writeoff.less' : 'fridge.writeoff.more')}
      disabled={dir < 0 ? times <= 0.5 : times >= 20}
      onClick={() => onTimes(times + dir / 2)}
    >
      {dir < 0 ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}
    </button>
  );
  return (
    <>
      <List>
        <ListRow
          description={
            recipe.servings
              ? t('fridge.writeoff.servings', {
                  count: recipe.servings * times,
                  n: num(recipe.servings * times),
                })
              : undefined
          }
          value={
            <span className="writeoff__stepper">
              {stepButton(-1)}
              {stepButton(1)}
            </span>
          }
        >
          {t('fridge.writeoff.cooked', { n: num(times) })}
        </ListRow>
      </List>
      <List
        footer={
          rows.length < recipe.ingredients.length
            ? `${t('fridge.writeoff.foot')} ${t('fridge.writeoff.foot_zero')}`
            : t('fridge.writeoff.foot')
        }
      >
        {rows.map((r) => {
          const ing = recipe.ingredients[r.index]!;
          const u = unitText(ing.unit === 'ml' ? 'ml' : 'g');
          const note = notes?.get(r.index);
          const unitNote = note === 'unit' && r.item && r.qty === null;
          const skip = !r.item || (r.qty === null && !r.invalid && !r.asks);
          return (
            <ListRow
              key={r.index}
              onClick={() => onRow(r.index)}
              chevron={false}
              description={
                <>
                  {!r.item && note === 'gone' ? (
                    <span className="writeoff__match writeoff__match--warn">
                      {t('fridge.writeoff.removed')}
                    </span>
                  ) : r.item ? (
                    <span className="writeoff__match">
                      <Refrigerator aria-hidden="true" />
                      {t('fridge.writeoff.have', {
                        name: r.item.name,
                        q: qtyText(r.item),
                      })}
                      {r.by === 'db' && `${SEP}${t('fridge.writeoff.by_db')}`}
                    </span>
                  ) : (
                    <span className="writeoff__match">
                      {t('fridge.writeoff.not_found')}
                      {SEP}
                      <span className="writeoff__choose">
                        {t('fridge.writeoff.choose')}
                      </span>
                    </span>
                  )}
                  {r.item?.unit === 'pcs' &&
                    (r.item.pieceG ? (
                      <span className="writeoff__match">
                        {t('fridge.writeoff.piece', { g: num(r.item.pieceG) })}
                      </span>
                    ) : (
                      <span className="writeoff__match">
                        {t('fridge.writeoff.no_piece')}
                        {SEP}
                        <span className="writeoff__choose">
                          {t('fridge.writeoff.choose')}
                        </span>
                      </span>
                    ))}
                  {unitNote && (
                    <span className="writeoff__match writeoff__match--warn">
                      {t(`fridge.writeoff.now_unit.${r.item!.unit}`)}
                    </span>
                  )}
                  {r.invalid && !unitNote && (
                    <span className="writeoff__match writeoff__match--error">
                      {t('fridge.writeoff.qty_error')}
                    </span>
                  )}
                  {r.less && r.item && (
                    <span className="writeoff__match writeoff__match--warn">
                      {t('fridge.writeoff.was_less', {
                        u: unitText(r.item.unit),
                      })}
                    </span>
                  )}
                </>
              }
              value={
                skip ? (
                  <span className="writeoff__skip">
                    {t('fridge.writeoff.skip')}
                  </span>
                ) : undefined
              }
              action={
                !skip && (
                  // Its own tap zone: the row's button still opens matching (OCT-875).
                  <label className="writeoff__qty">
                    <InlineNumber
                      label={`${r.item!.name}, ${unitText(r.item!.unit)}`}
                      value={r.qty}
                      onChange={(q) => onQty(r.index, q)}
                      unit={unitText(r.item!.unit)}
                      decimals={r.item!.unit === 'pcs' ? 1 : 0}
                      minDecimals={0}
                      unitAlways
                      placeholder={r.asks ? '—' : '0'}
                      error={r.invalid}
                    />
                  </label>
                )
              }
            >
              {`${ing.name}${SEP}${num(round1(ing.grams * times))}\u00a0${u}`}
            </ListRow>
          );
        })}
      </List>
    </>
  );
}

/**
 * «Match» (OCT-791 J): similar items first (same food or a shared word), then all the rest at home,
 * «Don't use up» last.
 */
export function MatchStep({
  recipe,
  times,
  fridge,
  index,
  current,
  onPick,
}: {
  recipe: Recipe;
  times: number;
  fridge: readonly FridgeItem[];
  index: number;
  current: FridgeItem | null;
  onPick: (item: FridgeItem | null) => void;
}) {
  const { t, num } = useT();
  const qtyText = useQtyText();
  const ing = recipe.ingredients[index]!;
  const words = nameKey(ing.name)
    .split(' ')
    .filter((w) => w.length >= 3);
  const live = fridge.filter((i) => i.deletedAt === null && i.qty > 0);
  const similar = live.filter(
    (i) =>
      i.id === current?.id ||
      (ing.foodId != null && i.foodId === ing.foodId) ||
      words.some((w) => nameKey(i.name).includes(w)),
  );
  const rest = live.filter((i) => !similar.includes(i));
  const row = (i: FridgeItem) => (
    <ListRow
      key={i.id}
      icon={<Refrigerator aria-hidden="true" />}
      description={t('fridge.writeoff.have_short', { q: qtyText(i) })}
      value={
        i.id === current?.id ? (
          <Check aria-label={t('fridge.writeoff.match.current')} />
        ) : undefined
      }
      chevron={false}
      onClick={() => onPick(i)}
    >
      {i.name}
    </ListRow>
  );
  return (
    <>
      <p className="writeoff__intro">
        {t('fridge.writeoff.match.in_recipe', {
          name: ing.name,
          q: `${num(round1(ing.grams * times))}\u00a0${t(`fridge.unit.${ing.unit === 'ml' ? 'ml' : 'g'}`)}`,
        })}
      </p>
      {similar.length > 0 && (
        <List title={t('fridge.writeoff.match.similar')}>
          {similar.map(row)}
        </List>
      )}
      {rest.length > 0 && (
        <List title={t('fridge.writeoff.match.all')}>{rest.map(row)}</List>
      )}
      <List
        footer={
          current
            ? t('fridge.writeoff.match.remember', {
                a: ing.name,
                b: current.name,
              })
            : undefined
        }
      >
        <ListRow
          icon={<Minus aria-hidden="true" />}
          chevron={false}
          onClick={() => onPick(null)}
        >
          {t('fridge.writeoff.match.skip')}
        </ListRow>
      </List>
    </>
  );
}
