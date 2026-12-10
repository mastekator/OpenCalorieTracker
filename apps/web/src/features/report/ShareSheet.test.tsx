import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReportDataV2 } from '@oct/shared';
import { saveFile } from '../../api/export';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { BY_WEIGHT } from './fixtures';
import { ShareButton } from './ShareSheet';

vi.mock('../../api/export', () => ({ saveFile: vi.fn() }));

const render = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
const button = (name: string) => screen.findByRole('button', { name });
const radio = (name: RegExp) => screen.getByRole('radio', { name });

const open = async (data: ReportDataV2 = BY_WEIGHT.slower) => {
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <ShareButton
          data={data}
          review={null}
          title="October 2026"
          mode="month"
          units="metric"
          render={render}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  fireEvent.click(await button('Share'));
  await act(async () => {}); // the picture
};

const stub = (props: object) => {
  for (const [k, v] of Object.entries(props))
    Object.defineProperty(navigator, k, { value: v, configurable: true });
  return () => {
    for (const k of Object.keys(props))
      delete (navigator as unknown as Record<string, unknown>)[k];
  };
};

let restore = () => {};
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  restore();
  restore = () => {};
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('ShareSheet (OCT-925 §4)', () => {
  it('sends the picture through the system menu; cancelling keeps the sheet', async () => {
    const share = vi
      .fn<(data: ShareData) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
      .mockResolvedValue();
    restore = stub({ share, canShare: () => true });
    await open();
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(share.mock.calls[0]![0].files![0]!.name).toBe(
      'report-2026-10-01_2026-10-31.png',
    );
    expect(saveFile).not.toHaveBeenCalled();
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('downloads where files cannot be shared, offline and without the AI', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    restore = stub({ share: vi.fn(), canShare: () => false });
    await open();
    fireEvent.click(await button('Download'));
    expect(saveFile).toHaveBeenCalledOnce();
  });

  it('a refused share downloads instead', async () => {
    restore = stub({
      share: vi.fn(async () => {
        throw new DOMException('no', 'NotAllowedError');
      }),
      canShare: () => true,
    });
    await open();
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(saveFile).toHaveBeenCalledOnce();
  });

  it('copies the text and remembers the way', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    restore = stub({ clipboard: { writeText } });
    await open();
    fireEvent.click(radio(/As text/));
    fireEvent.click(await button('Copy text'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(writeText.mock.calls[0]![0]).toContain('Male, 34');
    cleanup();
    await open();
    expect((radio(/As text/) as HTMLInputElement).checked).toBe(true);
  });

  it('no clipboard: the text opens selected in a sheet', async () => {
    restore = stub({ clipboard: undefined });
    document.execCommand = vi.fn(() => false);
    await open();
    fireEvent.click(radio(/As text/));
    fireEvent.click(await button('Copy text'));
    expect(await screen.findByText(/Period report: October 2026/)).toBeTruthy();
  });

  it('the switch takes the weight out and is remembered', async () => {
    await open();
    const personal = screen.getByRole('switch');
    expect(personal.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(personal);
    await act(async () => {});
    const blocks = (render.mock.lastCall as unknown[])[0];
    expect(JSON.stringify(blocks)).not.toMatch(/Male|"why"/);
    cleanup();
    await open();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('no switch when the report has neither the weight nor the profile', async () => {
    await open(BY_WEIGHT.off);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('a failed picture says so, the text still goes', async () => {
    render.mockRejectedValueOnce(new Error('canvas'));
    await open();
    expect(screen.getByRole('alert').textContent).toMatch(/image/);
    fireEvent.click(radio(/As text/));
    expect((await button('Copy text')).hasAttribute('disabled')).toBe(false);
  });
});
