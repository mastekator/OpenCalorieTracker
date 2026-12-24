import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ClientErrorCode } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DayEstimate, type EstimateState } from './DayEstimate';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it.each<[string, ClientErrorCode, string, string]>([
  [
    'en',
    'too_many_attempts',
    'Already estimating another day. Try again in a few seconds.',
    'Try again',
  ],
  [
    'ru',
    'too_many_attempts',
    'Уже оцениваем другой день. Повторите через несколько секунд.',
    'Повторить',
  ],
  ['en', 'ai_unavailable', 'AI didn’t respond', 'Try again'],
  [
    'en',
    'ai_quota_exceeded',
    'The AI provider’s limit is reached. Try later',
    'Try again',
  ],
  ['en', 'network', 'Can’t reach the server', 'Try again'],
])(
  '%s, %s: says why and can be retried',
  async (locale, error, text, retry) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    const onRun = vi.fn();
    render(
      <I18nProvider>
        <DayEstimate error={error} online onRun={onRun} />
      </I18nProvider>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain(text);
    fireEvent.click(screen.getByRole('button', { name: retry }));
    expect(onRun).toHaveBeenCalledOnce();
  },
);

const DONE = { estimated: 6, total: 6, missed: [], edited: [] };
const NONE = { estimated: 0, total: 6, missed: ['Plov'], edited: [] };
const card = (state: EstimateState | { idle: number }) => (
  <I18nProvider>
    <DayEstimate {...state} online onRun={() => {}} />
    <input />
  </I18nProvider>
);
const focused = () => document.activeElement;

it.each([
  ['a result', DONE],
  ['nothing estimated', NONE],
])('%s: focus moves from the button to the result', async (_, done) => {
  const view = render(card({ idle: 6 }));
  const button = await screen.findByRole('button');
  button.focus();
  view.rerender(card({ busy: 6 }));
  expect(focused()).toBe(button);
  view.rerender(card({ done }));
  expect(focused()).toBe(screen.getByRole('status').parentElement);
  expect(focused()!.getAttribute('tabindex')).toBe('-1');
});

it('an error: focus moves to «Try again», then to the busy button', async () => {
  const view = render(card({ busy: 6 }));
  (await screen.findByRole('button')).focus();
  view.rerender(card({ error: 'network' }));
  expect(focused()).toBe(screen.getByRole('button', { name: 'Try again' }));
  view.rerender(card({ busy: 6 }));
  expect(focused()).toBe(screen.getByRole('button', { name: /^Estimating/ }));
});

it('the window lost focus while AI answered: focus still moves to the result', async () => {
  const view = render(card({ busy: 6 }));
  const button = await screen.findByRole('button');
  button.focus();
  // Another tab or app: blur events fire, the active element stays.
  fireEvent.blur(button);
  fireEvent.blur(window);
  view.rerender(card({ done: DONE }));
  expect(focused()).toBe(screen.getByRole('status').parentElement);
});

it('focus elsewhere or nowhere is left alone', async () => {
  const view = render(card({ busy: 6 }));
  await screen.findByRole('button');
  view.rerender(card({ error: 'network' }));
  expect(focused()).toBe(document.body);

  const input = screen.getByRole('textbox');
  input.focus();
  view.rerender(card({ busy: 6 }));
  expect(focused()).toBe(input);
  view.rerender(card({ done: DONE }));
  expect(focused()).toBe(input);
});

it('a re-render of the same result does not take focus back', async () => {
  const view = render(card({ busy: 6 }));
  (await screen.findByRole('button')).focus();
  view.rerender(card({ done: DONE }));
  const input = screen.getByRole('textbox');
  input.focus();
  view.rerender(card({ done: { ...DONE } }));
  expect(focused()).toBe(input);
});
