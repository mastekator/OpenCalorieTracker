import { useRef, useState, type ReactNode } from 'react';
import {
  WEIGHT_KG,
  type DateOrder,
  type Units,
  type WeighingMapping,
} from '@oct/shared';
import type { WeighingDraft, WeighingHead } from '../../api/imports';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { FormRow, formatDate } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { Segment } from '../../ui/Segment/Segment';
import { useWeightFormat } from '../weight/format';
import './settings.css';

const KG_PER_LB = 0.45359237;
const FIELDS = ['date', 'weight', 'fat'] as const;
type Columns = WeighingMapping['columns'];
type Unit = WeighingMapping['unit'];

type MappingProps = {
  /** The «Weigh-ins · file.csv» line. */
  file: ReactNode;
  head: WeighingHead;
  busy: boolean;
  online: boolean;
  banner: ReactNode;
  /** Resolves true when the server could not tell the date order: the question shows. */
  onNext: (mapping: WeighingMapping) => Promise<boolean | void>;
  onCancel: () => void;
  /** Opens with the date-order question (stories). */
  askDate?: boolean;
};

/** OCT-1093 K, L: date, weight and body fat columns, the file's unit and decimal separator. */
export function WeighingMappingStep({
  file,
  head,
  busy,
  online,
  banner,
  onNext,
  onCancel,
  askDate = false,
}: MappingProps) {
  const { t, locale } = useT();
  const f = useWeightFormat('metric');
  const [columns, setColumns] = useState<Partial<Columns>>(head.columns);
  const [decimal, setDecimal] = useState<WeighingMapping['decimal']>();
  const [dateOrder, setDateOrder] = useState<DateOrder | null>(
    askDate ? 'dmy' : null,
  );
  const shownDecimal =
    decimal ??
    (head.sample.flat().some((c) => /^\d+,\d+$/.test(c.trim())) ? ',' : '.');
  // The range of the sample's weights tells pounds from kilograms (OCT-1093 K).
  const values =
    columns.weight === undefined
      ? []
      : head.sample
          .map((r) => {
            const cell = (r[columns.weight!] ?? '').trim();
            return Number(shownDecimal === ',' ? cell.replace(',', '.') : cell);
          })
          .filter((n) => Number.isFinite(n) && n > 0);
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  // No adult weighs 200 kg in a scale export; 200 lb is common.
  const guess: Unit = head.unit === 'lb' || (max ?? 0) >= 200 ? 'lb' : 'kg';
  const [unit, setUnit] = useState<Unit>(guess);
  const kg = (n: number) => f.weight(unit === 'lb' ? n * KG_PER_LB : n);
  const hint =
    min !== null &&
    max !== null &&
    t(
      unit !== guess
        ? 'integr.import.w.values'
        : unit === 'lb'
          ? 'integr.import.w.looks_lb'
          : 'integr.import.w.looks_kg',
      { min: f.n1(min), max: f.n1(max), kgMin: kg(min), kgMax: kg(max) },
    );
  const ready = columns.date !== undefined && columns.weight !== undefined;
  const day = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(date));

  const next = async () => {
    const mapping: WeighingMapping = {
      columns: columns as Columns,
      unit,
      ...(decimal && { decimal }),
      ...(dateOrder && { dateOrder }),
    };
    if (await onNext(mapping)) setDateOrder('dmy');
  };

  return (
    <div className="settings">
      {file}
      {banner}
      <p className="settings__lead">{t('integr.import.map_lead')}</p>
      <List>
        {FIELDS.map((field) => {
          const index = columns[field];
          const example =
            index === undefined ? undefined : head.sample[0]?.[index];
          const required = field !== 'fat';
          return (
            <FormRow
              key={field}
              label={`${t(`integr.import.w.${field}`)}${required ? ' *' : ''}`}
              description={
                index !== undefined ? (
                  t('integr.import.example', { value: example ?? '' })
                ) : required ? (
                  <span className="import__error">
                    {t(
                      field === 'weight'
                        ? 'integr.import.w.need_weight'
                        : 'integr.import.need_column',
                    )}
                  </span>
                ) : (
                  t('integr.import.w.no_fat')
                )
              }
            >
              <select
                className="import__select"
                aria-label={t(`integr.import.w.${field}`)}
                value={index ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setColumns({
                    ...columns,
                    [field]: value === '' ? undefined : Number(value),
                  });
                }}
              >
                <option value="">—</option>
                {head.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </FormRow>
          );
        })}
      </List>
      <List>
        <FormRow
          label={t('integr.import.w.unit')}
          description={hint || undefined}
          stacked
        >
          <Segment
            label={t('integr.import.w.unit')}
            options={[
              { value: 'kg', label: t('integr.import.w.kg') },
              { value: 'lb', label: t('integr.import.w.lb') },
            ]}
            value={unit}
            onChange={setUnit}
          />
        </FormRow>
        <FormRow label={t('integr.import.decimal')} stacked>
          <Segment
            label={t('integr.import.decimal')}
            options={[
              { value: '.', label: '1.5' },
              { value: ',', label: '1,5' },
            ]}
            value={shownDecimal}
            onChange={setDecimal}
          />
        </FormRow>
        {dateOrder && (
          <FormRow label={t('integr.import.date_q')} stacked>
            <Segment
              label={t('integr.import.date_q')}
              options={[
                { value: 'dmy', label: day('2024-04-03') },
                { value: 'mdy', label: day('2024-03-04') },
              ]}
              value={dateOrder}
              onChange={setDateOrder}
            />
          </FormRow>
        )}
      </List>
      <div className="import__actions">
        <Button variant="plain" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          disabled={!ready || !online}
          loading={busy}
          onClick={() => void next()}
        >
          {t('integr.import.next')}
        </Button>
      </div>
    </div>
  );
}

type PreviewProps = {
  file: ReactNode;
  preview: WeighingDraft;
  busy: boolean;
  committing: boolean;
  online: boolean;
  banner: ReactNode;
  onCommit: () => void;
  onCancel: () => void;
  /** «Pick another file» when there is nothing to import. */
  onFile: (file: File) => void;
  /** The user's units: the first weigh-ins read as on the Weight screen. */
  units?: Units;
};

/** OCT-1093 M, N: what the import writes; days with a weighing are never overwritten. */
export function WeighingPreviewStep({
  file,
  preview,
  busy,
  committing,
  online,
  banner,
  onCommit,
  onCancel,
  onFile,
  units = 'metric',
}: PreviewProps) {
  const { t, num, locale } = useT();
  const f = useWeightFormat(units);
  const input = useRef<HTMLInputElement>(null);
  const [allBad, setAllBad] = useState(false);
  const n = preview.weighings;
  const sameDay = preview.sameDay ?? 0;
  const range = { min: num(WEIGHT_KG.min), max: num(WEIGHT_KG.max) };
  const bad = [
    ...preview.unrecognized.rows.map((r) => ({
      line: r.line,
      reason: t(`integr.import.w.reason.${r.reason}`, range),
    })),
    ...preview.fatOutOfRange.rows.map((r) => ({
      line: r.line,
      reason: t('integr.import.w.reason.fat'),
    })),
  ].sort((a, b) => a.line - b.line);
  const badCount = preview.unrecognized.count + preview.fatOutOfRange.count;
  const shown = allBad ? bad : bad.slice(0, 3);
  const stat = (label: string, value: number) => (
    <ListRow chevron={false} value={<b>{num(value)}</b>}>
      {label}
    </ListRow>
  );

  return (
    <div className="settings">
      {file}
      <List>
        {stat(t('integr.import.w.in_file'), n + preview.existingDays)}
        {stat(t('integr.import.w.with_fat'), preview.withFat)}
        {stat(t('integr.import.w.existing'), preview.existingDays)}
        {sameDay > 0 && stat(t('integr.import.w.same_day'), sameDay)}
      </List>
      {banner}
      {preview.first.length > 0 && (
        <List title={t('integr.import.first')}>
          {preview.first.map((r) => (
            <ListRow
              key={r.date}
              chevron={false}
              value={
                <>
                  <span className="import__nowrap">{f.weight(r.weightKg)}</span>{' '}
                  <span className="import__nowrap">
                    ·{' '}
                    {r.bodyFatPct === null
                      ? t('integr.import.w.no_fat_short')
                      : f.fat(r.bodyFatPct)}
                  </span>
                </>
              }
            >
              {formatDate(r.date, locale)}
            </ListRow>
          ))}
        </List>
      )}
      {badCount > 0 && (
        <List
          title={t('integr.import.bad', { count: badCount, n: num(badCount) })}
        >
          {shown.map((r) => (
            <ListRow key={r.line} chevron={false}>
              {t('integr.import.bad_row', {
                line: num(r.line),
                reason: r.reason,
              })}
            </ListRow>
          ))}
          {!allBad && bad.length > shown.length && (
            <ListRow accent onClick={() => setAllBad(true)}>
              {t('integr.import.show_all')}
            </ListRow>
          )}
        </List>
      )}
      {n === 0 && (
        <Banner tone="notice">
          {t(
            preview.existingDays > 0
              ? 'integr.import.w.nothing'
              : 'integr.import.nothing_read',
          )}
        </Banner>
      )}
      <div className="import__actions">
        <Button variant="plain" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        {n === 0 ? (
          <Button
            variant="tonal"
            disabled={!online || busy}
            onClick={() => input.current?.click()}
          >
            {t('integr.import.w.pick_other')}
          </Button>
        ) : (
          <Button
            disabled={!online || busy}
            loading={committing}
            onClick={onCommit}
          >
            {committing
              ? t('integr.import.importing')
              : t('integr.import.w.go', { n: num(n) })}
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked) onFile(picked);
        }}
      />
    </div>
  );
}
