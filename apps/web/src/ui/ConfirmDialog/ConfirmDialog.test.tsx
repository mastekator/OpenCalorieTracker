import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { ConfirmDialog } from './ConfirmDialog';

afterEach(cleanup);

function Harness({ onConfirm = vi.fn() }: { onConfirm?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Delete</button>
      <ConfirmDialog
        open={open}
        title="Delete passkey?"
        body="You won't be able to sign in with it anymore."
        confirmLabel="Delete"
        onConfirm={() => {
          onConfirm();
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

const open = async () => {
  const opener = await screen.findByRole('button', { name: 'Delete' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

describe('ConfirmDialog', () => {
  it('is an alertdialog with focus on the title and Tab trapped', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    await open();
    const dialog = screen.getByRole('alertdialog', { name: 'Delete passkey?' });
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    const title = screen.getByRole('heading', { name: 'Delete passkey?' });
    expect(document.activeElement).toBe(title);
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.keyDown(title, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    confirm.focus();
    fireEvent.keyDown(confirm, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
  });

  it('stack puts confirm first, Cancel plain below, focus on the title', async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        stack
        tone="primary"
        title="Fill in?"
        confirmLabel="Fill in and save"
        cancelLabel="I'll fix it myself"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
      { wrapper: I18nProvider },
    );
    const buttons = await screen.findAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Fill in and save',
      "I'll fix it myself",
    ]);
    const title = screen.getByRole('heading', { name: 'Fill in?' });
    // The passive focus effect may run after findBy* sees the async-loaded dialog.
    await waitFor(() => expect(document.activeElement).toBe(title));
    fireEvent.keyDown(title, { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Enter' });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Esc cancels and focus returns to the opener', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />, { wrapper: I18nProvider });
    const opener = await open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('confirm calls onConfirm; the scrim does nothing', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />, { wrapper: I18nProvider });
    await open();
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(dialog);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('Esc in a dialog nested in another closes only the inner one', async () => {
    const outer = vi.fn();
    render(
      <dialog open onKeyDown={outer}>
        <Harness />
      </dialog>,
      { wrapper: I18nProvider },
    );
    await open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(outer).not.toHaveBeenCalled();
  });

  it('three buttons: focus on Cancel, each calls its handler', async () => {
    const onConfirm = vi.fn();
    const onSecondary = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        tone="primary"
        title="Save changes?"
        confirmLabel="Save and leave"
        secondaryLabel="Don't save"
        cancelLabel="Stay"
        onConfirm={onConfirm}
        onSecondary={onSecondary}
        onCancel={onCancel}
      />,
      { wrapper: I18nProvider },
    );
    const stay = await screen.findByRole('button', { name: 'Stay' });
    expect(document.activeElement).toBe(stay);
    fireEvent.click(screen.getByRole('button', { name: "Don't save" }));
    expect(onSecondary).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Save and leave' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(stay);
    fireEvent.keyDown(stay, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onSecondary).toHaveBeenCalledOnce();
  });

  it.each([
    ['confirm', 'Save'],
    ['secondary', 'Discard'],
  ] as const)(
    'a request after %s: it keeps the focus, the rest and Esc do nothing',
    async (pending, pressed) => {
      const act = vi.fn();
      const props = {
        open: true,
        title: 'Leave?',
        confirmLabel: 'Save',
        secondaryLabel: 'Discard',
        onConfirm: act,
        onSecondary: act,
        onCancel: act,
      };
      const { rerender } = render(<ConfirmDialog {...props} />, {
        wrapper: I18nProvider,
      });
      // Safari: the focus is still on Cancel, not on the tapped button.
      const cancel = await screen.findByRole('button', { name: 'Cancel' });
      await waitFor(() => expect(document.activeElement).toBe(cancel));
      rerender(<ConfirmDialog {...props} pending={pending} />);
      const busy = screen.getByRole('button', { name: pressed });
      expect(document.activeElement).toBe(busy);
      expect(busy.getAttribute('aria-busy')).toBe('true');
      for (const b of screen.getAllByRole('button')) {
        expect((b as HTMLButtonElement).disabled).toBe(b !== busy);
        fireEvent.click(b);
      }
      fireEvent.keyDown(busy, { key: 'Escape' });
      fireEvent(
        screen.getByRole('alertdialog'),
        new Event('cancel', { cancelable: true }),
      );
      expect(act).not.toHaveBeenCalled();
      rerender(<ConfirmDialog {...props} />);
      fireEvent.keyDown(busy, { key: 'Escape' });
      expect(act).toHaveBeenCalledOnce();
    },
  );

  it('a tonal third action: focus on confirm, the quote is shown', async () => {
    render(
      <ConfirmDialog
        open
        tone="primary"
        title="Refine first?"
        quote="there is chicken"
        confirmLabel="Refine"
        secondaryLabel="Save without it"
        secondaryVariant="tonal"
        onConfirm={vi.fn()}
        onSecondary={vi.fn()}
        onCancel={vi.fn()}
      />,
      { wrapper: I18nProvider },
    );
    const refine = await screen.findByRole('button', { name: 'Refine' });
    await waitFor(() => expect(document.activeElement).toBe(refine));
    expect(screen.getByText('there is chicken')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Save without it' }).className,
    ).toContain('button--tonal');
  });
});
