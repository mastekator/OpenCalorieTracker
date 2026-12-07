import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { CircleAlert, Eye, EyeOff, Lock } from 'lucide-react';
import { useT } from '../../i18n';
import './Field.css';

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'className' | 'style' | 'id' | 'readOnly'
> & {
  label: string;
  /** Keeps the label for screen readers only; the placeholder carries it on screen. */
  hideLabel?: boolean;
  /** Footnote under the field; hidden while an error is shown. */
  hint?: string;
  /** Error text under the field; also marks the input aria-invalid. */
  error?: string;
  /** Red border and aria-invalid without a note: the error is shown for a group of fields. */
  invalid?: boolean;
  /** Short word at the end of the label row: «required». */
  tag?: string;
  /** Value set by the server (email from an invite): read-only, lock icon. */
  locked?: boolean;
  /** Unit after the value: «g», «oz». */
  suffix?: string;
  /** Names of the show/hide button when the password field holds something else (an API key). */
  revealLabels?: [show: string, hide: string];
  /** A button inside the box, after the value: «Find». */
  action?: ReactNode;
  ref?: Ref<HTMLInputElement>;
};

export function Field({
  label,
  hideLabel = false,
  hint,
  error,
  invalid = false,
  tag,
  locked = false,
  suffix,
  revealLabels,
  action,
  type = 'text',
  ...rest
}: Props) {
  const { t } = useT();
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const note = error ?? hint;

  return (
    <div className={`field${error || invalid ? ' field--error' : ''}`}>
      <label
        className={`field__label${hideLabel ? ' sr-only' : ''}`}
        htmlFor={id}
      >
        {label}
        {tag && (
          <>
            {' '}
            <span className="field__tag">{tag}</span>
          </>
        )}
      </label>
      <div className={`field__box${locked ? ' field__box--locked' : ''}`}>
        <input
          {...rest}
          id={id}
          className="field__input"
          type={isPassword && shown ? 'text' : type}
          readOnly={locked}
          aria-invalid={error || invalid ? true : undefined}
          aria-describedby={note ? `${id}-note` : rest['aria-describedby']}
        />
        {suffix && (
          <span className="field__suffix" aria-hidden="true">
            {suffix}
          </span>
        )}
        {action && <span className="field__end">{action}</span>}
        {/* A button in the box says more than the lock. */}
        {locked && !action && (
          <Lock className="field__icon" aria-hidden="true" />
        )}
        {isPassword && !locked && (
          <button
            type="button"
            className="field__action"
            aria-label={
              revealLabels
                ? revealLabels[shown ? 1 : 0]
                : t(shown ? 'auth.hide_password' : 'auth.show_password')
            }
            aria-pressed={shown}
            disabled={rest.disabled}
            onClick={() => setShown(!shown)}
          >
            {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className="field__note">
          {error && <CircleAlert className="field__icon" aria-hidden="true" />}
          {note}
        </p>
      )}
    </div>
  );
}
