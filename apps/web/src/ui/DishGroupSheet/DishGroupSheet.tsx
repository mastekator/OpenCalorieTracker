import { useRef, useState } from 'react';
import { ChartPie, Rows3 } from 'lucide-react';
import { flushSync } from 'react-dom';
import type { Nutrients, Units } from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { Field } from '../Field/Field';
import { List, ListRow } from '../List/List';
import { Sheet } from '../Sheet/Sheet';
import { WeightStepper } from '../WeightStepper/WeightStepper';
import '../DishGroupRow/DishGroupRow.css';
import '../DishSheet/DishSheet.css';

type Props = {
  name: string;
  /** The weight of the whole dish, and the least and the most its parts allow. */
  grams: number;
  limits: { min: number; max: number };
  units: Units;
  /** The sum of the parts once the dish weighs `grams`. */
  numbersAt: (grams: number) => Nutrients;
  /** «Done» with a non-empty name and a valid weight. */
  onDone: (name: string, grams: number) => void;
  /** A saved meal: «Split this dish» applies the sheet as «Done» does, then calls this. */
  onSplit?: () => void;
  splitDisabled?: boolean;
  /** Not in the accent colour: the meal came from another person (OCT-1534 §3). */
  splitQuiet?: boolean;
  /** «Split into separate dishes», at the weight in the sheet. */
  onUngroup: (grams: number) => void;
  onDelete: () => void;
  /** Close button, Esc, scrim, swipe down: the draft is dropped. */
  onClose: () => void;
};

/** Sheet «Dish» of a dish with parts (OCT-1414): name, weight of the whole, take apart, delete. */
export function DishGroupSheet({
  name: initialName,
  grams: initial,
  limits,
  units,
  numbersAt,
  onDone,
  onSplit,
  splitDisabled = false,
  splitQuiet = false,
  onUngroup,
  onDelete,
  onClose,
}: Props) {
  const { t, num } = useT();
  const [name, setName] = useState(initialName);
  const [grams, setGrams] = useState<number | null>(initial);
  const [nameErr, setNameErr] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const shown = numbersAt(grams ?? initial);

  const done = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      // Render the error first, so focusing the field reads it via aria-describedby (WCAG 3.3.1).
      flushSync(() => setNameErr(true));
      nameRef.current?.focus();
      return false;
    }
    if (grams === null) return false;
    onDone(trimmed, grams);
    return true;
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('edit.dish.title')}
      footer={
        <>
          <Button onClick={done}>{t('edit.dish.done')}</Button>
          <Button variant="danger-plain" onClick={onDelete}>
            {t('edit.dish.delete')}
          </Button>
        </>
      }
    >
      <div className="dish-sheet">
        <Field
          ref={nameRef}
          label={t('edit.dish.name')}
          value={name}
          maxLength={80}
          hint={t('edit.group.name_hint')}
          error={nameErr ? t('edit.dish.name_err') : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setNameErr(false);
          }}
        />
        <div className="dish-group__weight">
          <span className="dish-group__label" aria-hidden="true">
            {t('edit.group.weight')}
          </span>
          <WeightStepper
            grams={grams}
            units={units}
            limits={limits}
            label={t('edit.group.weight_label', {
              dish: name.trim() || initialName,
            })}
            onChange={setGrams}
          />
          <span className="dish-group__label">
            {t('edit.group.weight_hint')}
          </span>
        </div>
        <p className="dish-sheet__numbers tabular-nums" aria-live="polite">
          <span className="dish-sheet__kcal">
            {t('meal.kcal', { n: num(shown.kcal) })}
          </span>{' '}
          {t('edit.macros', {
            p: num(shown.proteinG),
            f: num(shown.fatG),
            c: num(shown.carbsG),
          })}
        </p>
        <List>
          {onSplit && (
            <ListRow
              accent={!splitQuiet}
              chevron
              icon={<ChartPie />}
              disabled={splitDisabled || grams === null}
              onClick={() => {
                if (!splitDisabled && done()) onSplit();
              }}
            >
              {t('split.dish')}
            </ListRow>
          )}
          <ListRow
            accent
            icon={<Rows3 />}
            description={t('edit.group.ungroup_hint')}
            disabled={grams === null}
            onClick={() => {
              if (grams !== null) onUngroup(grams);
            }}
          >
            {t('edit.group.ungroup')}
          </ListRow>
        </List>
      </div>
    </Sheet>
  );
}
