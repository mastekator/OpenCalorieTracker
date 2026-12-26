import { Check } from 'lucide-react';
import { useT } from '../../i18n';
import type { CookFridge } from './useChosenFridge';
import './WriteOffStep.css';

/** «Which fridge?» (OCT-1233 B3): the user's own and the ones opened to them. */
export function FridgeChoiceStep({
  list,
  person,
  closed,
  onPick,
}: {
  list: readonly CookFridge[];
  person?: number;
  /** The one in use is no longer open: nothing is chosen. */
  closed: boolean;
  onPick: (fridge: CookFridge) => void;
}) {
  const { t } = useT();
  return (
    <>
      <ul
        className="list__rows"
        role="radiogroup"
        aria-label={t('fridge.writeoff.which')}
      >
        {list.map((f) => {
          const on = !closed && f.person === person;
          return (
            <li key={f.person ?? 'mine'} className="list__item" role="none">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                className="list-row list-row--interactive"
                onClick={() => onPick(f)}
              >
                <span className="list-row__label">
                  {f.name ?? t('fridge.mine')}
                  {f.items && (
                    <span className="list-row__description">
                      {t('fridge.history.items', {
                        count: f.items.filter((i) => i.qty > 0).length,
                      })}
                    </span>
                  )}
                </span>
                <span className="writeoff__check" aria-hidden="true">
                  {on && <Check />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="writeoff__intro">{t('fridge.writeoff.which_note')}</p>
    </>
  );
}
