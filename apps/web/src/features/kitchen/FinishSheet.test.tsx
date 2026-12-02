import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FinishSheet } from './FinishSheet';
import { PILAF, PILAF_READY, SHAKE } from './fixtures';

afterEach(cleanup);

const DISH = PILAF_READY;

const sheet = async (
  props: Partial<Parameters<typeof FinishSheet>[0]> = {},
) => {
  const spies = {
    onExit: vi.fn(),
    onSave: vi.fn(async () => {}),
    onLog: vi.fn(),
    onKeep: vi.fn(async () => DISH),
    onDiscard: vi.fn(async () => {}),
  };
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <FinishSheet
          open
          recipe={PILAF}
          online
          onClose={() => {}}
          {...spies}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  const keep = await screen.findByRole('switch', { name: 'Keep leftovers' });
  return { ...spies, keep };
};

describe('FinishSheet «Keep leftovers»', () => {
  it('on by default: says what is kept; «Log a serving» keeps, then logs from the dish', async () => {
    const { keep, onKeep, onLog } = await sheet();
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain(
      '≈\u00a06 servings · 2,100\u00a0g\u00a0— on Today and in Kitchen; servings are subtracted',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith(DISH.id));
    expect(onKeep).toHaveBeenCalledWith(2100);
  });

  it('«Save and close»: an edited weight is saved first, the toast undoes the dish', async () => {
    const order: string[] = [];
    const onKeep = vi.fn<(g: number) => Promise<typeof DISH>>(
      async () => (order.push('keep'), DISH),
    );
    const { onDiscard, onExit } = await sheet({
      onSave: vi.fn(async () => void order.push('save')),
      onKeep,
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Cooked weight' }), {
      target: { value: '1800' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
    expect(order).toEqual(['save', 'keep']);
    expect(onKeep).toHaveBeenCalledWith(1800);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(onDiscard).toHaveBeenCalledWith(DISH.id);
  });

  it('off: no dish, the buttons are as before', async () => {
    const { keep, onKeep, onLog, onExit } = await sheet();
    fireEvent.click(keep);
    expect(document.body.textContent).toContain(
      'Cooked weight only\u00a0— no leftovers kept',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(onLog).toHaveBeenCalledWith();
    fireEvent.click(screen.getByRole('button', { name: 'Just close' }));
    expect(onExit).toHaveBeenCalledOnce();
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('a failed keep does not log', async () => {
    const { onLog } = await sheet({
      onKeep: vi.fn(async () => {
        throw new Error('500');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(
      await screen.findByText('Couldn’t keep the leftovers. Try again.'),
    ).toBeTruthy();
    expect(onLog).not.toHaveBeenCalled();
  });

  it('offline: the switch is off and disabled with the reason, a serving still logs', async () => {
    const { keep, onKeep, onLog } = await sheet({ online: false });
    expect(keep.getAttribute('aria-checked')).toBe('false');
    expect(keep.hasAttribute('disabled')).toBe(true);
    const reason = screen.getByText(
      'Needs a connection. Once online, tap «Cooked» in the recipe.',
    );
    expect(keep.getAttribute('aria-describedby')).toBe(reason.id);
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(onLog).toHaveBeenCalledWith();
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('on with the weight cleared: the line says what happens, without a number', async () => {
    await sheet();
    fireEvent.change(screen.getByRole('textbox', { name: 'Cooked weight' }), {
      target: { value: '' },
    });
    expect(document.body.textContent).toContain(
      'On Today and in Kitchen; servings are subtracted',
    );
    expect(document.body.textContent).not.toContain('Cooked weight only');
  });

  it('a failed «Undo» on the toast is shown', async () => {
    await sheet({ onDiscard: vi.fn(async () => Promise.reject(new Error())) });
    fireEvent.click(screen.getByRole('button', { name: 'Save and close' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Couldn’t undo. Try again.')).toBeTruthy();
  });

  it('«Cooked» on the card: its title, and what is left from the last time', async () => {
    await sheet({ cooked: true, ready: [{ dish: DISH, leftG: 420 }] });
    expect(screen.getByRole('heading', { name: 'Cooked' })).toBeTruthy();
    // A notice with an icon, not a grey footnote.
    expect(document.querySelector('.banner')!.textContent).toContain(
      '≈\u00a01 serving · 420\u00a0g left from the last time (',
    );
  });

  it('a drink recipe: volume, kcal per 100 ml and leftovers in ml', async () => {
    await sheet({
      cooked: true,
      recipe: { ...SHAKE, isDrink: true },
      ready: [{ dish: DISH, leftG: 420 }],
    });
    expect(screen.getByLabelText('Final volume')).toBeTruthy();
    const text = document.body.textContent ?? '';
    expect(text).toContain('kcal per 100\u00a0ml');
    expect(text).toContain('≈\u00a02 servings · 700\u00a0ml\u00a0— on Today');
    expect(text).toContain(
      '≈\u00a01 serving · 420\u00a0ml left from the last time (',
    );
    expect(text).not.toMatch(/\d\u00a0g\b/);
  });

  it('no handler: no switch (cooking mode as before)', async () => {
    await renderLoaded(
      <I18nProvider>
        <FinishSheet
          open
          recipe={PILAF}
          online
          onClose={() => {}}
          onExit={() => {}}
          onSave={async () => {}}
        />
      </I18nProvider>,
    );
    await screen.findByRole('textbox', { name: 'Cooked weight' });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
