import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { BarcodeLookup, Product } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AddSupplementSheet } from './AddSupplementSheet';
import { productDraft, SupplementBarcode } from './SupplementBarcode';

const CODE = '4006381333931';

const product = (p: Partial<Product> = {}): Product => ({
  code: CODE,
  name: 'Vitamin D3 2000 IU',
  brand: 'Solgar',
  kcal100: null,
  protein100: null,
  fat100: null,
  carbs100: null,
  per: 'g',
  servingG: null,
  servingText: '1 softgel',
  ...p,
});

/** /api/barcodes answers the replies in turn. */
function serve(...replies: (BarcodeLookup | Response)[]) {
  const fetch = vi.fn(async (path: string) => {
    if (!path.startsWith('/api/barcodes/'))
      throw new Error(`unexpected ${path}`);
    const r = replies.shift()!;
    return r instanceof Response ? r : Response.json(r);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const find = async () => {
  fireEvent.change(await screen.findByLabelText('Barcode'), {
    target: { value: CODE },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Find' }));
};

const renderLookup = (onPhoto?: () => void) => {
  const onDone = vi.fn();
  render(
    <I18nProvider>
      <SupplementBarcode onDone={onDone} onPhoto={onPhoto} />
    </I18nProvider>,
  );
  return onDone;
};

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: boolean }).onLine;
});

describe('productDraft (OCT-144 3.3)', () => {
  it('puts the brand before the name once and reads the dose', () => {
    expect(productDraft(product())).toEqual({
      mode: 'barcode',
      name: 'Solgar Vitamin D3 2000 IU',
      doseAmount: 1,
      doseUnit: 'capsule',
    });
    expect(
      productDraft(product({ name: 'Solgar Omega-3', servingText: null })),
    ).toEqual({
      mode: 'barcode',
      name: 'Solgar Omega-3',
      doseAmount: null,
      doseUnit: null,
    });
  });
});

describe('SupplementBarcode (OCT-144 3.3–3.6)', () => {
  it('found: opens the form, only the number is sent (AC-3.8)', async () => {
    const fetch = serve({ product: product(), from: 'off', off: 'found' });
    const onDone = renderLookup();
    await find();
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith(productDraft(product())),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, init] = fetch.mock.calls[0] as [string, RequestInit?];
    expect(path).toBe(`/api/barcodes/${CODE}`);
    expect(init?.body).toBeUndefined();
  });

  it('not found: the digits, «By photo» and «Enter manually»', async () => {
    serve({ product: null, from: null, off: 'missing' });
    const onPhoto = vi.fn();
    const onDone = renderLookup(onPhoto);
    await find();
    await screen.findByText('Nothing found for this barcode');
    expect(screen.getByRole('status').textContent).toContain(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'By photo' }));
    expect(onPhoto).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(onDone).toHaveBeenCalledWith();
  });

  it('database down: «Try again» looks it up again', async () => {
    serve(new Response(null, { status: 503 }), {
      product: product(),
      from: 'off',
      off: 'found',
    });
    const onDone = renderLookup();
    await find();
    await screen.findByText('Couldn’t check the barcode');
    expect(screen.queryByRole('button', { name: 'By photo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith(productDraft(product())),
    );
  });
});

describe('SupplementBarcode late answers (OCT-761)', () => {
  /** A lookup that answers when the test says so. */
  const later = () => {
    let reply!: (r: BarcodeLookup) => void;
    const lookup = vi.fn<
      (code: string, signal?: AbortSignal) => Promise<BarcodeLookup>
    >(() => new Promise((resolve) => (reply = resolve)));
    return { lookup, reply: (r: BarcodeLookup) => reply(r) };
  };
  const found = { product: product(), from: 'off', off: 'found' } as const;

  it('left before the answer: the lookup is aborted, the form stays shut', async () => {
    const { lookup, reply } = later();
    const onDone = vi.fn();
    const { unmount } = render(
      <I18nProvider>
        <SupplementBarcode onDone={onDone} lookup={lookup} />
      </I18nProvider>,
    );
    await find();
    await waitFor(() => expect(lookup).toHaveBeenCalled());
    unmount();
    expect(lookup.mock.calls[0]![1]?.aborted).toBe(true);
    reply(found);
    await new Promise((r) => setTimeout(r, 0));
    expect(onDone).not.toHaveBeenCalled();
  });

  it('«Try again», then other digits: the old answer is dropped', async () => {
    const first = later();
    const lookup = vi
      .fn<(code: string) => Promise<BarcodeLookup>>()
      .mockResolvedValueOnce({ product: null, from: null, off: 'down' });
    const onDone = vi.fn();
    render(
      <I18nProvider>
        <SupplementBarcode onDone={onDone} lookup={lookup} />
      </I18nProvider>,
    );
    await find();
    lookup.mockImplementationOnce(first.lookup);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    fireEvent.change(screen.getByLabelText('Barcode'), {
      target: { value: '4006381333932' },
    });
    first.reply(found);
    await new Promise((r) => setTimeout(r, 0));
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('AddSupplementSheet barcode row (OCT-144 2.2, 3.6)', () => {
  const renderSheet = (barcode?: 'on' | 'ask') => {
    const onBarcodeConsent = vi.fn();
    render(
      <I18nProvider>
        <AddSupplementSheet
          open
          barcode={barcode}
          onBarcodeConsent={onBarcodeConsent}
          onClose={() => {}}
          onManual={() => {}}
        />
      </I18nProvider>,
    );
    return onBarcodeConsent;
  };

  it('has no row when lookups are off', async () => {
    renderSheet();
    await screen.findByText('Enter manually');
    expect(screen.queryByText('By barcode')).toBeNull();
  });

  it('asks for consent first, then shows the digits', async () => {
    const consent = renderSheet('ask');
    fireEvent.click(await screen.findByText('By barcode'));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect(consent).toHaveBeenCalledWith(true);
    await screen.findByLabelText('Barcode');
  });

  it('offline the row is off with «Needs a network»', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    renderSheet('on');
    fireEvent.click(await screen.findByText('By barcode'));
    expect(screen.getByText('Needs a network')).toBeTruthy();
    expect(screen.queryByLabelText('Barcode')).toBeNull();
  });
});
