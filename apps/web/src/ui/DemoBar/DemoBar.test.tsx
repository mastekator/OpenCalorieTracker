import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DemoBar } from './DemoBar';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const bar = (props: Partial<Parameters<typeof DemoBar>[0]> = {}) =>
  render(
    <I18nProvider>
      <DemoBar
        framed={false}
        noStore={false}
        siteUrl="/site/"
        onReset={() => {}}
        {...props}
      />
    </I18nProvider>,
  );

it('full screen: back to the site and «Get your own» to its #install', async () => {
  bar();
  const back = await screen.findByRole('link', { name: 'Back to site' });
  expect(back.getAttribute('href')).toBe('/site/');
  expect(
    screen.getByRole('link', { name: 'Get your own' }).getAttribute('href'),
  ).toBe('/site/#install');
  expect(screen.queryByRole('status')).toBeNull();
});

it('in the frame: no back link, «Get your own» asks the site via postMessage', async () => {
  const post = vi.spyOn(window.parent, 'postMessage');
  bar({ framed: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Get your own' }));
  expect(screen.queryByRole('link')).toBeNull();
  expect(post).toHaveBeenCalledWith(
    { type: 'oct-demo:install' },
    location.origin,
  );
});

it('Reset asks first, then resets', async () => {
  const onReset = vi.fn();
  bar({ onReset });
  fireEvent.click(await screen.findByRole('button', { name: 'Reset' }));
  expect(onReset).not.toHaveBeenCalled();
  await screen.findByText('Reset the demo?');
  const buttons = screen.getAllByRole('button', { name: 'Reset' });
  fireEvent.click(buttons[buttons.length - 1]!);
  expect(onReset).toHaveBeenCalledOnce();
});

it('no IndexedDB: the strip says the data goes with the tab, no «stays in this browser»', async () => {
  bar({ noStore: true });
  expect((await screen.findByRole('status')).textContent).toMatch(
    /doesn’t keep demo data/,
  );
  expect(document.querySelector('.demo-bar__sub')).toBeNull();
  expect(screen.getByRole('button', { name: 'Reset' })).toBeTruthy();
});

it('the long line for wide screens, the short one for phones (CSS picks)', async () => {
  bar();
  await screen.findByText('Data stays in this browser');
  expect(
    screen
      .getByText('Data stays in this browser')
      .classList.contains('demo-bar__sub--long'),
  ).toBe(true);
  expect(
    screen
      .getByText('Stays in this browser')
      .classList.contains('demo-bar__sub--short'),
  ).toBe(true);
});
