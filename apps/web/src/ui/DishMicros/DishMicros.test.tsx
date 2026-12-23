import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DishMicros } from './DishMicros';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

describe('DishMicros', () => {
  it('a partly known recipe value shows «≥», read as «at least» (ADR-0063 §1)', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="recipe"
          amount="350 g"
          micros={{ fiberG: 5.2, ironMg: 4, known: { fiberG: 0.8 } }}
        />
      </I18nProvider>,
    );
    const fiber = (await screen.findByText('Fiber')).nextElementSibling!;
    expect(fiber.textContent).toBe('≥ 5.2 gat least 5.2 g');
    expect(screen.getByText('Iron').nextElementSibling!.textContent).toBe(
      '4 mg',
    );
  });

  const show = async (
    props: Partial<Parameters<typeof DishMicros>[0]> & { source: string },
  ) => {
    render(
      <I18nProvider>
        <DishMicros amount="120 g" {...props} />
      </I18nProvider>,
    );
    await screen.findByText('Fiber');
  };
  const cell = (name: string) =>
    screen.getByText(name).nextElementSibling!.textContent;

  it.each(['ai', 'history', 'manual'])(
    'ADR-0074: a photo estimate shows by its mark, source %s',
    async (source) => {
      await show({
        source,
        micros: { fiberG: 3.1, sodiumMg: 1.2, potassiumMg: 429.6, photo: {} },
      });
      screen.getByText(/^How it was counted: estimated from the photo/);
      expect(cell('Fiber')).toBe('≈\u00a03.1\u00a0gabout 3.1\u00a0g');
      expect(cell('Potassium')).toBe('≈\u00a0430\u00a0mgabout 430\u00a0mg');
      const salt = screen.getByText('added salt not included').closest('dt')!;
      expect(salt.textContent).toContain('Sodium');
      expect(salt.nextElementSibling!.textContent).toBe(
        '≥\u00a01.2\u00a0mgat least 1.2\u00a0mg',
      );
      expect(screen.getAllByText('no data')).toHaveLength(5);
      expect(screen.queryByText(/no estimate from the photo/)).toBeNull();
    },
  );

  it('only the model’s fiber, or nothing: how to get the rest', async () => {
    await show({ source: 'ai', micros: { fiberG: 4 } });
    expect(cell('Fiber')).toContain('≈');
    screen.getByText(/^There’s no estimate from the photo/);
    cleanup();
    await show({ source: 'ai' });
    expect(screen.getAllByText('no data')).toHaveLength(8);
    screen.getByText(/^There’s no estimate from the photo/);
  });

  describe('a composite dish: what it was counted from (OCT-1270)', () => {
    const items = [
      { name: 'Broth', grams: 110, known: false },
      { name: 'Carrot', grams: 30, known: true },
      { name: 'Sauce', grams: 20, known: false },
      { name: 'Noodles', grams: 160, known: true },
      { name: 'Pepper', grams: 0.3, known: true },
    ];
    const partial = {
      // The model's fiber has no share: it must not read as 100 %.
      fiberG: 3,
      ironMg: 3.6,
      vitCMg: 50,
      known: { ironMg: 0.7, vitCMg: 0.55 },
      photo: { items },
    };
    const rows = () =>
      screen.queryAllByRole('listitem').map((li) => li.textContent);

    it('counted by grams first, then the rest marked; the share; read-only', async () => {
      const before = structuredClone(items);
      await show({ source: 'ai', micros: partial, onPack: () => {} });
      screen.getByText(/AI identified the ingredients/);
      expect(rows()).toEqual([
        'Noodles160\u00a0g',
        'Carrot30\u00a0g',
        'Pepper<1\u00a0g',
        'Broth110\u00a0g\u00a0· not counted',
        'Sauce20\u00a0g\u00a0· not counted',
      ]);
      screen.getByText(/^70% of the dish is counted/);
      expect(screen.queryByRole('button')).toBeNull();
      expect(items).toEqual(before);
    });

    it('ounces in US units', async () => {
      await show({ source: 'ai', micros: partial, units: 'us' });
      expect(rows().slice(0, 3)).toEqual([
        'Noodles5.6\u00a0oz',
        'Carrot1.1\u00a0oz',
        'Pepper<0.1\u00a0oz',
      ]);
    });

    it('no share when all are counted, or when only the model’s fiber is there', async () => {
      await show({
        source: 'ai',
        micros: {
          ironMg: 3,
          // A gap of the food itself, not of the ingredients.
          known: { ironMg: 0.8 },
          photo: { items: items.filter((i) => i.known) },
        },
      });
      expect(rows()).toHaveLength(3);
      expect(screen.queryByText(/of the dish is counted/)).toBeNull();
      cleanup();
      await show({ source: 'ai', micros: { fiberG: 3, photo: { items } } });
      expect(screen.queryByText(/of the dish is counted/)).toBeNull();
    });

    it('almost everything counted is never «100 %»', async () => {
      await show({
        source: 'ai',
        micros: { ironMg: 3, known: { ironMg: 0.998 }, photo: { items } },
      });
      screen.getByText(/^99% of the dish is counted/);
    });

    it('a plain food has no list; a package value hides it, the rest stays an estimate', async () => {
      await show({ source: 'ai', micros: { ironMg: 3, photo: {} } });
      screen.getByText(/AI identified the food/);
      expect(rows()).toEqual([]);
      cleanup();
      await show({
        source: 'manual',
        micros: { ...partial, vitCMg: 40, label: ['vitCMg'] },
      });
      expect(rows()).toEqual([]);
      expect(screen.queryByText(/of the dish is counted/)).toBeNull();
      screen.getByText(/AI identified the ingredients/);
      expect(cell('Iron')).toContain('≈');
    });
  });

  it('every known key from the package beats the photo: no sign, no «estimated»', async () => {
    await show({
      source: 'manual',
      micros: { sodiumMg: 90, label: ['sodiumMg'], photo: {} },
    });
    expect(cell('Sodium')).toBe('90\u00a0mg');
    expect(screen.queryByText(/photo|added salt/)).toBeNull();
  });

  it('every known key from the package: one line, no tags (ADR-0064 §2)', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="500 ml"
          micros={{ vitCMg: 100, sodiumMg: 20, label: ['vitCMg', 'sodiumMg'] }}
        />
      </I18nProvider>,
    );
    expect(
      await screen.findByText('Vitamins and minerals: from the label'),
    ).toBeTruthy();
    expect(screen.queryByText('from the label')).toBeNull();
  });

  it('some keys from the package: a tag on each of them only', async () => {
    render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="500 ml"
          micros={{ vitCMg: 100, sodiumMg: 20, label: ['vitCMg'] }}
        />
      </I18nProvider>,
    );
    const vitC = (await screen.findByText('Vitamin C')).nextElementSibling!;
    expect(vitC.textContent).toBe('100\u00a0mg from the label');
    expect(screen.getByText('Sodium').nextElementSibling!.textContent).toBe(
      '20\u00a0mg',
    );
    expect(
      screen.queryByText('Vitamins and minerals: from the label'),
    ).toBeNull();
    expect(
      screen.getByText('How it was counted: Open Food Facts'),
    ).toBeTruthy();
  });

  it('«From the package» only with the entry on, for barcode, label and hand-typed dishes', async () => {
    const m = { fiberG: 1 };
    const { rerender } = render(
      <I18nProvider>
        <DishMicros source="barcode" amount="100 g" micros={m} />
      </I18nProvider>,
    );
    await screen.findByText('Fiber');
    expect(screen.queryByRole('button')).toBeNull();
    for (const source of ['ai', 'food', 'recipe']) {
      rerender(
        <I18nProvider>
          <DishMicros
            source={source}
            amount="100 g"
            micros={m}
            onPack={() => {}}
          />
        </I18nProvider>,
      );
      expect(screen.queryByRole('button')).toBeNull();
    }
    for (const source of ['barcode', 'label', 'manual']) {
      rerender(
        <I18nProvider>
          <DishMicros
            source={source}
            amount="100 g"
            micros={m}
            onPack={() => {}}
          />
        </I18nProvider>,
      );
      screen.getByRole('button', { name: 'Add from the package' });
    }
  });

  it('all eight known: «Edit» with a package value, none when all came from elsewhere', async () => {
    const all = {
      fiberG: 1,
      sodiumMg: 1,
      potassiumMg: 1,
      calciumMg: 1,
      ironMg: 1,
      magnesiumMg: 1,
      vitCMg: 1,
      vitDMcg: 1,
    };
    const { rerender } = render(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="100 g"
          micros={all}
          onPack={() => {}}
        />
      </I18nProvider>,
    );
    await screen.findByText('Fiber');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(
      <I18nProvider>
        <DishMicros
          source="barcode"
          amount="100 g"
          micros={{ ...all, label: ['vitCMg'] }}
          onPack={() => {}}
        />
      </I18nProvider>,
    );
    screen.getByRole('button', { name: 'Edit from the package' });
  });
});
