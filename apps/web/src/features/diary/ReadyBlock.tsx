import { useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import type { DishItemInput, MealType, Recipe, Units } from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { List } from '../../ui/List/List';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { RecipeThumb } from '../../ui/RecipeThumb/RecipeThumb';
import { useToast } from '../../ui/Toast/Toast';
import { useWeight } from '../../ui/weightUnits';
import { useLeftText } from '../kitchen/FinishSheet';
import { useWeightFormat } from '../weight/format';
import '../../ui/RecipeRow/RecipeRow.css';

type Props = {
  /** Visible leftovers, oldest cooked first; the block is not drawn without them. */
  ready: ReadyLeft[];
  /** For the photo; a dish whose recipe is gone shows its illustration. */
  recipes?: Recipe[];
  /** `YYYY-MM-DD`: «today», «yesterday» or the date of cooking. */
  today: string;
  units?: Units;
  /** Through the outbox, so it works offline; resolves to the meal's client id. */
  onLog: (
    item: DishItemInput,
    when: { mealType: MealType; at: Date },
    photoId?: string | null,
  ) => Promise<string>;
  onUndoLog: (clientId: string) => Promise<unknown>;
  /** Opened at, for the sheet's meal; stories and tests pin it. */
  now?: Date;
};

/** «Cooked at home» on Today (ADR-0047 §5, OCT-629 2.1): a row opens the serving sheet. */
export function ReadyBlock({
  ready,
  recipes,
  today,
  units,
  onLog,
  onUndoLog,
  now,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const leftText = useLeftText(units);
  const w = useWeight(units);
  const { when } = useWeightFormat('metric');
  const [open, setOpen] = useState<number | null>(null);
  if (!ready.length) return null;
  const recipeOf = (r: ReadyLeft) =>
    recipes?.find((x) => x.id === r.dish.recipeId);
  const current = ready.find((r) => r.dish.id === open);
  return (
    <>
      <List title={t('ready.block_today')}>
        {ready.map((r) => {
          const left = leftText(r.leftG, r.dish.servingG);
          return (
            <li key={r.dish.id} className="list__item">
              <button
                type="button"
                className="list-row list-row--interactive"
                aria-label={t('ready.row_a11y', { name: r.dish.name, left })}
                onClick={() => setOpen(r.dish.id)}
              >
                <RecipeThumb
                  recipe={recipeOf(r) ?? { name: r.dish.name, photoId: null }}
                />
                <span className="recipe-row__main">
                  <span className="recipe-row__name">{r.dish.name}</span>
                  <span className="recipe-row__kcal">
                    {left} ·{' '}
                    {when(
                      new Date(r.dish.cookedAt).toLocaleDateString('sv'),
                      today,
                    )}
                  </span>
                </span>
                <ChevronRight
                  className="list-row__chevron"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </List>
      {current && (
        <PortionSheet
          open
          log
          recipe={recipeOf(current)}
          ready={current}
          units={units}
          now={now}
          onClose={() => setOpen(null)}
          onAdd={(item, at) => {
            if (!at) return; // `log` always passes the meal and time
            void onLog(item, at, recipeOf(current)?.photoId).then(
              (clientId) => {
                // The toast must not land in the closing sheet.
                flushSync(() => setOpen(null));
                toast({
                  text: t(`ready.logged.${at.mealType}`, {
                    name: item.name,
                    w: `${w.fmt(item.grams)}\u00a0${w.u}`,
                  }),
                  ms: 5000,
                  action: {
                    label: t('common.undo'),
                    onClick: () =>
                      void onUndoLog(clientId).catch(() =>
                        toast({ text: t('ready.undo_error') }),
                      ),
                  },
                });
              },
              () => toast({ text: t('portion.error') }),
            );
          }}
        />
      )}
    </>
  );
}
