import { useLayoutEffect, useRef, useState } from 'react';
import { FRIDGE_ITEMS_LIMIT } from '@oct/shared';
import { flushSync } from 'react-dom';
import { Users, WifiOff } from 'lucide-react';
import type {
  FoodHit,
  FridgeItem,
  FridgeItemInput,
  FridgeItemUpdate,
  FridgeUnit,
  Product,
} from '@oct/shared';
import type { HistoryDish } from '../../data/DataContext';
import {
  fridgeConflict,
  mergeFridgeEdit,
  withTheirs,
  type FridgeGroup,
} from '../../data/fridgeEdit';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { Field } from '../../ui/Field/Field';
import { parseDecimal } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { Segment } from '../../ui/Segment/Segment';
import { Sheet } from '../../ui/Sheet/Sheet';
import { ChangedSheet } from './ChangedSheet';
import { isLimitError } from '../supplements/LimitBanner';
import { cacheTime, useQtyText } from './FridgeList';
import { isGone } from './useChosenFridge';
import { SEP } from '../../i18n/translate';
import './FridgeItemSheet.css';

const UNITS = ['g', 'ml', 'pcs'] as const;
const NUMBERS = [
  ['kcal', 'kcal', 900],
  ['proteinG', 'protein', 100],
  ['fatG', 'fat', 100],
  ['carbsG', 'carbs', 100],
] as const;
type Num = (typeof NUMBERS)[number][0];
type Fields = 'name' | 'qty' | 'pieceG' | Num;

/** A new item from the picker: the name and where it came from, maybe per 100 g. */
export type FridgeDraft = Pick<FridgeItemInput, 'name' | 'source'> &
  Partial<FridgeItemInput>;

type Props = {
  /** Set: editing, with «Delete item»; none: a new one from `draft`. */
  item?: FridgeItem;
  draft?: FridgeDraft;
  online: boolean;
  /** Last successful sync, shown in the offline banner (OCT-872). */
  syncedAt?: number;
  /** Another person's fridge: a 404 may mean that it is closed. */
  theirs?: boolean;
  /** Who added the item, when not the user (AC-C.6). */
  addedBy?: string;
  /** Resolves when saved; a rejection keeps the sheet open with an error. */
  onSave: SaveFridgeItem;
  onDelete?: () => void;
  onClose: () => void;
};

/**
 * A new item with its amount, or an edit of the item as it was opened, with `qty` only when the user
 * changed it (OCT-885).
 */
export type SaveFridgeItem = (
  ...a: [FridgeItemInput] | [FridgeItemUpdate, FridgeItem]
) => Promise<unknown>;

// The decimal separator follows the interface language; the parser takes both.
const show = (n: number | null | undefined, locale: string) =>
  n == null ? '' : locale === 'ru' ? String(n).replace('.', ',') : String(n);

const texts = (
  i: Partial<FridgeItem | FridgeDraft> | undefined,
  locale: string,
): Record<Fields, string> => ({
  name: i?.name ?? '',
  qty: show(i?.qty, locale),
  pieceG: show(i?.pieceG, locale),
  kcal: show(i?.per100?.kcal, locale),
  proteinG: show(i?.per100?.proteinG, locale),
  fatG: show(i?.per100?.fatG, locale),
  carbsG: show(i?.per100?.carbsG, locale),
});
const GROUP_FIELDS: Record<FridgeGroup, Fields[]> = {
  name: ['name'],
  amount: ['qty', 'pieceG'],
  nutrition: ['kcal', 'proteinG', 'fatG', 'carbsG'],
};

/** «Item» (OCT-791 F, F2): how much is at home, per 100 g folded away. Mounted while open. */
export function FridgeItemSheet({
  item,
  draft,
  online,
  syncedAt,
  theirs,
  addedBy,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const { t, locale, num } = useT();
  // As opened, not as synced since: a cook elsewhere isn't the user's change. After a conflict the
  // edit goes on from what the server has.
  const [base, setBase] = useState(item);
  const from = base ?? draft;
  const [unit, setUnit] = useState<FridgeUnit>(from?.unit ?? 'g');
  const [text, setText] = useState(() => texts(from, locale));
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Fields, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<false | 'limit' | 'gone' | 'error'>(
    false,
  );
  /** Someone changed the same fields meanwhile: the edit as it was sent and the item as it is now. */
  const [conflict, setConflict] = useState<{
    edit: FridgeItemUpdate;
    now: FridgeItem;
    mine: FridgeGroup[];
    groups: FridgeGroup[];
  } | null>(null);
  const qtyText = useQtyText();
  const refs = useRef<Partial<Record<Fields, HTMLInputElement | null>>>({});
  const answerRef = useRef<HTMLDivElement>(null);
  // The answer is above the fields: in a scrolled sheet «Save» would seem to do nothing.
  useLayoutEffect(() => {
    if (failed) answerRef.current?.scrollIntoView?.({ block: 'start' });
  }, [failed]);

  const errors: Partial<Record<Fields, string>> = {};
  const name = text.name.trim();
  if (!name) errors.name = t('fridge.item.name_err');
  const number = (k: Fields, max: number, positive = false) => {
    const n = parseDecimal(text[k].trim());
    if (n === null || !Number.isFinite(n) || n < 0 || (positive && n === 0))
      errors[k] = t('manual_dish.err.number');
    else if (n > max) errors[k] = t('fridge.item.err_max', { max: num(max) });
    else return n;
  };
  const qty = number('qty', 100000);
  const pieceG =
    unit === 'pcs' && text.pieceG.trim() ? number('pieceG', 5000, true) : null;
  // Per 100 g: all four or none (ADR-0055 §4); an empty macro next to kcal is 0.
  const anyPer100 = NUMBERS.some(([k]) => text[k].trim());
  const per100 = {} as Record<Num, number>;
  if (anyPer100)
    for (const [k, , max] of NUMBERS) {
      if (k !== 'kcal' && !text[k].trim()) per100[k] = 0;
      else {
        const n = number(k, max);
        if (n !== undefined) per100[k] = n;
      }
    }

  const field = (k: Fields) => ({
    ref: (el: HTMLInputElement | null) => {
      refs.current[k] = el;
    },
    value: text[k],
    onChange: (e: { target: { value: string } }) =>
      setText((s) => ({ ...s, [k]: e.target.value.replace(/-/g, '') })),
    onBlur: () => setTouched((s) => ({ ...s, [k]: true })),
    error: touched[k] ? errors[k] : undefined,
    autoComplete: 'off',
    disabled: !online,
  });

  const sumOf = (
    p: Record<Num, number>,
    key: 'per100_sum' | 'per100_now' = 'per100_sum',
  ) =>
    t(`fridge.item.${key}`, {
      k: num(Math.round(p.kcal)),
      p: num(p.proteinG),
      f: num(p.fatG),
      c: num(p.carbsG),
    });

  const groupText = (g: FridgeGroup, i: FridgeItemUpdate, qty: number) => {
    if (g === 'name') return i.name;
    if (g === 'nutrition')
      return i.per100
        ? sumOf(i.per100, 'per100_now')
        : t('fridge.item.per100_now_none');
    const amount = qtyText({ qty, unit: i.unit });
    return i.pieceG
      ? `${amount}${SEP}${t('fridge.writeoff.piece', { g: num(i.pieceG) })}`
      : amount;
  };

  /** Someone changed the same fields: the user chooses, what they typed stays in the form. */
  const showConflict = (edit: FridgeItemUpdate, now: FridgeItem) => {
    const { mine, conflicts } = mergeFridgeEdit(base!, edit, now);
    // Other fields, changed twice while it was sent: nothing to choose, another «Save» goes from `now`.
    if (!conflicts.length) setFailed('error');
    setConflict(
      conflicts.length
        ? {
            edit: { ...edit, qty: edit.qty ?? base!.qty },
            now,
            mine,
            groups: conflicts,
          }
        : null,
    );
    const fresh = texts(now, locale);
    // Not the user's edits: otherwise the next «Save» would put the old values back.
    const take = (Object.keys(GROUP_FIELDS) as FridgeGroup[])
      .filter((g) => !mine.includes(g))
      .flatMap((g) => GROUP_FIELDS[g]);
    setText((s) => ({
      ...s,
      ...Object.fromEntries(take.map((k) => [k, fresh[k]])),
    }));
    if (!mine.includes('amount')) setUnit(now.unit);
    setBase(now);
  };

  const save = async () => {
    const first = (Object.keys(text) as Fields[]).find((k) => errors[k]);
    if (first) {
      // Errors render first, so focus reads them via aria-describedby (WCAG 3.3.1).
      flushSync(() => {
        setTouched(Object.fromEntries(Object.keys(text).map((k) => [k, true])));
        if (NUMBERS.some(([k]) => k === first)) setOpen(true);
      });
      refs.current[first]?.focus();
      return;
    }
    const input = {
      name,
      qty: qty!,
      unit,
      pieceG,
      per100: anyPer100 ? per100 : null,
      source: from?.source ?? 'manual',
      foodId: from?.foodId ?? null,
      barcode: from?.barcode ?? null,
    };
    if (!base) await send(() => onSave(input));
    else
      await edit(
        qty === base.qty && unit === base.unit
          ? { ...input, qty: undefined }
          : input,
        base,
      );
  };

  const send = async (request: () => Promise<unknown>) => {
    setSaving(true);
    setFailed(false);
    try {
      await request();
    } catch (err) {
      setFailed(
        isLimitError(err) ? 'limit' : theirs && isGone(err) ? 'gone' : 'error',
      );
      setSaving(false);
    }
  };
  const edit = (input: FridgeItemUpdate, from: FridgeItem) =>
    send(() =>
      onSave(input, from).catch((err: unknown) => {
        const now = fridgeConflict(err);
        if (!now) throw err;
        setSaving(false);
        showConflict(input, now);
      }),
    );

  /** What the user changed and nobody else did is saved with either choice. */
  const keep = (side: 'now' | 'mine') => {
    const { edit: typed, now, mine, groups } = conflict!;
    const own =
      side === 'mine' ? mine : mine.filter((g) => !groups.includes(g));
    if (!own.length) return onClose();
    const all = Object.keys(GROUP_FIELDS) as FridgeGroup[];
    void edit(
      withTheirs(
        typed,
        all.filter((g) => !own.includes(g)),
        now,
      ),
      now,
    );
  };

  const error =
    failed &&
    (failed === 'limit'
      ? t('fridge.item.limit', { max: FRIDGE_ITEMS_LIMIT })
      : failed === 'gone'
        ? t('fridge.gone')
        : t('fridge.item.error'));
  const sum =
    anyPer100 && Object.keys(per100).length === 4 ? sumOf(per100) : null;
  if (conflict)
    return (
      <ChangedSheet
        // Changed once more: the new value is chosen again.
        key={conflict.now.fridgeRev}
        amount={conflict.groups.length === 1 && conflict.groups[0] === 'amount'}
        name={base!.name}
        now={conflict.groups.map((g) =>
          groupText(g, conflict.now, conflict.now.qty),
        )}
        mine={conflict.groups.map((g) =>
          groupText(g, conflict.edit, conflict.edit.qty!),
        )}
        error={error || undefined}
        busy={saving}
        onKeep={keep}
        onBack={() => {
          setFailed(false);
          setConflict(null);
        }}
      />
    );
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('fridge.item.title')}
      footer={
        <Button disabled={!online} loading={saving} onClick={() => void save()}>
          {t('fridge.item.save')}
        </Button>
      }
    >
      <div className="fridge-item">
        {!online && (
          <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
            {syncedAt
              ? t('fridge.offline_at', { time: cacheTime(locale, syncedAt) })
              : t('fridge.offline')}
          </Banner>
        )}
        {error && (
          <div ref={answerRef}>
            <Banner tone="danger">{error}</Banner>
          </div>
        )}
        <Field
          {...field('name')}
          label={t('fridge.item.name')}
          maxLength={120}
          hint={
            sum
              ? t('fridge.item.source', {
                  source: t(`fridge.source.${from?.source ?? 'manual'}`),
                  k: num(Math.round(per100.kcal)),
                })
              : t(`fridge.source.${from?.source ?? 'manual'}`)
          }
        />
        <div className="fridge-item__qty">
          <Field
            {...field('qty')}
            label={t('fridge.item.have')}
            inputMode="decimal"
            data-autofocus
          />
          <Segment
            label={t('fridge.item.unit')}
            options={UNITS.map((u) => ({
              value: u,
              label: t(`fridge.unit.${u}`),
            }))}
            value={unit}
            onChange={setUnit}
          />
        </div>
        {unit === 'pcs' && (
          <Field
            {...field('pieceG')}
            label={t('fridge.item.piece')}
            hint={t('fridge.item.piece_note')}
            inputMode="decimal"
            suffix={t('unit.g')}
          />
        )}
        {addedBy && (
          <p className="fridge-item__by">
            <Users aria-hidden="true" />
            <span>{t('fridge.added_by', { name: addedBy })}</span>
          </p>
        )}
        <List>
          <ListRow
            expanded={open}
            description={sum ?? t('fridge.item.per100_none')}
            onClick={() => setOpen((o) => !o)}
          >
            {t('fridge.item.nutrition')}
          </ListRow>
        </List>
        {open && (
          <div className="fridge-item__numbers">
            {NUMBERS.map(([k, label]) => (
              <Field
                key={k}
                {...field(k)}
                label={t(`fridge.item.${label}`)}
                inputMode="decimal"
                suffix={t(k === 'kcal' ? 'today.kcal' : 'unit.g')}
              />
            ))}
          </div>
        )}
        {item && onDelete && (
          <Button variant="danger-plain" disabled={!online} onClick={onDelete}>
            {t('fridge.item.delete')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** An item from a diary dish: per 100 g from its grams, none at 0 g (OCT-828 grooming). */
export const fromHistory = (d: HistoryDish): FridgeDraft => ({
  name: d.name,
  source: 'history',
  unit: d.unit === 'ml' ? 'ml' : 'g',
  per100:
    d.grams > 0
      ? {
          kcal: r1((d.kcal * 100) / d.grams),
          proteinG: r1((d.proteinG * 100) / d.grams),
          fatG: r1((d.fatG * 100) / d.grams),
          carbsG: r1((d.carbsG * 100) / d.grams),
        }
      : null,
});

/** An item from the food database, linked by `foodId` (ADR-0055 §4). */
export const fromFood = (f: FoodHit): FridgeDraft => ({
  name: f.name,
  source: 'food',
  foodId: f.id,
  unit: f.per,
  per100: {
    kcal: r1(f.kcal100),
    proteinG: r1(f.protein100),
    fatG: r1(f.fat100),
    carbsG: r1(f.carbs100),
  },
});

/**
 * An item from a product found by its barcode, or by name in Open Food Facts: then the source
 * is the database, the barcode is kept. No kcal: no per 100 g.
 */
export const fromProduct = (p: Product, scanned: boolean): FridgeDraft => ({
  name: p.name ?? p.brand ?? '',
  source: scanned ? 'barcode' : 'food',
  barcode: p.code,
  unit: p.per,
  per100:
    p.kcal100 == null
      ? null
      : {
          kcal: r1(p.kcal100),
          proteinG: r1(p.protein100 ?? 0),
          fatG: r1(p.fat100 ?? 0),
          carbsG: r1(p.carbs100 ?? 0),
        },
});
