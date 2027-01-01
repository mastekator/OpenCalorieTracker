import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  readyLeftG,
  type DishItemInput,
  type Meal,
  type MealInput,
  type MealPatch,
} from '@oct/shared';
import type { ComponentProps } from 'react';
import type { ReadyLeft } from '../../data/DataContext';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { PILAF, PILAF_READY } from '../kitchen/fixtures';
import { MealEditScreen } from './MealEditScreen';
import { CAMPUR_MEAL } from './parts.fixtures';
import { CHEESECAKE, QUESTION_CASES } from './questions.fixtures';

type Props = ComponentProps<typeof MealEditScreen>;

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const { dishes = [], names = [] } = JSON.parse(
        String(init?.body ?? '{}'),
      ) as { dishes?: { name: string }[]; names?: string[] };
      return Response.json([...dishes, ...names].map(() => null));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Cooked with other numbers than the recipe has, the evening before the meal. */
const pot = (over: Partial<ReadyLeft> & { id?: number; day?: number } = {}) => {
  const { id = 7, day = 14, ...rest } = over;
  return {
    dish: {
      ...PILAF_READY,
      id,
      recipeId: PILAF.id,
      per100: { kcal: 200, proteinG: 10, fatG: 10, carbsG: 10 },
      cookedAt: new Date(2026, 10, day, 18).toISOString(),
    },
    leftG: 2100,
    ...rest,
  } satisfies ReadyLeft;
};
const cake = pot();
cake.dish.recipeId = CHEESECAKE.id;

const rice = {
  name: 'Homemade pilaf',
  grams: 300,
  kcal: 390,
  proteinG: 8,
  fatG: 1,
  carbsG: 84,
  confidence: 0.6,
};
const savedMeal = (over: Partial<Meal['items'][number]> = {}) =>
  ({
    id: 5,
    clientId: 'm5',
    eatenAt: new Date(2026, 10, 15, 9).toISOString(),
    tzOffsetMin: 0,
    localDate: '2026-11-15',
    mealType: 'dinner',
    photo: null,
    recalcOffer: false,
    kcal: 498,
    proteinG: 21,
    fatG: 21,
    carbsG: 60,
    items: [
      {
        name: 'Pilaf of mine',
        grams: 300,
        unit: 'g',
        kcal: 498,
        proteinG: 21,
        fatG: 21,
        carbsG: 60,
        source: 'recipe',
        aiProvider: null,
        aiModel: null,
        confidence: null,
        recipeId: PILAF.id,
        barcode: null,
        illustration: 'grains',
        illustrationManual: false,
        ...over,
      },
    ],
  }) as Meal;

async function setup(props: Partial<Props>) {
  const onSave = vi.fn(async (input: MealInput) => void input);
  const onPatch = vi.fn(
    async (patch: Omit<MealPatch, 'editedAt'> | null) => void patch,
  );
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <MealEditScreen
          dishes={[]}
          units="metric"
          recipes={[PILAF]}
          ready={[pot()]}
          onSave={onSave}
          onPatch={onPatch}
          onClose={() => {}}
          now={() => new Date(2026, 10, 15, 13, 24)}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return {
    save: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      const sent = props.meal ? onPatch : onSave;
      await waitFor(() => expect(sent).toHaveBeenCalled());
      return sent.mock.calls[0]![0]?.items as DishItemInput[];
    },
  };
}

const plain = (s: string | null | undefined) => s?.replaceAll('\u00a0', ' ');
const toggle = () => screen.getByRole('switch');
const noToggle = () => expect(screen.queryByRole('switch')).toBeNull();
const isOn = () => toggle().getAttribute('aria-checked') === 'true';
const note = (el = toggle()) =>
  plain(
    document.getElementById(el.getAttribute('aria-describedby')!)!.textContent,
  );
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const weigh = (value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: /^Weight/ }), {
    target: { value },
  });
const left = (items: DishItemInput[], id = 7) =>
  readyLeftG({ id, poolG: 2100 }, items);

describe('a recipe picked while checking a photo is taken from cooked (OCT-1565)', () => {
  it('an answer to the question', async () => {
    const { save } = await setup({
      ...QUESTION_CASES.k7,
      recipes: [CHEESECAKE],
      ready: [cake],
    });
    noToggle();
    fireEvent.click(screen.getByRole('radio', { name: /^My cheesecake/ }));
    expect(isOn()).toBe(true);
    expect(toggle().getAttribute('aria-label')).toBe(
      'From cooked, yesterday: My cheesecake',
    );
    expect(note()).toBe('Uses 150 g. Left: ≈ 5.5 servings · 1,950 g.');
    expect(screen.queryByText('from cooked')).toBeNull();
    const items = await save();
    expect(items[0]).toMatchObject({
      name: 'My cheesecake',
      recipeId: CHEESECAKE.id,
      readyDishId: 7,
      grams: 150,
      kcal: 300,
    });
    expect(left(items)).toBe(1950);
  });

  it('another answer takes the link away', async () => {
    const { save } = await setup({
      ...QUESTION_CASES.k7,
      recipes: [CHEESECAKE],
      ready: [cake],
    });
    fireEvent.click(screen.getByRole('radio', { name: /^My cheesecake/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^Regular/ }));
    noToggle();
    const items = await save();
    expect(items[0]).toMatchObject({ source: 'ai', kcal: 480 });
    expect(items[0]).not.toHaveProperty('readyDishId');
    expect(left(items)).toBe(2100);
  });

  it('«Use the recipe»: the focus goes to the switch, «Undo» brings the estimate back', async () => {
    const { save } = await setup({ dishes: [rice] });
    click('Use the recipe');
    expect(isOn()).toBe(true);
    expect(document.activeElement).toBe(toggle());
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    noToggle();
    click('Use the recipe');
    const items = await save();
    expect(items[0]).toMatchObject({ readyDishId: 7, grams: 300, kcal: 600 });
    expect(left(items)).toBe(1800);
  });

  it('the answer about a whole dish', async () => {
    const grams = CAMPUR_MEAL.dishes.reduce((s, d) => s + d.grams, 0);
    const { save } = await setup({
      ...CAMPUR_MEAL,
      questions: [],
      recipes: [{ ...PILAF, id: 1, name: 'My nasi campur' }],
    });
    fireEvent.click(screen.getByRole('radio', { name: /^My nasi/ }));
    expect(isOn()).toBe(true);
    const items = await save();
    expect(items).toHaveLength(1);
    expect(left(items)).toBe(2100 - grams);
  });

  it('«Find in database» keeps the grams given away', async () => {
    const { save } = await setup({
      meal: savedMeal({
        name: 'Oatmeal',
        source: 'ai',
        recipeId: null,
        givenG: 100,
      }),
      foods: async () => ({ foods: [], more: false }),
      history: async () => [],
    });
    click('Edit Oatmeal');
    click('Find in database');
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'pilaf' },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /^Homemade pilaf/ }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }),
    );
    expect(isOn()).toBe(true);
    expect(note()).toMatch(/^Uses 400 g, including what you gave away\. Left/);
    const items = await save();
    expect(items[0]).toMatchObject({ readyDishId: 7, givenG: 100, kcal: 600 });
    expect(left(items)).toBe(1700);
  });

  it('without a suitable dish everything is as before', async () => {
    const { save } = await setup({
      dishes: [rice],
      // Cooked the day after the meal, and another recipe.
      ready: [pot({ day: 16 }), { ...cake }],
    });
    click('Use the recipe');
    noToggle();
    expect(screen.getByText('recipe')).toBeTruthy();
    const [item] = await save();
    expect(item!.kcal).toBeCloseTo(498, 0);
    expect(item).not.toHaveProperty('readyDishId');
  });

  it('one pot is enough for one row, not for two', async () => {
    const { save } = await setup({
      dishes: [rice, { ...rice }],
      ready: [pot({ leftG: 400 }), pot({ id: 8, day: 15, leftG: 350 })],
    });
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Use the recipe' })[0]!,
    );
    click('Use the recipe');
    const items = await save();
    expect(items.map((i) => i.readyDishId)).toEqual([7, 8]);
  });

  it('a drink entry takes nothing from cooked', async () => {
    await setup({
      dishes: [{ ...rice, unit: 'ml', drink: true }],
      waterEnabled: true,
    });
    click('Use the recipe');
    noToggle();
  });
});

describe('the «From cooked» switch (ADR-0095 §3)', () => {
  it('off and on: the numbers change, the name, weight and given grams stay', async () => {
    const { save } = await setup({
      meal: savedMeal({ readyDishId: 7, givenG: 150, kcal: 600 }),
    });
    expect(note()).toBe(
      'Uses 450 g, including what you gave away. Left: ≈ 4.5 servings · 1,650 g.',
    );
    fireEvent.click(toggle());
    expect(isOn()).toBe(false);
    expect(note()).toBe('Not used. Left: ≈ 6 servings · 2,100 g.');
    expect(screen.getByText('recipe')).toBeTruthy();
    expect(plain(document.querySelector('.dish-row__kcal')!.textContent)).toBe(
      '498 kcal',
    );
    fireEvent.click(toggle());
    expect(plain(document.querySelector('.dish-row__kcal')!.textContent)).toBe(
      '600 kcal',
    );
    fireEvent.click(toggle());
    const [item] = await save();
    expect(item).toMatchObject({
      name: 'Pilaf of mine',
      grams: 300,
      givenG: 150,
      recipeId: PILAF.id,
    });
    expect(item).not.toHaveProperty('readyDishId');
  });

  it('an entry saved before can be taken from cooked, with what was given away', async () => {
    const { save } = await setup({ meal: savedMeal({ givenG: 150 }) });
    expect(isOn()).toBe(false);
    fireEvent.click(toggle());
    const items = await save();
    expect(items[0]).toMatchObject({
      name: 'Pilaf of mine',
      grams: 300,
      givenG: 150,
      readyDishId: 7,
    });
    expect(left(items)).toBe(1650);
  });

  it('the same pot comes back after a weight edit', async () => {
    await setup({
      dishes: [rice],
      ready: [pot({ leftG: 400 }), pot({ id: 8, day: 15 })],
    });
    click('Use the recipe');
    weigh('500');
    fireEvent.click(toggle());
    expect(note()).toBe('Not used. Left: ≈ 1 serving · 400 g.');
    fireEvent.click(toggle());
    expect(note()).toBe(
      'More than is left (≈ 1 serving · 400 g). The dish will be finished.',
    );
  });

  it('a saved portion that finished the dish does not warn until it is edited', async () => {
    await setup({
      meal: savedMeal({ readyDishId: 7 }),
      ready: [],
      pots: [pot({ leftG: 250 })],
    });
    expect(note()).toBe('Uses 300 g. Nothing left.');
    weigh('310');
    expect(note()).toMatch(/^More than is left/);
    weigh('250');
    expect(note()).toBe('Uses 250 g. Nothing left.');
  });

  it('names another person’s fridge', async () => {
    await setup({
      dishes: [rice],
      ready: [pot({ person: 5, whose: 'Anna', shared: true })],
    });
    click('Use the recipe');
    expect(note()).toMatch(/^Fridge: Anna Uses 300 g\./);
  });

  it('thrown out: only the badge', async () => {
    await setup({ meal: savedMeal({ readyDishId: 7 }), ready: [] });
    noToggle();
    expect(screen.getByText('from cooked')).toBeTruthy();
  });

  it('«Same as last time» leaves no link', async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      const { dishes = [] } = JSON.parse(String(init?.body)) as {
        dishes?: unknown[];
      };
      return Response.json(
        dishes.map(() => ({
          mealId: 1,
          eatenAt: '2026-11-10T12:00:00Z',
          grams: 200,
          kcal: 260,
          proteinG: 5,
          fatG: 1,
          carbsG: 56,
          illustration: 'grains',
        })),
      );
    });
    const { save } = await setup({
      ...QUESTION_CASES.k7,
      recipes: [CHEESECAKE],
      ready: [cake],
    });
    const hint = await screen.findByRole('button', {
      name: /same as last time/i,
    });
    expect(hint).toBeTruthy();
    fireEvent.click(hint);
    noToggle();
    const [item] = await save();
    expect(item).toMatchObject({ source: 'history' });
    expect(item).not.toHaveProperty('readyDishId');
    expect(within(document.body).queryByText('from cooked')).toBeNull();
  });
});
