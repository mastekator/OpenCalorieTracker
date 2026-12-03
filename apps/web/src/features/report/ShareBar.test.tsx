import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { WEEK } from './fixtures';
import { ShareBar } from './ShareBar';

const TEXT = {
  happened: ['One', 'Two', 'Three'],
  weight: 'Down 0.8 kg',
  toTry: ['Plan Saturdays', 'More vegetables'],
};
const render = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));

const show = () =>
  renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <ShareBar
          data={WEEK}
          review={TEXT}
          title="2–8 Nov 2026"
          mode="week"
          render={render}
        />
      </ToastProvider>
    </I18nProvider>,
  );

const stub = (props: Partial<Navigator>) => {
  for (const [k, v] of Object.entries(props))
    Object.defineProperty(navigator, k, { value: v, configurable: true });
  return () => {
    for (const k of Object.keys(props))
      delete (navigator as unknown as Record<string, unknown>)[k];
  };
};

let restore = () => {};
afterEach(() => {
  cleanup();
  restore();
  vi.restoreAllMocks();
});

describe('ShareBar (OCT-153 §4)', () => {
  it('Web Share: the menu with the picture and the text, cancel stays quiet', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });
    restore = stub({ share, canShare: () => true });
    await show();
    await act(async () => {}); // the picture
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await act(async () => {});
    const arg = share.mock.calls[0]![0];
    expect(arg.files![0]!.name).toBe('report-2026-11-02-2026-11-08.png');
    expect(arg.text).toContain('What happened\n• One');
    expect(arg.text).not.toContain('Down 0.8 kg');
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('no Web Share and no clipboard (plain http): download and copy via a selection', async () => {
    restore = stub({ clipboard: undefined } as Partial<Navigator>);
    const exec = vi.fn(() => true);
    document.execCommand = exec;
    await show();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    await act(async () => {});
    expect(
      screen
        .getByRole('button', { name: 'Download image' })
        .hasAttribute('disabled'),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('copying refused: the text opens selected in a sheet', async () => {
    restore = stub({ clipboard: undefined } as Partial<Navigator>);
    document.execCommand = vi.fn(() => false);
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    expect(await screen.findByText(/Period report: 2–8 Nov 2026/)).toBeTruthy();
  });
});
