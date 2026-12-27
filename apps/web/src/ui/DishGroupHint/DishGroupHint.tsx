import { X } from 'lucide-react';
import type { Units } from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { useWeight } from '../weightUnits';
import './DishGroupHint.css';

type Props = {
  /** The day of the previous dish, as shown: «Nov 12». */
  date: string;
  grams: number;
  kcal: number;
  units: Units;
  /** «Same as last time»: the previous parts replace all of these. */
  onApply: () => void;
  /** «Keep estimate»: hides the strip. */
  onKeep: () => void;
};

/** «Like Nov 12 / 430 g · 690 kcal» under a dish with parts (OCT-1414): one 44 px strip. */
export function DishGroupHint({
  date,
  grams,
  kcal,
  units,
  onApply,
  onKeep,
}: Props) {
  const { t, num } = useT();
  const what = { weight: useWeight(units).text(grams), kcal: num(kcal) };
  return (
    <div
      className="dish-group-hint"
      role="group"
      aria-label={t('edit.group.last_label', { date, ...what })}
    >
      <p className="dish-group-hint__text tabular-nums">
        <span>{t('edit.group.last_when', { date })}</span>
        <span className="dish-group-hint__what">
          {t('edit.group.last_what', what)}
        </span>
      </p>
      <div className="dish-group-hint__actions">
        <Button variant="plain" small onClick={onApply}>
          {t('edit.history.apply')}
        </Button>
        <button
          type="button"
          className="dish-group-hint__keep"
          aria-label={t('edit.history.keep')}
          onClick={onKeep}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
