import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { SupplementPhoto } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AddSupplementSheet } from './AddSupplementSheet';
import { SupplementPhotoFlow } from './SupplementPhotoFlow';

// jsdom has no canvas: the photo is taken as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

type Reply = Omit<SupplementPhoto, 'draft'> & {
  draft?: SupplementPhoto['draft'];
};
const D3 = { name: 'Vitamin D3', doseAmount: 2000, doseUnit: 'iu' as const };
const answer = (r: Reply): SupplementPhoto => ({
  draft: { name: null, doseAmount: null, doseUnit: null },
  ...r,
});
const BASE: Reply = {
  draft: D3,
  source: 'base',
  barcode: { code: '4607001234567', status: 'found' },
  label: 'label',
};
const photo = new File(['x'], 'label.jpg', { type: 'image/jpeg' });

/** POST /api/supplements/photo answers the replies in turn (the last one repeats). */
function serve(...replies: (Reply | Response)[]) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    void init;
    if (!path.startsWith('/api/supplements/photo'))
      throw new Error(`unexpected ${path}`);
    const r = replies.length > 1 ? replies.shift()! : replies[0]!;
    return r instanceof Response ? r.clone() : Response.json(answer(r));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function renderFlow(file = photo, onDigits?: () => void) {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <SupplementPhotoFlow
        file={file}
        ai
        onDone={onDone}
        onDigits={onDigits}
        onClose={onClose}
      />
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
  vi.restoreAllMocks();
  delete (navigator as { onLine?: boolean }).onLine;
});

describe('SupplementPhotoFlow (OCT-931)', () => {
  it('base + label: posts the photo once, the form says where it came from', async () => {
    const fetch = serve({ ...BASE, compositionSource: 'base' });
    const { onDone } = renderFlow();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'both',
        ...D3,
        compositionSource: 'base',
        barcode: '4607001234567',
      }),
    );
    expect(fetch).toHaveBeenCalledOnce();
    const [path, init] = fetch.mock.calls[0]! as [string, RequestInit];
    expect(path).toMatch(/^\/api\/supplements\/photo\?requestId=[\da-f-]{36}$/);
    expect(init.method).toBe('POST');
  });

  it('base without a dose: the barcode draft', async () => {
    const draft = { ...D3, doseAmount: null, doseUnit: null };
    serve({ ...BASE, draft, label: null });
    const { onDone } = renderFlow();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'barcode',
        ...draft,
        barcode: '4607001234567',
      }),
    );
  });

  it('label, the barcode not in the base: the label draft says so', async () => {
    serve({
      draft: D3,
      source: 'label',
      barcode: { code: '4607001234567', status: 'missing' },
      label: 'label',
    });
    const { onDone } = renderFlow();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'label',
        ...D3,
        noBarcode: true,
        barcode: '4607001234567',
      }),
    );
  });

  it('label composition, dropped rows and the limit go to the form (OCT-965)', async () => {
    const composition = [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }] as const;
    const dropped = [
      { name: 'Beta-carotene', reason: 'percent_only' },
    ] as const;
    serve({
      draft: { ...D3, composition: [...composition] },
      source: 'label',
      barcode: { code: null, status: 'unread' },
      label: 'label',
      dropped: [...dropped],
      truncated: true,
    });
    const { onDone } = renderFlow();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'label',
        ...D3,
        composition,
        dropped,
        truncated: true,
      }),
    );
  });

  it('guess: «Check» → «Yes, correct» or «Fix»; «Photograph the label» reads a new photo', async () => {
    const fetch = serve({
      draft: D3,
      source: 'label',
      barcode: { code: null, status: 'unread' },
      label: 'guess',
    });
    const { onDone } = renderFlow();
    await screen.findByText('Looks like:');
    screen.getByText('Vitamin D3');
    fireEvent.click(screen.getByRole('button', { name: 'Yes, correct' }));
    expect(onDone).toHaveBeenLastCalledWith({ mode: 'checked', ...D3 });
    fireEvent.click(screen.getByRole('button', { name: 'Fix' }));
    expect(onDone).toHaveBeenLastCalledWith({ mode: 'guess', ...D3 });
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    fireEvent.click(
      screen.getByRole('button', { name: 'Photograph the label' }),
    );
    expect(click).toHaveBeenCalled();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const ids = fetch.mock.calls.map(([path]) => path);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('no barcode read (no AI): «Retake», «Enter barcode digits», «Enter manually»', async () => {
    serve({
      source: 'none',
      barcode: { code: null, status: 'unread' },
      label: null,
    });
    const onDigits = vi.fn();
    const { onDone } = renderFlow(photo, onDigits);
    await screen.findByText('Couldn’t read the barcode');
    screen.getByRole('button', { name: 'Retake' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Enter barcode digits' }),
    );
    expect(onDigits).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(onDone).toHaveBeenCalledWith();
  });

  it('not in the base (no AI): the code, no digits button', async () => {
    serve({
      source: 'none',
      barcode: { code: '4607001234567', status: 'missing' },
      label: null,
    });
    renderFlow(photo, () => {});
    await screen.findByText('This supplement isn’t in the database');
    screen.getByText(/We read barcode 4607001234567/);
    screen.getByRole('button', { name: 'Retake' });
    expect(
      screen.queryByRole('button', { name: 'Enter barcode digits' }),
    ).toBeNull();
  });

  it('with AI, the code missing from the base and no label: keeps the code', async () => {
    serve({
      source: 'none',
      barcode: { code: '4607001234567', status: 'missing' },
      label: 'not_found',
    });
    const { onDone } = renderFlow(photo, () => {});
    await screen.findByText('This supplement isn’t in the database');
    screen.getByText(/We read barcode 4607001234567/);
    screen.getByRole('button', { name: 'Retake' });
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(onDone).toHaveBeenCalledWith({
      mode: 'code',
      barcode: '4607001234567',
    });
  });

  it('resumes a miss without sending the photo again (OCT-1041)', async () => {
    const fetch = serve(BASE);
    render(
      <I18nProvider>
        <SupplementPhotoFlow
          file={photo}
          resume={{ at: 'miss', kind: 'code', code: null }}
          onDone={() => {}}
          onDigits={() => {}}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
    await screen.findByText('Couldn’t read the barcode');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('nothing read with AI: «Couldn’t read the bottle», no digits without lookups', async () => {
    serve({
      source: 'none',
      barcode: { code: null, status: 'unread' },
      label: 'not_found',
    });
    renderFlow();
    await screen.findByText('Couldn’t read the bottle');
    expect(
      screen.queryByRole('button', { name: 'Enter barcode digits' }),
    ).toBeNull();
  });

  it('base down: «Try again» sends the same photo with the same id', async () => {
    const fetch = serve(
      Response.json(
        { error: { code: 'barcode_lookup_unavailable' } },
        { status: 503 },
      ),
      BASE,
    );
    const { onDone } = renderFlow();
    await screen.findByText('Couldn’t check the barcode');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'both',
        ...D3,
        barcode: '4607001234567',
      }),
    );
    const [first, second] = fetch.mock.calls as [string, RequestInit][];
    expect(second![0]).toBe(first![0]);
    expect(second![1].body).toBe(first![1].body);
  });

  it('no connection: «No connection» and «Try again»', async () => {
    let fail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (fail) throw new TypeError('Failed to fetch');
        return Response.json(answer(BASE));
      }),
    );
    const { onDone } = renderFlow();
    await screen.findByText('No connection');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it.each([
    ['ai_unavailable', 502],
    ['ai_quota_exceeded', 429],
  ])('AI error %s: the form with the reason', async (code, status) => {
    serve(Response.json({ error: { code } }, { status }));
    const { onDone } = renderFlow();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith({
        mode: 'error',
        error: code,
      }),
    );
  });

  it('no crypto.randomUUID (plain http): the form with an error, no request (OCT-753)', async () => {
    const fetch = serve(BASE);
    vi.stubGlobal('crypto', {});
    const { onDone } = renderFlow();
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
    renderFlow();
    await screen.findByText('Reading the bottle…');
    await waitFor(() => expect(signal).toBeDefined());
    cleanup();
    expect(signal!.aborted).toBe(true);
  });
});

describe('AddSupplementSheet «Take a photo» (OCT-931)', () => {
  const renderSheet = (photo: boolean, barcode?: 'on' | 'ask') => {
    const onBarcodeConsent = vi.fn();
    render(
      <I18nProvider>
        <AddSupplementSheet
          open
          photo={photo}
          barcode={barcode}
          onBarcodeConsent={onBarcodeConsent}
          onClose={() => {}}
          onManual={() => {}}
        />
      </I18nProvider>,
    );
    return onBarcodeConsent;
  };

  it('«Back» from the digits shows the miss again, the photo is not resent (OCT-1041)', async () => {
    const fetch = serve({
      source: 'none',
      barcode: { code: null, status: 'unread' },
      label: null,
    });
    renderSheet(false, 'on');
    await screen.findByText('Enter manually');
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [photo] },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enter barcode digits' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await screen.findByText('Couldn’t read the barcode');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('no row without AI and without barcode lookups', async () => {
    renderSheet(false);
    await screen.findByText('Enter manually');
    expect(screen.queryByText('Take a photo')).toBeNull();
  });

  it.each([
    [true, 'on', 'The back of the bottle: barcode and Supplement Facts'],
    [
      false,
      'on',
      'The barcode on the bottle — we look it up in an open database',
    ],
    [true, undefined, 'Supplement Facts or the bottle itself'],
  ] as const)('AI %s, lookups %s: «%s»', async (ai, way, sub) => {
    renderSheet(ai, way);
    await screen.findByText(sub);
    screen.getByText('Take a photo');
  });

  it('the row opens the picker at once; the photo goes to the flow', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderSheet(true, 'on');
    fireEvent.click(await screen.findByText('Take a photo'));
    expect(click).toHaveBeenCalled();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    fireEvent.change(input, { target: { files: [photo] } });
    await screen.findByText('Reading the bottle…');
  });

  it('no AI, lookups never decided: consent first, then the picker', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    const consent = renderSheet(false, 'ask');
    fireEvent.click(await screen.findByText('Take a photo'));
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect(consent).toHaveBeenCalledWith(true);
    expect(click).toHaveBeenCalled();
  });

  it('offline the row is off with «Needs a network»', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderSheet(true, 'on');
    await screen.findByText('Needs a network');
    fireEvent.click(screen.getByText('Take a photo'));
    expect(click).not.toHaveBeenCalled();
  });
});
