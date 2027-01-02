import { useId, useRef, type KeyboardEvent } from 'react';
import { Bookmark, Check, ChefHat, CookingPot, Sparkle } from 'lucide-react';
import { useT } from '../../i18n';
import './AiQuestion.css';

const ICONS = { recipe: ChefHat, own: Bookmark, pot: CookingPot };

type Props = {
  text: string;
  /**
   * `hint`: a line under the name, «My recipe · 160 kcal/100 g» (OCT-1566) or
   * «My drink · 160 ml» (OCT-1448); `whose`: one more, the fridge it is in; `spoken`: name and hint as one phrase for a screen reader.
   */
  options: readonly {
    label: string;
    hint?: string;
    whose?: string;
    spoken?: string;
    icon?: keyof typeof ICONS;
  }[];
  /** What each option is known by when others come or go: the focus stays on it. None: its place. */
  keys?: readonly number[];
  /** The AI's guess: checked until the user picks (OCT-234 H.1). */
  guess: number;
  /** The option the user tapped; none: not answered yet. */
  chosen?: number;
  /** A tap on an option that is not checked; works offline (ADR-0020 §4). */
  onChoose: (option: number) => void;
  /** The app asks, not the AI: no «Not sure», no «Other…» (OCT-1448). */
  app?: boolean;
  /** «Other…»: the free-text field takes over. */
  onOther: () => void;
  /** Why «Other…» waits (offline, limit): it stays focusable and says so (WCAG 4.1.2). */
  otherOff?: string;
};

/** The AI's question under a dish: answer chips, the guess checked, «Other…» (OCT-234 H). */
export function AiQuestion({
  text,
  options,
  keys,
  guess,
  chosen,
  onChoose,
  app,
  onOther,
  otherOff,
}: Props) {
  const { t } = useT();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const checked = chosen ?? guess;
  const pick = (i: number) => i !== checked && onChoose(i);

  // As Segment: arrows move and select, the radios only.
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step || (event.target as HTMLElement).getAttribute('role') !== 'radio')
      return;
    event.preventDefault();
    const next = (checked + step + options.length) % options.length;
    pick(next);
    const radios =
      group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  }

  return (
    <div className="ai-question">
      <p className="ai-question__text" id={`${id}q`}>
        {app ? (
          text
        ) : (
          <>
            <Sparkle aria-hidden="true" className="ai-question__icon" />
            <span>
              <span className="ai-question__label">
                {t('edit.question.not_sure')}
              </span>{' '}
              {text}
            </span>
          </>
        )}
      </p>
      <div
        ref={group}
        className="ai-question__chips"
        role="radiogroup"
        aria-labelledby={`${id}q`}
        onKeyDown={onKeyDown}
      >
        {options.map((option, i) => {
          const Icon =
            i === checked ? Check : option.icon && ICONS[option.icon];
          return (
            <button
              key={keys?.[i] ?? i}
              type="button"
              role="radio"
              aria-checked={i === checked}
              tabIndex={i === checked ? 0 : -1}
              className="ai-question__chip"
              aria-label={
                option.spoken ??
                (i === guess
                  ? t('edit.question.guess', { option: option.label })
                  : undefined)
              }
              onClick={() => pick(i)}
            >
              {Icon && <Icon aria-hidden="true" />}
              {option.hint ? (
                <span className="ai-question__recipe">
                  {option.label}
                  <span className="ai-question__hint">{option.hint}</span>
                  {option.whose && (
                    <span className="ai-question__hint">{option.whose}</span>
                  )}
                </span>
              ) : (
                option.label
              )}
            </button>
          );
        })}
        {!app && (
          <button
            type="button"
            className="ai-question__chip ai-question__chip--other"
            aria-disabled={!!otherOff || undefined}
            aria-describedby={otherOff ? `${id}off` : undefined}
            title={otherOff}
            onClick={() => !otherOff && onOther()}
          >
            {t('edit.question.something_else')}
          </button>
        )}
        {!app && otherOff && (
          <span id={`${id}off`} hidden>
            {otherOff}
          </span>
        )}
      </div>
    </div>
  );
}
