import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { loadDict } from './i18n/translate';

/**
 * Renders a tree under I18nProvider (locale 'en') and waits for the dictionary
 * inside act, so the children's commit and effects (window listeners, store
 * subscriptions) are flushed before the test dispatches events. findBy* only
 * waits for the DOM, and the effects may still be pending on a slow runner.
 */
export async function renderLoaded(ui: ReactElement) {
  const result = render(ui);
  await act(() => loadDict('en'));
  return result;
}

/** Runs `tap` as if no dialog had closed just before it: «Done» skips the second tap of a double one. */
export function unhurried(tap: () => void) {
  const now = performance.now() + 1000;
  const clock = vi.spyOn(performance, 'now').mockReturnValue(now);
  tap();
  clock.mockRestore();
}
