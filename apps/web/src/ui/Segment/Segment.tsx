import { useRef, type KeyboardEvent } from 'react';
import './Segment.css';

type Props<T extends string> = {
  /** Accessible name of the group. */
  label: string;
  /** `aria`: a fuller accessible name, e.g. «Grams» for «g». */
  options: readonly { value: T; label: string; aria?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Nothing can be picked, e.g. while a model test runs. */
  disabled?: boolean;
};

/** Segmented control: a radio group with roving focus, arrows move and select. */
export function Segment<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: Props<T>) {
  const group = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const next = (index + step + options.length) % options.length;
    onChange(options[next]!.value);
    const radios =
      group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  }

  return (
    <div
      ref={group}
      className="segment"
      // Short labels (weight periods) stay in one row on a 320 px phone (OCT-1083).
      // shortcut: a character count, not measured width; measure if a short set ever wraps.
      data-short-labels={
        options.reduce((n, o) => n + o.label.length, 0) <= 16 ? '' : undefined
      }
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      <div className="segment__track">
        {options.map((option, i) => {
          const checked = option.value === value;
          // Nothing chosen yet (sex on first visit): the first option takes Tab.
          const focusable =
            checked || (i === 0 && !options.some((o) => o.value === value));
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={option.aria}
              tabIndex={focusable ? 0 : -1}
              disabled={disabled}
              className="segment__option"
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
