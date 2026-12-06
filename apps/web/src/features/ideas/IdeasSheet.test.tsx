import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { FORM, LEFT, own } from './fixtures';
import { IdeasSheet } from './IdeasSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const show = (props: Partial<ComponentProps<typeof IdeasSheet>> = {}) => {
  const onLog = vi.fn();
  render(
    <I18nProvider>
      <IdeasSheet
        open
        onClose={() => {}}
        remaining={LEFT}
        own={own()}
        form={FORM}
        onForm={() => {}}
        onLog={onLog}
        {...props}
      />
    </I18nProvider>,
  );
  return onLog;
};

describe('IdeasSheet (OCT-783 D–F)', () => {
  it('what is left on top, own dishes with «Left after» and an overshoot as «+N»; «Log» passes the dish', async () => {
    const onLog = show();
    expect((await screen.findByText(/^Left 540/)).textContent).toBe(
      'Left 540\u00a0kcal · P\u00a045 · F\u00a012 · C\u00a060\u00a0g',
    );
    expect(screen.getByText('Your recipe')).toBeTruthy();
    expect(screen.getByText('+15').className).toBe('ideas__over');
    expect(screen.queryByText(/up to 900/)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Log: Cheese omelette' }),
    );
    expect(onLog.mock.calls[0]![0].name).toBe('Cheese omelette');
  });

  it('kcal-only norm: no macros; over 900 left: the one-meal line', async () => {
    show({ remaining: { kcal: 1450 }, own: own({ kcal: 1450 }) });
    expect((await screen.findByText(/^Left 1,450/)).textContent).toBe(
      'Left 1,450\u00a0kcal',
    );
    expect(screen.getByText(/up to 900/)).toBeTruthy();
    expect(screen.queryByText(/P\u00a030/)).toBeNull();
  });

  it('no own dishes: no block; the wish is capped at 200 and folds the block while typing', async () => {
    show({ own: [] });
    const wish = (await screen.findByRole('textbox', {
      name: 'Wish',
    })) as HTMLInputElement;
    expect(wish.maxLength).toBe(200);
    expect(screen.queryByText('From your dishes')).toBeNull();
    cleanup();
    show();
    fireEvent.focus(await screen.findByRole('textbox', { name: 'Wish' }));
    expect(screen.queryByText('From your dishes')).toBeNull();
  });
});
