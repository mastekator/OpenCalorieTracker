import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { ConfirmDialog } from './ConfirmDialog/ConfirmDialog';
import { Sheet } from './Sheet/Sheet';
import { requestDialogClose, useModalDialog } from './useModalDialog';

function Modal({ open }: { open: boolean }) {
  const { ref } = useModalDialog(open, () => {});
  return <dialog ref={ref} />;
}

function Two({ outer, inner }: { outer: boolean; inner: boolean }) {
  return (
    <>
      <Modal open={outer} />
      <Modal open={inner} />
    </>
  );
}

const body = document.body.style;

describe('useModalDialog scroll lock', () => {
  let scrollTo: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    window.scrollY = 240;
    scrollTo = vi.spyOn(window, 'scrollTo');
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('fixes body at the scroll offset and restores it on close', () => {
    document.body.style.color = 'red';
    const { rerender } = render(<Modal open />);
    expect(body.position).toBe('fixed');
    expect(body.top).toBe('-240px');

    rerender(<Modal open={false} />);
    expect(body.position).toBe('');
    expect(body.top).toBe('');
    expect(body.color).toBe('red');
    expect(scrollTo).toHaveBeenCalledWith({ top: 240, behavior: 'instant' });
    document.body.removeAttribute('style');
  });

  it('keeps the lock until the last of nested modals closes', () => {
    const { rerender } = render(<Two outer inner />);
    rerender(<Two outer inner={false} />);
    expect(body.position).toBe('fixed');
    expect(scrollTo).not.toHaveBeenCalled();
    rerender(<Two outer={false} inner={false} />);
    expect(body.position).toBe('');
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it('survives open → close → open under StrictMode and unmount while open', () => {
    const tree = (open: boolean) => (
      <StrictMode>
        <Modal open={open} />
      </StrictMode>
    );
    const { rerender, unmount } = render(tree(true));
    rerender(tree(false));
    expect(body.position).toBe('');
    rerender(tree(true));
    expect(body.position).toBe('fixed');
    unmount();
    expect(body.position).toBe('');
    expect(document.body.hasAttribute('style')).toBe(false);
  });
});

// Like Sheet: the content is only mounted while open.
function Box({ open, items }: { open: boolean; items: string[] }) {
  const { ref } = useModalDialog(open, () => {});
  return (
    <dialog ref={ref}>
      {open && items.map((name) => <button key={name}>{name}</button>)}
    </dialog>
  );
}

function Chain({ a, b, c = false }: { a: boolean; b: boolean; c?: boolean }) {
  return (
    <>
      <button>Opener</button>
      <Box open={a} items={['x', 'y']} />
      <Box open={b} items={['inner']} />
      <Box open={c} items={['confirm']} />
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });

describe('useModalDialog focus between sheets (OCT-503)', () => {
  afterEach(cleanup);

  const start = () => {
    const view = render(<Chain a={false} b={false} />);
    button('Opener').focus();
    view.rerender(<Chain a b={false} />);
    button('y').focus();
    return view;
  };

  it('a sheet replacing another returns focus to the first one’s opener', () => {
    const { rerender } = start();
    rerender(<Chain a={false} b />);
    expect(document.activeElement).toBe(button('inner'));
    rerender(<Chain a={false} b={false} />);
    expect(document.activeElement).toBe(button('Opener'));
  });

  it('a sheet reopening under a closed one focuses where it was', () => {
    const { rerender } = start();
    rerender(<Chain a={false} b />);
    rerender(<Chain a b={false} />);
    expect(document.activeElement).toBe(button('y'));
    rerender(<Chain a={false} b={false} />);
    expect(document.activeElement).toBe(button('Opener'));
  });

  it('a sheet opened later, by a new action, starts from the top', async () => {
    const { rerender } = start();
    rerender(<Chain a={false} b={false} />);
    await act(async () => {});
    rerender(<Chain a b={false} />);
    expect(document.activeElement).toBe(button('x'));
  });

  it('a dialog over a sheet returns focus inside the sheet', () => {
    const { rerender } = start();
    rerender(<Chain a b={false} c />);
    rerender(<Chain a b={false} />);
    expect(document.activeElement).toBe(button('y'));
  });

  it('a dialog opened by a tap that left focus on the sheet returns it to the button (WebKit)', () => {
    const { rerender } = start();
    const sheet = button('y').closest('dialog')!;
    fireEvent.pointerDown(button('x'));
    sheet.tabIndex = -1;
    sheet.focus();
    expect(document.activeElement).toBe(sheet);
    rerender(<Chain a b={false} c />);
    rerender(<Chain a b={false} />);
    expect(document.activeElement).toBe(button('x'));
  });
});

function Asked({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ref, onCancel } = useModalDialog(open, onClose);
  return <dialog ref={ref} onCancel={onCancel} />;
}

describe('requestDialogClose (OCT-1331)', () => {
  afterEach(cleanup);

  it('asks only the dialog opened last, whatever the DOM order', () => {
    const first = vi.fn();
    const second = vi.fn();
    const tree = (firstOpen: boolean, secondOpen: boolean) => (
      <>
        <Asked open={firstOpen} onClose={first} />
        <Asked open={secondOpen} onClose={second} />
      </>
    );
    const { rerender } = render(tree(false, true));
    rerender(tree(true, true));
    expect(requestDialogClose()).toBe(true);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();

    // The one underneath closes first: the top one is still asked.
    rerender(tree(true, false));
    requestDialogClose();
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).not.toHaveBeenCalled();
  });

  it('leaves the dialog open: the screen decides', () => {
    render(<Asked open onClose={() => {}} />);
    requestDialogClose();
    expect(document.querySelector('dialog')!.open).toBe(true);
  });

  it('has nothing to ask after a close and an unmount', () => {
    const { rerender, unmount } = render(<Asked open onClose={() => {}} />);
    rerender(<Asked open={false} onClose={() => {}} />);
    expect(requestDialogClose()).toBe(false);
    rerender(<Asked open onClose={() => {}} />);
    unmount();
    expect(requestDialogClose()).toBe(false);
  });
});

describe('a dialog closed by the browser (OCT-1331)', () => {
  afterEach(cleanup);

  // As Chrome does on a repeated Back: a cancel that can't be prevented, then close.
  function forceClose(dialog: HTMLDialogElement) {
    act(() => {
      dialog.dispatchEvent(new Event('cancel'));
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    });
  }

  it('opens again and asks once, with the latest onClose', () => {
    const stale = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(<Asked open onClose={stale} />);
    rerender(<Asked open onClose={onClose} />);
    const dialog = document.querySelector('dialog')!;
    forceClose(dialog);
    expect(dialog.open).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
    expect(stale).not.toHaveBeenCalled();
  });

  it('does not ask on a close by the app, nor on its late event after a reopen', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Asked open onClose={onClose} />);
    const dialog = document.querySelector('dialog')!;
    rerender(<Asked open={false} onClose={onClose} />);
    dialog.dispatchEvent(new Event('close'));
    expect(dialog.open).toBe(false);
    rerender(<Asked open onClose={onClose} />);
    dialog.dispatchEvent(new Event('close'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Back with a dialog inside another (OCT-1517)', () => {
  afterEach(cleanup);

  it('asks only the inner one; alone, the sheet still closes', async () => {
    const sheet = vi.fn();
    const inner = vi.fn();
    const tree = (asked: boolean) => (
      <I18nProvider>
        <Sheet open title="Drink" onClose={sheet}>
          <ConfirmDialog
            open={asked}
            title="Sure?"
            confirmLabel="Yes"
            cancelLabel="No"
            onConfirm={() => {}}
            onCancel={inner}
          />
        </Sheet>
      </I18nProvider>
    );
    const { rerender } = render(tree(false));
    await screen.findByRole('dialog', { name: 'Drink' });
    rerender(tree(true));
    act(() => void requestDialogClose());
    expect(inner).toHaveBeenCalledOnce();
    expect(sheet).not.toHaveBeenCalled();
    rerender(tree(false));
    act(() => void requestDialogClose());
    expect(inner).toHaveBeenCalledOnce();
    expect(sheet).toHaveBeenCalledOnce();
  });
});
