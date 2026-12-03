import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { SupplementLabel } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AddSupplementSheet } from './AddSupplementSheet';
import { SupplementPhotoFlow } from './SupplementPhotoFlow';

// jsdom has no canvas: the photo is taken as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

const D3: SupplementLabel = {
  result: 'label',
  name: 'Vitamin D3',
  doseAmount: 2000,
  doseUnit: 'iu',
};
const photo = new File(['x'], 'label.jpg', { type: 'image/jpeg' });

/** POST /api/ai/supplements/label answers `reply`. */
function serve(reply: Response) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    void init;
    if (path.startsWith('/api/ai/supplements/label')) return reply;
    throw new Error(`unexpected ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function renderFlow(file?: File) {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <SupplementPhotoFlow file={file} onDone={onDone} onClose={onClose} />
    </I18nProvider>,
  );
  return { onDone, onClose };
}

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: () => 'blob:x',
      revokeObjectURL: () => {},
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: boolean }).onLine;
});

describe('SupplementPhotoFlow (OCT-144 4.1–4.8)', () => {
  it('label: posts the photo once and opens the form with it', async () => {
    const fetch = serve(Response.json(D3));
    const { onDone } = renderFlow(photo);
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({ mode: 'label', ...D3 }),
    );
    expect(fetch).toHaveBeenCalledOnce();
    const [path, init] = fetch.mock.calls[0]! as [string, RequestInit];
    expect(path).toMatch(
      /^\/api\/ai\/supplements\/label\?requestId=[\da-f-]{36}$/,
    );
    expect(init.method).toBe('POST');
  });

  it('starts from the hint without a file and reads the picked one', async () => {
    serve(Response.json(D3));
    const { onDone } = renderFlow();
    await screen.findByText(/Best: the Supplement Facts panel/);
    screen.getByRole('button', { name: 'Take photo' });
    const input = document.querySelector<HTMLInputElement>('input[capture]')!;
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('guess: «Check» → «Yes, correct» or «Fix»', async () => {
    const guess = { ...D3, result: 'guess' as const };
    serve(Response.json(guess));
    const { onDone } = renderFlow(photo);
    await screen.findByText('Looks like:');
    screen.getByText('Vitamin D3');
    screen.getByText('Not from the label — please check');
    fireEvent.click(screen.getByRole('button', { name: 'Yes, correct' }));
    expect(onDone).toHaveBeenLastCalledWith({ mode: 'checked', ...guess });
    fireEvent.click(screen.getByRole('button', { name: 'Fix' }));
    expect(onDone).toHaveBeenLastCalledWith({ mode: 'guess', ...guess });
    fireEvent.click(
      screen.getByRole('button', { name: 'Photograph the label' }),
    );
    await screen.findByRole('button', { name: 'Take photo' });
  });

  it('guess without a dose says so (4.6)', async () => {
    serve(
      Response.json({
        ...D3,
        result: 'guess',
        doseAmount: null,
        doseUnit: null,
      }),
    );
    renderFlow(photo);
    await screen.findByText(
      'No dose on the bottle — enter it or photograph the label',
    );
  });

  it('not found: «Retake» back to the hint, «Enter manually» a blank form', async () => {
    serve(
      Response.json({
        result: 'not_found',
        name: null,
        doseAmount: null,
        doseUnit: null,
      }),
    );
    const { onDone } = renderFlow(photo);
    await screen.findByText('Couldn’t recognize the package');
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(onDone).toHaveBeenCalledWith();
    fireEvent.click(screen.getByRole('button', { name: 'Retake' }));
    await screen.findByRole('button', { name: 'Take photo' });
  });

  it('AI error: the form with the reason', async () => {
    serve(
      Response.json({ error: { code: 'ai_unavailable' } }, { status: 502 }),
    );
    const { onDone } = renderFlow(photo);
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'error',
        error: 'ai_unavailable',
      }),
    );
  });

  it('no crypto.randomUUID (plain http): the form with an error, no request (OCT-753)', async () => {
    const fetch = serve(Response.json(D3));
    vi.stubGlobal('crypto', {});
    const { onDone } = renderFlow(photo);
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({ mode: 'error', error: 'internal' }),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('leaving cancels the request', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return new Promise(() => {});
      }),
    );
    renderFlow(photo);
    await screen.findByText('Reading the label…');
    await waitFor(() => expect(signal).toBeDefined());
    cleanup();
    expect(signal!.aborted).toBe(true);
  });
});

describe('AddSupplementSheet «By photo» (OCT-144 2.2)', () => {
  const renderSheet = (photo: boolean) =>
    render(
      <I18nProvider>
        <AddSupplementSheet
          open
          photo={photo}
          onClose={() => {}}
          onManual={() => {}}
        />
      </I18nProvider>,
    );

  it('has no «By photo» row without AI', async () => {
    renderSheet(false);
    await screen.findByText('Enter manually');
    expect(screen.queryByText('By photo')).toBeNull();
  });

  it('opens the hint from «By photo»', async () => {
    renderSheet(true);
    fireEvent.click(await screen.findByText('By photo'));
    await screen.findByRole('button', { name: 'Take photo' });
  });

  it('offline the row is off with «Needs a network»', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    renderSheet(true);
    await screen.findByText('Needs a network');
    fireEvent.click(screen.getByText('By photo'));
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
  });
});
