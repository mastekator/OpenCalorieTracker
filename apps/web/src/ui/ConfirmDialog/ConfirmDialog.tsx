import { useId, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { useModalDialog } from '../useModalDialog';
import './ConfirmDialog.css';

type Props = {
  open: boolean;
  title: string;
  /** The person's own text, under the title in two lines at most (OCT-776 1.3). */
  quote?: string;
  body?: ReactNode;
  confirmLabel: string;
  /** Defaults to «Cancel»; e.g. «Close» (3.8) or «Stay» (leave with edits). */
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  /** Cancel button and Esc; a tap on the scrim does nothing. */
  onCancel: () => void;
  /**
   * Optional third action, e.g. «Don't save». With it the buttons stack and
   * focus starts on Cancel, the safe action (OCT-22 8.16).
   */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /**
   * `tonal` for a third action that loses nothing (OCT-776): focus then starts
   * on confirm, which must be safe too.
   */
  secondaryVariant?: 'danger-plain' | 'tonal';
  /**
   * Two buttons stacked full width, confirm on top and Cancel plain below,
   * for long labels (OCT-22 8.8a). Focus stays on the title, so Enter never
   * confirms a danger action by accident (OCT-124).
   */
  stack?: boolean;
};

export function ConfirmDialog({
  open,
  title,
  quote,
  body,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  onConfirm,
  onCancel,
  secondaryLabel,
  onSecondary,
  secondaryVariant = 'danger-plain',
  stack,
}: Props) {
  const { t } = useT();
  const id = useId();
  const dialog = useModalDialog(open, onCancel);
  const three = secondaryLabel !== undefined;
  const stacked = three || stack;
  const focusCancel = three && secondaryVariant === 'danger-plain';
  const focusConfirm = three && !focusCancel;
  const cancel = (
    <Button
      variant={stacked ? 'plain' : 'tonal'}
      onClick={onCancel}
      data-autofocus={focusCancel || undefined}
    >
      {cancelLabel ?? t('common.cancel')}
    </Button>
  );

  return (
    <dialog
      ref={dialog.ref}
      className="confirm"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={body ? `${id}-body` : undefined}
      onKeyDown={dialog.onKeyDown}
      onCancel={dialog.onCancel}
    >
      {open && (
        <>
          <h2
            id={`${id}-title`}
            className="confirm__title"
            tabIndex={-1}
            data-autofocus={!three || undefined}
          >
            {title}
          </h2>
          {quote && <p className="confirm__quote">{quote}</p>}
          {body && (
            <p id={`${id}-body`} className="confirm__body">
              {body}
            </p>
          )}
          {stacked ? (
            <div className="confirm__actions confirm__actions--stack">
              <Button
                variant={tone}
                onClick={onConfirm}
                data-autofocus={focusConfirm || undefined}
              >
                {confirmLabel}
              </Button>
              {three && (
                <Button variant={secondaryVariant} onClick={onSecondary}>
                  {secondaryLabel}
                </Button>
              )}
              {cancel}
            </div>
          ) : (
            <div className="confirm__actions">
              {cancel}
              <Button variant={tone} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </div>
          )}
        </>
      )}
    </dialog>
  );
}
