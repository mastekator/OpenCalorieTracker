import './Switch.css';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name; inside a FormRow the row's label is the visible one. */
  label: string;
  disabled?: boolean;
  /** Greyed and inert but focusable, so its reason is read out; keeps its position. */
  'aria-disabled'?: boolean;
  id?: string;
  /** Id of the text that explains the switch, e.g. its ListRow description. */
  'aria-describedby'?: string;
};

/** iOS-style on/off switch (OCT-22 §2): `role="switch"` with `aria-checked`. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
  'aria-describedby': describedBy,
  'aria-disabled': inert,
}: Props) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      aria-disabled={inert || undefined}
      disabled={disabled}
      className="switch"
      onClick={() => inert || onChange(!checked)}
    />
  );
}
