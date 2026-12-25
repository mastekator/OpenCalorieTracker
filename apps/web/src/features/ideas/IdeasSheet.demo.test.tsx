import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { DataContext } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { FORM, LEFT, own } from './fixtures';
import { IdeasSheet } from './IdeasSheet';
import { useAiIdeas } from './useAiIdeas';

vi.mock('../../demo/flag', () => ({ DEMO: true }));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('«What to eat?» in the demo (OCT-882)', () => {
  it('sends no AI request: «Not in the demo» would pop over the sheet; nothing is remembered', async () => {
    const db = await openUserDb(1);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { result, rerender } = renderHook(
      (form) => useAiIdeas(true, form, LEFT, []),
      {
        initialProps: FORM,
        wrapper: ({ children }) => (
          <DataContext value={db}>{children}</DataContext>
        ),
      },
    );
    expect(result.current.ai).toEqual({ state: 'demo' });
    rerender({ ...FORM, wish: 'fish' });
    expect(result.current.stale).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(await db.get('kv', 'recentIdeas')).toBeUndefined();
    db.close();
  });

  it('the AI block is a quiet row with «Get your own»; own dishes stay', async () => {
    render(
      <I18nProvider>
        <IdeasSheet
          open
          onClose={() => {}}
          remaining={LEFT}
          own={own()}
          form={FORM}
          onForm={() => {}}
          onLog={() => {}}
          onLogIdea={() => {}}
          onRecipe={() => {}}
          ai={{ state: 'demo' }}
          ideas={[]}
          stale={false}
          onRetry={() => {}}
          onAddFood={() => {}}
          onMore={() => {}}
          onUpdate={() => {}}
        />
      </I18nProvider>,
    );
    expect(await screen.findByText('AI ideas — in your own copy')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Get your own' }).getAttribute('href'),
    ).toMatch(/\.\.\/#install$/);
    expect(screen.getByText('Your recipe')).toBeTruthy();
  });
});
