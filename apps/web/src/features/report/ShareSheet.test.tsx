import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReportDataV2 } from '@oct/shared';
import { saveFile } from '../../api/export';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { activeMonth, BY_WEIGHT } from './fixtures';
import type { renderPdf } from './export/pdfPages';
import type { renderStories } from './export/stories';
import { ShareButton, WAY_KEY } from './ShareSheet';

vi.mock('../../api/export', () => ({ saveFile: vi.fn() }));

const native = vi.hoisted(() => ({
  on: false,
  share: vi.fn(),
  shareText: vi.fn(),
}));
vi.mock('../../native/flag', () => ({
  get NATIVE() {
    return native.on;
  },
}));
vi.mock('../../native/share', () => ({
  nativeShare: native.share,
  nativeShareText: native.shareText,
}));

const render = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
const renderFrames = vi.fn<typeof renderStories>(
  async (_blocks, _format, onProgress) => {
    onProgress(1, 2);
    return [new Blob(['1']), new Blob(['2'])];
  },
);
const renderPages = vi.fn<typeof renderPdf>(
  async () => new Blob(['pdf'], { type: 'application/pdf' }),
);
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
          renderFrames={renderFrames}
          renderPages={renderPages}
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
  native.on = false;
  native.share.mockReset();
  native.shareText.mockReset();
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

  it('the app sends through nativeShare; a closed menu keeps the sheet, a failure says so (OCT-972)', async () => {
    native.on = true;
    native.share
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('disk full'));
    await open();
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(native.share.mock.calls[0]![0][0].name).toBe(
      'report-2026-10-01_2026-10-31.png',
    );
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    fireEvent.click(await button('Send'));
    expect(
      await screen.findByText('Couldn’t send the file. Try again.'),
    ).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(saveFile).not.toHaveBeenCalled();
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

  it('sends all the frames at once and remembers the series', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
    restore = stub({ share, canShare: () => true });
    localStorage.setItem(WAY_KEY, 'stories');
    await open();
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(share.mock.calls[0]![0].files!.map((x) => x.name)).toEqual([
      'report-2026-10-01_2026-10-31-01.png',
      'report-2026-10-01_2026-10-31-02.png',
    ]);
    expect(render).not.toHaveBeenCalled();
  });

  it('«Download all frames» where several files cannot be shared, offline and without the AI', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    restore = stub({
      share: vi.fn(),
      canShare: ({ files }: ShareData) => files!.length < 2,
    });
    await open();
    fireEvent.click(radio(/Story series/));
    await act(async () => {});
    expect(screen.getByText(/can’t send several files/)).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole('button', { name: 'Download all frames' }),
    );
    expect(saveFile).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    vi.useRealTimers();
    expect(saveFile).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows the progress; another way stops the series', async () => {
    renderFrames.mockImplementationOnce(async (_b, _f, onProgress) => {
      onProgress(4, 9);
      return new Promise(() => {});
    });
    await open();
    fireEvent.click(radio(/Story series/));
    await act(async () => {});
    expect(screen.getByText(/Preparing/).textContent).toBe(
      'Preparing frames: 4 of 9',
    );
    fireEvent.click(radio(/As text/));
    expect(renderFrames.mock.lastCall![3].aborted).toBe(true);
    expect(screen.queryByText(/Preparing/)).toBeNull();
  });

  it('sends the PDF and remembers it', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
    restore = stub({
      share,
      canShare: ({ files }: ShareData) => files![0]!.type === 'application/pdf',
    });
    await open();
    fireEvent.click(radio(/PDF/));
    await act(async () => {});
    fireEvent.click(await button('Send'));
    await act(async () => {});
    const file = share.mock.calls[0]![0].files![0]!;
    expect(file.name).toBe('report-2026-10-01_2026-10-31.pdf');
    expect(file.type).toBe('application/pdf');
    expect(localStorage.getItem(WAY_KEY)).toBe('pdf');
  });

  it('downloads the PDF offline where it cannot be shared, with the progress by pages', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    restore = stub({ share: vi.fn(), canShare: () => false });
    let done: (blob: Blob) => void = () => {};
    renderPages.mockImplementationOnce((_b, _f, onProgress) => {
      onProgress(2, 4);
      return new Promise((resolve) => {
        done = resolve;
      });
    });
    localStorage.setItem(WAY_KEY, 'pdf');
    await open();
    expect(screen.getByText(/Preparing/).textContent).toBe(
      'Preparing pages: 2 of 4',
    );
    await act(async () => done(new Blob(['pdf'])));
    fireEvent.click(await button('Download'));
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

  it('the app sends the text through the system menu; a closed menu keeps the sheet (OCT-1501)', async () => {
    native.on = true;
    const writeText = vi.fn(async () => {});
    restore = stub({ clipboard: { writeText } });
    native.shareText.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await open();
    fireEvent.click(radio(/As text/));
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(native.shareText.mock.calls[0]![0].text).toContain('Male, 34');
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    fireEvent.click(await button('Send'));
    await act(async () => {});
    expect(screen.queryByRole('radio')).toBeNull();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('the app copies the text when the menu fails', async () => {
    native.on = true;
    const writeText = vi.fn(async () => {});
    restore = stub({ clipboard: { writeText } });
    native.shareText.mockRejectedValueOnce(new Error('no activity'));
    await open();
    fireEvent.click(radio(/As text/));
    fireEvent.click(await button('Send'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(writeText).toHaveBeenCalledOnce();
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

  it('only activity is personal: the switch names it (AC-8.3)', async () => {
    await open({ ...activeMonth('dropped'), personal: null });
    expect(
      screen.getByText(
        'Active calories: the average and how it compares with usual',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText(/^Export without weight, activity/)).toBeTruthy();
  });

  it('activity stands with the weight in the switch’s line', async () => {
    await open(activeMonth('dropped', { perWeek: 0 }));
    expect(
      screen.getByText(/^Weight card, activity, weight reasons/),
    ).toBeTruthy();
  });

  it('no switch when the report has neither the weight nor the profile', async () => {
    await open(BY_WEIGHT.off);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('a failed picture says so, the text still goes', async () => {
    render.mockRejectedValueOnce(new Error('canvas'));
    await open();
    expect(screen.getByRole('alert').textContent).toMatch(/file/);
    fireEvent.click(radio(/As text/));
    expect((await button('Copy text')).hasAttribute('disabled')).toBe(false);
  });
});
