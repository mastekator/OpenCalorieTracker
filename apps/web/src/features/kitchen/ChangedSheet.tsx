import { useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { Sheet } from '../../ui/Sheet/Sheet';
import '../../ui/List/List.css';
import './FridgeSheets.css';

type Side = 'now' | 'mine';

type Props = {
  /** Only the amount: the value stands beside its label; else the values go under it. */
  amount: boolean;
  /** The item or the dish. */
  name: string;
  now: string[];
  mine: string[];
  /** Why the choice was not saved; the sheet stays open. */
  error?: string;
  busy: boolean;
  onKeep: (side: Side) => void;
  /** «Back to editing»: what was typed is kept. */
  onBack: () => void;
};

/**
 * Someone changed the same thing while it was edited (AC-C.15): the new value or the user's. Who and
 * when is not said: by the leftovers it would give away another person's portion.
 */
export function ChangedSheet({
  amount,
  name,
  now,
  mine,
  error,
  busy,
  onKeep,
  onBack,
}: Props) {
  const { t } = useT();
  const [side, setSide] = useState<Side>('now');
  const values = { now, mine };
  const errorRef = useRef<HTMLDivElement>(null);
  // Above the choice: in a scrolled sheet «Save» would seem to do nothing.
  useLayoutEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'start' });
  }, [error]);
  return (
    <Sheet
      open
      title={t(amount ? 'fridge.changed.amount' : 'fridge.changed.item')}
      onClose={onBack}
      footer={
        <div className="fridge-sheet__actions">
          <Button loading={busy} onClick={() => onKeep(side)}>
            {t('fridge.item.save')}
          </Button>
          <Button variant="plain" disabled={busy} onClick={onBack}>
            {t('fridge.changed.back')}
          </Button>
        </div>
      }
    >
      <div className="fridge-sheet">
        {error && (
          <div ref={errorRef}>
            <Banner tone="danger">{error}</Banner>
          </div>
        )}
        <p className="fridge-sheet__name">{name}</p>
        <p className="fridge-sheet__note">{t('fridge.changed.question')}</p>
        <div className="list">
          <ul
            className="list__rows"
            role="radiogroup"
            aria-label={t('fridge.changed.which')}
          >
            {(['now', 'mine'] as const).map((s) => (
              <li key={s} className="list__item" role="none">
                <button
                  type="button"
                  role="radio"
                  aria-checked={side === s}
                  className="list-row list-row--interactive"
                  disabled={busy}
                  onClick={() => setSide(s)}
                >
                  <span className="fridge-sheet__radio" aria-hidden="true" />
                  <span className="list-row__label">
                    {t(`fridge.changed.${s}`)}{' '}
                    {!amount && (
                      <span className="list-row__description">
                        {values[s].map((v, i) => (
                          <span key={i} className="fridge-sheet__value">
                            {v}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>{' '}
                  {amount && (
                    <span className="list-row__value">{values[s][0]}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  );
}
