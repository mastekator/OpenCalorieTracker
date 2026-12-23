import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { IngredientsRecognition, Product, Units } from '@oct/shared';
import { ApiError } from '../../api/client';
import type { BarcodePhoto } from '../BarcodeField/BarcodeField';
import type { BarcodeResult } from '../../data/products';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { BASIS_KEY, ManualDishSheet } from './ManualDishSheet';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
});
afterEach(cleanup);

async function setup(
  units: Units = 'metric',
  lookup?: (code: string) => Promise<BarcodeResult>,
  microsEnabled?: boolean,
) {
  const onAdd = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <ManualDishSheet
        units={units}
        onAdd={onAdd}
        onClose={() => {}}
        lookup={lookup}
        microsEnabled={microsEnabled}
      />
    </I18nProvider>,
  );
  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const add = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  return { onAdd, type, add };
}

const fill = (type: (l: RegExp, v: string) => void, kcal = '100') => {
  type(/^Name/, 'Cottage cheese');
  type(/^Weight/, '250');
  type(/^Calories ·/, kcal);
};

describe('ManualDishSheet', () => {
  it('OCT-819: optional fiber per 100 g or per serving goes to micros.fiberG; a bad one is an error', async () => {
    const { onAdd, type, add } = await setup('metric', undefined, true);
    fill(type);
    add();
    expect(onAdd.mock.calls[0]![0]).not.toHaveProperty('micros');
    type(/^Fiber/, '2,4');
    add();
    expect(onAdd.mock.calls[1]![0].micros).toEqual({ fiberG: 6 });
    fireEvent.click(screen.getByRole('radio', { name: 'Per serving' }));
    add();
    expect(onAdd.mock.calls[2]![0].micros).toEqual({ fiberG: 2.4 });
    type(/^Fiber/, '300');
    add();
    expect(onAdd).toHaveBeenCalledTimes(3);
    expect(
      screen.getByText('Too much for one dish — check the number'),
    ).toBeTruthy();
  });

  it('requires the name, weight and calories (AC-5.2)', async () => {
    const { onAdd, add } = await setup();
    add();
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a name')).toBeTruthy();
    expect(screen.getByText('Enter the weight')).toBeTruthy();
    expect(screen.getByText('Enter calories')).toBeTruthy();
    expect(screen.queryByText('Enter a number, like 12.5')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Name/));
  });

  it('per 100 g: 100 kcal × 250 g = 250 kcal, empty macros are 0 (AC-5.3)', async () => {
    const { onAdd, type, add } = await setup();
    fill(type);
    expect(screen.getByText('Total for 250 g: 250 kcal')).toBeTruthy();
    add();
    expect(onAdd).toHaveBeenCalledWith({
      name: 'Cottage cheese',
      grams: 250,
      kcal: 250,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
  });

  it('per serving: 250 g / 400 kcal = 400 kcal, and the choice is remembered (AC-5.3)', async () => {
    const { onAdd, type, add } = await setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Per serving' }));
    fill(type, '400');
    expect(screen.queryByText(/^Total for/)).toBeNull();
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({ grams: 250, kcal: 400 });
    expect(localStorage.getItem(BASIS_KEY)).toBe('portion');
    cleanup();
    await setup();
    expect(
      screen
        .getByRole('radio', { name: 'Per serving' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('takes «12,5» and «12.5», «abc» is an error (AC-5.4)', async () => {
    const { onAdd, type, add } = await setup();
    fill(type, '12,5');
    type(/^Protein/, '12.5');
    type(/^Fat/, 'abc');
    fireEvent.blur(screen.getByLabelText(/^Fat/));
    expect(screen.getByText('Enter a number, like 12.5')).toBeTruthy();
    add();
    expect(onAdd).not.toHaveBeenCalled();
    type(/^Fat/, '');
    add();
    // 12.5 kcal and 12.5 g protein per 100 g × 250 g
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      kcal: 31.3,
      proteinG: 31.3,
    });
  });

  it('empty kcal asks for calories, «abc» for a number, a number clears it', async () => {
    const { type } = await setup();
    const kcal = () => screen.getByLabelText(/^Calories ·/);
    fireEvent.blur(kcal());
    expect(screen.getByText('Enter calories')).toBeTruthy();
    type(/^Calories ·/, 'abc');
    expect(screen.getByText('Enter a number, like 12.5')).toBeTruthy();
    expect(screen.queryByText('Enter calories')).toBeNull();
    type(/^Calories ·/, '120');
    expect(screen.queryByText('Enter a number, like 12.5')).toBeNull();
    expect(kcal().getAttribute('aria-invalid')).not.toBe('true');
  });

  it('names only ounces in the weight error for US units', async () => {
    const { type, add } = await setup('us');
    type(/^Weight/, '500');
    add();
    expect(screen.getByText('Weight from 0.1 to 176.4 oz')).toBeTruthy();
    expect(screen.queryByText(/5000 g/)).toBeNull();
  });

  it('grams by default: no unit on the dish (ADR-0038 §3)', async () => {
    const { onAdd, type, add } = await setup();
    expect(
      screen.getByRole('radio', { name: 'Grams' }).getAttribute('aria-checked'),
    ).toBe('true');
    fill(type);
    add();
    expect(onAdd.mock.calls[0]![0]).not.toHaveProperty('unit');
  });

  it('«ml»: volume per 100 ml, the dish comes with unit ml (AC-1)', async () => {
    const { onAdd, type, add } = await setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Milliliters' }));
    add();
    expect(screen.getByText('Enter the volume')).toBeTruthy();
    type(/^Name/, 'Kefir');
    type(/^Volume/, '6000');
    expect(screen.getByText('Volume 1–5,000 ml')).toBeTruthy();
    type(/^Volume/, '250');
    type(/^Calories ·/, '40');
    expect(screen.getByRole('radio', { name: 'Per 100 ml' })).toBeTruthy();
    expect(screen.getByText('Total for 250 ml: 100 kcal')).toBeTruthy();
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      name: 'Kefir',
      grams: 250,
      unit: 'ml',
      kcal: 100,
    });
  });

  it('US «ml»: fluid ounces to millilitres, fl oz in the error', async () => {
    const { onAdd, type, add } = await setup('us');
    fireEvent.click(screen.getByRole('radio', { name: 'Milliliters' }));
    type(/^Name/, 'Juice');
    type(/^Volume/, '200');
    type(/^Calories ·/, '45');
    add();
    expect(screen.getByText('Volume 0.1–169 fl oz')).toBeTruthy();
    type(/^Volume/, '10');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      grams: 295.7,
      unit: 'ml',
    });
  });

  it('warns when macros disagree by more than 30 %, and still adds', async () => {
    const { onAdd, type, add } = await setup();
    fill(type, '100');
    expect(screen.queryByText(/Macros add up/)).toBeNull(); // kcal alone is no mismatch
    type(/^Protein/, '20');
    type(/^Fat/, '10'); // 20×4 + 10×9 = 170 kcal vs 100
    expect(screen.getByText(/Macros add up to about 170 kcal/)).toBeTruthy();
    add();
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('refuses totals over the API limits: 900 kcal/100 g × 2000 g', async () => {
    const { onAdd, type, add } = await setup();
    type(/^Name/, 'Nuts');
    type(/^Weight/, '2000');
    type(/^Calories ·/, '900');
    add();
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByText(/Too much for one dish/)).toBeTruthy();
  });

  it('converts ounces to grams', async () => {
    const { onAdd, type, add } = await setup('us');
    type(/^Name/, 'Yogurt');
    type(/^Weight/, '10');
    type(/^Calories ·/, '100');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      grams: 283.5,
      kcal: 283.5,
    });
  });
});

const YOGURT: Product = {
  code: '4006381333931',
  name: 'Greek yogurt',
  brand: null,
  kcal100: 66,
  protein100: 8,
  fat100: 2,
  carbs100: 4,
  per: 'g',
  servingG: 140,
  servingText: null,
};

describe('ManualDishSheet: barcode (OCT-313 §3)', () => {
  const find = (code: string) => {
    const field = screen.getByLabelText('Barcode');
    fireEvent.change(field, { target: { value: code } });
    fireEvent.keyDown(field, { key: 'Enter' });
  };

  it('Enter finds the product: «How much you ate» instead of the weight and per 100 g, the barcode is added', async () => {
    const lookup = vi.fn(async () => ({
      product: YOGURT,
      from: 'off' as const,
      off: 'found' as const,
    }));
    const { onAdd, type, add } = await setup('metric', lookup);
    type(/^Name/, 'My yogurt');
    type(/^Calories ·/, '500');
    find('4006381-333931');
    await screen.findByText('Found in Open Food Facts — check the amount.');
    expect(lookup).toHaveBeenCalledWith(
      '4006381333931',
      expect.any(AbortSignal),
    );
    expect(screen.getByRole('radiogroup', { name: 'Count by' })).toBeTruthy();
    expect(screen.queryByLabelText(/^Calories ·/)).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Per serving' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Unit' })).toBeNull();
    add();
    // The found product beats calories typed by hand; a typed name stays.
    expect(onAdd).toHaveBeenCalledWith({
      barcode: '4006381333931',
      name: 'My yogurt',
      grams: 140,
      unit: undefined,
      kcal: 92.4,
      proteinG: 11.2,
      fatG: 2.8,
      carbsG: 5.6,
      amount: { mode: 'serving', value: 1 },
      pack: {},
      product: YOGURT,
    });
  });

  it('a product carries its micros per 100 scaled to the amount (ADR-0053 §3)', async () => {
    const lookup = async () =>
      ({
        product: { ...YOGURT, micros: { calciumMg: 100 } },
        from: 'off',
        off: 'found',
      }) as const;
    const { onAdd, add } = await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found in Open Food Facts — check the amount.');
    add();
    expect(onAdd.mock.calls[0]![0].micros).toEqual({ calciumMg: 140 });
  });

  it('a name typed while the lookup runs is kept', async () => {
    let answer!: (r: BarcodeResult) => void;
    const lookup = () => new Promise<BarcodeResult>((r) => (answer = r));
    const { onAdd, type, add } = await setup('metric', lookup);
    find('4006381333931');
    type(/^Name/, 'My yogurt');
    answer({ product: YOGURT, from: 'off', off: 'found' });
    await screen.findByText('Found in Open Food Facts — check the amount.');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({ name: 'My yogurt' });
  });

  it('the grams follow the picked amount, a typed package weight goes up as pack', async () => {
    const lookup = async () =>
      ({ product: YOGURT, from: 'mine', off: 'skipped' }) as const;
    const { onAdd, type, add } = await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found your product — check the amount.');
    fireEvent.click(screen.getByRole('button', { name: 'Add package weight' }));
    type(/^Package weight/, '400');
    fireEvent.click(screen.getByRole('radio', { name: 'Package' }));
    fireEvent.click(screen.getByRole('button', { name: '½' }));
    // The result line follows the amount (mockup 5.1).
    screen.getByText('132 kcal');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      name: 'Greek yogurt',
      grams: 200,
      kcal: 132,
      amount: { mode: 'pack', value: 0.5 },
      pack: { packG: 400 },
    });
  });

  it('a product with kcal but no serving or package starts at 100 g', async () => {
    const lookup = async () =>
      ({
        product: { ...YOGURT, servingG: null },
        from: 'off',
        off: 'found',
      }) as const;
    const { onAdd, add } = await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found in Open Food Facts — check the amount.');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      grams: 100,
      kcal: 66,
      amount: { mode: 'weight', value: 100 },
    });
  });

  it('another code: the hand form is back', async () => {
    const lookup = async () =>
      ({ product: YOGURT, from: 'local', off: 'skipped' }) as const;
    await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found on this phone — check the amount.');
    fireEvent.change(screen.getByLabelText('Barcode'), {
      target: { value: '5000112637922' },
    });
    expect(screen.queryByRole('radiogroup', { name: 'Count by' })).toBeNull();
    expect(screen.getByLabelText(/^Calories ·/)).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Unit' })).toBeTruthy();
  });

  it('a known package weight fills the whole package (AC-3.8)', async () => {
    const lookup = async () =>
      ({
        product: { ...YOGURT, packG: 400 },
        from: 'off',
        off: 'found',
      }) as const;
    const { onAdd, add } = await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found in Open Food Facts — check the amount.');
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({ grams: 400, kcal: 264 });
  });

  it('a product per ml: its unit, no g / ml switch (AC-3)', async () => {
    const lookup = async () =>
      ({
        product: { ...YOGURT, name: 'Orange juice', per: 'ml', servingG: 250 },
        from: 'off',
        off: 'found',
      }) as const;
    const { onAdd, add } = await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText('Found in Open Food Facts — check the amount.');
    expect(screen.queryByRole('radiogroup', { name: 'Unit' })).toBeNull();
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      name: 'Orange juice',
      grams: 250,
      unit: 'ml',
    });
  });

  it('not found: says so and moves focus to the name', async () => {
    const lookup = async () =>
      ({ product: null, from: null, off: 'disabled' }) as const;
    await setup('metric', lookup);
    find('4006381333931');
    await screen.findByText(
      'Not in your products. Open Food Facts lookup is off — you can turn it on in Integrations.',
    );
    expect(document.activeElement).toBe(screen.getByLabelText(/^Name/));
  });

  describe('not found: package weight and pieces (OCT-419)', () => {
    const missing = async () =>
      ({ product: null, from: null, off: 'missing' }) as const;
    const notFound = async (units: Units = 'metric') => {
      const s = await setup(units, missing);
      find('4006381333931');
      await screen.findByLabelText(/^Package weight/);
      fill(s.type);
      return s;
    };
    const pieces = /^How many pieces/;

    it('are optional: the dish comes without pack', async () => {
      const { onAdd, add } = await notFound();
      add();
      expect(onAdd.mock.calls[0]![0]).not.toHaveProperty('pack');
    });

    it.each([
      [/^Package weight/, '0', 'Weight 1–5,000 g'],
      [/^Package weight/, '6000', 'Weight 1–5,000 g'],
      [pieces, '2,5', 'A whole number, 1–1,000'],
      [pieces, '0', 'A whole number, 1–1,000'],
    ])('%s «%s» is an error and blocks «Add»', async (label, value, err) => {
      const { onAdd, type, add } = await notFound();
      type(label, value);
      add();
      expect(screen.getByText(err)).toBeTruthy();
      expect(onAdd).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(screen.getByLabelText(label));
    });

    it('valid values go up as pack', async () => {
      const { onAdd, type, add } = await notFound();
      type(/^Package weight/, '400');
      type(pieces, '12');
      add();
      expect(onAdd.mock.calls[0]![0]).toMatchObject({
        barcode: '4006381333931',
        pack: { packG: 400, pieces: 12 },
      });
    });

    it('US units: ounces to whole grams', async () => {
      const { onAdd, type, add } = await notFound('us');
      type(/^Weight/, '8');
      type(/^Package weight/, '16');
      add();
      expect(onAdd.mock.calls[0]![0].pack).toEqual({ packG: 454 });
    });

    it('hidden once the code changes', async () => {
      await notFound();
      fireEvent.change(screen.getByLabelText('Barcode'), {
        target: { value: '400638133393' },
      });
      expect(screen.queryByLabelText(/^Package weight/)).toBeNull();
    });
  });

  it('a wrong code is an error on «Find» and on «Add»', async () => {
    const lookup = vi.fn();
    const { onAdd, add } = await setup('metric', lookup);
    find('12345');
    expect(screen.getByText('A barcode has 8 to 14 digits')).toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
    find('4006381333932');
    add();
    expect(onAdd).not.toHaveBeenCalled();
    expect(
      screen.getByText('This barcode is not valid — check the digits'),
    ).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Barcode'));
  });

  it('offline and Open Food Facts down have their own texts', async () => {
    let off: BarcodeResult['off'] = 'offline';
    await setup('metric', async () => ({ product: null, from: null, off }));
    find('4006381333931');
    await screen.findByText(/^Offline we only search products/);
    off = 'down';
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await screen.findByText(/^Open Food Facts didn’t respond/);
  });

  it('opens with the photo’s barcode and says it was not found (3.4)', async () => {
    await renderLoaded(
      <I18nProvider>
        <ManualDishSheet
          units="metric"
          onAdd={() => {}}
          onClose={() => {}}
          lookup={vi.fn()}
          barcode="4006381333931"
          photoNotFound="admin"
        />
      </I18nProvider>,
    );
    expect((screen.getByLabelText('Barcode') as HTMLInputElement).value).toBe(
      '4006381333931',
    );
    expect(
      screen.getByText(/We couldn’t find the barcode from the photo/)
        .textContent,
    ).toContain('Turn on AI to read labels.');
  });

  it('no lookup: no barcode field', async () => {
    await setup();
    expect(screen.queryByLabelText('Barcode')).toBeNull();
  });
});

describe('ManualDishSheet: the camera in «Barcode» (OCT-1025)', () => {
  const item = (product?: Product) => ({
    name: 'Greek yogurt',
    grams: 140,
    kcal: 92.4,
    proteinG: 11.2,
    fatG: 2.8,
    carbsG: 5.6,
    per100: { kcal: 66, proteinG: 8, fatG: 2, carbsG: 4 },
    weight: 'barcode' as const,
    source: 'barcode' as const,
    barcode: product?.code,
    product,
  });
  const lookup = async (): Promise<BarcodeResult> => ({
    product: null,
    from: null,
    off: 'missing',
  });

  async function open(photo: BarcodePhoto | undefined, blankAmount?: boolean) {
    const onAdd = vi.fn();
    const onClose = vi.fn();
    const view = await renderLoaded(
      <I18nProvider>
        <ManualDishSheet
          units="metric"
          onAdd={onAdd}
          onClose={onClose}
          lookup={lookup}
          barcodePhoto={photo}
          blankAmount={blankAmount}
        />
      </I18nProvider>,
    );
    const shoot = () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Photograph the package' }),
      );
      fireEvent.change(document.querySelector('input[type="file"]')!, {
        target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
      });
    };
    const add = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    return { onAdd, shoot, add, view };
  }
  const barcode = () =>
    (screen.getByLabelText('Barcode') as HTMLInputElement).value;

  it('no photo reader: no camera, «Find» as before', async () => {
    await open(undefined);
    expect(
      screen.queryByRole('button', { name: 'Photograph the package' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Find' })).toBeTruthy();
  });

  it('a found product fills the form as typed digits do; typing digits swaps the camera for «Find»', async () => {
    const photo = vi.fn(async () => ({ items: [item(YOGURT)] }));
    const { onAdd, shoot, add } = await open(photo);
    shoot();
    await screen.findByText(
      'Found by the barcode on the photo — check the amount.',
    );
    expect(photo).toHaveBeenCalledWith(
      expect.any(File),
      expect.any(AbortSignal),
    );
    expect(barcode()).toBe('4006381333931');
    expect(screen.getByRole('radiogroup', { name: 'Count by' })).toBeTruthy();
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      barcode: '4006381333931',
      name: 'Greek yogurt',
      product: YOGURT,
    });
    expect(screen.getByRole('button', { name: 'Find' })).toBeTruthy();
  });

  it('nothing read, several products, offline: a note, the digits can still be typed', async () => {
    let answer: () => Promise<IngredientsRecognition> = async () => ({
      items: [],
    });
    const { shoot } = await open(() => answer());
    shoot();
    await screen.findByText(
      'Couldn’t read the package. Shoot closer or type the digits.',
    );
    answer = async () => ({ items: [item(YOGURT), item(YOGURT)] });
    shoot();
    await screen.findByText(
      'There are several products in the photo. Shoot just one.',
    );
    answer = () => Promise.reject(new ApiError(0, 'network'));
    shoot();
    await screen.findByText(
      'The photo wasn’t sent. Try again once you’re online.',
    );
    fireEvent.change(screen.getByLabelText('Barcode'), {
      target: { value: '4006381333931' },
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Find' })).toBeTruthy();
  });

  it.each([
    ['server', 'The AI provider’s limit is reached. Try later'],
    ['own_key', 'Your key’s limit is used up'],
  ] as const)(
    'the AI limit (%s): says so, the typed code stays and «Find» works',
    async (aiSource, text) => {
      await open(() =>
        Promise.reject(new ApiError(429, 'ai_quota_exceeded', { aiSource })),
      );
      fireEvent.change(screen.getByLabelText('Barcode'), {
        target: { value: '400638' },
      });
      // Typed digits swap the camera for «Find»; the picker may still answer.
      fireEvent.change(document.querySelector('input[type="file"]')!, {
        target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
      });
      await screen.findByText(text);
      expect(barcode()).toBe('400638');
      fireEvent.change(screen.getByLabelText('Barcode'), {
        target: { value: '4006381333931' },
      });
      expect(screen.queryByText(text)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Find' }));
      await screen.findByText(
        'Not in your products or Open Food Facts. Fill it in — we’ll remember the product with this barcode.',
      );
    },
  );

  it('read but not in the base: the code stays in the field, the package fields open', async () => {
    const { shoot } = await open(async () => ({
      items: [],
      missed: [{ code: '4006381333931', status: 'missing' as const }],
    }));
    shoot();
    await screen.findByText(
      'We read barcode 4006381333931, but it isn’t in the open database. Fill it in from the package — next time we’ll find it.',
    );
    expect(barcode()).toBe('4006381333931');
    expect(screen.getByLabelText(/^Package weight/)).toBeTruthy();
  });

  it('closing the sheet while reading aborts it, nothing is filled', async () => {
    let signal!: AbortSignal;
    let answer!: (r: IngredientsRecognition) => void;
    const { shoot, view } = await open((_, s) => {
      signal = s;
      return new Promise((r) => (answer = r));
    });
    shoot();
    expect(
      (screen.getByLabelText('Barcode') as HTMLInputElement).placeholder,
    ).toBe('Reading the package…');
    view.unmount();
    expect(signal.aborted).toBe(true);
    answer({ items: [item(YOGURT)] });
  });

  it('recipe: a found product opens with the weight empty, «Add» waits for it, modes never get 0', async () => {
    const pack = { ...YOGURT, packG: 400 };
    const { onAdd, shoot, add } = await open(
      async () => ({ items: [item(pack)] }),
      true,
    );
    shoot();
    await screen.findByText(
      'Found by the barcode on the photo — enter the weight.',
    );
    const grams = () =>
      document.querySelector<HTMLInputElement>('.portion__grams input');
    expect(grams()!.value).toBe('');
    expect(screen.getByText(/Package: 400/)).toBeTruthy();
    add();
    expect(onAdd).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(grams());
    fireEvent.click(screen.getByRole('radio', { name: 'Package' }));
    expect(screen.queryByText(/NaN/)).toBeNull();
    add();
    expect(onAdd.mock.calls[0]![0].grams).toBeGreaterThan(0);
  });

  it('recipe: digits found → «enter the weight» (OCT-1057)', async () => {
    const found = async (): Promise<BarcodeResult> => ({
      product: YOGURT,
      from: 'off',
      off: 'found',
    });
    await renderLoaded(
      <I18nProvider>
        <ManualDishSheet
          units="metric"
          onAdd={vi.fn()}
          onClose={vi.fn()}
          lookup={found}
          blankAmount
        />
      </I18nProvider>,
    );
    const field = screen.getByLabelText('Barcode');
    fireEvent.change(field, { target: { value: '4006381333931' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await screen.findByText('Found in Open Food Facts — enter the weight.');
  });
});
