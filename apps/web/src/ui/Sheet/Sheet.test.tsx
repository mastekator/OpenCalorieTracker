import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { Sheet } from './Sheet';

afterEach(cleanup);

function Harness({ onClose = vi.fn() }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <Sheet
        open={open}
        title="Forgot your password?"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        footer={<button>Done</button>}
      >
        <input aria-label="Name" />
        <button tabIndex={-1}>Roving</button>
      </Sheet>
    </>
  );
}

const open = async () => {
  const opener = await screen.findByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

describe('Sheet', () => {
  it('puts «Back» before the title and × after it', async () => {
    const onBack = vi.fn();
    render(
      <Sheet
        open
        title="Zinc"
        onClose={() => {}}
        back={{ label: 'Back', onClick: onBack }}
      >
        <p>Body</p>
      </Sheet>,
      { wrapper: I18nProvider },
    );
    const header = (await screen.findByText('Zinc')).parentElement!;
    expect(
      [...header.children].map(
        (el) => el.getAttribute('aria-label') ?? el.textContent,
      ),
    ).toEqual(['Back', 'Zinc', 'Close']);
    fireEvent.click(screen.getByLabelText('Back'));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('focuses the title and traps Tab at both ends', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    await open();
    const title = screen.getByRole('heading', {
      name: 'Forgot your password?',
    });
    const close = screen.getByRole('button', { name: 'Close' });
    const done = screen.getByRole('button', { name: 'Done' });
    expect(document.activeElement).toBe(title);

    fireEvent.keyDown(title, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(done);
    fireEvent.keyDown(done, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });

  it('skips tabindex=-1 items on Tab', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    await open();
    const name = screen.getByRole('textbox', { name: 'Name' });
    name.focus();
    fireEvent.keyDown(name, { key: 'Tab' });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Done' }),
    );
  });

  describe('content that scrolls without a control (OCT-1326)', () => {
    let height = 0;
    beforeEach(() => {
      height = 500;
      vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(
        () => height,
      );
    });
    afterEach(() => vi.restoreAllMocks());

    const sheet = (children: ReactNode, open = true) => (
      <Sheet
        open={open}
        title="Terms"
        onClose={() => {}}
        footer={<button>Done</button>}
      >
        {children}
      </Sheet>
    );
    const tab = (shiftKey = false) => {
      fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
      return document.activeElement;
    };

    it('is a named Tab stop between the header and the footer', async () => {
      render(sheet(<p>Long</p>), { wrapper: I18nProvider });
      const region = await screen.findByRole('region', { name: 'Terms' });
      const close = screen.getByRole('button', { name: 'Close' });
      const done = screen.getByRole('button', { name: 'Done' });
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Terms' }),
      );
      expect([tab(), tab(), tab(), tab()]).toEqual([
        close,
        region,
        done,
        close,
      ]);
      expect([tab(true), tab(true)]).toEqual([done, region]);
    });

    it('adds no stop when it fits or has a control', async () => {
      const { rerender } = render(sheet(<input />), { wrapper: I18nProvider });
      await screen.findByText('Terms');
      expect(screen.queryByRole('region')).toBeNull();
      height = 0;
      rerender(sheet(<p>Short</p>));
      await act(async () => {});
      expect(screen.queryByRole('region')).toBeNull();
    });

    // The browser refuses to focus these, jsdom does not always (OCT-1502).
    it('a hidden file field and a disabled radio are no controls: the content is a stop', async () => {
      render(
        sheet(
          <>
            <button role="radio" aria-checked tabIndex={0} disabled>
              Per 100 g
            </button>
            <input type="file" hidden />
          </>,
        ),
        { wrapper: I18nProvider },
      );
      const region = await screen.findByRole('region', { name: 'Terms' });
      const close = screen.getByRole('button', { name: 'Close' });
      const done = screen.getByRole('button', { name: 'Done' });
      expect([tab(), tab(), tab(), tab()]).toEqual([
        close,
        region,
        done,
        close,
      ]);
    });

    it('Tab skips a hidden file field next to working ones', async () => {
      render(
        sheet(
          <>
            <button>Photo</button>
            <input type="file" hidden />
            <input aria-label="Name" />
          </>,
        ),
        { wrapper: I18nProvider },
      );
      const photo = await screen.findByRole('button', { name: 'Photo' });
      const name = screen.getByRole('textbox', { name: 'Name' });
      const done = screen.getByRole('button', { name: 'Done' });
      expect(screen.queryByRole('region')).toBeNull();
      photo.focus();
      expect([tab(), tab(), tab(true), tab(true)]).toEqual([
        name,
        done,
        name,
        photo,
      ]);
    });

    it('follows the content and keeps the focus in the sheet', async () => {
      const { rerender } = render(sheet(<p>Loading</p>), {
        wrapper: I18nProvider,
      });
      (await screen.findByRole('region')).focus();
      rerender(sheet(<button>Agree</button>));
      await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Terms' }),
      );
      rerender(sheet(<button disabled>Agree</button>));
      expect(await screen.findByRole('region')).toBeTruthy();
    });

    it('returns to the same button after another sheet took its place', async () => {
      function Two() {
        const [step, setStep] = useState(1);
        return (
          <>
            <Sheet
              open={step === 1}
              title="First"
              onClose={() => {}}
              footer={
                <>
                  <button>Skip</button>
                  <button onClick={() => setStep(2)}>More</button>
                </>
              }
            >
              <p>Long</p>
            </Sheet>
            <Sheet open={step === 2} title="Second" onClose={() => setStep(1)}>
              <p>Long</p>
            </Sheet>
          </>
        );
      }
      render(<Two />, { wrapper: I18nProvider });
      const more = await screen.findByRole('button', { name: 'More' });
      more.focus();
      // The stop is gone when the first sheet comes back.
      fireEvent.click(more);
      height = 0;
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'More' }),
      );
    });
  });

  it('is labelled by its title', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    await open();
    expect(
      screen.getByRole('dialog', { name: 'Forgot your password?' }),
    ).toBeTruthy();
  });

  it.each([
    [
      'Esc',
      () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
    ],
    [
      'close button',
      () => fireEvent.click(screen.getByRole('button', { name: 'Close' })),
    ],
    ['scrim', () => fireEvent.click(screen.getByRole('dialog'))],
  ])('%s asks onClose and focus returns to the opener', async (_, act) => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />, { wrapper: I18nProvider });
    const opener = await open();
    act();
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('returns focus to a pressed opener that never got focus (Safari)', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    const opener = await screen.findByRole('button', { name: 'Open' });
    (document.activeElement as HTMLElement).blur();
    fireEvent.pointerDown(opener);
    fireEvent.click(opener);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(opener);
  });

  it('marks the opener after a tap close until it blurs (no ring)', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    const opener = await open();
    const close = screen.getByRole('button', { name: 'Close' });
    fireEvent.pointerDown(close);
    fireEvent.click(close);
    expect(document.activeElement).toBe(opener);
    expect(opener.hasAttribute('data-pointer-focus')).toBe(true);
    opener.blur();
    expect(opener.hasAttribute('data-pointer-focus')).toBe(false);
  });

  it('keeps the ring after a keyboard close', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    const opener = await open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(opener);
    expect(opener.hasAttribute('data-pointer-focus')).toBe(false);
  });

  it('a click inside the content does not close', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />, { wrapper: I18nProvider });
    await open();
    fireEvent.click(screen.getByRole('textbox'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a swipe down past the threshold only', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />, { wrapper: I18nProvider });
    await open();
    const grab = document.querySelector('.sheet__grab')!;
    // jsdom has no pointer capture
    Element.prototype.setPointerCapture ??= () => {};
    fireEvent.pointerDown(grab, { clientY: 100 });
    fireEvent.pointerUp(grab, { clientY: 160 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(grab, { clientY: 100 });
    fireEvent.pointerUp(grab, { clientY: 200 });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
