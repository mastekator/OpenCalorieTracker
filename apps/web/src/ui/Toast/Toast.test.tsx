import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  ANNOUNCE_DELAY_MS,
  TOAST_MS,
  ToastProvider,
  useDismissToast,
  useToast,
  type ToastOptions,
} from './Toast';
import { useModalDialog } from '../useModalDialog';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let show: (t: ToastOptions) => void;
let dismiss: (key: string) => void;
function Grab() {
  show = useToast();
  dismiss = useDismissToast();
  return null;
}

function Modal({ open = true }: { open?: boolean }) {
  const { ref } = useModalDialog(open, () => {});
  return <dialog ref={ref} data-testid="sheet" />;
}

const toast = (options: ToastOptions) =>
  act(() => {
    show(options);
    vi.advanceTimersByTime(0);
  });

describe('Toast', () => {
  it('runs either of two actions and hides only by its own key', () => {
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    const open = vi.fn();
    const undo = vi.fn();
    const two = {
      text: 'Copied',
      key: 'copy:a',
      secondary: { label: 'Open', onClick: open },
      action: { label: 'Undo', onClick: undo },
    };
    toast(two);
    act(() => dismiss('copy:b'));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toBe('');
    toast(two);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    toast(two);
    act(() => dismiss('copy:a'));
    expect(screen.getByRole('status').textContent).toBe('');
    expect(open).toHaveBeenCalledOnce();
    // A list of keys answers to any of them (OCT-668).
    toast({ ...two, key: ['copy:a', 'copy:b'] });
    act(() => dismiss('copy:c'));
    expect(screen.getByRole('status').textContent).not.toBe('');
    act(() => dismiss('copy:b'));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('keeps an empty live region mounted and hides itself after 3 s', () => {
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    toast({ text: 'Unblocked' });
    expect(screen.getByRole('status').textContent).toBe('Unblocked');
    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(screen.getByRole('status').textContent).toBe('Unblocked');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('stays for `ms` when given', () => {
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    toast({ text: 'Undo me', ms: 5000 });
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.getByRole('status').textContent).toBe('Undo me');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('a new toast replaces the old one and restarts the timer', () => {
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    toast({ text: 'First' });
    act(() => vi.advanceTimersByTime(2000));
    toast({ text: 'Second' });
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('status').textContent).toBe('Second');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('runs the action and hides', () => {
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    toast({ text: 'Deleted', action: { label: 'Undo', onClick: undo } });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('moves an empty live region into the open dialog before filling it', () => {
    render(
      <ToastProvider>
        <Grab />
        <Modal />
      </ToastProvider>,
    );
    const sheet = screen.getByTestId('sheet');
    toast({ text: 'Copied' });
    // The region is already in the dialog, still empty, when the text arrives.
    const region = sheet.querySelector('[role="status"]');
    expect(region).not.toBeNull();
    expect(region!.textContent).toBe('');
    act(() => vi.advanceTimersByTime(ANNOUNCE_DELAY_MS));
    expect(sheet.querySelector('[role="status"]')).toBe(region);
    expect(region!.textContent).toBe('Copied');
    // A second toast in the same dialog reuses the region right away.
    toast({ text: 'Again' });
    expect(region!.textContent).toBe('Again');
  });

  it('a newer toast cancels the pending text of the previous one', () => {
    render(
      <ToastProvider>
        <Grab />
        <Modal />
      </ToastProvider>,
    );
    toast({ text: 'First' });
    toast({ text: 'Second' });
    act(() => vi.advanceTimersByTime(ANNOUNCE_DELAY_MS));
    expect(screen.getByTestId('sheet').textContent).toBe('Second');
  });

  it('returns the region to <body> after hiding', () => {
    render(
      <ToastProvider>
        <Grab />
        <Modal />
      </ToastProvider>,
    );
    toast({ text: 'Copied' });
    act(() => vi.advanceTimersByTime(ANNOUNCE_DELAY_MS));
    act(() => vi.advanceTimersByTime(TOAST_MS));
    const sheet = screen.getByTestId('sheet');
    expect(sheet.querySelector('[role="status"]')).toBeNull();
    expect(screen.getByRole('status').parentElement).toBe(document.body);
  });

  it('goes along with a sheet that opens and closes, in the same 5 s (OCT-1573)', () => {
    const undo = vi.fn();
    const app = (open: boolean) => (
      <ToastProvider>
        <Grab />
        <Modal open={open} />
      </ToastProvider>
    );
    const { rerender } = render(app(false));
    const host = () =>
      screen.getByRole('status', { hidden: true }).parentElement;
    toast({
      text: 'Deleted',
      ms: 5000,
      action: { label: 'Undo', onClick: undo },
    });
    act(() => vi.advanceTimersByTime(2000));
    rerender(app(true));
    expect(host()).toBe(screen.getByTestId('sheet'));
    expect(host()!.textContent).toContain('Deleted');
    act(() => vi.advanceTimersByTime(2000));
    rerender(app(false));
    expect(host()).toBe(document.body);
    act(() => vi.advanceTimersByTime(999));
    expect(screen.getByText('Deleted')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Deleted')).toBeNull();
  });

  it('clears pending timers on unmount', () => {
    const { unmount } = render(
      <ToastProvider>
        <Grab />
        <Modal />
      </ToastProvider>,
    );
    toast({ text: 'Copied' });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
