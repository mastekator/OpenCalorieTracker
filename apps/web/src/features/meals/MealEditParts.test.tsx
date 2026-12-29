import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import type {
  DishItemInput,
  Meal,
  MealInput,
  PreviousWhole,
} from '@oct/shared';
import { isDirty } from '../../app/dirty';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { illustrationLabel } from '../../ui/DishIllustration/DishIllustration';
import { ToastProvider } from '../../ui/Toast/Toast';
import { MealEditScreen } from './MealEditScreen';
import { BOWL_MEAL, CAMPUR_MEAL, lastWhole } from './parts.fixtures';
import { QUESTION_CASES } from './questions.fixtures';
import { PILAF } from '../kitchen/fixtures';

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      const { dishes = [] } = JSON.parse(String(init?.body ?? '{}')) as {
        dishes?: unknown[];
      };
      return Promise.resolve(Response.json(dishes.map(() => null)));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = ComponentProps<typeof MealEditScreen>;

async function setup(props: Partial<Props> = {}) {
  const onSave = vi.fn(async (input: MealInput) => void input);
  const onPatch = vi.fn<NonNullable<Props['onPatch']>>(async () => {});
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <MealEditScreen
          {...BOWL_MEAL}
          units="metric"
          recognition="ready"
          onSave={onSave}
          onPatch={onPatch}
          onClose={() => {}}
          now={() => new Date(2026, 10, 15, 13, 24)}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  const saved = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    return onSave.mock.calls[0]![0].items as DishItemInput[];
  };
  return { saved, onPatch };
}

const PART_OF = BOWL_MEAL.dishes[0]!.partOf!;
/** The bowl as the server returns it; `grouped: false`: an older server. */
const meal = (grouped = true): Meal => ({
  id: 5,
  clientId: 'm5',
  eatenAt: new Date(2026, 10, 12, 19, 55).toISOString(),
  tzOffsetMin: 0,
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: BOWL_MEAL.dishes.map(
    ({ name, grams, kcal, proteinG, fatG, carbsG }) => ({
      name,
      grams,
      unit: 'g',
      kcal,
      proteinG,
      fatG,
      carbsG,
      source: 'ai',
      aiProvider: null,
      aiModel: null,
      confidence: 0.85,
      recipeId: null,
      barcode: null,
      illustration: 'grains',
      illustrationManual: false,
      ...(grouped && {
        partOf: {
          ...PART_OF,
          illustration: 'poultry' as const,
          illustrationManual: false,
        },
      }),
    }),
  ),
  kcal: 681,
  proteinG: 32,
  fatG: 29,
  carbsG: 73,
});

const toggle = () =>
  screen.getByRole('button', { name: /^Rice with chicken and fried egg/ });
const names = () =>
  [...document.querySelectorAll('.dish-row__name')].map((n) => n.textContent);
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const plain = (s: string | null) => s!.replaceAll('\u00a0', ' ');

describe('a dish with parts (OCT-1423)', () => {
  it('is folded at first and names its weight, kcal, parts and questions', async () => {
    await setup();
    expect(names()).toEqual([]);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(plain(toggle().getAttribute('aria-label'))).toBe(
      'Rice with chicken and fried egg, 400 g, 681 kcal, 6 parts, 2 questions',
    );
    expect(screen.getByLabelText('Confidence: medium')).toBeTruthy();
  });

  it('opens and folds, the focus back on the dish', async () => {
    await setup();
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: '6 parts' });
    expect(
      within(list).getAllByRole('textbox', { name: /^Weight/ }),
    ).toHaveLength(6);
    click('Collapse');
    expect(names()).toEqual([]);
    expect(document.activeElement).toBe(toggle());
  });

  it('«2 questions» opens it at the first one; an answer changes the dish and leaves one', async () => {
    const { saved } = await setup();
    click('2 questions: Rice with chicken and fried egg');
    const rice = screen.getByRole('radio', { name: /^Medium/ });
    await waitFor(() => expect(document.activeElement).toBe(rice));
    fireEvent.click(screen.getByRole('radio', { name: /^Large/ }));
    expect(plain(toggle().getAttribute('aria-label'))).toBe(
      'Rice with chicken and fried egg, 470 g, 772 kcal, 6 parts, 1 question',
    );
    click('1 question: Rice with chicken and fried egg');
    await waitFor(() =>
      expect(document.activeElement!.textContent).toBe('Moderately oily'),
    );
    expect((await saved()).map((i) => i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it.each([
    ['en', BOWL_MEAL, '2 questions'],
    ['en', CAMPUR_MEAL, '2 more questions'],
    ['ru', BOWL_MEAL, '2 вопроса'],
    ['ru', CAMPUR_MEAL, 'Ещё 2 вопроса'],
  ])(
    '%s: the questions button starts with its text',
    async (locale, of, text) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      await setup(of);
      const button = await waitFor(() => {
        const found = document.querySelector('.dish-group__asks');
        expect(found).not.toBeNull();
        return found!;
      });
      expect(plain(button.textContent)).toBe(text);
      expect(button.getAttribute('aria-label')).toBe(
        `${button.textContent}: ${of.dishes[0]!.partOf!.name}`,
      );
    },
  );

  it('«Undo» of an answer opens the folded dish and returns to the question', async () => {
    await setup();
    click('2 questions: Rice with chicken and fried egg');
    fireEvent.click(screen.getByRole('radio', { name: /^Large/ }));
    click('Collapse');
    expect(screen.getByText('changed')).toBeTruthy();
    click('Undo');
    await waitFor(() =>
      expect(document.activeElement!.textContent).toMatch(/^Medium/),
    );
  });

  it('«May contain» of the parts is on the folded dish, each thing once', async () => {
    await setup({
      dishes: BOWL_MEAL.dishes.map((d, i) => ({
        ...d,
        ...(i < 2 && {
          mayContain: {
            items: i ? ['dairy', 'eggs'] : ['dairy'],
            allergy: !!i,
          },
        }),
        ...(i === 3 && { confidence: 0.2 }),
      })),
    });
    expect(screen.getByRole('note').getAttribute('aria-label')).toMatch(
      /^May contain: dairy, eggs, if you’re allergic/,
    );
    // «Check» wins over «approx.».
    expect(screen.getByLabelText('Confidence: low, check it')).toBeTruthy();
  });

  it('a removed part and «Undo»; with one part left it is an ordinary row', async () => {
    const { saved } = await setup({
      dishes: BOWL_MEAL.dishes.slice(0, 2),
      questions: [],
    });
    fireEvent.click(toggle());
    click('Delete Steamed rice');
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(names()).toEqual(['Crispy fried chicken pieces']);
    await waitFor(() =>
      expect(document.activeElement!.className).toContain('dish-row__edit'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(names()).toHaveLength(2);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    click('Delete Steamed rice');
    expect((await saved()).map((i) => i.partOf)).toEqual([null]);
  });

  it('after the row above is deleted the focus is on the folded dish', async () => {
    await setup({
      dishes: [
        { name: 'Tea', grams: 200, kcal: 2, proteinG: 0, fatG: 0, carbsG: 0 },
        ...BOWL_MEAL.dishes,
      ],
      questions: [],
    });
    click('Delete Tea');
    await waitFor(() => expect(document.activeElement).toBe(toggle()));
    expect(names()).toEqual([]);
  });

  it('a part taken from a recipe stays in the dish, and so does «Undo»', async () => {
    const { saved } = await setup({
      questions: [],
      recipes: [{ ...PILAF, name: 'Steamed rice' }],
    });
    fireEvent.click(toggle());
    click('Use the recipe');
    expect(screen.getByRole('list', { name: '6 parts' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect((await saved()).map((i) => i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it('a part taken «as last time» stays in the dish', async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json(
        BOWL_MEAL.dishes.map((_, i) =>
          i
            ? null
            : {
                mealId: 1,
                eatenAt: '2026-11-10T12:00:00Z',
                grams: 200,
                kcal: 260,
                proteinG: 5,
                fatG: 1,
                carbsG: 56,
                illustration: 'grains',
              },
        ),
      ),
    );
    const { saved } = await setup({ questions: [] });
    fireEvent.click(toggle());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Same as last time' }),
    );
    const items = await saved();
    expect(items[0]).toMatchObject({ source: 'history', grams: 200 });
    expect(items.map((i) => i.partOf)).toEqual(Array(6).fill(PART_OF));
  });

  it('a part with an invalid weight keeps the dish open', async () => {
    await setup({ questions: [] });
    fireEvent.click(toggle());
    const rice = screen.getAllByRole('textbox', { name: /^Weight/ })[0]!;
    fireEvent.change(rice, { target: { value: '' } });
    click('Collapse');
    await waitFor(() => expect(document.activeElement).toBe(rice));
    expect(names()).toHaveLength(6);
  });

  it('a saved meal: opening is not an edit, an edit of one part keeps the dish', async () => {
    const { onPatch } = await setup({
      meal: meal(),
      dishes: [],
      questions: [],
    });
    fireEvent.click(toggle());
    expect(isDirty()).toBe(false);
    fireEvent.change(screen.getAllByRole('textbox', { name: /^Weight/ })[0]!, {
      target: { value: '90' },
    });
    await act(async () => click('Save'));
    const { items } = onPatch.mock.calls[0]![0]!;
    expect(items!.map((i) => 'partOf' in i && i.partOf)).toEqual(
      Array(6).fill(PART_OF),
    );
  });

  it('an older server has no `partOf`: ordinary rows', async () => {
    await setup({ meal: meal(false), dishes: [], questions: [] });
    expect(names()).toHaveLength(6);
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(isDirty()).toBe(false);
  });
});

describe('the «Dish» sheet and the weight of the whole (OCT-1424)', () => {
  const dishWeight = () =>
    screen.getByRole('textbox', {
      name: 'Whole dish weight: Rice with chicken and fried egg',
    }) as HTMLInputElement;
  const type = (el: HTMLElement, value: string) =>
    fireEvent.change(el, { target: { value } });
  const sheet = () => within(screen.getByRole('dialog'));
  const openSheet = () => {
    fireEvent.click(toggle());
    click('Edit Rice with chicken and fried egg');
  };
  const undo = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  const existing = { meal: meal(), dishes: [], questions: [] };

  it('a weight in the row changes the parts; typed back, nothing is to save', async () => {
    await setup(existing);
    fireEvent.click(toggle());
    type(dishWeight(), '800');
    expect(plain(toggle().getAttribute('aria-label'))).toMatch(
      /800 g, 1,?362 kcal/,
    );
    expect(isDirty()).toBe(true);
    type(dishWeight(), '400');
    expect(isDirty()).toBe(false);
  });

  it('an empty weight blocks «Save» and keeps the dish open, the parts as they were', async () => {
    await setup({ questions: [] });
    fireEvent.click(toggle());
    type(dishWeight(), '');
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    click('Collapse');
    await waitFor(() => expect(document.activeElement).toBe(dishWeight()));
    // An edit of a part gives the dish its weight again.
    type(screen.getAllByRole('textbox', { name: /^Weight/ })[0]!, '80');
    expect(dishWeight().value).toBe('300');
  });

  it('the sheet changes the name and the weight, the parts keep their names', async () => {
    const { saved } = await setup();
    openSheet();
    type(sheet().getByRole('textbox', { name: 'Name' }), ' Rice bowl ');
    type(sheet().getByRole('textbox', { name: /^Whole dish/ }), '200');
    sheet().getByText(/^341/);
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    const items = await saved();
    expect(items.map((i) => i.name)).toEqual(
      BOWL_MEAL.dishes.map((d) => d.name),
    );
    expect(items.map((i) => i.grams)).toEqual([90, 50, 15, 27.5, 7.5, 10]);
    expect(items.map((i) => i.partOf)).toEqual(
      Array(6).fill({ ...PART_OF, name: 'Rice bowl' }),
    );
  });

  it('an empty name is asked for; closing drops the draft', async () => {
    await setup(existing);
    openSheet();
    const name = sheet().getByRole('textbox', { name: 'Name' });
    type(name, ' ');
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    sheet().getByText('Enter a name');
    expect(document.activeElement).toBe(name);
    fireEvent.click(sheet().getByRole('button', { name: 'Close' }));
    expect(isDirty()).toBe(false);
  });

  it('the picture is the dish’s own and is remembered for its name', async () => {
    const onChoice = vi.fn();
    const { saved } = await setup({ onChoice });
    fireEvent.click(toggle());
    fireEvent.click(
      document.querySelector('.dish-group .dish-row__illo--button')!,
    );
    fireEvent.click(
      sheet().getByRole('radio', { name: illustrationLabel('soup', 'en') }),
    );
    expect(onChoice).toHaveBeenCalledWith(PART_OF.name, 'soup');
    const items = await saved();
    expect(items.map((i) => i.partOf)).toEqual(
      Array(6).fill({ ...PART_OF, illustration: 'soup' }),
    );
    expect(items.some((i) => i.illustration)).toBe(false);
  });

  it('«Split into separate dishes»; «Undo» groups again and keeps what was edited since', async () => {
    const { saved } = await setup({ questions: [] });
    openSheet();
    click(/^Split into separate dishes/);
    expect(document.querySelector('.dish-group')).toBeNull();
    expect(names()).toHaveLength(6);
    await waitFor(() =>
      expect(document.activeElement!.getAttribute('aria-label')).toBe(
        'Edit Steamed rice',
      ),
    );
    type(screen.getByRole('textbox', { name: /Steamed rice/ }), '90');
    await undo();
    const items = await saved();
    expect(items[0]!.grams).toBe(90);
    expect(items.map((i) => i.partOf)).toEqual(Array(6).fill(PART_OF));
  });

  it('a deleted dish goes with its parts, the row between them stays; «Undo» puts each in place', async () => {
    const [rice, chicken] = BOWL_MEAL.dishes;
    const tea = { ...rice!, name: 'Tea', partOf: undefined };
    const { saved } = await setup({
      dishes: [rice!, tea, chicken!],
      questions: [],
    });
    click(`Delete ${PART_OF.name}`);
    await screen.findByText(`${PART_OF.name} deleted`);
    expect(names()).toEqual(['Tea']);
    await undo();
    expect((await saved()).map((i) => i.name)).toEqual([
      'Steamed rice',
      'Tea',
      'Crispy fried chicken pieces',
    ]);
  });

  it('the sheet of a part says so; the last but one deleted leaves a row, «Undo» the dish', async () => {
    await setup({ dishes: BOWL_MEAL.dishes.slice(0, 2), questions: [] });
    fireEvent.click(toggle());
    click('Edit Steamed rice');
    sheet().getByRole('heading', { name: 'Part of a dish' });
    fireEvent.click(sheet().getByRole('button', { name: 'Delete part' }));
    await screen.findByText('One part left, now it is a separate row');
    click(/^Edit Crispy/);
    sheet().getByRole('heading', { name: 'Dish' });
    fireEvent.click(sheet().getByRole('button', { name: 'Close' }));
    await undo();
    expect(toggle().getAttribute('aria-label')).toMatch(/2 parts/);
  });

  it('a part put back takes the name the dish got meanwhile', async () => {
    const { saved } = await setup({ questions: [] });
    fireEvent.click(toggle());
    click('Delete Steamed rice');
    await screen.findByText('Steamed rice deleted');
    click('Edit Rice with chicken and fried egg');
    type(sheet().getByRole('textbox', { name: 'Name' }), 'Rice bowl');
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    await undo();
    expect((await saved()).map((i) => i.partOf?.name)).toEqual(
      Array(6).fill('Rice bowl'),
    );
  });
});

describe('the whole dish: «What is it?» and «Same as last time» (OCT-1427)', () => {
  const NAME = 'Nasi campur';
  const dish = (name = NAME) =>
    screen.getByRole('button', { name: new RegExp(`^${name}, `) });
  const facts = (name?: string) => plain(dish(name).getAttribute('aria-label'));
  const what = () => screen.getByRole('radiogroup', { name: /What is it\?/ });
  const counter = () =>
    plain(document.querySelector('.meal-edit__estimate')?.textContent ?? '');
  const recipe = { ...PILAF, id: 1, name: 'My nasi campur' };
  const undo = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  const type = (el: HTMLElement, value: string) =>
    fireEvent.change(el, { target: { value } });
  const partHint = {
    mealId: 1,
    eatenAt: '2026-11-10T12:00:00Z',
    grams: 200,
    kcal: 260,
    proteinG: 5,
    fatG: 1,
    carbsG: 56,
    illustration: 'grains',
  };
  const last = lastWhole(CAMPUR_MEAL.dishes, 1.5);
  /** Answers by name; `whole`: what `previous-whole` says, every part has its own hint. */
  const serve = (
    whole: (
      name: string,
    ) => PreviousWhole | null | Promise<PreviousWhole | null>,
    status = 200,
  ) => {
    const asked: string[][] = [];
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        names?: string[];
        dishes?: unknown[];
      };
      if (String(url) !== '/api/dishes/previous-whole')
        return Response.json((body.dishes ?? []).map(() => partHint));
      asked.push(body.names!);
      if (status !== 200)
        return Response.json({ error: { code: 'not_found' } }, { status });
      return Response.json(await Promise.all(body.names!.map(whole)));
    });
    return asked;
  };
  const strip = () =>
    screen.queryByRole('group', { name: /Replaces all parts/ });
  const findStrip = () =>
    screen.findByRole('group', { name: /Replaces all parts/ });
  const partHints = () => document.querySelectorAll('.history-hint').length;
  const none = { ...CAMPUR_MEAL, questions: [], wholeQuestions: [] };

  it('asks under the folded dish; an answer changes only the name, «Undo» brings the guess back', async () => {
    const { saved } = await setup(CAMPUR_MEAL);
    expect(facts()).toContain('5 parts, 2 more questions');
    expect(counter()).toContain('3 questions');
    const numbers = facts().match(/\d+ g, \d+ kcal/)![0];
    fireEvent.click(within(what()).getByRole('radio', { name: 'Nasi kuning' }));
    expect(facts('Nasi kuning')).toContain(`${numbers}, 5 parts, 2 questions`);
    expect(dish('Nasi kuning').getAttribute('aria-expanded')).toBe('false');
    expect(counter()).toContain('2 questions');
    await undo();
    expect(facts()).toContain('2 more questions');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(what()).getByRole('radio', { name: /^Nasi campur/ }),
      ),
    );
    fireEvent.click(within(what()).getByRole('radio', { name: 'Nasi kuning' }));
    const items = await saved();
    expect(items.map((i) => i.partOf)).toEqual(
      Array(5).fill({ id: 'campur', name: 'Nasi kuning' }),
    );
    expect(items.map((i) => i.kcal)).toEqual(
      CAMPUR_MEAL.dishes.map((d) => d.kcal),
    );
  });

  it('a recipe replaces the dish with one row of its weight; «Undo» keeps other edits', async () => {
    const tea = { ...CAMPUR_MEAL.dishes[0]!, name: 'Tea', partOf: undefined };
    const [first, ...rest] = CAMPUR_MEAL.dishes;
    const { saved } = await setup({
      ...none,
      wholeQuestions: CAMPUR_MEAL.wholeQuestions,
      dishes: [first!, tea, ...rest],
      recipes: [recipe],
    });
    fireEvent.click(dish());
    type(screen.getByRole('textbox', { name: /^Whole dish weight/ }), '820');
    fireEvent.click(within(what()).getByRole('radio', { name: /^My nasi/ }));
    expect(names()).toEqual(['My nasi campur', 'Tea']);
    const weights = () =>
      screen
        .getAllByRole('textbox', { name: /^Weight/ })
        .map((w) => (w as HTMLInputElement).value);
    expect(weights()).toEqual(['820', '170']);
    type(screen.getByRole('textbox', { name: /Tea/ }), '99');
    await undo();
    expect(within(what()).getAllByRole('radio')).toHaveLength(3);
    // The weight typed before is still the dish's own: going back gives the first numbers.
    type(screen.getByRole('textbox', { name: /^Whole dish weight/ }), '410');
    const items = await saved();
    expect(items.map((i) => [i.name, i.grams])).toEqual([
      ['Steamed rice', 170],
      ['Tea', 99],
      ['Chicken in sauce', 90],
      ['Tempeh with peanuts', 40],
      ['Vegetables with coconut', 60],
      ['Boiled egg', 50],
    ]);
  });

  it('a deleted recipe is not offered; one option left: no question', async () => {
    await setup({
      ...none,
      wholeQuestions: [
        {
          ...CAMPUR_MEAL.wholeQuestions[0]!,
          options: CAMPUR_MEAL.wholeQuestions[0]!.options.slice(1),
        },
      ],
    });
    expect(screen.queryByRole('radiogroup', { name: /What is it/ })).toBeNull();
    expect(counter()).not.toContain('question');
  });

  it('renamed by hand: the question goes', async () => {
    await setup(CAMPUR_MEAL);
    fireEvent.click(dish());
    click(`Edit ${NAME}`);
    const sheet = within(screen.getByRole('dialog'));
    type(sheet.getByRole('textbox', { name: 'Name' }), 'Rice plate');
    fireEvent.click(sheet.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('radiogroup', { name: /What is it/ })).toBeNull();
    expect(facts('Rice plate')).toContain('5 parts, 2 questions');
  });

  describe('the question and the name belong to the dish, not to its part (OCT-1464)', () => {
    const foods = async () => ({
      foods: [
        {
          id: 'usda:1',
          name: 'Buckwheat, boiled',
          kcal100: 110,
          protein100: 4,
          fat100: 1,
          carbs100: 21,
          per: 'g' as const,
          portions: [],
          last: null,
        },
      ],
      more: false,
    });
    const sheet = () => within(screen.getByRole('dialog'));
    const inSheet = (name: string) =>
      fireEvent.click(sheet().getByRole('button', { name }));
    const replace = async (part: string) => {
      click(`Edit ${part}`);
      inSheet('Find in database');
      type(screen.getByRole('searchbox'), 'buckw');
      fireEvent.click(
        await within(
          screen.getByRole('dialog', { name: 'Replace the dish' }),
        ).findByRole('button', { name: /Buckwheat, boiled/ }),
      );
      inSheet('Done');
    };
    const rename = (from: string, to: string) => {
      click(`Edit ${from}`);
      type(sheet().getByRole('textbox', { name: 'Name' }), to);
      inSheet('Done');
    };
    const noQuestion = () =>
      expect(
        screen.queryByRole('radiogroup', { name: /What is it\?/ }),
      ).toBeNull();
    const dishes = async (saved: () => Promise<DishItemInput[]>) =>
      (await saved()).map((i) => i.partOf);
    const all = (name: string) => Array(5).fill({ id: 'campur', name });

    it.each(['Steamed rice', 'Tempeh with peanuts'])(
      '%s replaced from the database: an answer names every part',
      async (part) => {
        const { saved } = await setup({ ...CAMPUR_MEAL, foods });
        fireEvent.click(dish());
        await replace(part);
        fireEvent.click(
          within(what()).getByRole('radio', { name: 'Nasi kuning' }),
        );
        expect(dish('Nasi kuning')).toBeTruthy();
        expect(await dishes(saved)).toEqual(all('Nasi kuning'));
      },
    );

    it('replaced, the dish renamed, the part put back: no question, the name stays', async () => {
      const { saved } = await setup({ ...CAMPUR_MEAL, foods });
      fireEvent.click(dish());
      await replace('Steamed rice');
      rename(NAME, 'Rice plate');
      click('Edit Buckwheat, boiled');
      inSheet('Undo');
      expect(names()[0]).toBe('Steamed rice');
      noQuestion();
      expect(await dishes(saved)).toEqual(all('Rice plate'));
    });

    it('replaced, the dish split, the part put back: it stays a row of its own', async () => {
      const { saved } = await setup({ ...CAMPUR_MEAL, foods });
      fireEvent.click(dish());
      await replace('Steamed rice');
      click(`Edit ${NAME}`);
      fireEvent.click(
        sheet().getByRole('button', { name: /^Split into separate dishes/ }),
      );
      click('Edit Buckwheat, boiled');
      inSheet('Undo');
      expect(document.querySelector('.dish-group')).toBeNull();
      noQuestion();
      expect(await dishes(saved)).toEqual(Array(5).fill(undefined));
    });

    it('a part deleted, the dish renamed, «Undo»: no question, the name stays', async () => {
      const { saved } = await setup(CAMPUR_MEAL);
      fireEvent.click(dish());
      click('Delete Steamed rice');
      await screen.findByText('Steamed rice deleted');
      rename(NAME, 'Rice plate');
      await undo();
      expect(names()[0]).toBe('Steamed rice');
      noQuestion();
      expect(await dishes(saved)).toEqual(all('Rice plate'));
    });

    it('the whole dish deleted, «Undo»: its name and question are back', async () => {
      const { saved } = await setup(CAMPUR_MEAL);
      click(`Delete ${NAME}`);
      await undo();
      fireEvent.click(
        within(what()).getByRole('radio', { name: 'Nasi kuning' }),
      );
      expect(await dishes(saved)).toEqual(all('Nasi kuning'));
    });

    it('renamed, then every part replaced: «Refine» still sends the name as the user’s', async () => {
      await setup({
        ...none,
        dishes: CAMPUR_MEAL.dishes.slice(0, 2),
        foods,
      });
      fireEvent.click(dish());
      rename(NAME, 'Rice plate');
      await replace('Steamed rice');
      await replace('Chicken in sauce');
      type(
        screen.getByRole('textbox', { name: 'What should I fix?' }),
        'less oil',
      );
      click('Refine');
      const sent = () =>
        vi.mocked(fetch).mock.calls.find(([url]) => url === '/api/ai/refine');
      await waitFor(() => expect(sent()).toBeTruthy());
      const body = JSON.parse(String(sent()![1]!.body)) as {
        dishes: { partOf?: unknown }[];
      };
      expect(body.dishes.map((d) => d.partOf)).toEqual(
        Array(2).fill({ id: 'campur', name: 'Rice plate', fixed: true }),
      );
    });
  });

  it('«Same as last time» replaces every part, the dish keeps its id; no hints at the parts', async () => {
    const asked = serve(() => last);
    const { saved } = await setup(none);
    const group = await findStrip();
    expect(plain(group.textContent)).toMatch(/Like Nov 12\s*615 g · 981 kcal/);
    fireEvent.click(dish());
    expect(partHints()).toBe(0);
    click('Same as last time');
    expect(facts()).toMatch(/615 g, 981 kcal, 5 parts/);
    expect(strip()).toBeNull();
    await screen.findByText(/^Parts same as/);
    expect(asked).toEqual([[NAME]]);
    const items = await saved();
    expect(items.map((i) => [i.source, i.grams])).toEqual(
      last.items.map((i) => ['history', i.grams]),
    );
    expect(items.map((i) => i.partOf)).toEqual(
      Array(5).fill({ id: 'campur', name: NAME }),
    );
  });

  it('«Undo» brings the parts, the question and the strip back', async () => {
    serve(() => last);
    const { saved } = await setup(CAMPUR_MEAL);
    await findStrip();
    click('Same as last time');
    expect(counter()).not.toContain('question');
    await undo();
    expect(strip()).toBeTruthy();
    expect(facts()).toContain('2 more questions');
    expect((await saved()).map((i) => i.grams)).toEqual(
      CAMPUR_MEAL.dishes.map((d) => d.grams),
    );
  });

  it('«Keep estimate»: the focus is on the dish, the parts show their hints', async () => {
    serve(() => last);
    await setup(none);
    await findStrip();
    click('Keep estimate');
    expect(strip()).toBeNull();
    expect(document.activeElement).toBe(dish());
    fireEvent.click(dish());
    await waitFor(() => expect(partHints()).toBe(5));
  });

  it('an older server (404): no strip, no error, the parts have their hints', async () => {
    serve(() => null, 404);
    await setup(none);
    fireEvent.click(dish());
    await waitFor(() => expect(partHints()).toBe(5));
    expect(strip()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a late answer for the old name is not shown; the parts keep their hints while the new one is asked', async () => {
    const wait: Record<string, (p: PreviousWhole | null) => void> = {};
    serve((name) => new Promise((done) => (wait[name] = done)));
    await setup({ ...none, wholeQuestions: CAMPUR_MEAL.wholeQuestions });
    fireEvent.click(dish());
    await waitFor(() => expect(wait[NAME]).toBeTruthy());
    expect(partHints()).toBe(0);
    fireEvent.click(within(what()).getByRole('radio', { name: 'Nasi kuning' }));
    await waitFor(() => expect(wait['Nasi kuning']).toBeTruthy());
    await act(async () => wait[NAME]!(last));
    expect(strip()).toBeNull();
    await act(async () => wait['Nasi kuning']!(null));
    await waitFor(() => expect(partHints()).toBe(5));
    // Back to the guess: asked again, the hints stay until the dish has its own.
    fireEvent.click(
      within(what()).getByRole('radio', { name: /^Nasi campur/ }),
    );
    expect(partHints()).toBe(5);
    await act(async () => wait[NAME]!(last));
    await findStrip();
    expect(partHints()).toBe(0);
  });

  it('asks each name once and 20 at most; a dish past that has no strip', async () => {
    const asked = serve(() => last);
    const pair = CAMPUR_MEAL.dishes.slice(0, 2);
    await setup({
      ...none,
      dishes: Array.from({ length: 22 }, (_, n) =>
        // Two dishes share the first name.
        pair.map((d) => ({
          ...d,
          partOf: { id: `d${n}`, name: `Plate ${n || 1}` },
        })),
      ).flat(),
    });
    await waitFor(() =>
      expect(
        screen.getAllByRole('group', { name: /Replaces all parts/ }),
      ).toHaveLength(21),
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]).toHaveLength(20);
    expect(
      dish('Plate 21').closest('li')!.querySelector('.dish-group-hint'),
    ).toBeNull();
  });

  it('no strip: the same meal, the same weight and kcal, no room for the parts, a split meal', async () => {
    const past = { ...last, items: Array(50).fill(last.items[0]) };
    const same = lastWhole(CAMPUR_MEAL.dishes, 1);
    const saved5 = { ...meal(), split: true };
    const tea = { ...CAMPUR_MEAL.dishes[0]!, name: 'Tea', partOf: undefined };
    for (const [prev, props] of [
      [same, none],
      [past, { ...none, dishes: [...none.dishes, tea] }],
      [last, { meal: saved5, dishes: [], questions: [] }],
      [
        { ...last, mealId: 5 },
        { meal: meal(), dishes: [], questions: [] },
      ],
    ] as [PreviousWhole, Partial<Props>][]) {
      const asked = serve(() => prev);
      await setup(props);
      await waitFor(() => expect(asked).toHaveLength(1));
      await act(async () => {});
      expect(strip()).toBeNull();
      cleanup();
    }
  });

  it('comes back with a recalculation', async () => {
    await setup({
      meal: meal(),
      dishes: [],
      questions: [],
      recalc: {
        draft: { rows: [], mealType: 'lunch', when: '2026-11-12T19:55' },
        ...CAMPUR_MEAL,
      },
    });
    expect(what()).toBeTruthy();
  });
});

describe('a history hint that comes late (OCT-1487)', () => {
  const HINT = {
    mealId: 1,
    eatenAt: '2026-11-10T12:00:00Z',
    grams: 333,
    kcal: 260,
    proteinG: 5,
    fatG: 1,
    carbsG: 56,
    illustration: 'grains',
  };
  /** Not a real Response: its body takes a task to read, and React would render meanwhile. */
  const json = (body: unknown) =>
    ({ ok: true, status: 200, json: async () => body }) as Response;
  /** History lookups and refinements answered by hand, `previous-whole` finds nothing. */
  const serve = () => {
    const lookups: { names: string[]; hint: () => void }[] = [];
    const refines: ((body: unknown) => void)[] = [];
    vi.mocked(fetch).mockImplementation((url, init) => {
      const { dishes = [], names = [] } = JSON.parse(
        String(init?.body ?? '{}'),
      ) as { dishes?: { name: string }[]; names?: string[] };
      if (url === '/api/dishes/previous')
        return new Promise((done) =>
          lookups.push({
            names: dishes.map((d) => d.name),
            hint: () => done(json(dishes.map(() => HINT))),
          }),
        );
      if (url === '/api/ai/refine')
        return new Promise((done) => refines.push((body) => done(json(body))));
      return Promise.resolve(json(names.map(() => null)));
    });
    return { lookups, refines };
  };
  const hints = () => document.querySelectorAll('.history-hint').length;
  const pick = (name: RegExp) =>
    fireEvent.click(screen.getByRole('radio', { name }));
  const campur = () =>
    fireEvent.click(screen.getByRole('button', { name: /^Nasi campur, / }));
  const { k1 } = QUESTION_CASES;
  const asked = async (lookups: unknown[], n = 1) =>
    waitFor(() => expect(lookups).toHaveLength(n));

  it('right before «What is it?» is answered: the parts keep theirs', async () => {
    const { lookups } = serve();
    await setup({ ...CAMPUR_MEAL, questions: [] });
    campur();
    await asked(lookups);
    lookups[0]!.hint();
    // Microtasks only: the answer is in, React's own task has not run.
    for (let i = 0; i < 20; i++) await Promise.resolve();
    pick(/^Nasi kuning$/);
    await waitFor(() => expect(hints()).toBe(5));
  });

  it('between an answer about the whole dish and «Undo»', async () => {
    const { lookups } = serve();
    await setup({ ...CAMPUR_MEAL, questions: [] });
    campur();
    await asked(lookups);
    pick(/^Nasi kuning$/);
    await act(async () => lookups[0]!.hint());
    await waitFor(() => expect(hints()).toBe(5));
    click('Undo');
    await waitFor(() => expect(hints()).toBe(5));
  });

  it('for the name a dish had before the answer: «Undo» shows it, a closed one stays closed', async () => {
    const { lookups } = serve();
    await setup(k1);
    await asked(lookups);
    pick(/^Yogurt$/);
    await act(async () => lookups[0]!.hint());
    // Not for «with yogurt», only for the chicken; that one is closed.
    expect(hints()).toBe(1);
    click('Keep estimate');
    expect(hints()).toBe(0);
    click('Undo');
    expect(hints()).toBe(1);
    expect(
      screen
        .getByText('Vegetable salad with mayo')
        .closest('[data-row]')!
        .querySelector('.history-hint'),
    ).toBeTruthy();
  });

  it('while «Refine» is waiting: the dishes left alone have it, «Undo» all of them', async () => {
    const { lookups, refines } = serve();
    await setup({ dishes: k1.dishes, questions: [] });
    await asked(lookups);
    fireEvent.change(
      screen.getByRole('textbox', { name: 'What should I fix?' }),
      { target: { value: 'less salad' } },
    );
    click('Refine');
    await asked(refines);
    await act(async () => lookups[0]!.hint());
    const [salad, chicken] = k1.dishes;
    await act(async () =>
      refines[0]!({
        dishes: [
          { ...salad, ref: 'd1', grams: 100, kcal: 104 },
          { ...chicken, ref: 'd2' },
        ],
        questions: [],
        left: null,
      }),
    );
    expect(screen.getByText('changed')).toBeTruthy();
    expect(hints()).toBe(1);
    click('Undo');
    expect(hints()).toBe(2);
  });

  it('dropped by a recalculation: «Undo» asks again, only for what had no answer', async () => {
    const { lookups } = serve();
    const onRecalc = vi.fn<NonNullable<Props['onRecalc']>>();
    const saved = {
      meal: { ...meal(false), recalcOffer: true },
      dishes: [],
      questions: [],
    };
    await setup({ ...saved, onRecalc });
    await asked(lookups);
    click('Recalculate');
    const draft = onRecalc.mock.calls[0]![0];
    expect(draft.waiting).toEqual(draft.rows.map((r) => r.id));
    await act(async () => lookups[0]!.hint());
    click('Recalculate');
    expect(onRecalc.mock.calls[1]![0].waiting).toEqual([]);
    cleanup();

    const waiting = draft.waiting!.slice(0, 1);
    await setup({
      ...saved,
      recalc: { draft: { ...draft, waiting }, dishes: k1.dishes },
    });
    await asked(lookups, 2);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Restore my numbers' }),
    );
    await asked(lookups, 3);
    expect(lookups[2]!.names).toEqual([draft.rows[0]!.original.name]);
    await act(async () => lookups[2]!.hint());
    expect(hints()).toBe(1);
  });
});
