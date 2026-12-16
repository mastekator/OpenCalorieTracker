import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Barcode,
  Camera,
  CirclePause,
  ListChecks,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  SUPPLEMENT_DOSE_MAX,
  SUPPLEMENT_UNITS,
  SUPPLEMENTS_LIMIT,
  type CompositionRow,
  type CompositionSource,
  type Supplement,
  type SupplementInput,
  type SupplementLabel,
} from '@oct/shared';
import type { ClientErrorCode } from '../../api/client';
import {
  deleteSupplement,
  saveSupplement,
  useDb,
  useSupplementList,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { barcodeError } from '../../ui/BarcodeField/BarcodeField';
import { Field } from '../../ui/Field/Field';
import { parseDecimal } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Segment } from '../../ui/Segment/Segment';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDismissToast, useToast } from '../../ui/Toast/Toast';
import { localToday } from '../diary/useToday';
import { CompositionList, useRowName } from './CompositionList';
import { CompositionSheet } from './CompositionSheet';
import { useDoseText } from './format';
import { isLimitError, LimitBanner } from './LimitBanner';
import { SupplementPhotoFlow } from './SupplementPhotoFlow';
import './SupplementForm.css';

const ROW_REMOVED_TOAST = 'supp-composition-removed';

type Unit = (typeof SUPPLEMENT_UNITS)[number];
type Times = '1' | '2' | '3' | '4' | 'need';

/**
 * A new form filled from a label photo (OCT-144 4.3–4.8): `label` — read from the label,
 * `checked` — a guess the user confirmed, `guess` — a guess to fix, `error` — the AI failed;
 * `barcode` — found by barcode (3.3), `both` — name by barcode, dose from the label (OCT-931);
 * `noBarcode` — a label draft whose barcode is not in the base.
 */
export type SupplementDraft = Partial<
  Pick<
    SupplementLabel,
    'name' | 'doseAmount' | 'doseUnit' | 'composition' | 'dropped' | 'truncated'
  >
> & {
  /** The code read from the photo or typed; saved with the supplement (OCT-1041). */
  barcode?: string;
  /** Whose the composition is: label, base or both (ADR-0060 §7). */
  compositionSource?: CompositionSource | null;
} & (
    | { mode: 'label'; noBarcode?: boolean }
    | { mode: 'checked' | 'guess' | 'barcode' | 'both' }
    /** Only the code: it is not in the base, the rest is typed by hand. */
    | { mode: 'code' }
    | { mode: 'error'; error: ClientErrorCode }
  );

type Fields = { name: string; amount: number | null; unit: Unit | null };

/** A draft fills only the fields still empty: what is there stays (E-3.3); the dose goes as a pair. */
export function fillEmpty(f: Fields, d?: SupplementDraft): Fields {
  const noDose = f.amount === null && f.unit === null;
  return {
    name: f.name.trim() ? f.name : (d?.name ?? f.name),
    amount: noDose ? (d?.doseAmount ?? null) : f.amount,
    unit: noDose ? (d?.doseUnit ?? null) : f.unit,
  };
}

type Props = {
  /** Edit mode (2.4); without it a new supplement (2.3). */
  supplement?: Supplement;
  /** What a label photo found; only empty fields take it. */
  draft?: SupplementDraft;
  /** AI recognition is ready: «Dose from a label photo» after a barcode (3.3). */
  photo?: boolean;
  /** After a save, «Stopped taking» or a delete too. */
  onClose: () => void;
};

/** OCT-144 2.3–2.7: the supplement form; online only (ADR-0025 §3). */
export function SupplementForm({
  supplement: s,
  draft,
  photo = false,
  onClose,
}: Props) {
  const { t, locale } = useT();
  const db = useDb();
  const online = useOnline();
  const list = useSupplementList();
  const [init] = useState(() =>
    fillEmpty(
      {
        name: s?.name ?? '',
        amount: s?.doseAmount ?? null,
        unit: s?.doseUnit ?? null,
      },
      draft,
    ),
  );
  const [name, setName] = useState(init.name);
  const [amount, setAmount] = useState(
    init.amount === null
      ? ''
      : init.amount.toLocaleString(locale, { useGrouping: false }), // «2,000» would read back as 2,
  );
  const [unit, setUnit] = useState<Unit | ''>(init.unit ?? '');
  // 4.5: fields from a guess keep a warning frame until edited.
  const [guess, setGuess] = useState(() => ({
    name: draft?.mode === 'guess' && !!init.name,
    dose: draft?.mode === 'guess' && init.amount !== null,
  }));
  const [times, setTimes] = useState<Times>(
    s ? ((s.timesPerDay?.toString() ?? 'need') as Times) : '1',
  );
  const [note, setNote] = useState(s?.note ?? '');
  const [code, setCode] = useState(s?.barcode ?? draft?.barcode ?? '');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // The label photo being read for the dose (3.3); the picker opens straight away (OCT-929).
  const [reading, setReading] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  // Why the last label photo from this form failed (4.8).
  const [photoError, setPhotoError] = useState<ClientErrorCode>();
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const [rows, setRows] = useState<CompositionRow[]>(
    s?.composition ?? draft?.composition ?? [],
  );
  // The label the composition came from: its dropped rows and the row limit (ADR-0060 §6).
  const [label, setLabel] = useState(s ? undefined : draft);
  // The composition sheet: a row's index, null — a new row, undefined — closed.
  const [row, setRow] = useState<number | null>();
  const toast = useToast();
  const dismissToast = useDismissToast();
  // «Undo» of a removed row has nothing to undo once the form is gone.
  const close = () => {
    dismissToast(ROW_REMOVED_TOAST);
    onClose();
  };
  const rowName = useRowName();
  const doseText = useDoseText();

  const dose = amount.trim() ? parseDecimal(amount.trim()) : null;
  const errors: Partial<Record<'name' | 'amount' | 'unit' | 'code', string>> =
    {};
  if (!name.trim()) errors.name = t('supp.name_required');
  if (
    amount.trim() &&
    !(dose !== null && dose > 0 && dose <= SUPPLEMENT_DOSE_MAX)
  )
    errors.amount = t('supp.amount_err');
  else if (unit && !amount.trim()) errors.amount = t('supp.amount_err');
  else if (amount.trim() && !unit) errors.unit = t('supp.unit_err');
  const codeError = barcodeError(code);
  if (codeError) errors.code = t(codeError);
  const error = (k: keyof typeof errors) => (shown ? errors[k] : undefined);

  /** Runs a request; the limit and other failures stay in the form. */
  const run = async (request: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      await request();
      close();
    } catch (err) {
      if (isLimitError(err)) setLimit(true);
      else setFailed(true);
      setBusy(false);
    }
  };

  const save = () => {
    const first = (['name', 'amount', 'unit', 'code'] as const).find(
      (k) => errors[k],
    );
    if (first) {
      // Errors render first, so focus reads them via aria-describedby (WCAG 3.3.1).
      flushSync(() => setShown(true));
      refs.current[first]?.focus();
      return;
    }
    const input: SupplementInput = {
      name: name.trim(),
      doseAmount: dose,
      doseUnit: unit || null,
      timesPerDay: times === 'need' ? null : Number(times),
      note: note.trim() || null,
      barcode: code.trim() || null,
      composition: rows.length ? rows : null,
    };
    const date = localToday();
    if (s) return void run(() => saveSupplement(db, { ...input, date }, s.id));
    // The server stays the judge (409); this only spares a request (AC-2.4).
    const active = list?.filter((x) => x.stoppedOn === null).length ?? 0;
    if (active >= SUPPLEMENTS_LIMIT) return setLimit(true);
    void run(() => saveSupplement(db, { ...input, date }));
  };

  // 4.6: the photo gave no dose; after a barcode the label photo offers it (3.3).
  const noDose =
    draft &&
    draft.mode !== 'error' &&
    draft.mode !== 'barcode' &&
    draft.mode !== 'code' &&
    draft.doseAmount == null &&
    !amount;
  const byPhoto = photo && draft?.mode === 'barcode' && !amount.trim() && !unit;

  /** A label photo fills only what is still empty (E-3.4). */
  const fromPhoto = (d?: SupplementDraft) => {
    setReading(null);
    setPhotoError(d?.mode === 'error' ? d.error : undefined);
    if (!d || d.mode === 'error') return;
    const f = fillEmpty({ name, amount: null, unit: null }, d);
    setName(f.name);
    if (f.amount !== null)
      setAmount(f.amount.toLocaleString(locale, { useGrouping: false }));
    setUnit(f.unit ?? '');
    setGuess({ name: false, dose: d.mode === 'guess' && f.amount !== null });
    // Rows typed by hand stay; the label fills only an empty composition.
    if (!rows.length) {
      setRows(d.composition ?? []);
      setLabel(d);
    }
  };
  const errorCode =
    photoError ?? (draft?.mode === 'error' ? draft.error : undefined);
  const doseHint = guess.dose
    ? t('supp.dose_guess')
    : noDose
      ? t('supp.dose_unknown')
      : undefined;

  const unitLabel = (u: Unit) =>
    t(`supp.unit.${u}`, { count: dose ?? 1 }) as string;

  return (
    <>
      <Sheet
        open={!deleting && !reading && row === undefined}
        onClose={close}
        title={s ? s.name : t('supp.new')}
        footer={
          <div className="supp-form__footer">
            <Button disabled={!online} loading={busy} onClick={save}>
              {busy ? t('supp.saving') : t('supp.save')}
            </Button>
          </div>
        }
      >
        <div className="supp-form">
          {!online && (
            <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
              {t('supp.offline_list')}
            </Banner>
          )}
          {limit && <LimitBanner />}
          {failed && <Banner tone="danger">{t('supp.error')}</Banner>}
          {draft?.mode === 'label' && (
            <Banner tone="accent">
              {t(draft.noBarcode ? 'supp.from_label_nobc' : 'supp.from_label')}
            </Banner>
          )}
          {draft?.mode === 'both' && (
            <Banner tone="accent" icon={<Barcode aria-hidden="true" />}>
              {t('supp.from_both')}
            </Banner>
          )}
          {draft?.mode === 'barcode' && (
            <Banner tone="accent" icon={<Barcode aria-hidden="true" />}>
              {t('supp.from_barcode')}
            </Banner>
          )}
          {label?.compositionSource && !!label.composition?.length && (
            <Banner tone="accent" icon={<ListChecks aria-hidden="true" />}>
              {t(`supplements.composition.source.${label.compositionSource}`, {
                count: label.composition.length,
              })}
            </Banner>
          )}
          {draft?.mode === 'guess' && (
            <Banner tone="warning">{t('supp.not_from_label')}</Banner>
          )}
          {errorCode && (
            <Banner tone="danger">{t(`errors.${errorCode}`)}</Banner>
          )}
          <div className={guess.name ? 'supp-form__guess' : undefined}>
            <Field
              ref={(el) => {
                refs.current.name = el;
              }}
              label={t('supp.name')}
              placeholder={t('supp.name_ph')}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setGuess((g) => ({ ...g, name: false }));
              }}
              error={error('name')}
              maxLength={80}
              autoComplete="off"
              data-autofocus={!s || undefined}
            />
          </div>
          <div className={guess.dose ? 'supp-form__guess' : undefined}>
            <Field
              ref={(el) => {
                refs.current.amount = el;
              }}
              label={t('supp.per_dose')}
              tag={t('supp.optional')}
              placeholder={t('supp.amount_ph')}
              inputMode="decimal"
              hint={doseHint}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setGuess((g) => ({ ...g, dose: false }));
              }}
              error={error('amount') ?? error('unit')}
              autoComplete="off"
              action={
                <select
                  ref={(el) => {
                    refs.current.unit = el;
                  }}
                  className="supp-form__unit"
                  aria-label={t('supp.unit_ph')}
                  aria-invalid={!!error('unit') || undefined}
                  value={unit}
                  onChange={(e) => {
                    setUnit(e.target.value as Unit | '');
                    setGuess((g) => ({ ...g, dose: false }));
                  }}
                >
                  <option value="">{t('supp.unit_ph')}</option>
                  {SUPPLEMENT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {unitLabel(u)}
                    </option>
                  ))}
                </select>
              }
            />
            {byPhoto && (
              <Button
                variant="plain"
                small
                onClick={() => picker.current?.click()}
              >
                <Camera aria-hidden="true" />
                {t('supp.dose_by_photo')}
              </Button>
            )}
          </div>
          <CompositionList
            rows={rows}
            dose={
              dose !== null && unit
                ? doseText({ doseAmount: dose, doseUnit: unit }, 'units_per')
                : null
            }
            editing={!!s}
            dropped={label?.dropped}
            truncatedAt={
              label?.truncated ? label.composition?.length : undefined
            }
            onAdd={() => setRow(null)}
            onEdit={setRow}
            onRemove={(i) => {
              const removed = rows[i]!;
              setRows(rows.toSpliced(i, 1));
              toast({
                text: t('supplements.composition.removed', {
                  name: rowName(removed),
                }),
                action: {
                  label: t('common.undo'),
                  onClick: () => setRows((r) => r.toSpliced(i, 0, removed)),
                },
                ms: 5000,
                key: ROW_REMOVED_TOAST,
              });
            }}
          />
          <div className="supp-form__times">
            <span className="supp-form__label" aria-hidden="true">
              {t('supp.times')}
            </span>
            <Segment
              label={t('supp.times')}
              options={[
                ...(['1', '2', '3', '4'] as const).map((v) => ({
                  value: v,
                  label: v,
                })),
                { value: 'need' as const, label: t('supp.as_needed') },
              ]}
              value={times}
              onChange={setTimes}
            />
          </div>
          <Field
            ref={(el) => {
              refs.current.code = el;
            }}
            label={t('supp.barcode')}
            tag={t('supp.optional')}
            placeholder={t('manual_dish.barcode.ph')}
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={error('code')}
            autoComplete="off"
            action={<Barcode aria-hidden="true" className="field__icon" />}
          />
          <Field
            label={t('supp.note')}
            placeholder={t('supp.note_ph')}
            hint={s ? undefined : t('supp.note_hint')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            autoComplete="off"
          />
          {s && (
            <List footer={t('supp.stop_delete_hint')}>
              {s.stoppedOn === null && (
                <ListRow
                  accent
                  disabled={!online || busy}
                  icon={<CirclePause aria-hidden="true" />}
                  onClick={() => {
                    if (online && !busy)
                      void run(() =>
                        saveSupplement(
                          db,
                          { stopped: true, date: localToday() },
                          s.id,
                        ),
                      );
                  }}
                >
                  {t('supp.stop')}
                </ListRow>
              )}
              <ListRow
                danger
                chevron={false}
                disabled={!online || busy}
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => {
                  if (online && !busy) setDeleting(true);
                }}
              >
                {t('supp.delete')}
              </ListRow>
            </List>
          )}
        </div>
      </Sheet>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const f = event.target.files?.[0];
          event.target.value = '';
          if (f) setReading(f);
        }}
      />
      {row !== undefined && (
        <CompositionSheet
          rows={rows}
          index={row}
          onDone={(r, i) => {
            setRows(rows.toSpliced(i ?? rows.length, i === null ? 0 : 1, r));
            setRow(undefined);
          }}
          onClose={() => setRow(undefined)}
        />
      )}
      {reading && (
        <SupplementPhotoFlow
          file={reading}
          ai={photo}
          onDone={fromPhoto}
          onClose={() => setReading(null)}
        />
      )}
      {s && (
        <ConfirmDialog
          open={deleting}
          tone="danger"
          title={t('supp.delete_title', { name: s.name })}
          body={t('supp.delete_hint')}
          confirmLabel={t('supp.delete')}
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            void run(() => deleteSupplement(db, s.id));
          }}
        />
      )}
    </>
  );
}
