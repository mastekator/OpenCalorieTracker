import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus } from 'lucide-react';
import {
  compositionSchema,
  searchSubstances,
  SUBSTANCE_KEYS,
  SUBSTANCES,
  SUPPLEMENT_DOSE_MAX,
  toCatalogUnit,
  type CompositionRow,
  type SubstanceKey,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { Field } from '../../ui/Field/Field';
import { parseDecimal } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useAmountText, useRowName } from './CompositionList';
import './CompositionSheet.css';

type Unit = CompositionRow['unit'];
type Step =
  | { kind: 'search' }
  | { kind: 'substance'; key: SubstanceKey }
  | { kind: 'custom'; name: string };

const CUSTOM_UNITS = ['mg', 'g', 'mcg'] as const;
const IU_KEYS: readonly SubstanceKey[] = ['vitAMcg', 'vitDMcg', 'vitEMg'];

/** The catalog unit first, a neighbour for labels in another one, IU for A, D and E. */
function unitsOf(key: SubstanceKey): Unit[] {
  const unit = SUBSTANCES[key].unit;
  const near = unit === 'g' ? 'mg' : unit === 'mg' ? 'mcg' : 'mg';
  return [unit, near, ...(IU_KEYS.includes(key) ? (['iu'] as const) : [])];
}

type Props = {
  rows: readonly CompositionRow[];
  /** The row to edit; null — a new one from the search. */
  index: number | null;
  /** A checked row goes back to the form at `index`, or at the end. */
  onDone: (row: CompositionRow, index: number | null) => void;
  onClose: () => void;
};

/** OCT-946 C–I: pick an ingredient and its amount; steps of one sheet. */
export function CompositionSheet({
  rows,
  index: start,
  onDone,
  onClose,
}: Props) {
  const { t, locale } = useT();
  const name = useRowName();
  const amountText = useAmountText();
  const [index, setIndex] = useState(start);
  const editing = index === null ? undefined : rows[index];
  const [step, setStep] = useState<Step>(() =>
    !editing
      ? { kind: 'search' }
      : 'key' in editing
        ? { kind: 'substance', key: editing.key }
        : { kind: 'custom', name: editing.name },
  );
  const [query, setQuery] = useState('');
  const [amount, setAmount] = useState(
    editing
      ? editing.amount.toLocaleString(locale, {
          useGrouping: false,
          maximumFractionDigits: 20,
        })
      : '',
  );
  const [unit, setUnit] = useState<Unit | null>(editing?.unit ?? null);
  const [shown, setShown] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const unitsId = useId();

  /** Another substance for the row being edited replaces it in place; the amount stays if its unit fits. */
  const replace = (fits: readonly Unit[], fallback: Unit) => {
    setIndex(start);
    if (start === null || !unit || !fits.includes(unit)) {
      setAmount('');
      setUnit(fallback);
    }
    setShown(false);
  };

  /** A catalog substance already in the list opens its row, not a second one (one row per substance). */
  const pick = (key: SubstanceKey) => {
    const at = rows.findIndex((r) => 'key' in r && r.key === key);
    const row = rows[at];
    if (row) {
      setIndex(at);
      setAmount(
        row.amount.toLocaleString(locale, {
          useGrouping: false,
          maximumFractionDigits: 20,
        }),
      );
      setUnit(row.unit);
      setShown(false);
    } else replace(unitsOf(key), SUBSTANCES[key].unit);
    setStep({ kind: 'substance', key });
  };

  if (step.kind === 'search') {
    const hits = searchSubstances(query);
    const q = query.trim();
    const custom = (
      <ListRow
        accent
        icon={<Plus aria-hidden="true" />}
        onClick={() => {
          replace(CUSTOM_UNITS, 'mg');
          setStep({ kind: 'custom', name: q });
        }}
      >
        <span className="composition-sheet__clamp">
          {q
            ? t('supplements.composition.custom_named', { query: q })
            : t('supplements.composition.custom')}
        </span>
      </ListRow>
    );
    return (
      <Sheet
        open
        onClose={onClose}
        title={t('supplements.composition.ingredient')}
      >
        <div className="composition-sheet">
          <Field
            label={t('supplements.composition.search')}
            hideLabel
            placeholder={t('supplements.composition.search')}
            type="search"
            autoComplete="off"
            maxLength={80}
            data-autofocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {hits.length > 0 ? (
            <>
              <List
                title={
                  q
                    ? t('supplements.composition.found')
                    : t('supplements.composition.all', {
                        count: SUBSTANCE_KEYS.length,
                      })
                }
              >
                {hits.map((key) => (
                  <ListRow
                    key={key}
                    chevron={false}
                    value={t(
                      `supplements.composition.units.${SUBSTANCES[key].unit}`,
                    )}
                    onClick={() => pick(key)}
                  >
                    {name({ key })}
                  </ListRow>
                ))}
              </List>
              <List>{custom}</List>
            </>
          ) : (
            <>
              <p className="composition-sheet__hint" role="status">
                {t('supplements.composition.not_found')}
              </p>
              <List footer={t('supplements.composition.custom_footer')}>
                {custom}
              </List>
            </>
          )}
        </div>
      </Sheet>
    );
  }

  const value = amount.trim() ? parseDecimal(amount.trim()) : null;
  const units: readonly Unit[] =
    step.kind === 'substance' ? unitsOf(step.key) : CUSTOM_UNITS;
  const chosen: Unit = unit && units.includes(unit) ? unit : units[0]!;
  const row: CompositionRow =
    step.kind === 'substance'
      ? { key: step.key, amount: value ?? 0, unit: chosen }
      : {
          name: step.name.trim(),
          amount: value ?? 0,
          unit: chosen as (typeof CUSTOM_UNITS)[number],
        };
  const at = index ?? rows.length;
  // In the catalog unit; null — vitamin E in IU, undefined — not a catalog substance.
  const inUnit = 'key' in row ? toCatalogUnit(row) : undefined;
  const label = name(row);

  // The same schema as the server's, so the limits match (ADR-0060 §1).
  const next = [
    ...rows.slice(0, at),
    row,
    ...rows.slice(index === null ? at : at + 1),
  ];
  const tooHigh = compositionSchema
    .safeParse(next)
    .error?.issues.some((i) => i.path[0] === at && i.path[1] === 'amount');
  const max = !('key' in row)
    ? amountText(100, 'g')
    : inUnit === null
      ? amountText(SUPPLEMENT_DOSE_MAX, 'iu')
      : amountText(SUBSTANCES[row.key].maxPerServing, SUBSTANCES[row.key].unit);
  const errors = {
    name: 'key' in row || row.name ? undefined : t('supp.name_required'),
    amount:
      value === null || !(value > 0)
        ? t('supp.amount_err')
        : tooHigh
          ? t(
              'key' in row && IU_KEYS.includes(row.key) && row.unit !== 'iu'
                ? 'supplements.composition.too_much'
                : 'supplements.composition.too_much_plain',
              { name: label, max },
            )
          : undefined,
  };

  const hint = !('key' in row)
    ? t('supplements.composition.custom_hint')
    : inUnit === null
      ? t('supplements.composition.iu_e_hint')
      : row.unit === 'iu' && value && inUnit !== undefined
        ? t(
            row.key === 'vitAMcg'
              ? 'supplements.composition.converted_a'
              : 'supplements.composition.converted',
            { value: amountText(inUnit, 'mcg') },
          )
        : undefined;

  const done = () => {
    if (errors.name || errors.amount) {
      // Errors render first, so focus reads them via aria-describedby (WCAG 3.3.1).
      flushSync(() => setShown(true));
      (errors.name ? nameRef : amountRef).current?.focus();
      return;
    }
    onDone(row, index);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        step.kind === 'substance' ? label : t('supplements.composition.custom')
      }
      footer={
        <div className="composition-sheet__footer">
          <Button onClick={done}>{t('common.done')}</Button>
        </div>
      }
    >
      <div className="composition-sheet">
        {step.kind === 'substance' ? (
          <List title={t('supplements.composition.ingredient')}>
            <ListRow onClick={() => setStep({ kind: 'search' })}>
              {label}
            </ListRow>
          </List>
        ) : (
          <Field
            ref={nameRef}
            label={t('supplements.composition.name')}
            value={step.name}
            onChange={(e) => setStep({ kind: 'custom', name: e.target.value })}
            error={shown ? errors.name : undefined}
            maxLength={80}
            autoComplete="off"
            data-autofocus={!step.name || undefined}
          />
        )}
        <Field
          ref={amountRef}
          label={t('supplements.composition.amount')}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={shown ? errors.amount : undefined}
          data-autofocus={step.kind === 'substance' || !!step.name || undefined}
        />
        <div className="composition-sheet__units">
          <span id={unitsId} className="composition-sheet__label">
            {t('supplements.composition.unit')}
          </span>
          <ChoiceChips
            labelledBy={unitsId}
            options={units.map((u) => ({
              value: u,
              label: t(`supplements.composition.units.${u}`),
            }))}
            value={chosen}
            onChange={setUnit}
          />
        </div>
        {hint && (
          <p className="composition-sheet__hint" role="status">
            {hint}
          </p>
        )}
      </div>
    </Sheet>
  );
}
