import { useRef, type KeyboardEvent } from 'react';
import { Check, Users } from 'lucide-react';
import { SEP } from '../../i18n/translate';
import './ChoiceChips.css';

type Option<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
  /** The label is someone's name: marked with an icon, a long one is cut on one line (OCT-1233). */
  person?: boolean;
  /** After a cut name, always whole: « · 4». */
  count?: string;
};

type Props<T extends string> = {
  /** Id of the visible label of the group. */
  labelledBy: string;
  /** Id of a note on the group: what the chosen diet means. */
  describedBy?: string;
  options: readonly Option<T>[];
} & (
  | { multiple?: false; value: T; onChange: (value: T) => void }
  | { multiple: true; value: readonly T[]; onChange: (value: T[]) => void }
);

/**
 * Wrapping chips (OCT-150). Single: a radio group, arrows move and select.
 * Multiple: a group of checkboxes, Space toggles. Disabled by an outer fieldset.
 */
export function ChoiceChips<T extends string>(props: Props<T>) {
  const { labelledBy, describedBy, options } = props;
  const group = useRef<HTMLDivElement>(null);
  const isOn = (v: T) =>
    props.multiple ? props.value.includes(v) : props.value === v;

  function pick(v: T) {
    if (!props.multiple) return props.onChange(v);
    const on = props.value.includes(v);
    props.onChange(
      options
        .map((o) => o.value)
        .filter((x) => (x === v ? !on : props.value.includes(x))),
    );
  }

  function onKeyDown(event: KeyboardEvent) {
    if (props.multiple) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === props.value);
    const next = (index + step + options.length) % options.length;
    props.onChange(options[next]!.value);
    group.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  return (
    <div
      ref={group}
      className="choice-chips"
      role={props.multiple ? 'group' : 'radiogroup'}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onKeyDown={onKeyDown}
    >
      {options.map((o, i) => {
        const on = isOn(o.value);
        const tabbable =
          props.multiple ||
          on ||
          (i === 0 && !options.some((x) => x.value === props.value));
        return (
          <button
            key={o.value}
            type="button"
            className="choice-chips__chip"
            role={props.multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            tabIndex={tabbable ? 0 : -1}
            disabled={o.disabled}
            onClick={() => pick(o.value)}
          >
            {o.person ? (
              <>
                <Users aria-hidden="true" />
                <span className="choice-chips__name">{o.label}</span>
                {o.count !== undefined && (
                  <span className="choice-chips__count">
                    {SEP}
                    {o.count}
                  </span>
                )}
              </>
            ) : (
              <>
                {on && <Check aria-hidden="true" />}
                {o.label}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
