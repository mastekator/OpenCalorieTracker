import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse, Supplement } from '@oct/shared';
import { DataProvider, useSupplementList } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import {
  fillEmpty,
  SupplementForm,
  type SupplementDraft,
} from './SupplementForm';

// Set by a test: the label photo flow answers this draft at once.
const photoFlow = vi.hoisted(() => ({ answer: undefined as unknown }));
vi.mock('./SupplementPhotoFlow', async (importOriginal) => {
  const real = await importOriginal<typeof import('./SupplementPhotoFlow')>();
  return {
    ...real,
    SupplementPhotoFlow: (p: Parameters<typeof real.SupplementPhotoFlow>[0]) =>
      photoFlow.answer ? (
        <button onClick={() => p.onDone(photoFlow.answer as SupplementDraft)}>
          photo done
        </button>
      ) : (
        <real.SupplementPhotoFlow {...p} />
      ),
  };
});

const USER = { id: 7 } as MeResponse;

/** Chooses a photo in the form's picker. */
const pick = () =>
  fireEvent.change(
    document.querySelector<HTMLInputElement>('input[type=file]')!,
    { target: { files: [new File(['x'], 'l.jpg', { type: 'image/jpeg' })] } },
  );

const supp = (id: number, p: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 1,
  note: null,
  barcode: null,
  position: id,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
  ...p,
});

/** Sync brings nothing; supplements answer `reply` (echo by default). */
function serve(reply?: Response) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    if (path.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
      });
    if (path.startsWith('/api/supplements')) {
      if (reply) return reply;
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json(supp(9, body));
    }
    throw new Error(`unexpected ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const calls = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls
    .filter(([path]) => String(path).startsWith('/api/supplements'))
    .map(([path, init]) => ({
      path,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    }));

/** Shows the list's size, so a test knows the local copy is read. */
function Count() {
  const list = useSupplementList();
  return list ? <p>{`count ${list.length}`}</p> : null;
}

async function renderForm(
  supplement?: Supplement,
  seed: Supplement[] = [],
  draft?: SupplementDraft,
  photo = false,
) {
  const db = await openUserDb(USER.id);
  for (const s of seed) await db.put('supplements', s);
  db.close();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={USER}>
          <Count />
          <SupplementForm
            supplement={supplement}
            draft={draft}
            photo={photo}
            onClose={onClose}
          />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByText(`count ${seed.length}`);
  return onClose;
}

const save = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  photoFlow.answer = undefined;
  cleanup();
  vi.unstubAllGlobals();
  delete (navigator as { onLine?: boolean }).onLine;
  await clearLocal(USER.id);
});

describe('SupplementForm (OCT-144 2.3–2.7)', () => {
  it('saves a new supplement with POST and closes', async () => {
    const fetch = serve();
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: ' Vitamin D3 ' },
    });
    fireEvent.change(screen.getByLabelText(/Per dose/), {
      target: { value: '2000' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Unit' }), {
      target: { value: 'iu' },
    });
    fireEvent.click(screen.getByRole('radio', { name: '2' }));
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      {
        path: '/api/supplements',
        method: 'POST',
        body: {
          name: 'Vitamin D3',
          doseAmount: 2000,
          doseUnit: 'iu',
          timesPerDay: 2,
          note: null,
          barcode: null,
          composition: null,
          date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
      },
    ]);
  });

  it('keeps the read barcode, checks it, an emptied field saves null (OCT-1041)', async () => {
    const fetch = serve();
    const onClose = await renderForm(undefined, [], {
      mode: 'code',
      barcode: '4006381333931',
    });
    const field = await screen.findByLabelText(/Barcode/);
    expect(field).toHaveProperty('value', '4006381333931');
    // only the code: no «the photo gave no dose» hint
    expect(screen.queryByText(/No dose on the bottle/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'D3' },
    });
    fireEvent.change(field, { target: { value: '12345678' } });
    await save();
    await waitFor(() =>
      expect(field.getAttribute('aria-invalid')).toBe('true'),
    );
    expect(calls(fetch)).toEqual([]);
    fireEvent.change(field, { target: { value: ' ' } });
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]!.body).toMatchObject({ barcode: null });
  });

  it('an empty name is marked, no request, the rest is kept', async () => {
    const fetch = serve();
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText(/Per dose/), {
      target: { value: '2' },
    });
    await save();
    expect(await screen.findByText('Enter a name')).toBeTruthy();
    expect(screen.getByLabelText(/Per dose/)).toHaveProperty('value', '2');
    expect(calls(fetch)).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a 409 limit_reached shows the limit alert', async () => {
    serve(Response.json({ error: { code: 'limit_reached' } }, { status: 409 }));
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Zinc' },
    });
    await save();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Up to 30 supplements',
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the 31st active supplement is stopped before a request', async () => {
    const fetch = serve();
    const full = Array.from({ length: 31 }, (_, i) =>
      supp(i + 1, i === 30 ? { stoppedOn: '2026-11-20' } : {}),
    );
    await renderForm(undefined, full);
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Zinc' },
    });
    await save();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Up to 30 supplements',
    );
    expect(calls(fetch)).toEqual([]);
  });

  it('«Stopped taking» sends PATCH stopped', async () => {
    const fetch = serve();
    const onClose = await renderForm(supp(1), [supp(1)]);
    fireEvent.click(await screen.findByText('Stopped taking'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      {
        path: '/api/supplements/1',
        method: 'PATCH',
        body: { stopped: true, date: expect.any(String) },
      },
    ]);
  });

  it('«Delete» asks first, then sends DELETE', async () => {
    const fetch = serve();
    const onClose = await renderForm(supp(1), [supp(1)]);
    fireEvent.click(await screen.findByText('Delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete “S1” and its whole history?');
    expect(calls(fetch)).toEqual([]);
    fireEvent.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (b) => b.textContent === 'Delete',
      )!,
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)).toEqual([
      { path: '/api/supplements/1', method: 'DELETE', body: undefined },
    ]);
  });

  it('offline: Save is off and the bar says why', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    serve();
    await renderForm(supp(1), [supp(1)]);
    expect(
      await screen.findByText('Offline · the list can be changed only online'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty(
      'disabled',
      true,
    );
  });
});

describe('SupplementForm draft from a label photo (OCT-144 4.3–4.8)', () => {
  it('fills only empty fields, the dose as a pair', () => {
    const d: SupplementDraft = {
      mode: 'label',
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
    };
    expect(fillEmpty({ name: '', amount: null, unit: null }, d)).toEqual({
      name: 'Vitamin D3',
      amount: 2000,
      unit: 'iu',
    });
    expect(fillEmpty({ name: 'Mine', amount: 1, unit: null }, d)).toEqual({
      name: 'Mine',
      amount: 1,
      unit: null,
    });
    expect(fillEmpty({ name: ' ', amount: null, unit: 'mg' }, d)).toEqual({
      name: 'Vitamin D3',
      amount: null,
      unit: 'mg',
    });
  });

  it('barcode: «Found by barcode», no dose hint, «Dose from a label photo» with AI', async () => {
    serve();
    const draft: SupplementDraft = {
      mode: 'barcode',
      name: 'Solgar Omega-3',
      doseAmount: null,
      doseUnit: null,
    };
    await renderForm(undefined, [], draft, true);
    await screen.findByText(
      'Found by barcode — please check. Copy the dose from the bottle.',
    );
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe(
      'Solgar Omega-3',
    );
    expect(screen.queryByText(/No dose on the bottle/)).toBeNull();
    // The picker opens at once (OCT-929); the chosen photo is read.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    fireEvent.click(
      screen.getByRole('button', { name: 'Dose from a label photo' }),
    );
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    pick();
    await screen.findByText('Reading the bottle…');
  });

  it('label: the form is filled under «From the label» and saves it', async () => {
    const fetch = serve();
    await renderForm(undefined, [], {
      mode: 'label',
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
    });
    await screen.findByText('From the label — please check');
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe(
      'Vitamin D3',
    );
    await save();
    await waitFor(() => expect(calls(fetch)).toHaveLength(1));
    expect(calls(fetch)[0]!.body).toMatchObject({
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
    });
  });

  it('guess to fix: warning frames and note until the field is edited', async () => {
    serve();
    await renderForm(undefined, [], {
      mode: 'guess',
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
    });
    const name = await screen.findByLabelText('Name');
    const amount = screen.getByLabelText(/Per dose/);
    expect(name.closest('.supp-form__guess')).not.toBeNull();
    expect(amount.closest('.supp-form__guess')).not.toBeNull();
    screen.getByText('Dose isn’t from the label — check the package');
    screen.getByText('Not from the label — please check');
    fireEvent.change(amount, { target: { value: '1000' } });
    expect(amount.closest('.supp-form__guess')).toBeNull();
    expect(
      screen.queryByText('Dose isn’t from the label — check the package'),
    ).toBeNull();
    expect(name.closest('.supp-form__guess')).not.toBeNull();
  });

  it('no dose on the bottle: the dose field says so (4.6)', async () => {
    serve();
    await renderForm(undefined, [], {
      mode: 'checked',
      name: 'Magnesium',
      doseAmount: null,
      doseUnit: null,
    });
    await screen.findByText('No dose on the bottle — enter it yourself');
    expect(screen.queryByText('From the label — please check')).toBeNull();
  });

  it.each([
    ['ai_unavailable', 'The AI provider is unavailable. Try later'],
    ['ai_quota_exceeded', 'The AI provider’s limit is reached. Try later'],
  ] as const)(
    'AI error %s: the reason above an empty form (4.8)',
    async (error, text) => {
      serve();
      await renderForm(undefined, [], { mode: 'error', error });
      await screen.findByText(text);
      expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('');
    },
  );

  it('a label photo from the form fails: the reason shows, the fields stay', async () => {
    serve();
    photoFlow.answer = { mode: 'error', error: 'ai_unavailable' };
    await renderForm(
      undefined,
      [],
      {
        mode: 'barcode',
        name: 'Solgar Omega-3',
        doseAmount: null,
        doseUnit: null,
      },
      true,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Dose from a label photo' }),
    );
    pick();
    fireEvent.click(await screen.findByRole('button', { name: 'photo done' }));
    await screen.findByText('The AI provider is unavailable. Try later');
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe(
      'Solgar Omega-3',
    );
  });
});

describe('SupplementForm composition (OCT-968)', () => {
  const done = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  const amount = (value: string) =>
    fireEvent.change(screen.getByLabelText('Amount per serving'), {
      target: { value },
    });

  it('adds a catalog substance in IU and a custom one, saves them with POST', async () => {
    const fetch = serve();
    const onClose = await renderForm();
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Multi' },
    });
    expect(
      screen.getByText(/Copy the ingredients from the label/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add an ingredient' }));
    // Synonyms find it offline: no request goes out for the search.
    fireEvent.change(
      await screen.findByLabelText('Vitamin, mineral or your own'),
      {
        target: { value: 'd3' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /Vitamin D/ }));
    amount('2000');
    fireEvent.click(await screen.findByRole('radio', { name: 'IU' }));
    expect(screen.getByText(/^= 50.µg\. That’s what we count/)).toBeTruthy();
    done();
    await screen.findByText('entered 2,000 IU');
    fireEvent.click(screen.getByRole('button', { name: 'Add an ingredient' }));
    fireEvent.change(
      await screen.findByLabelText('Vitamin, mineral or your own'),
      {
        target: { value: 'Ashwagandha' },
      },
    );
    expect(screen.getByText('Not in the list.')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Custom ingredient “Ashwagandha”' }),
    );
    amount('600');
    done();
    await screen.findByText('custom ingredient');
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toEqual([
      { key: 'vitDMcg', amount: 2000, unit: 'iu' },
      { name: 'Ashwagandha', amount: 600, unit: 'mg' },
    ]);
  });

  it('opens on edit, shows E in IU, keeps rows on an error, removes with undo', async () => {
    const fetch = serve();
    const s = supp(1, {
      composition: [
        { key: 'vitDMcg', amount: 50, unit: 'mcg' },
        { key: 'vitEMg', amount: 30, unit: 'iu' },
      ],
    });
    const onClose = await renderForm(s, [s]);
    expect(await screen.findByText('in IU, not added up')).toBeTruthy();
    expect(screen.getByText(/Changes apply to future/)).toBeTruthy();
    // Picking a substance already there edits its row.
    fireEvent.click(screen.getByRole('button', { name: 'Add an ingredient' }));
    fireEvent.change(
      await screen.findByLabelText('Vitamin, mineral or your own'),
      {
        target: { value: 'cholecalciferol' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: /Vitamin D/ }));
    const field = screen.getByLabelText(
      'Amount per serving',
    ) as HTMLInputElement;
    expect(field.value).toBe('50');
    amount('20000');
    done();
    expect(document.activeElement).toBe(field);
    expect(
      screen.getByText(
        /^Vitamin D per serving is at most 2,500.µg\. Check: maybe it’s IU\?$/,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove: Vitamin E' }),
    );
    expect(screen.queryByText('Vitamin E')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await screen.findByText('Vitamin E');
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toEqual(s.composition);
  });

  it('a small amount opens and saves with all its digits (OCT-1081)', async () => {
    const fetch = serve();
    const s = supp(1, {
      composition: [{ key: 'vitB12Mcg', amount: 0.0025, unit: 'mg' }],
    });
    const onClose = await renderForm(s, [s]);
    fireEvent.click(await screen.findByText('Vitamin B12'));
    expect(
      (await screen.findByLabelText<HTMLInputElement>('Amount per serving'))
        .value,
    ).toBe('0.0025');
    done();
    await screen.findByText('Vitamin B12');
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toEqual(s.composition);
  });

  it('Save hides the «Undo» of a removed row (OCT-1081)', async () => {
    serve();
    const s = supp(1, {
      composition: [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }],
    });
    const onClose = await renderForm(s, [s]);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove: Vitamin D' }),
    );
    await screen.findByRole('button', { name: 'Undo' });
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(),
    );
  });

  it('another substance on a row replaces it in place, the amount stays', async () => {
    const fetch = serve();
    const s = supp(1, {
      composition: [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }],
    });
    const onClose = await renderForm(s, [s]);
    fireEvent.click(await screen.findByText('Vitamin D'));
    fireEvent.click(await screen.findByRole('button', { name: /Vitamin D/ }));
    fireEvent.change(
      await screen.findByLabelText('Vitamin, mineral or your own'),
      { target: { value: 'b12' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /Vitamin B12/ }));
    expect(
      screen.getByLabelText<HTMLInputElement>('Amount per serving').value,
    ).toBe('50');
    done();
    await screen.findByText('Vitamin B12');
    expect(screen.queryByText('Vitamin D')).toBeNull();
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toEqual([
      { key: 'vitB12Mcg', amount: 50, unit: 'mcg' },
    ]);
  });

  it('a label composition is filled, edited before Save, dropped rows and the limit shown (OCT-965)', async () => {
    const fetch = serve();
    const onClose = await renderForm(undefined, [], {
      mode: 'label',
      name: 'Multi',
      doseAmount: 1,
      doseUnit: 'tablet',
      composition: [
        { key: 'vitDMcg', amount: 50, unit: 'mcg' },
        { key: 'zincMg', amount: 15, unit: 'mg' },
      ],
      compositionSource: 'both',
      dropped: [
        { name: 'Beta-carotene', reason: 'percent_only' },
        { name: 'Vitamin B12 50000 µg', reason: 'too_high' },
      ],
      truncated: true,
    });
    await screen.findByText('Vitamin D');
    expect(
      screen.getByText(
        'Ingredients from the label, completed from the database by barcode: 2 lines. Please check.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Left out 2 lines:/)).toBeTruthy();
    expect(
      screen.getByText('“Beta-carotene” — only % daily value, no amount'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'The label has more than 2 lines — we took the first 2. Add the rest by hand.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Zinc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add an ingredient' }));
    fireEvent.change(
      await screen.findByLabelText('Vitamin, mineral or your own'),
      { target: { value: 'Ashwagandha' } },
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Custom ingredient “Ashwagandha”' }),
    );
    amount('600');
    done();
    await screen.findByText('custom ingredient');
    expect(calls(fetch)).toHaveLength(0);
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toEqual([
      { key: 'vitDMcg', amount: 50, unit: 'mcg' },
      { name: 'Ashwagandha', amount: 600, unit: 'mg' },
    ]);
  });

  it('a label photo from the form keeps rows typed by hand (OCT-965)', async () => {
    serve();
    photoFlow.answer = {
      mode: 'label',
      composition: [{ key: 'vitDMcg', amount: 50, unit: 'mcg' }],
      dropped: [{ name: 'Beta-carotene', reason: 'percent_only' }],
    };
    await renderForm(
      undefined,
      [],
      {
        mode: 'barcode',
        name: 'Zinc',
        composition: [{ key: 'zincMg', amount: 15, unit: 'mg' }],
      },
      true,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Dose from a label photo' }),
    );
    pick();
    fireEvent.click(await screen.findByRole('button', { name: 'photo done' }));
    await screen.findByText('Zinc', { selector: '.composition__name' });
    expect(screen.queryByText('Vitamin D')).toBeNull();
    expect(screen.queryByText(/Left out/)).toBeNull();
  });

  it('no composition read: the form is empty and saves (OCT-965)', async () => {
    const fetch = serve();
    const onClose = await renderForm(undefined, [], {
      mode: 'label',
      name: 'Vitamin D3',
      doseAmount: null,
      doseUnit: null,
    });
    await screen.findByText(/Copy the ingredients from the label/);
    expect(screen.queryByText(/Left out/)).toBeNull();
    expect(screen.queryByText(/^Ingredients from/)).toBeNull();
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toBeNull();
  });

  it('without a composition it saves null', async () => {
    const fetch = serve();
    const onClose = await renderForm(supp(1), [supp(1)]);
    await save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls(fetch)[0]?.body.composition).toBeNull();
  });
});
