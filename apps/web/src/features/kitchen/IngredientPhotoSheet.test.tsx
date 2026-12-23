import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type {
  Product,
  Recipe,
  RecipeInput,
  RecognizedIngredient,
} from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import type { BarcodeResult } from '../../data/products';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { SALAD } from './fixtures';
import { IngredientPhotoSheet } from './IngredientPhotoSheet';
import { RecipeEditor } from './RecipeEditor';

// jsdom has no canvas: the photo is taken as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

const CURD: Product = {
  code: '4601234567890',
  name: 'Cottage cheese 5%',
  brand: null,
  kcal100: 121,
  protein100: 17,
  fat100: 5,
  carbs100: 3,
  per: 'g',
  servingG: null,
  servingText: null,
  packG: 400,
};
const per100 = (kcal: number) => ({
  kcal,
  proteinG: 10,
  fatG: 1,
  carbsG: 70,
});
const FLOUR: RecognizedIngredient = {
  name: 'Wheat flour',
  grams: 512,
  kcal: 1741,
  proteinG: 51.2,
  fatG: 5.1,
  carbsG: 358.4,
  per100: per100(340),
  weight: 'scale',
  source: 'ai',
};
const CHEESE: RecognizedIngredient = {
  name: CURD.name!,
  grams: 400,
  kcal: 484,
  proteinG: 68,
  fatG: 20,
  carbsG: 12,
  per100: per100(121),
  weight: 'barcode',
  source: 'barcode',
  barcode: CURD.code,
  product: CURD,
};
/** A second row: one product alone opens the form, not the list (OCT-1056). */
const RYE: RecognizedIngredient = {
  ...FLOUR,
  name: 'Rye flour',
  weight: 'package',
};
const CARROTS: RecognizedIngredient = {
  name: 'Carrots',
  grams: 360,
  kcal: 126,
  proteinG: 3.2,
  fatG: 0.4,
  carbsG: 24.8,
  per100: per100(35),
  weight: 'estimate',
  source: 'ai',
  edible: { grossG: 400, pct: 90, source: 'ref', key: 'carrot' },
};

type Reply = () => Response | Promise<Response>;
let calls: string[];
const stub = (recognize: Reply[]) => {
  let n = 0;
  vi.stubGlobal('fetch', async (req: Request | string) => {
    const url = typeof req === 'string' ? req : req.url;
    calls.push(url);
    if (url.endsWith('/api/photos')) return Response.json({ photoId: 'p1' });
    if (url.includes('mode=ingredients')) return recognize[n++]!();
    throw new Error(`unexpected ${url}`);
  });
};
const found =
  (...items: RecognizedIngredient[]) =>
  () =>
    Response.json({ items });

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
  calls = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const view = async (
  online = true,
  recipe = SALAD,
  photo: 'ai' | 'barcode' = 'ai',
  lookup?: (code: string) => Promise<BarcodeResult>,
) => {
  const onSave = vi.fn<(input: RecipeInput) => Promise<Recipe>>(
    async () => SALAD,
  );
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <RecipeEditor
          recipe={recipe}
          online={online}
          photo={photo}
          lookup={lookup}
          search={async () => []}
          onSave={onSave}
          onSaved={() => {}}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return onSave;
};

const shoot = async (ingredient = 'Ingredient', photo = /Take a photo/) => {
  // The ru dictionary loads lazily.
  fireEvent.click(await screen.findByRole('button', { name: ingredient }));
  fireEvent.click(await screen.findByRole('button', { name: photo }));
  // The last file input is the products one; the first is the recipe photo.
  const inputs =
    document.querySelectorAll<HTMLInputElement>('input[type=file]');
  fireEvent.change(inputs[inputs.length - 1]!, {
    target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
  });
};

/** «Another photo» in the review sheet. */
const more = async () => {
  const input = await waitFor(() => {
    const el = document.querySelector<HTMLInputElement>(
      '.photo-ingredients input[type=file]',
    );
    expect(el).toBeTruthy();
    return el!;
  });
  fireEvent.change(input, {
    target: { files: [new File(['y'], 'b.jpg', { type: 'image/jpeg' })] },
  });
};
const fail = () =>
  Response.json({ error: { code: 'ai_failed' } }, { status: 502 });

const quota = (aiSource: string) => () =>
  Response.json(
    { error: { code: 'ai_quota_exceeded', details: { aiSource } } },
    { status: 429 },
  );
const LIMITS = [
  ['server', 'The AI provider’s limit is reached. Try later'],
  ['own_key', 'Your key’s limit is used up'],
] as const;

describe('Photograph the ingredients (ADR-0040 §6)', () => {
  it('«Add\u00a0· N» appends the found rows with barcode, pack and edible, keeping the recipe’s own (AC-C1)', async () => {
    stub([found(FLOUR, CHEESE, CARROTS)]);
    const onSave = await view();
    await shoot();
    expect(await screen.findByText('Wheat flour')).toBeTruthy();
    expect(screen.getByText('from scale')).toBeTruthy();
    expect(screen.getByText('barcode')).toBeTruthy();
    expect(screen.getByText('estimate')).toBeTruthy();
    expect(screen.getByText(/edible 360\sg · 90%/)).toBeTruthy();

    // «Whole» in the carrots' sheet: the full gross weight, the user's share.
    fireEvent.click(screen.getByText('Carrots'));
    fireEvent.click(await screen.findByRole('radio', { name: 'Whole' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add\u00a0· 3' }),
    );

    await waitFor(() =>
      expect(screen.queryByText('Ingredients from photo')).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const rows = onSave.mock.calls[0]![0].ingredients;
    expect(rows.map((r) => r.name)).toEqual([
      ...SALAD.ingredients.map((i) => i.name),
      'Wheat flour',
      CURD.name,
      'Carrots',
    ]);
    expect(rows.slice(0, 4)).toEqual(
      SALAD.ingredients.map(({ name, grams, kcal, source }) =>
        expect.objectContaining({ name, grams, kcal, source }),
      ),
    );
    expect(rows[4]).toMatchObject({ grams: 512, source: 'ai' });
    expect(rows[4]).not.toHaveProperty('edible');
    expect(rows[5]).toMatchObject({
      grams: 400,
      source: 'barcode',
      barcode: CURD.code,
      pack: { amount: { mode: 'pack', value: 1 } },
    });
    expect(rows[6]).toMatchObject({
      grams: 400,
      source: 'ai',
      edible: { key: 'carrot', pct: 100 },
    });
  });

  it('«Remove from list» keeps a row out of the recipe', async () => {
    stub([found(FLOUR, CARROTS)]);
    await view();
    await shoot();
    fireEvent.click(await screen.findByText('Wheat flour'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove from list' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Add\u00a0· 1' }),
    ).toBeTruthy();
    expect(screen.queryByText('Wheat flour')).toBeNull();
  });

  it('closing the ingredient sheet puts focus back on its row (OCT-503)', async () => {
    stub([found(FLOUR, CARROTS)]);
    await view();
    await shoot();
    const row = (await screen.findByText('Wheat flour')).closest('button')!;
    row.focus();
    fireEvent.click(row);
    const dish = await screen.findByRole('button', {
      name: 'Remove from list',
    });
    fireEvent.keyDown(dish.closest('dialog')!, { key: 'Escape' });
    // The sheet remounts its content: the same row, a new element.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByText('Wheat flour').closest('button'),
      ),
    );
  });

  it('closing the photo sheet puts focus back on «+ Ingredient» (OCT-503)', async () => {
    stub([found(FLOUR, RYE)]);
    await view();
    const add = await screen.findByRole('button', { name: 'Ingredient' });
    add.focus();
    await shoot();
    const title = await screen.findByText('Wheat flour');
    fireEvent.keyDown(title.closest('dialog')!, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it('nothing found: «Retake», «Enter barcode digits» and «Enter manually»', async () => {
    stub([found()]);
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>(
      async () => ({ product: CURD, from: 'off', off: 'found' }),
    );
    await view(true, SALAD, 'ai', lookup);
    await shoot();
    expect(
      await screen.findByText('No ingredients found in the photo'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retake' })).toBeTruthy();
    // Digits, then «Back» to the same miss screen.
    fireEvent.click(
      screen.getByRole('button', { name: 'Enter barcode digits' }),
    );
    expect(await screen.findByText('Barcode digits')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(
      await screen.findByText('No ingredients found in the photo'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(await screen.findByText('Ingredient, manually')).toBeTruthy();
  });

  it('a code typed after a miss opens the found product’s amount', async () => {
    stub([found()]);
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>(
      async () => ({ product: CURD, from: 'off', off: 'found' }),
    );
    await view(true, SALAD, 'ai', lookup);
    await shoot();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enter barcode digits' }),
    );
    fireEvent.change(await screen.findByRole('textbox', { name: /^Barcode/ }), {
      target: { value: '4601234567893' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await waitFor(() =>
      expect(lookup).toHaveBeenCalledWith('4601234567893', expect.anything()),
    );
    expect(await screen.findByText('Ingredient, manually')).toBeTruthy();
  });

  it('no digits button without a barcode lookup', async () => {
    stub([found()]);
    await view();
    await shoot();
    await screen.findByText('No ingredients found in the photo');
    expect(
      screen.queryByRole('button', { name: 'Enter barcode digits' }),
    ).toBeNull();
  });

  it('without AI: «&ai=off», «Looking for the barcode…», then «Couldn’t read the barcode»', async () => {
    let reply!: (r: Response) => void;
    stub([() => new Promise<Response>((r) => (reply = r))]);
    await view(true, SALAD, 'barcode');
    await shoot('Ingredient', /Photograph a barcode/);
    expect(await screen.findByText('Looking for the barcode…')).toBeTruthy();
    expect(screen.getByText('Checking the open database')).toBeTruthy();
    expect(calls.find((u) => u.includes('mode=ingredients'))).toMatch(
      /mode=ingredients&ai=off$/,
    );
    reply(Response.json({ items: [] }));
    expect(await screen.findByText('Couldn’t read the barcode')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retake' })).toBeTruthy();
  });

  it('one product with a barcode opens its form, not a list of one (OCT-1056)', async () => {
    stub([
      found({ ...FLOUR, weight: 'barcode', source: 'barcode', product: CURD }),
    ]);
    await view();
    await shoot();
    expect(await screen.findByText('Ingredient, manually')).toBeTruthy();
    expect(screen.getByText('How much you used')).toBeTruthy();
    expect(screen.queryByText('Ingredients from photo')).toBeNull();
  });

  it('one AI estimate opens the form per 100 g and goes in as an AI row', async () => {
    stub([found(CARROTS)]);
    const onSave = await view();
    await shoot();
    const sheet = (await screen.findByText('Ingredient, manually')).closest(
      'dialog',
    )!;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(screen.queryByText('Ingredient, manually')).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]![0].ingredients.at(-1)).toMatchObject({
      name: 'Carrots',
      grams: CARROTS.grams,
      source: 'ai',
    });
  });

  it('without AI, a code not in the base: «This product isn’t in the database», no digits', async () => {
    stub([
      () =>
        Response.json({
          items: [],
          missed: [{ code: '4006381333931', status: 'missing' }],
        }),
    ]);
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>();
    await view(true, SALAD, 'barcode', lookup);
    await shoot('Ingredient', /Photograph a barcode/);
    expect(
      await screen.findByText('This product isn’t in the database'),
    ).toBeTruthy();
    expect(screen.getByText(/4006381333931/)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Enter barcode digits' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect(await screen.findByText('Ingredient, manually')).toBeTruthy();
  });

  it('the database down: «Try again» repeats only the lookup, a found product opens its form', async () => {
    stub([
      () =>
        Response.json({
          items: [],
          missed: [{ code: '4006381333931', status: 'down' }],
        }),
    ]);
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>(
      async () => ({ product: CURD, from: 'off', off: 'found' }),
    );
    await view(true, SALAD, 'barcode', lookup);
    await shoot('Ingredient', /Photograph a barcode/);
    expect(await screen.findByText('Couldn’t check the barcode')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('How much you used')).toBeTruthy();
    expect(lookup).toHaveBeenCalledWith('4006381333931');
    expect(calls.filter((u) => u.endsWith('/api/photos'))).toHaveLength(1);
  });

  it('the photo not sent: «No connection», «Try again» sends it again', async () => {
    stub([
      () => {
        throw new TypeError('Failed to fetch');
      },
      found(FLOUR, RYE),
    ]);
    await view();
    await shoot();
    expect(await screen.findByText('No connection')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: 'Add\u00a0· 2' }),
    ).toBeTruthy();
  });

  it('an AI error: «Try again» uploads the photo again, the recipe is untouched (E2)', async () => {
    stub([
      () => Response.json({ error: { code: 'ai_failed' } }, { status: 502 }),
      found(FLOUR, RYE),
    ]);
    await view();
    await shoot();
    expect(
      await screen.findByText('Couldn’t recognize the photo'),
    ).toBeTruthy();
    expect(screen.getByText('Tomatoes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: 'Add\u00a0· 2' }),
    ).toBeTruthy();
    expect(calls.filter((u) => u.endsWith('/api/photos'))).toHaveLength(2);
  });

  it('offline: the row is greyed out with «Needs internet» and does nothing (E1)', async () => {
    stub([]);
    await view(false);
    fireEvent.click(screen.getByRole('button', { name: 'Ingredient' }));
    const row = await screen.findByRole('button', {
      name: /Take a photo/,
    });
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Needs internet')).toBeTruthy();
    const input = [
      ...document.querySelectorAll<HTMLInputElement>('input[type=file]'),
    ].at(-1)!;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(row);
    expect(click).not.toHaveBeenCalled();
  });

  it('«Another photo» appends photo 2’s rows after photo 1’s, nothing merged (AC-B6)', async () => {
    stub([found(FLOUR, RYE), found(CHEESE, FLOUR)]);
    const onSave = await view();
    await shoot();
    expect(await screen.findByText('Wheat flour')).toBeTruthy();
    await more();
    expect(await screen.findByText(CURD.name!)).toBeTruthy();
    expect(screen.getByText('Photo 2')).toBeTruthy();
    expect(screen.getAllByText('Wheat flour')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Add\u00a0· 4' }));
    expect(await screen.findByText('Added 4 ingredients')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(
      onSave.mock.calls[0]![0].ingredients.slice(-4).map((r) => r.name),
    ).toEqual(['Wheat flour', 'Rye flour', CURD.name, 'Wheat flour']);
  });

  it('after the 5th photo there is no «Another photo»', async () => {
    stub([1, 2, 3, 4, 5].map(() => found(FLOUR, RYE)));
    await view();
    await shoot();
    await screen.findByText('Wheat flour');
    for (let i = 2; i <= 5; i++) {
      await more();
      await screen.findByText(`Photo ${i}`);
    }
    await waitFor(() =>
      expect(screen.getAllByText('Wheat flour')).toHaveLength(5),
    );
    expect(screen.queryByRole('button', { name: 'Another photo' })).toBeNull();
    expect(
      screen.getByText('5 of 5 photos — that’s the limit for one go'),
    ).toBeTruthy();
  });

  it('photo 2 failing keeps photo 1’s rows; «Try again» recognizes it again', async () => {
    stub([found(FLOUR, RYE), fail, found(CHEESE)]);
    await view();
    await shoot();
    await screen.findByText('Wheat flour');
    await more();
    expect(await screen.findByText('Couldn’t recognize photo 2')).toBeTruthy();
    expect(screen.getByText('Wheat flour')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add\u00a0· 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(CURD.name!)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add\u00a0· 3' })).toBeTruthy();
  });

  it.each(LIMITS)(
    'the AI limit (%s) on the first photo: says so, the recipe and «Enter manually» stay',
    async (aiSource, text) => {
      stub([quota(aiSource), fail]);
      await view();
      await shoot();
      expect((await screen.findByRole('alert')).textContent).toContain(text);
      expect(screen.getByText('Tomatoes')).toBeTruthy();
      // The retry fails for another reason: that one is shown.
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).not.toContain(text),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
      await waitFor(() =>
        expect(screen.queryByText('Ingredients from photo')).toBeNull(),
      );
    },
  );

  it.each(LIMITS)(
    'the AI limit (%s) on photo 2: photo 1’s rows stay, the reason is in its line',
    async (aiSource, text) => {
      stub([found(FLOUR, RYE), quota(aiSource), fail, found(CHEESE)]);
      await view();
      await shoot();
      await screen.findByText('Wheat flour');
      await more();
      const line = await screen.findByRole('alert');
      expect(line.textContent).toContain('Couldn’t recognize photo 2');
      expect(line.textContent).toContain(text);
      expect(screen.getByRole('button', { name: 'Add\u00a0· 2' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).not.toContain(text),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText(CURD.name!)).toBeTruthy();
      expect(screen.getByText('Wheat flour')).toBeTruthy();
    },
  );

  it.each(LIMITS)(
    'the AI limit (%s) in the fridge: says so, «Enter manually» works',
    async (aiSource, text) => {
      stub([quota(aiSource)]);
      const onManual = vi.fn();
      await renderLoaded(
        <I18nProvider>
          <IngredientPhotoSheet
            file={new File(['x'], 'a.jpg', { type: 'image/jpeg' })}
            units="metric"
            fridge={{ items: [], onAdd: vi.fn() }}
            onRetake={() => {}}
            onManual={onManual}
            onClose={() => {}}
          />
        </I18nProvider>,
      );
      expect((await screen.findByRole('alert')).textContent).toContain(text);
      fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
      expect(onManual).toHaveBeenCalled();
    },
  );

  it('50 at most: «won’t fit» rows, «Add the first N», then no «+ Ingredient» (AC-C2)', async () => {
    const big = {
      ...SALAD,
      ingredients: Array.from({ length: 47 }, (_, i) => ({
        ...SALAD.ingredients[0]!,
        name: `Item ${i}`,
      })),
    };
    stub([found(FLOUR, CHEESE, CARROTS, FLOUR, CHEESE)]);
    const onSave = await view(true, big);
    await shoot();
    expect(
      await screen.findByRole('button', { name: 'Add the first 3' }),
    ).toBeTruthy();
    expect(screen.getAllByText('won’t fit')).toHaveLength(2);
    expect(
      screen.getByText(
        'A recipe can have up to 50 ingredients. It already has 47 — the first 3 will fit.',
      ),
    ).toBeTruthy();

    // A row above removed: the next one fits.
    fireEvent.click(screen.getByText('Carrots'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove from list' }),
    );
    await waitFor(() =>
      expect(screen.getAllByText('won’t fit')).toHaveLength(1),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add the first 3' }));
    expect(await screen.findByText('Added 3 ingredients')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ingredient' })).toBeNull();
    expect(
      screen.getByText('A recipe can have up to 50 ingredients'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(
      onSave.mock.calls[0]![0].ingredients.slice(-3).map((r) => r.name),
    ).toEqual(['Wheat flour', CURD.name, 'Wheat flour']);
  });

  it('grams typed by hand drop the «from scale» tag, in the sheet and in the recipe', async () => {
    stub([found(FLOUR, RYE)]);
    await view();
    await shoot();
    const field = await screen.findByRole('textbox', { name: /Wheat flour/ });
    expect(screen.getByText('from scale')).toBeTruthy();
    fireEvent.change(field, { target: { value: '500' } });
    expect(screen.queryByText('from scale')).toBeNull();
    expect(screen.queryByText('estimate')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add\u00a0· 2' }));
    await waitFor(() =>
      expect(screen.queryByText('Ingredients from photo')).toBeNull(),
    );
    expect(screen.getByText('Wheat flour')).toBeTruthy();
    expect(screen.queryByText('from scale')).toBeNull();
    expect(screen.queryByText('estimate')).toBeNull();
  });

  it('micronutrients of a found row go into the recipe for the grams typed (ADR-0063 §2)', async () => {
    stub([
      found(RYE, { ...FLOUR, micros: { fiberG: 15.36, sodiumMg: 10.24 } }),
    ]);
    const onSave = await view();
    await shoot();
    const field = await screen.findByRole('textbox', { name: /Wheat flour/ });
    fireEvent.change(field, { target: { value: '256' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add\u00a0· 2' }));
    await waitFor(() =>
      expect(screen.queryByText('Ingredients from photo')).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const row = onSave.mock.calls[0]![0].ingredients.at(-1)!;
    expect(row).toMatchObject({ name: 'Wheat flour', grams: 256 });
    expect(row.micros!.fiberG).toBeCloseTo(7.68);
    expect(row.micros!.sodiumMg).toBeCloseTo(5.12);
  });

  const EGGS: RecognizedIngredient = {
    ...CARROTS,
    name: 'Eggs',
    grams: 165,
    edible: undefined,
    pieces: 3,
  };

  it('an estimated row with pieces reads «3 pcs ≈ 165 g»; typed grams or the recipe drop it', async () => {
    stub([found(EGGS, { ...CARROTS, pieces: 1 }, { ...FLOUR, pieces: 2 })]);
    await view();
    await shoot();
    expect(await screen.findByText(/^3\spcs \u2248 165\s?g$/)).toBeTruthy();
    expect(screen.getByText(/^1\spc \u00b7 400/)).toBeTruthy();
    // Not an estimate: no pieces.
    expect(screen.queryByText(/^2\spcs/)).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: /Eggs/ }), {
      target: { value: '200' },
    });
    expect(screen.queryByText(/pcs/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add\u00a0· 3' }));
    await waitFor(() =>
      expect(screen.queryByText('Ingredients from photo')).toBeNull(),
    );
    expect(screen.queryByText(/\bpcs?\b/)).toBeNull();
  });

  /** Grams in the dish sheet: the stepper of the opened row, then «Done». */
  const cardGrams = async (name: string, value: string) => {
    fireEvent.click(await screen.findByText(name));
    await screen.findByRole('button', { name: 'Done' });
    const fields = screen.getAllByRole('textbox', {
      name: new RegExp(`Weight of ${name}`),
    });
    fireEvent.change(fields.at(-1)!, { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  };

  it('grams changed in the dish sheet drop «from scale» and «3 pcs ≈», in the sheet and in the recipe', async () => {
    stub([found(FLOUR, EGGS)]);
    await view();
    await shoot();
    expect(await screen.findByText('from scale')).toBeTruthy();
    await cardGrams('Wheat flour', '450');
    await cardGrams('Eggs', '100');
    await waitFor(() => expect(screen.queryByText('from scale')).toBeNull());
    expect(screen.queryByText(/pcs/)).toBeNull();
    expect(screen.queryByText('estimate')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add\u00a0· 2' }));
    await waitFor(() =>
      expect(screen.queryByText('Ingredients from photo')).toBeNull(),
    );
    expect(screen.queryByText('from scale')).toBeNull();
  });

  it('the dish sheet with the same grams keeps «from scale»', async () => {
    stub([found(FLOUR, RYE)]);
    await view();
    await shoot();
    fireEvent.click(await screen.findByText('Wheat flour'));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(await screen.findByText('from scale')).toBeTruthy();
  });

  it('closing the sheet aborts the upload and the recognition, with no error after', async () => {
    const abort = vi.spyOn(AbortController.prototype, 'abort');
    const error = vi.spyOn(console, 'error');
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
      signal = init.signal!;
      return new Promise((_, reject) =>
        signal!.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        ),
      );
    });
    await view();
    await shoot();
    await waitFor(() => expect(signal).toBeDefined());
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(signal!.aborted).toBe(true));
    expect(abort).toHaveBeenCalled();
    expect(screen.queryByText('Couldn’t recognize the photo')).toBeNull();
    expect(error).not.toHaveBeenCalled();
    abort.mockRestore();
    error.mockRestore();
  });

  it('pieces in Russian: «3 шт. ≈ 165 г»', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    stub([found(EGGS, RYE)]);
    await view();
    await shoot('Ингредиент', /Сфотографировать/);
    expect(await screen.findByText(/^3\sшт\. \u2248 165\s?г$/)).toBeTruthy();
  });
});
