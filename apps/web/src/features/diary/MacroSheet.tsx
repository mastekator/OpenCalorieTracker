import {
  macroSources,
  remainingOf,
  sumDay,
  type DrinkEntry,
  type Macros,
  type Meal,
  type Units,
} from '@oct/shared';
import { useState, type ReactNode } from 'react';
import type { SourcesReturn } from '../../app/sourcesReturn';
import { useT } from '../../i18n';
import { List } from '../../ui/List/List';
import { MacroRest, type Macro } from '../../ui/MacroStat/MacroStat';
import { Sheet } from '../../ui/Sheet/Sheet';
import { dishesOf } from '../micros/day';
import { microPct } from '../micros/share';
import {
  shortDay,
  SourceRow,
  sourceId,
  useReopen,
  useSourceFocus,
  useSourceText,
} from './SourceRow';
import '../micros/MicrosSheet.css';
import './MacroSheet.css';

const KEYS = { protein: 'proteinG', fat: 'fatG', carbs: 'carbsG' } as const;

type Props = {
  /** Null: closed. */
  macro: Macro | null;
  onClose: () => void;
  /** Null for today; a past day puts its date in the title. */
  day: string | null;
  meals: readonly Meal[];
  drinks: readonly DrinkEntry[];
  norm: Macros | null;
  units: Units;
  /** The row to focus when the sheet opens, `sourceId`. */
  row?: string;
  /** A dish: the screen opens its meal. */
  onMeal: (meal: Meal, row: string) => void;
  /** A drink: its sheet opens over this one. */
  onDrink: (entry: DrinkEntry) => void;
};

/** Where the day's protein, fat or carbs came from (OCT-1572). */
export function MacroSheet({
  macro: shown,
  onClose,
  day,
  meals,
  drinks: all,
  norm,
  units,
  row,
  onMeal,
  onDrink,
}: Props) {
  const open = shown !== null;
  const macro = shown ?? 'protein';
  const { t, num, locale } = useT();
  const text = useSourceText(units);
  const focus = useSourceFocus(open);
  const key = KEYS[macro];
  const dishes = dishesOf(meals);
  const drinks = all.filter((d) => !d.deleted);
  const { top, rest, missing } = macroSources(dishes, drinks, key);
  // The card's own numbers, so the two never differ.
  const eaten = sumDay([...meals, ...all]);
  const less = t('sources.less_than_one');
  const grams = (v: number) =>
    `${v > 0 && Math.round(v) === 0 ? less : num(v)}\u00a0${t('macro.g')}`;
  const pct = (share: number) =>
    Math.round(share * 100) === 0
      ? microPct(locale, 0.01).replace('1', less)
      : microPct(locale, share);
  const note = missing > 0 && t('sources.missing', { count: missing });

  let body;
  if (!dishes.length && !drinks.length)
    body = (
      <Empty title={t('sources.empty.title')}>{t('sources.empty.text')}</Empty>
    );
  else if (!drinks.length && missing === dishes.length)
    body = (
      <Empty title={t('sources.no_macros.title')}>
        {t('sources.no_macros.text')}
      </Empty>
    );
  else if (!top.length)
    body = <Empty title={t(`sources.zero.${macro}`)}>{note}</Empty>;
  else
    body = (
      <List title={t('micros.top')} footer={note}>
        {top.map((s) => {
          const id = sourceId(s);
          return (
            <SourceRow
              key={id}
              ref={id === row ? focus.row : undefined}
              {...text(s)}
              shown={grams(s.value)}
              share={pct(s.share)}
              onClick={() =>
                s.kind === 'dish' ? onMeal(s.item.meal, id) : onDrink(s.item)
              }
            />
          );
        })}
        {rest && (
          <SourceRow
            name={t('sources.rest')}
            description={t('sources.rest_sub', { count: rest.count })}
            shown={grams(rest.value)}
            share={pct(rest.share)}
          />
        )}
      </List>
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        day
          ? t(`sources.title_day.${macro}`, { date: shortDay(locale, day) })
          : t(`macro.${macro}`)
      }
    >
      <div className="macro-sheet__top">
        <p ref={focus.top} className="micros__big">
          <b className="micros__v">{`${num(eaten[key])}\u00a0${t('macro.g')}`}</b>
          {norm && (
            <>
              {' '}
              <small>
                {t('micros.of', {
                  ref: `${num(norm[key])}\u00a0${t('macro.g')}`,
                })}
              </small>
            </>
          )}
        </p>
        {norm && <MacroRest remaining={remainingOf(norm, eaten)[key]} />}
      </div>
      {body}
    </Sheet>
  );
}

function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="micros__empty">
      <p className="micros__empty-title">{title}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

/** The day card's macros as buttons and their sheet; `sheet` only once the day has loaded. */
export function useMacroSheet({
  back,
  meals,
  drinks,
  norm,
  ...props
}: Pick<Props, 'day' | 'units' | 'onDrink'> & {
  back: SourcesReturn | null;
  meals: readonly Meal[] | undefined;
  drinks: readonly DrinkEntry[] | undefined;
  norm: Macros | null | undefined;
  onMeal: (meal: Meal, row: string, list: Macro) => void;
}) {
  const [macro, setMacro] = useState<Macro | null>(null);
  const [row, setRow] = useState<string>();
  const loaded = meals && drinks && norm !== undefined;
  const list = back && back.list in KEYS ? (back.list as Macro) : null;
  useReopen(!!loaded && !!list, `[data-macro="${list}"]`, () => {
    setRow(back!.row);
    setMacro(list);
  });
  const close = () => {
    setMacro(null);
    setRow(undefined);
  };
  return {
    onMacro: setMacro,
    sheet: loaded && (
      <MacroSheet
        {...props}
        macro={macro}
        row={row}
        meals={meals}
        drinks={drinks}
        norm={norm}
        onClose={close}
        onMeal={(meal, id) => {
          close();
          props.onMeal(meal, id, macro!);
        }}
      />
    ),
  };
}
