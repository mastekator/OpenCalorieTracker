import { useId, useRef, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, type LucideIcon } from 'lucide-react';
import { useT } from '../../i18n';
import { useModalDialog } from '../useModalDialog';
import { useScrollStop } from './useScrollStop';
import './Sheet.css';

type Props = {
  open: boolean;
  /** Close button, Esc, tap on the scrim and swipe down only call this; the screen closes it. */
  onClose: () => void;
  title: ReactNode;
  /** A tile left of the title, e.g. the AI sparkle in the consent sheet (OCT-178 2.1). */
  icon?: ReactNode;
  children: ReactNode;
  /** Actions pinned under the content. */
  footer?: ReactNode;
  /** Full screen on the phone, 88 % high and wider on desktop (chat, D.2). */
  full?: boolean;
  /** With `full`: on desktop as high as the content, up to the full height. */
  fit?: boolean;
  /** On desktop as wide as the main area, for multi-column content (ideas, OCT-860). */
  wide?: boolean;
  /** «Back» left of the title, for a sheet with steps (mockup OCT-929). */
  back?: { label: string; onClick: () => void };
  /** An icon button left of the close button, e.g. «More» in the chat (9.13). */
  action?: { label: string; icon: LucideIcon; onClick: () => void };
  /** The close button's label when closing means more than «Close». */
  closeLabel?: string;
};

const SWIPE_CLOSE_PX = 80;

/** Bottom sheet on the phone, centred dialog from 1024px (styles/layout.css). */
export function Sheet({
  open,
  onClose,
  title,
  icon,
  children,
  footer,
  full = false,
  fit = false,
  wide = false,
  action,
  back,
  closeLabel,
}: Props) {
  const { t } = useT();
  const titleId = useId();
  const { ref, onKeyDown, onCancel } = useModalDialog(open, onClose);
  const bodyRef = useScrollStop(open, titleId);
  const startY = useRef<number | null>(null);

  // Swipe only from the handle and header, so scrolling the content never fights it.
  const drag = (event: PointerEvent, end: boolean) => {
    const dialog = ref.current;
    if (!dialog || startY.current === null) return;
    const dy = Math.max(0, event.clientY - startY.current);
    if (!end) {
      dialog.style.transform = `translateY(${dy}px)`;
      return;
    }
    startY.current = null;
    dialog.style.transform = '';
    if (dy > SWIPE_CLOSE_PX) onClose();
  };

  return (
    <dialog
      ref={ref}
      className={`sheet${full ? ' sheet--full' : ''}${full && fit ? ' sheet--fit' : ''}${wide ? ' sheet--wide' : ''}`}
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onCancel={onCancel}
      // The dialog box has no padding, so a click on the dialog itself is the scrim.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {open && (
        <div className="sheet__panel">
          <div
            className="sheet__grab"
            onPointerDown={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest('button')
              )
                return;
              startY.current = event.clientY;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => drag(event, false)}
            onPointerUp={(event) => drag(event, true)}
            onPointerCancel={(event) => drag(event, true)}
          >
            <div className="sheet__handle" aria-hidden="true" />
            <div
              className={
                back ? 'sheet__header sheet__header--back' : 'sheet__header'
              }
            >
              {back && (
                <button
                  type="button"
                  className="sheet__close"
                  aria-label={back.label}
                  onClick={back.onClick}
                >
                  <ChevronLeft aria-hidden="true" />
                </button>
              )}
              {icon && (
                <span className="sheet__icon" aria-hidden="true">
                  {icon}
                </span>
              )}
              <h2
                id={titleId}
                className="sheet__title"
                tabIndex={-1}
                data-autofocus
              >
                {title}
              </h2>
              {action && (
                <button
                  type="button"
                  className="sheet__close"
                  aria-label={action.label}
                  onClick={action.onClick}
                >
                  <action.icon aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="sheet__close"
                aria-label={closeLabel ?? t('common.close')}
                onClick={onClose}
              >
                {/* Lucide `x` */}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          <div ref={bodyRef} className="sheet__body">
            {children}
          </div>
          {footer && <div className="sheet__footer">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
