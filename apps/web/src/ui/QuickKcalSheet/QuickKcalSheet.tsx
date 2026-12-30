import { useId, useState, type FormEvent } from 'react';
import { ChartPie, CircleAlert, Info, Plus, Trash2, Zap } from 'lucide-react';
import {
  entryDay,
  macrosDiverge,
  mealTypeAt,
  type DayChoice,
  type MealType,
  type QuickItemInput,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { Field } from '../Field/Field';
import { parseDecimal } from '../FormList/FormList';
import { MealTypeSegment } from '../MealTypeSegment/MealTypeSegment';
import { List, ListRow } from '../List/List';
import { Segment } from '../Segment/Segment';
import { Sheet } from '../Sheet/Sheet';
import './QuickKcalSheet.css';

/** Opened once, «Protein, fat, carbs, label» stays open for the next quick add (OCT-592 §2). */
export const MORE_KEY = 'oct.quickMore';
const MAX_KCAL = 10000;
const MAX_MACRO = 1000;
const MAX_LABEL = 60;
const MACROS = ['proteinG', 'fatG', 'carbsG'] as const;
type Macro = (typeof MACROS)[number];
const MACRO_LABEL = {
  proteinG: 'protein',
  fatG: 'fat',
  carbsG: 'carbs',
} as const;

export type QuickEntry = {
  item: QuickItemInput;
  mealType: MealType;
  day: DayChoice;
};

type Props = {
  onClose: () => void;
  /** When the sheet opened; picks the meal type and the late-night day choice. */
  now?: Date;
  /** Starting label, e.g. the name typed in «Add dish manually». */
  label?: string;
} & (
  | {
      onSave: (entry: QuickEntry) => void;
      onAdd?: never;
      initial?: never;
      onDelete?: never;
      onSplit?: never;
      splitDisabled?: never;
      splitQuiet?: never;
    }
  /** Inside a meal being edited (AC-2.7): its type and day are the meal's, the sheet asks neither. */
  | {
      onAdd: (item: QuickItemInput) => void;
      onSave?: never;
      /** Editing a quick dish of the meal (OCT-615): its values, the source line and «Delete entry». */
      initial?: QuickItemInput;
      onDelete?: () => void;
      /** A quick dish of a saved meal: «Split this dish» saves the sheet into the meal, then calls this. */
      onSplit?: () => void;
      splitDisabled?: boolean;
      /** Not in the accent colour: the meal came from another person (OCT-1534 §3). */
      splitQuiet?: boolean;
    }
);

// Only digits and one separator can be typed.
const typed = (s: string) => s.replace(/[^\d.,]/g, '');
// Empty is 0; NaN marks a number that doesn't parse.
const read = (s: string) => (s.trim() ? (parseDecimal(s.trim()) ?? NaN) : 0);

/** «Just kcal» (OCT-592 §1–2, ADR-0044 §1): one quick dish, a meal type and a day. The screen mounts it while open. */
export function QuickKcalSheet({
  onSave,
  onAdd,
  onClose,
  now = new Date(),
  label: initialLabel = '',
  initial,
  onDelete,
  onSplit,
  splitDisabled = false,
  splitQuiet = false,
}: Props) {
  const { t, num, locale } = useT();
  const formId = useId();
  const errorId = useId();
  const [opened] = useState(now);
  const offset = -opened.getTimezoneOffset();
  // 00:00–03:59: a late snack may count toward yesterday (OCT-4).
  const late =
    !onAdd &&
    entryDay(opened, offset, 'yesterday') !== entryDay(opened, offset, 'today');
  const [day, setDay] = useState<DayChoice>('yesterday');
  const [mealType, setMealType] = useState<MealType>(() =>
    mealTypeAt(opened.getHours()),
  );
  // No grouping, the locale's decimal mark: `read` parses it back.
  const shown = (n = 0) =>
    n ? String(n).replace('.', locale === 'ru' ? ',' : '.') : '';
  const [kcalText, setKcalText] = useState(() => shown(initial?.kcal));
  const [macroText, setMacroText] = useState<Record<Macro, string>>(() => ({
    proteinG: shown(initial?.proteinG),
    fatG: shown(initial?.fatG),
    carbsG: shown(initial?.carbsG),
  }));
  const [label, setLabel] = useState(
    (initial?.name ?? initialLabel).slice(0, MAX_LABEL),
  );
  const [more, setMore] = useState(
    () =>
      !!initialLabel ||
      !!initial?.name ||
      MACROS.some((k) => initial?.[k]) ||
      localStorage.getItem(MORE_KEY) === '1',
  );

  const kcal = Math.round(read(kcalText));
  const macros = {} as Record<Macro, number>;
  const macroErr: Partial<Record<Macro, string>> = {};
  for (const k of MACROS) {
    const n = read(macroText[k]);
    if (!Number.isFinite(n) || n < 0 || n > MAX_MACRO)
      macroErr[k] = t('quick.err_macro', { max: num(MAX_MACRO) });
    else macros[k] = n;
  }
  const tooMuch = kcal > MAX_KCAL;
  const anyMacro = MACROS.some((k) => macros[k]);
  const needKcal = !kcalText.trim() || !kcal;
  const valid =
    Number.isFinite(kcal) &&
    !needKcal &&
    !tooMuch &&
    !Object.keys(macroErr).length;
  const fromMacros = Math.round(
    4 * (macros.proteinG ?? 0) +
      9 * (macros.fatG ?? 0) +
      4 * (macros.carbsG ?? 0),
  );
  const diverge =
    valid && macrosDiverge(kcal, macros.proteinG, macros.fatG, macros.carbsG);

  const open = () => {
    setMore(true);
    localStorage.setItem(MORE_KEY, '1');
  };

  // Enter submits without a blur: the number is rounded here too.
  const save = () => {
    if (!valid) return;
    const item = {
      source: 'quick' as const,
      name: label.trim(),
      kcal,
      ...macros,
    };
    if (onAdd) onAdd(item);
    else onSave({ item, mealType, day: late ? day : 'today' });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(initial ? 'quick.untitled' : 'quick.title')}
      footer={
        <>
          {initial && (
            <p className="quick__msg">
              <Zap aria-hidden="true" />
              {t('quick.source')}
            </p>
          )}
          <Button type="submit" form={formId} disabled={!valid}>
            {t('quick.save')}
          </Button>
          {onDelete && (
            <Button variant="danger-plain" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              {t('quick.delete')}
            </Button>
          )}
        </>
      }
    >
      <form id={formId} className="quick" onSubmit={submit} noValidate>
        <div className={`quick__big${tooMuch ? ' quick__big--err' : ''}`}>
          <label className="quick__value">
            <input
              data-autofocus
              className="quick__input"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              aria-label={t('quick.kcal_label')}
              aria-invalid={tooMuch || undefined}
              aria-describedby={
                tooMuch || (needKcal && anyMacro) ? errorId : undefined
              }
              size={Math.max(kcalText.length, 1)}
              value={kcalText}
              onChange={(e) => setKcalText(typed(e.target.value))}
              onBlur={() =>
                setKcalText((s) =>
                  s.trim() && Number.isFinite(kcal) ? String(kcal) : s,
                )
              }
            />
            <span className="quick__unit" aria-hidden="true">
              {t('today.kcal')}
            </span>
          </label>
          <span className="quick__line" aria-hidden="true" />
        </div>
        {tooMuch ? (
          <p id={errorId} className="quick__msg quick__msg--err" role="alert">
            <CircleAlert aria-hidden="true" />
            <span>{t('quick.too_much')}</span>
          </p>
        ) : (
          needKcal &&
          anyMacro && (
            <p id={errorId} className="quick__msg">
              <Info aria-hidden="true" />
              <span>{t('quick.need_kcal')}</span>
            </p>
          )
        )}
        {!onAdd && <MealTypeSegment value={mealType} onChange={setMealType} />}
        {late && (
          <Segment
            label={t('edit.late.label')}
            options={(['yesterday', 'today'] as const).map((v) => ({
              value: v,
              label: t(`edit.late.${v}`),
            }))}
            value={day}
            onChange={setDay}
          />
        )}
        {more ? (
          <>
            <div className="quick__macros">
              {MACROS.map((k) => (
                <Field
                  key={k}
                  label={t(`quick.${MACRO_LABEL[k]}`)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  suffix={t('unit.g')}
                  value={macroText[k]}
                  error={macroErr[k]}
                  onChange={(e) =>
                    setMacroText((s) => ({ ...s, [k]: typed(e.target.value) }))
                  }
                />
              ))}
            </div>
            {diverge && (
              <p className="quick__msg quick__msg--warn">
                <CircleAlert aria-hidden="true" />
                <span>{t('quick.mismatch', { kcal: num(fromMacros) })}</span>
              </p>
            )}
            <Field
              label={t('quick.label')}
              placeholder={t('quick.label_ph')}
              maxLength={MAX_LABEL}
              autoComplete="off"
              value={label}
              suffix={label ? `${label.length}/${MAX_LABEL}` : undefined}
              onChange={(e) => setLabel(e.target.value)}
            />
          </>
        ) : (
          <button type="button" className="quick__more" onClick={open}>
            <Plus aria-hidden="true" />
            {t('quick.more')}
          </button>
        )}
        {onSplit && (
          <List>
            <ListRow
              accent={!splitQuiet}
              chevron
              icon={<ChartPie />}
              disabled={splitDisabled || !valid}
              onClick={() => {
                if (splitDisabled || !valid) return;
                save();
                onSplit();
              }}
            >
              {t('split.dish')}
            </ListRow>
          </List>
        )}
      </form>
    </Sheet>
  );
}
