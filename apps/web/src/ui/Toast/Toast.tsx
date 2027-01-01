import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { topDialog, watchDialogs } from '../useModalDialog';
import './Toast.css';

export type ToastOptions = {
  text: string;
  /** 20px icon (Lucide), decorative. */
  icon?: ReactNode;
  action?: { label: string; onClick: () => void };
  /** A second action left of `action`, e.g. «Open» before «Undo»; the two go on their own line. */
  secondary?: { label: string; onClick: () => void };
  /** For `useDismissToast()(key)`: hides this toast and no other; a list answers to any of its keys. */
  key?: string | string[];
  /** How long it stays, TOAST_MS by default (5 s for «Undo», OCT-22 8.10). */
  ms?: number;
};

export const TOAST_MS = 3000;

const ToastContext = createContext<(toast: ToastOptions) => void>(() => {});

/** `useToast()(options)`: one toast at a time, a new one replaces the old. Not for errors that need action. */
export const useToast = () => useContext(ToastContext);

const DismissContext = createContext<(key: string) => void>(() => {});

/** `useDismissToast()(key)`: hides the toast shown with that `key`, if it is still up. */
export const useDismissToast = () => useContext(DismissContext);

/** Pause between moving the empty live region into a dialog and filling it: VoiceOver
 * misses a region that appears already filled, and one frame is not always enough. */
export const ANNOUNCE_DELAY_MS = 100;

type Shown = ToastOptions & { id: number };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Shown | null>(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [host, setHost] = useState<Element>(() => document.body);
  const hostRef = useRef(host);
  const seq = useRef(0);
  /** The region is in its new host, the text comes after ANNOUNCE_DELAY_MS. */
  const filling = useRef(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = useCallback((fn: () => void, ms = 0) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);

  const moveTo = useCallback((next: Element) => {
    hostRef.current = next;
    setHost(next);
  }, []);

  const hide = useCallback(() => {
    setToast(null);
    // Back to <body>, so an empty region is not left in a dialog that closes.
    moveTo(document.body);
  }, [moveTo]);

  const show = useCallback(
    (options: ToastOptions) => {
      // A modal <dialog> makes everything outside it inert (no clicks, no screen reader),
      // so the toast goes inside the top open dialog. Next tick: a sheet closed in the
      // same handler is gone by then.
      later(() => {
        const id = ++seq.current;
        const next = topDialog() ?? document.body;
        if (next === hostRef.current) {
          filling.current = false;
          setToast({ ...options, id });
          return;
        }
        // The region is recreated in the new host: mount it empty, fill it after a pause.
        setToast(null);
        moveTo(next);
        filling.current = true;
        later(() => {
          if (seq.current !== id) return;
          filling.current = false;
          setToast({ ...options, id });
        }, ANNOUNCE_DELAY_MS);
      });
    },
    [later, moveTo],
  );

  // A sheet that opens or closes under a toast takes it along: left behind, it is inert or hidden.
  // Its time does not start again.
  useEffect(
    () =>
      watchDialogs(() => {
        if (toastRef.current || filling.current)
          moveTo(topDialog() ?? document.body);
      }),
    [moveTo],
  );

  const dismiss = useCallback(
    (key: string) => {
      if ([toastRef.current?.key].flat().includes(key)) hide();
    },
    [hide],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(hide, toast.ms ?? TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, hide]);

  const actionButton = (action: NonNullable<ToastOptions['action']>) => (
    <button
      type="button"
      className="toast__action"
      onClick={() => {
        hide();
        action.onClick();
      }}
    >
      {action.label}
    </button>
  );

  return (
    <ToastContext value={show}>
      <DismissContext value={dismiss}>{children}</DismissContext>
      {/* The live region stays mounted empty in its host (<body> or the top open dialog), so screen readers announce what appears in it. */}
      {createPortal(
        <div className="toast" role="status">
          {toast && (
            <div
              key={toast.id}
              className={`toast__inner${toast.secondary ? ' toast__inner--two' : ''}`}
            >
              {toast.icon && (
                <span className="toast__icon" aria-hidden="true">
                  {toast.icon}
                </span>
              )}
              <span className="toast__text">{toast.text}</span>
              {toast.secondary ? (
                <span className="toast__actions">
                  {actionButton(toast.secondary)}
                  {toast.action && actionButton(toast.action)}
                </span>
              ) : (
                toast.action && actionButton(toast.action)
              )}
            </div>
          )}
        </div>,
        host,
      )}
    </ToastContext>
  );
}
