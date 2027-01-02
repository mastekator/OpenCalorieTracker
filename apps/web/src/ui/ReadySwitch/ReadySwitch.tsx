import { useId } from 'react';
import { CookingPot } from 'lucide-react';
import { readyAgeDays, type DishUnit, type Units } from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { useLeftText } from '../../features/kitchen/FinishSheet';
import { useWeightFormat } from '../../features/weight/format';
import { useT } from '../../i18n';
import { Switch } from '../Switch/Switch';
import { useWeight } from '../weightUnits';
import './ReadySwitch.css';

/** When a dish was cooked: «yesterday»; the day before yesterday and earlier, the date. */
export function useCookedWhen() {
  const f = useWeightFormat('metric');
  return (cookedAt: string, now: Date) => {
    const cooked = new Date(cookedAt).toLocaleDateString('sv');
    const today = now.toLocaleDateString('sv');
    return readyAgeDays(cookedAt, now) > 1
      ? f.near(cooked, today)
      : f.when(cooked, today);
  };
}

type Props = {
  /** The ready dish; `leftG` is what is left without this portion. */
  ready: ReadyLeft;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The dish on the row, for the accessible name. */
  name: string;
  /** The portion and what was given away with it (ADR-0073 §2). */
  grams: number;
  givenG?: number;
  /** Already in the diary like this: «more than is left» is no news. */
  saved?: boolean;
  unit?: DishUnit;
  units?: Units;
  now?: Date;
};

/** Under a dish by recipe: whether the portion is taken from a ready dish (ADR-0095 §3). */
export function ReadySwitch({
  ready: { dish, leftG, person, whose },
  on,
  onChange,
  name,
  grams,
  givenG,
  saved,
  unit,
  units,
  now = new Date(),
}: Props) {
  const { t } = useT();
  const id = useId();
  const leftText = useLeftText(units, unit);
  const w = useWeight(units, unit);
  const when = useCookedWhen()(dish.cookedAt, now);
  const taken = grams + (givenG ?? 0);
  // As shown: 0.4 g over or left is nothing.
  const after = Math.round(leftG - taken);
  const over = on && after < 0 && !saved;
  const left = (g: number) => leftText(g, dish.servingG);
  const note = !on
    ? t('ready.row.off', { left: left(leftG) })
    : over
      ? t('ready.row.over', { left: left(leftG) })
      : after > 0
        ? t(givenG ? 'ready.row.on_given' : 'ready.row.on', {
            g: w.text(taken),
            left: left(leftG - taken),
          })
        : t(givenG ? 'ready.row.on_last_given' : 'ready.row.on_last', {
            g: w.text(taken),
          });
  return (
    <div className="ready-switch">
      <label className="ready-switch__text" htmlFor={id}>
        <span className="ready-switch__title">
          <CookingPot aria-hidden="true" />
          <span>{t('ready.row.title', { when })}</span>
        </span>
        <span id={`${id}-note`} className="ready-switch__notes">
          {person !== undefined && whose && (
            <span className="ready-switch__whose">
              {t('fridge.history.whose', { name: whose })}{' '}
            </span>
          )}
          <span className={`tabular-nums${over ? ' ready-switch__over' : ''}`}>
            {note}
          </span>
        </span>
      </label>
      <Switch
        id={id}
        checked={on}
        onChange={onChange}
        label={t('ready.row.a11y', { when, name })}
        aria-describedby={`${id}-note`}
      />
    </div>
  );
}
