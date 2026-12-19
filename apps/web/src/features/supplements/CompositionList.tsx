import { CircleX, Plus } from 'lucide-react';
import {
  COMPOSITION_MAX_ROWS,
  SUBSTANCES,
  toCatalogUnit,
  type CompositionRow,
  type LabelDropped,
  type SubstanceKey,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { List, ListRow } from '../../ui/List/List';
import './CompositionList.css';
import { SEP } from '../../i18n/translate';

type Unit = CompositionRow['unit'];

/** A row's name: the catalog's in the UI language, or the user's own. */
export function useRowName() {
  const { t } = useT();
  return (row: CompositionRow | { key: SubstanceKey }) =>
    'key' in row ? t(`substances.${row.key}`) : row.name;
}

/** «2 000 IU», «50 µg». */
export function useAmountText() {
  const { t, locale } = useT();
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  return (amount: number, unit: Unit) =>
    `${fmt.format(amount)}\u00a0${t(`supplements.composition.units.${unit}`)}`;
}

type Props = {
  rows: readonly CompositionRow[];
  /** «1 tablet» from «Per dose»; the composition is per that serving. */
  dose: string | null;
  /** Editing a supplement: changes apply to future marks only. */
  editing: boolean;
  onAdd: () => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  /** Label rows the server did not take, with the reason (OCT-946 J). */
  dropped?: readonly LabelDropped[];
  /** The label had more rows: this many were taken. */
  truncatedAt?: number;
};

/** OCT-946 A, B: «Amount per serving» in the supplement form. */
export function CompositionList({
  rows,
  dose,
  editing,
  onAdd,
  onEdit,
  onRemove,
  dropped = [],
  truncatedAt,
}: Props) {
  const { t } = useT();
  const name = useRowName();
  const amountText = useAmountText();

  const shown = (row: CompositionRow) => {
    if (!('key' in row)) return { value: amountText(row.amount, row.unit) };
    const inUnit = toCatalogUnit(row);
    if (inUnit === null)
      return {
        value: amountText(row.amount, row.unit),
        sub: t('supplements.composition.iu_e'),
      };
    const unit = SUBSTANCES[row.key].unit;
    return {
      value: amountText(inUnit, unit),
      sub:
        unit === row.unit
          ? undefined
          : t('supplements.composition.entered', {
              value: amountText(row.amount, row.unit),
            }),
    };
  };

  return (
    <div className="composition">
      <List
        title={
          rows.length
            ? t('supplements.composition.title')
            : `${t('supplements.composition.title')}${SEP}${t('supplements.composition.optional')}`
        }
        action={
          dose && rows.length ? (
            <span className="composition__dose">
              {t('supplements.composition.per_dose', { dose })}
            </span>
          ) : undefined
        }
        footer={
          rows.length
            ? editing
              ? t('supplements.composition.future_only')
              : undefined
            : t('supplements.composition.empty_hint')
        }
      >
        {rows.map((row, i) => {
          const { value, sub } = shown(row);
          const n = name(row);
          const description =
            'key' in row ? sub : t('supplements.composition.custom_tag');
          return (
            <ListRow
              key={'key' in row ? row.key : `custom-${i}`}
              chevron={false}
              description={description}
              value={value}
              onClick={() => onEdit(i)}
              action={
                <button
                  type="button"
                  className="list-row__action composition__remove"
                  aria-label={t('supplements.composition.remove', { name: n })}
                  onClick={() => onRemove(i)}
                >
                  <CircleX aria-hidden="true" />
                </button>
              }
            >
              <span className="composition__name">{n}</span>
            </ListRow>
          );
        })}
        {rows.length < COMPOSITION_MAX_ROWS && (
          <ListRow accent icon={<Plus aria-hidden="true" />} onClick={onAdd}>
            {t('supplements.composition.add')}
          </ListRow>
        )}
      </List>
      {(dropped.length > 0 || truncatedAt !== undefined) && (
        <Banner>
          {dropped.length > 0 && (
            <>
              {t('supplements.composition.dropped', { count: dropped.length })}
              {/* Banner wraps the text in <p>: spans with list roles stand in for ul/li. */}
              <span role="list" className="composition__dropped">
                {dropped.map((d, i) => (
                  <span role="listitem" key={i}>
                    {t(`supplements.composition.dropped_reason.${d.reason}`, {
                      name: d.name,
                    })}
                  </span>
                ))}
              </span>
              {t('supplements.composition.dropped_hint')}
            </>
          )}
          {truncatedAt !== undefined && (
            <span className="composition__truncated">
              {t('supplements.composition.too_many', { max: truncatedAt })}
            </span>
          )}
        </Banner>
      )}
    </div>
  );
}
