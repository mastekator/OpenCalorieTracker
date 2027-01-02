import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Route, Router, Switch, useLocation } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import {
  addDays,
  entryDay,
  type AccountSettings,
  type DrinkEntryInput,
  type DrinkInput,
  type Meal,
  type MealPatch,
  type MeResponse,
  type Person,
  type Split,
  type SyncResponse,
  readyLeftG,
} from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { emitChange } from '../../data/changes';
import { openUserDb, type Op } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded, unhurried } from '../../test-utils';
import { isDirty, saveDirty } from '../../app/dirty';
import { LeaveGuard } from '../../app/LeaveGuard';
import { SessionContext } from '../../app/SessionContext';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiConsentProvider } from '../ai/AiConsent';
import { localToday } from '../diary/day';
import { UNDO_MS, UndoDeleteProvider } from '../diary/undoDelete';
import { PILAF, PILAF_READY } from '../kitchen/fixtures';
import type { RecipeEditorState } from '../kitchen/RecipeEditor';
import {
  MealEditExisting,
  MealEditRoute,
  MealEditScreen,
  MealRecalc,
} from './MealEditScreen';
import { MEAL_EDIT_PATH } from './RecognitionScreen';

// jsdom has no canvas: the photo is taken as is.
vi.mock('./prepareImage', async (original) => ({
  ...(await original<typeof import('./prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

// One-shot failures of a local write: a full storage on the photo, say (OCT-573).
const fail = vi.hoisted(() => ({ meal: false, drink: false }));
vi.mock('../../data/outbox', async (original) => {
  const real = await original<typeof import('../../data/outbox')>();
  const once =
    <A extends unknown[], R>(key: 'meal' | 'drink', fn: (...a: A) => R) =>
    (...a: A) => {
      if (!fail[key]) return fn(...a);
      fail[key] = false;
      return Promise.reject(new Error('QuotaExceededError'));
    };
  return {
    ...real,
    createMeal: once('meal', real.createMeal),
    createDrinkEntries: once('drink', real.createDrinkEntries),
  };
});

type Patch = Omit<MealPatch, 'editedAt'> | null;

const saved = (over: Partial<Meal> = {}): Meal => ({
  id: 5,
  clientId: 'm5',
  eatenAt: new Date(2026, 10, 12, 19, 55).toISOString(),
  tzOffsetMin: -new Date(2026, 10, 12, 19, 55).getTimezoneOffset(),
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  // Stored values that no AI answer gave: the recalculation must start from them (AC-2.8).
  items: [
    {
      name: 'Buckwheat',
      grams: 200,
      unit: 'g',
      kcal: 250,
      proteinG: 10,
      fatG: 4,
      carbsG: 50,
      source: 'manual',
      aiProvider: null,
      aiModel: null,
      confidence: null,
      recipeId: null,
      barcode: null,
      illustration: 'grains',
      illustrationManual: false,
    },
  ],
  kcal: 250,
  proteinG: 10,
  fatG: 4,
  carbsG: 50,
  ...over,
});

const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.queryByRole('alertdialog');
const when = () => screen.getByLabelText('Date and time') as HTMLInputElement;
const weight = () =>
  screen.getByRole('textbox', { name: 'Weight of Buckwheat' });

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MealEditScreen: a saved meal (OCT-19 §3.1)', () => {
  const PATH = '/meal/m5';

  function Flow({
    meal = saved(),
    onPatch,
    onDelete,
    onRecipe,
  }: {
    meal?: Meal;
    onPatch: (patch: Patch) => void;
    onDelete: () => void;
    onRecipe: (state: RecipeEditorState) => void;
  }) {
    const [path, navigate] = useLocation();
    if (path !== PATH) return <p>Day page</p>;
    return (
      <MealEditScreen
        meal={meal}
        dishes={[]}
        units="metric"
        now={() => new Date(2026, 10, 15, 13, 24)}
        onSave={async () => {}}
        onPatch={async (patch) => {
          onPatch(patch);
          navigate('/', { replace: true });
        }}
        onDelete={onDelete}
        onClose={() => navigate('/')}
        onRecipe={onRecipe}
      />
    );
  }

  async function setup(meal?: Meal) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([null])),
    );
    history.replaceState(null, '', '/');
    history.pushState(null, '', PATH);
    const onPatch = vi.fn<(patch: Patch) => void>();
    const onDelete = vi.fn();
    const onRecipe = vi.fn<(state: RecipeEditorState) => void>();
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <LeaveGuard>
            <Flow
              meal={meal}
              onPatch={onPatch}
              onDelete={onDelete}
              onRecipe={onRecipe}
            />
          </LeaveGuard>
        </ToastProvider>
      </I18nProvider>,
    );
    return { onPatch, onDelete, onRecipe };
  }

  it('shows type and date in the title, the time eaten, no future (AC-2.9)', async () => {
    await setup();
    expect(
      screen.getByRole('heading', { name: 'Dinner, Nov 12' }),
    ).toBeTruthy();
    expect(when().value).toBe('2026-11-12T19:55');
    // Shown in the app's language, not the browser's (OCT-19 §3.1).
    expect(screen.getByText(/^Thu, Nov 12, 7:55/)).toBeTruthy();
    expect(when().max).toBe('2026-11-15T13:24');
    fireEvent.change(when(), { target: { value: '2026-11-20T10:00' } });
    expect(when().value).toBe('2026-11-15T13:24');
  });

  it('a meal the assistant logged says so; others don’t (AC-2.13)', async () => {
    await setup(saved({ byAssistant: true }));
    expect(screen.getByText('Logged by assistant')).toBeTruthy();
  });

  it('an accepted meal says who it came from; the card takes no focus (OCT-1540)', async () => {
    await setup(saved({ from: { name: 'Anna', personId: 1 } }));
    const card = screen.getByText('Anna').closest('li')!;
    expect(
      within(card).getByText('Shared part of a meal with you'),
    ).toBeTruthy();
    expect(card.querySelector('.person-mark[aria-hidden="true"]')).toBeTruthy();
    expect(
      card.closest('.list')!.querySelector('button, a, [tabindex]'),
    ).toBeNull();
    expect(document.querySelector('.meal-edit__main')!.firstElementChild).toBe(
      card.closest('.list'),
    );
  });

  it('the sender’s account is deleted: one line without a name', async () => {
    await setup(saved({ from: { name: null, personId: null } }));
    const line = screen.getByText('Part of a meal shared with you');
    expect(line.closest('li')!.textContent).toBe(line.textContent);
  });

  it.each([null, undefined])(
    'one’s own meal or an old server (%s): no card',
    async (from) => {
      await setup(saved({ from }));
      expect(document.querySelector('.split-list__item')).toBeNull();
    },
  );

  it('a meal logged in the app has no assistant caption', async () => {
    await setup();
    expect(screen.queryByText('Logged by assistant')).toBeNull();
  });

  it('«⋯» → «Save as recipe» opens the editor with the dishes on screen (AC-6.2)', async () => {
    const { onRecipe } = await setup();
    fireEvent.change(weight(), { target: { value: '400' } });
    fireEvent.click(button('Meal actions'));
    fireEvent.click(await screen.findByText('Save as recipe'));
    expect(onRecipe).toHaveBeenCalledOnce();
    expect(onRecipe.mock.calls[0]![0]).toMatchObject({
      draft: {
        name: 'Buckwheat',
        ingredients: [
          { name: 'Buckwheat', grams: 400, kcal: 500, source: 'history' },
        ],
      },
      fromMeal: { mealType: 'dinner', localDate: '2026-11-12' },
    });
  });

  it('a weight edit counts from the stored values (AC-2.8)', async () => {
    const { onPatch } = await setup();
    fireEvent.change(weight(), { target: { value: '400' } });
    expect(document.querySelector('.meal-edit__kcal')!.textContent).toBe(
      '500 kcal',
    );
    await act(async () => fireEvent.click(button('Save')));
    const patch = onPatch.mock.calls[0]![0]!;
    expect(patch.items?.[0]).toMatchObject({
      grams: 400,
      kcal: 500,
      source: 'manual',
    });
    // Only what changed goes out.
    expect(Object.keys(patch)).toEqual(['items']);
  });

  it('an edit keeps what was given away and leaves the split mark alone (ADR-0073 §2)', async () => {
    const { onPatch } = await setup(
      saved({ split: true, items: [{ ...saved().items[0]!, givenG: 100 }] }),
    );
    fireEvent.change(weight(), { target: { value: '400' } });
    await act(async () => fireEvent.click(button('Save')));
    const patch = onPatch.mock.calls[0]![0]!;
    expect(patch.items?.[0]).toMatchObject({ grams: 400, givenG: 100 });
    expect(Object.keys(patch)).toEqual(['items']);
  });

  it('a drink keeps its ml: shown as ml, saved with unit ml (ADR-0038 §4)', async () => {
    const juice = { ...saved().items[0]!, name: 'Juice', grams: 500 };
    const { onPatch } = await setup(
      saved({ items: [{ ...juice, unit: 'ml' }] }),
    );
    const field = screen.getByRole('textbox', { name: 'Volume of Juice' });
    expect((field as HTMLInputElement).value).toBe('500');
    screen.getByText('ml');
    fireEvent.change(field, { target: { value: '250' } });
    await act(async () => fireEvent.click(button('Save')));
    expect(onPatch.mock.calls[0]![0]!.items?.[0]).toMatchObject({
      grams: 250,
      unit: 'ml',
    });
  });

  it('a record on the device without unit reads as grams', async () => {
    const old: Partial<Meal['items'][number]> = { ...saved().items[0]! };
    delete old.unit;
    const { onPatch } = await setup(
      saved({ items: [old as Meal['items'][number]] }),
    );
    fireEvent.change(weight(), { target: { value: '400' } });
    await act(async () => fireEvent.click(button('Save')));
    expect(onPatch.mock.calls[0]![0]!.items?.[0]).not.toHaveProperty('unit');
  });

  it('a new date sends eatenAt, the offset at that moment and its localDate', async () => {
    const tz = process.env.TZ;
    process.env.TZ = 'Europe/Berlin'; // CET in November, CEST in October
    try {
      const { onPatch } = await setup();
      fireEvent.change(when(), { target: { value: '2026-10-20T10:00' } });
      await act(async () => fireEvent.click(button('Save')));
      expect(onPatch).toHaveBeenCalledWith({
        eatenAt: '2026-10-20T08:00:00.000Z',
        tzOffsetMin: 120,
        localDate: '2026-10-20',
      });
    } finally {
      // Assigning undefined would store the string "undefined", which Node reads as UTC.
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  /** «Add a dish manually» → the name → «Just kcal» → 600 kcal, 20 g protein → Save (OCT-644). */
  async function addQuick(name: string) {
    fireEvent.click(button('Add a dish manually'));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: /^Name/ }), {
      target: { value: name },
    });
    fireEvent.click(within(sheet).getByText('Just kcal'));
    const quick = await screen.findByRole('dialog', { name: 'Quick add kcal' });
    // The typed name is the label; the meal's type and day are not asked.
    expect(
      (within(quick).getByLabelText('Label · optional') as HTMLInputElement)
        .value,
    ).toBe(name);
    expect(within(quick).queryByRole('radiogroup')).toBeNull();
    fireEvent.change(within(quick).getByLabelText('Kcal'), {
      target: { value: '600' },
    });
    fireEvent.change(within(quick).getByLabelText('Protein'), {
      target: { value: '20' },
    });
    fireEvent.click(within(quick).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Quick add kcal' }),
      ).toBeNull(),
    );
  }

  it('«Just kcal» adds a quick dish: no grams, the totals count it (AC-2.7)', async () => {
    const { onPatch } = await setup();
    await addQuick('Cafe');
    expect(screen.getByText('Cafe')).toBeTruthy();
    expect(
      screen.queryByRole('textbox', { name: 'Weight of Cafe' }),
    ).toBeNull();
    expect(document.querySelector('.meal-edit__kcal')!.textContent).toBe(
      '850 kcal',
    );
    await act(async () => fireEvent.click(button('Save')));
    expect(onPatch.mock.calls[0]![0]!.items).toEqual([
      expect.objectContaining({ name: 'Buckwheat', grams: 200 }),
      {
        source: 'quick',
        name: 'Cafe',
        kcal: 600,
        proteinG: 20,
        fatG: 0,
        carbsG: 0,
      },
    ]);
  });

  it('a saved quick dish opens as one, not a 0 g dish, and is unchanged', async () => {
    const base = saved();
    const { onPatch } = await setup(
      saved({
        items: [
          ...base.items,
          {
            ...base.items[0]!,
            name: '',
            grams: null,
            unit: null,
            kcal: 600,
            source: 'quick',
            illustration: 'quick',
          },
        ],
      }),
    );
    expect(screen.getByText('Quick entry')).toBeTruthy();
    expect(screen.getAllByRole('textbox', { name: /^Weight of/ })).toHaveLength(
      1,
    );
    expect(isDirty()).toBe(false);
    expect(button('Done')).toBeTruthy();
    expect(onPatch).not.toHaveBeenCalled();
  });

  const withQuick = () => {
    const base = saved();
    return saved({
      items: [
        ...base.items,
        {
          ...base.items[0]!,
          name: 'Cafe',
          grams: null,
          unit: null,
          kcal: 600,
          proteinG: 20,
          fatG: 0,
          carbsG: 0,
          source: 'quick',
          illustration: 'quick',
        },
      ],
    });
  };

  it('a quick dish opens in «Quick entry»: kcal changes, it stays quick (OCT-615)', async () => {
    const { onPatch } = await setup(withQuick());
    fireEvent.click(button('Edit Cafe'));
    const sheet = await screen.findByRole('dialog', { name: 'Quick entry' });
    expect(sheet.textContent).toContain('Source: quick entry');
    const kcal = within(sheet).getByLabelText('Kcal') as HTMLInputElement;
    expect(kcal.value).toBe('600');
    fireEvent.change(kcal, { target: { value: '700' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Quick entry' })).toBeNull(),
    );
    await act(async () => fireEvent.click(button('Save')));
    expect(onPatch.mock.calls[0]![0]!.items?.[1]).toEqual({
      source: 'quick',
      name: 'Cafe',
      kcal: 700,
      proteinG: 20,
      fatG: 0,
      carbsG: 0,
    });
  });

  it('«Delete entry» removes the quick dish like any dish (OCT-615)', async () => {
    const { onPatch } = await setup(withQuick());
    fireEvent.click(button('Edit Cafe'));
    const sheet = await screen.findByRole('dialog', { name: 'Quick entry' });
    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Delete entry' }),
    );
    await waitFor(() => expect(screen.queryByText('Cafe')).toBeNull());
    await act(async () => fireEvent.click(button('Save')));
    expect(onPatch.mock.calls[0]![0]!.items).toHaveLength(1);
  });

  it.each([
    ['server_fallback', 'Recognized by the fallback model: gpt-4o-mini'],
    ['server_for_own', 'Recognized by the server’s AI: gpt-4o-mini'],
  ] as const)(
    'a %s meal names its model under the dishes (ADR-0052 §5)',
    async (aiSource, note) => {
      const meal = saved({ aiSource });
      meal.items[0] = {
        ...meal.items[0]!,
        source: 'ai',
        aiModel: 'gpt-4o-mini',
      };
      await setup(meal);
      expect(await screen.findByText(note)).toBeTruthy();
    },
  );

  it.each(['server', 'own_key'] as const)(
    'a %s meal has no source note',
    async (aiSource) => {
      const meal = saved({ aiSource });
      meal.items[0] = {
        ...meal.items[0]!,
        source: 'ai',
        aiModel: 'gpt-4o-mini',
      };
      await setup(meal);
      await screen.findByText('Buckwheat');
      expect(screen.queryByText(/Recognized by/)).toBeNull();
    },
  );

  describe('«Done» while there is nothing to save (OCT-1578)', () => {
    const main = () =>
      document.querySelector<HTMLButtonElement>(
        '.meal-edit__actions > .button',
      )!;
    const cancel = () => screen.queryByRole('button', { name: 'Cancel' });
    const said = () =>
      document.querySelector('.meal-edit__footer > [role="status"]')!
        .textContent;
    const type = (name: string) =>
      fireEvent.click(screen.getByRole('radio', { name }));
    const clean = () => {
      expect(main().textContent).toBe('Done');
      expect(main().className).toContain('tonal');
      expect(cancel()).toBeNull();
    };
    const unsaved = () => {
      expect(main().textContent).toBe('Save');
      expect(main().className).toContain('primary');
      expect(cancel()).toBeTruthy();
    };

    it('closes the screen and saves nothing; silent at first', async () => {
      const { onPatch } = await setup();
      clean();
      expect(said()).toBe('');
      unhurried(() => fireEvent.click(main()));
      expect(dialog()).toBeNull();
      expect(screen.getByText('Day page')).toBeTruthy();
      expect(onPatch).not.toHaveBeenCalled();
    });

    it.each([
      [
        'weight',
        () => fireEvent.change(weight(), { target: { value: '400' } }),
        () => fireEvent.change(weight(), { target: { value: '200' } }),
      ],
      ['type', () => type('Lunch'), () => type('Dinner')],
      [
        'time',
        () =>
          fireEvent.change(when(), { target: { value: '2026-11-12T10:00' } }),
        () =>
          fireEvent.change(when(), { target: { value: '2026-11-12T19:55' } }),
      ],
    ])(
      'another %s brings Save, the old one «Done»; each is said once, on the same button',
      async (_, edit, back) => {
        await setup();
        const button = main();
        edit();
        unsaved();
        expect(said()).toBe('You have unsaved changes');
        back();
        clean();
        expect(said()).toBe('No unsaved changes');
        expect(main()).toBe(button);
      },
    );

    it('a dish from a photo: the old weight brings «Done» back, the badge stays off', async () => {
      const meal = saved();
      meal.items[0] = { ...meal.items[0]!, source: 'ai', confidence: 0.3 };
      await setup(meal);
      const badge = () => screen.queryByLabelText('Confidence: low, check it');
      expect(badge()).toBeTruthy();
      const was = (weight() as HTMLInputElement).value;
      fireEvent.change(weight(), { target: { value: '400' } });
      unsaved();
      fireEvent.change(weight(), { target: { value: was } });
      clean();
      expect(badge()).toBeNull();
    });

    it('an invalid weight: Save, off', async () => {
      await setup();
      fireEvent.change(weight(), { target: { value: '0' } });
      unsaved();
      expect(main().disabled).toBe(true);
    });

    it('focus on «Cancel» goes to «Done» as «Cancel» leaves', async () => {
      await setup();
      type('Lunch');
      cancel()!.focus();
      type('Dinner');
      expect(document.activeElement).toBe(main());
    });

    it('⌘Enter closes; with an edit it saves', async () => {
      const { onPatch } = await setup();
      const enter = () =>
        act(
          async () =>
            void fireEvent.keyDown(document, { key: 'Enter', metaKey: true }),
        );
      await enter();
      expect(screen.getByText('Day page')).toBeTruthy();
      expect(onPatch).not.toHaveBeenCalled();
      cleanup();

      const second = await setup();
      type('Lunch');
      await enter();
      expect(second.onPatch).toHaveBeenCalledWith({ mealType: 'lunch' });
    });

    it('the second tap of a double one on a sheet does not close the screen', async () => {
      await setup();
      const now = vi.spyOn(performance, 'now').mockReturnValue(50_000);
      fireEvent.click(button('Edit Buckwheat'));
      fireEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Close',
        }),
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(main());
      expect(screen.queryByText('Day page')).toBeNull();
      now.mockReturnValue(50_400);
      fireEvent.click(main());
      expect(screen.getByText('Day page')).toBeTruthy();
      now.mockRestore();
    });
  });

  it('leaving without edits asks nothing (AC-2.10)', async () => {
    await setup();
    fireEvent.click(button('Close'));
    expect(dialog()).toBeNull();
    expect(screen.getByText('Day page')).toBeTruthy();
  });

  it('leaving with edits asks «Save changes?»', async () => {
    const { onPatch } = await setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
    fireEvent.click(button('Close'));
    expect(dialog()!.textContent).toContain('Save changes?');
    expect(dialog()!.textContent).toContain(
      'Otherwise your edits to this entry will be lost.',
    );
    await act(async () => fireEvent.click(button('Save and leave')));
    expect(onPatch).toHaveBeenCalledWith({ mealType: 'lunch' });
    expect(screen.getByText('Day page')).toBeTruthy();
  });

  it('Save and leave with an invalid weight stays (E-0.4)', async () => {
    const { onPatch } = await setup();
    fireEvent.change(weight(), { target: { value: '0' } });
    fireEvent.click(button('Close'));
    await act(async () => fireEvent.click(button('Save and leave')));
    expect(onPatch).not.toHaveBeenCalled();
    expect(location.pathname).toBe(PATH);
  });

  it('«Delete entry» under Save; with every dish deleted it replaces Save (E-2.3)', async () => {
    const { onDelete } = await setup();
    expect(button('Done')).toBeTruthy();
    fireEvent.click(button('Delete Buckwheat'));
    expect(screen.queryByRole('button', { name: /^(Save|Done)$/ })).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Delete entry' }),
    ).toHaveLength(1);
    fireEvent.click(button('Delete entry'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe('MealEditScreen: what is left under a dish from cooked (OCT-682)', () => {
  const pilaf = saved().items[0]!;
  const meal = (readyDishId?: number) =>
    saved({
      items: [
        {
          ...pilaf,
          name: 'Homemade pilaf',
          grams: 350,
          source: 'recipe',
          recipeId: 1,
          ...(readyDishId && { readyDishId }),
        },
      ],
    });
  const open = (m: Meal, leftG?: number) =>
    renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            meal={m}
            dishes={[]}
            units="metric"
            onSave={async () => {}}
            onClose={() => {}}
            ready={leftG === undefined ? [] : [{ dish: PILAF_READY, leftG }]}
          />
        </ToastProvider>
      </I18nProvider>,
    );
  const note = () => screen.queryByText(/left in cooked/);

  it('shows the leftovers and the grams a delete gives back', async () => {
    await open(meal(7), 1750);
    expect(note()?.textContent).toBe(
      '≈\u00a05 servings\u00a0· 1,750\u00a0g left in cooked. Change the grams and the leftovers follow; delete the dish and 350\u00a0g go back.',
    );
  });

  it('no line when the leftovers are gone', async () => {
    await open(meal(7));
    expect(screen.getByText('from cooked')).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('no line on a dish not from cooked', async () => {
    await open(meal(), 1750);
    expect(note()).toBeNull();
  });
});

describe('MealEditExisting (/meal/:clientId)', () => {
  const today = localToday();
  const yesterday = addDays(today, -1);
  let sent: { method: string; url: string; body?: unknown }[];

  function setup(meal: Meal, path = `/meal/${meal.clientId}`) {
    sent = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        if (url === '/api/drink-entries') {
          const body = JSON.parse(String(init?.body)) as DrinkEntryInput;
          sent.push({ method, url, body });
          return Response.json({
            ...('photo' in body ? body.photo : body.snapshot),
            clientId: body.clientId,
            date: body.date,
            takenAt: body.takenAt,
            ml: body.ml,
            drinkKey: 'drinkKey' in body ? body.drinkKey : null,
            photo: body.photoId ? { id: body.photoId, full: true } : null,
            deleted: false,
          });
        }
        if (url === '/api/drinks') {
          const body = JSON.parse(String(init?.body)) as DrinkInput;
          sent.push({ method, url, body });
          return Response.json({
            ...body,
            id: 9,
            photoId: body.photoId ?? null,
            defaultMl: body.defaultMl ?? null,
            deleted: false,
          });
        }
        if (url.startsWith('/api/meals')) {
          sent.push({
            method,
            url,
            body: init?.body && JSON.parse(String(init.body)),
          });
          return method === 'DELETE'
            ? new Response(null, { status: 204 })
            : Response.json(meal);
        }
        if (url === '/api/dishes/previous') return Response.json([null]);
        // A barcode dish of the previous test refreshes these in the background.
        if (url === '/api/products/mine')
          return Response.json({ products: [] });
        if (!url.startsWith('/api/sync')) {
          throw new Error(`unexpected fetch ${method} ${url}`);
        }
        const page = {
          rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
          more: false,
          // Only this test's first, full pull: a pull the previous test's queue
          // sends after its POST can land here, and must not take the meal (OCT-575).
          meals: url === '/api/sync?since=0' ? [meal] : [],
          deletedMealClientIds: [],
        };
        return Response.json(page);
      }),
    );
    const at = memoryLocation({ path, record: true });
    render(
      <I18nProvider>
        <ToastProvider>
          <Router hook={at.hook}>
            <SessionContext
              value={{
                user: null,
                refresh: async () => {},
                signedIn: async () => {},
                logout: async () => {},
              }}
            >
              <DataProvider
                user={{ id: 9, email: 'a@example.com' } as MeResponse}
              >
                <UndoDeleteProvider>
                  <Switch>
                    <Route path={MEAL_EDIT_PATH}>
                      <MealEditRoute />
                    </Route>
                    <Route path="/meal/:clientId">
                      {({ clientId }) => (
                        <MealEditExisting clientId={clientId} />
                      )}
                    </Route>
                    <Route path="/diary/:date">
                      {({ date }) => <p>Diary {date}</p>}
                    </Route>
                    <Route>
                      <p>Today page</p>
                    </Route>
                  </Switch>
                </UndoDeleteProvider>
              </DataProvider>
            </SessionContext>
          </Router>
        </ToastProvider>
      </I18nProvider>,
    );
    return at;
  }

  afterEach(() => clearLocal(9));

  const onYesterday = () =>
    saved({
      eatenAt: new Date(`${yesterday}T19:55`).toISOString(),
      localDate: yesterday,
    });

  /** The meal in the local copy with its ops refused by the server. */
  async function refused(meal: Meal, ...ops: Op[]) {
    const db = await openUserDb(9);
    await db.put('meals', meal);
    for (const op of ops) await db.add('outbox', op);
    db.close();
  }

  it('a refused meal says so; Save without edits sends it again (OCT-206)', async () => {
    const meal = onYesterday();
    const { clientId, eatenAt, tzOffsetMin, localDate, mealType } = meal;
    await refused(meal, {
      kind: 'createMeal',
      clientId,
      body: { clientId, eatenAt, tzOffsetMin, localDate, mealType, items: [] },
      sent: true,
      error: 'validation_failed',
    });
    setup(meal);
    expect(
      await screen.findByText('The server didn’t accept this entry'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Check the date and time, then save again or delete the entry.',
      ),
    ).toBeTruthy();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save' })),
    );
    await waitFor(() =>
      expect(sent).toMatchObject([{ method: 'POST', url: '/api/meals' }]),
    );
  });

  it('a quick dish added to a saved meal goes through the queue as quick (OCT-644)', async () => {
    const meal = onYesterday();
    setup(meal);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a dish manually' }),
    );
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(await within(sheet).findByText('Just kcal'));
    const quick = await screen.findByRole('dialog', { name: 'Quick add kcal' });
    fireEvent.change(within(quick).getByLabelText('Kcal'), {
      target: { value: '300' },
    });
    fireEvent.click(within(quick).getByRole('button', { name: 'Save' }));
    await act(async () =>
      fireEvent.click(await screen.findByRole('button', { name: 'Save' })),
    );
    await waitFor(() =>
      expect(sent).toMatchObject([{ method: 'PATCH', url: '/api/meals/5' }]),
    );
    expect((sent[0]!.body as MealPatch).items?.[1]).toEqual({
      source: 'quick',
      name: '',
      kcal: 300,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    });
  });

  it('a serving from a ready dish keeps its link on save: «Left» follows the new grams (OCT-669)', async () => {
    const base = onYesterday();
    const meal = saved({
      ...base,
      items: [
        {
          ...base.items[0]!,
          source: 'recipe',
          recipeId: 3,
          readyDishId: 1,
        },
      ],
    });
    const dish = { id: 1, poolG: 1000 };
    setup(meal);
    // Offline: the local copy keeps the edit, as the leftovers count it before any reply.
    const online = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const res = await online(url, init);
      if (init?.method === 'PATCH') throw new TypeError('offline');
      return res;
    });
    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Weight of Buckwheat' }),
      {
        target: { value: '300' },
      },
    );
    await act(async () => fireEvent.click(button('Save')));
    await waitFor(() =>
      expect(sent).toMatchObject([{ method: 'PATCH', url: '/api/meals/5' }]),
    );
    expect((sent[0]!.body as MealPatch).items?.[0]).toMatchObject({
      grams: 300,
      source: 'recipe',
      recipeId: 3,
      readyDishId: 1,
    });
    const db = await openUserDb(9);
    const stored = (await db.get('meals', meal.clientId))!;
    db.close();
    expect(readyLeftG(dish, stored.items)).toBe(700);
  });

  it('a dish weighed and renamed offline waits in the queue with its parts (OCT-1424)', async () => {
    const base = onYesterday();
    const partOf = {
      id: 'bowl',
      name: 'Bowl',
      illustration: 'grains' as const,
      illustrationManual: false,
    };
    const meal = saved({
      ...base,
      items: ['Buckwheat', 'Chicken'].map((name) => ({
        ...base.items[0]!,
        name,
        partOf,
      })),
    });
    setup(meal);
    const online = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const res = await online(url, init);
      if (init?.method === 'PATCH') throw new TypeError('offline');
      return res;
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Bowl/ }));
    fireEvent.click(button('Edit Bowl'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Lunch bowl' },
    });
    fireEvent.change(
      within(screen.getByRole('dialog')).getByRole('textbox', {
        name: /^Whole dish weight/,
      }),
      { target: { value: '300' } },
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }),
    );
    await act(async () => fireEvent.click(button('Save')));
    await waitFor(() =>
      expect(sent).toMatchObject([{ method: 'PATCH', url: '/api/meals/5' }]),
    );
    const parts = ['Buckwheat', 'Chicken'].map((name) => ({
      name,
      grams: 150,
      partOf: { id: 'bowl', name: 'Lunch bowl' },
    }));
    expect((sent[0]!.body as MealPatch).items).toMatchObject(parts);
    const db = await openUserDb(9);
    const stored = (await db.get('meals', meal.clientId))!;
    const [op] = await db.getAll('outbox');
    db.close();
    expect(stored.items).toMatchObject(parts);
    expect(op).toMatchObject({ kind: 'patchMeal', body: { items: parts } });
  });

  it('an accepted meal edited offline still says who it came from (OCT-1540)', async () => {
    const from = { name: 'Anna', personId: 1 };
    const meal = { ...onYesterday(), from };
    setup(meal);
    const online = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (init?.method === 'PATCH') throw new TypeError('offline');
      return online(url, init);
    });
    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Weight of Buckwheat' }),
      { target: { value: '300' } },
    );
    expect(screen.getByText('Anna')).toBeTruthy();
    await act(async () => fireEvent.click(button('Save')));
    const db = await openUserDb(9);
    await waitFor(async () =>
      expect(await db.getAll('outbox')).toMatchObject([{ kind: 'patchMeal' }]),
    );
    const stored = (await db.get('meals', meal.clientId))!;
    db.close();
    expect(stored.items[0]!.grams).toBe(300);
    expect(stored.from).toEqual(from);
  });

  it('a refused photo has its own text', async () => {
    const meal = onYesterday();
    await refused(meal, {
      kind: 'uploadPhoto',
      clientId: meal.clientId,
      error: 'photo_invalid',
    });
    setup(meal);
    expect(
      await screen.findByText(
        'The server couldn’t use the photo. Save again to keep the entry without it.',
      ),
    ).toBeTruthy();
  });

  it('a move stays on the original day with «Moved to …\u00a0· Open» (6.7)', async () => {
    const at = setup(onYesterday());
    const field = await screen.findByLabelText('Date and time');
    const twoAgo = addDays(yesterday, -1);
    fireEvent.change(field, { target: { value: `${twoAgo}T12:00` } });
    fireEvent.click(button('Save'));
    await waitFor(() => expect(at.history.at(-1)).toBe(`/diary/${yesterday}`));
    expect(await screen.findByText(/^Moved to /)).toBeTruthy();
    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({ method: 'PATCH', url: '/api/meals/5' }),
      ),
    );
    expect(
      (
        sent.find((r) => r.method === 'PATCH')!.body as MealPatch & {
          localDate: string;
        }
      ).localDate,
    ).toBe(twoAgo);
    fireEvent.click(button('Open'));
    expect(at.history.at(-1)).toBe(`/diary/${twoAgo}`);
  });

  describe('drinks from a photo (ADR-0028 §6)', () => {
    const food = { ...saved().items[0]!, source: 'ai' as const };
    const latte = {
      ...food,
      name: 'Latte',
      grams: 250,
      unit: 'ml',
      kcal: 120,
      drink: true,
    };
    const posted = (url: string) => sent.filter((s) => s.url === url);

    async function save(
      dishes: unknown[],
      failing = false,
      before?: () => Promise<void>,
      { search = '', count = 1, beforeRetry = () => {} } = {},
    ) {
      const db = await openUserDb(9);
      await db.put(
        'kv',
        {
          units: 'metric',
          locale: 'en',
          waterEnabled: true,
          // The device zone: otherwise the provider PATCHes it and the mock refuses.
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        } as AccountSettings,
        'settings',
      );
      db.close();
      history.replaceState({ dishes }, '');
      const at = setup(saved(), MEAL_EDIT_PATH + search);
      await screen.findAllByRole(
        'button',
        { name: 'Drink. Save as food' },
        { timeout: 5000 },
      );
      await before?.();
      fireEvent.click(button('Save'));
      if (failing) {
        // The screen stays with its error; a second «Save» retries (OCT-573).
        const again = await screen.findByRole('button', { name: 'Try again' });
        beforeRetry();
        fireEvent.click(again);
      }
      await waitFor(() => expect(at.history.at(-1)).toBe('/'));
      history.replaceState(null, '');
      // The queue sends it before the next test clears the local copy.
      await waitFor(() =>
        expect(posted('/api/drink-entries')).toHaveLength(count),
      );
    }

    it.each(['meal', 'drink'] as const)(
      'a retry after a failed %s write stores each one once (OCT-573)',
      async (step) => {
        fail[step] = true;
        await save([food, latte], true);
        const db = await openUserDb(9);
        await waitFor(async () => expect(await db.count('outbox')).toBe(0));
        db.close();
        expect(posted('/api/meals')).toHaveLength(1);
        expect(posted('/api/drink-entries')).toHaveLength(1);
      },
    );

    it('food and a drink: a meal without the drink and a drink entry', async () => {
      await save([food, latte]);
      await waitFor(() => expect(posted('/api/meals')).toHaveLength(1));
      const meal = posted('/api/meals')[0]!.body as {
        items: { name: string }[];
      };
      expect(meal.items.map((i) => i.name)).toEqual(['Buckwheat']);
      expect(posted('/api/drink-entries')[0]!.body).toMatchObject({
        ml: 250,
        // 00:00-03:59 a new meal defaults to yesterday (AC-0.1a).
        date: entryDay(
          new Date(),
          -new Date().getTimezoneOffset(),
          'yesterday',
        ),
        photo: { name: 'Latte', kcal: 120, countsWater: true },
      });
    });

    it('a drink only: no meal, a toast with the count and kcal', async () => {
      await save([latte]);
      await screen.findByText(/^\+1 drink · 120.kcal$/);
      expect(posted('/api/meals')).toEqual([]);
    });

    const tea = { ...latte, name: 'Tea' };
    const photosSent = (url: string) =>
      posted(url).map((s) => (s.body as { photoId?: string }).photoId);

    it('drinks only: each entry gets the photo; «Undo» takes all back (OCT-1516)', async () => {
      await save([latte, tea], false, undefined, {
        search: '?photo=p1',
        count: 2,
      });
      expect(photosSent('/api/drink-entries')).toEqual(['p1', 'p1']);
      expect(posted('/api/meals')).toEqual([]);
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
      const db = await openUserDb(9);
      await waitFor(async () => expect(await db.count('drinkEntries')).toBe(0));
      db.close();
    });

    it('food and a drink: the photo is the meal’s alone (AC-1.2)', async () => {
      await save([food, latte], false, undefined, { search: '?photo=p1' });
      await waitFor(() => expect(photosSent('/api/meals')).toEqual(['p1']));
      expect(photosSent('/api/drink-entries')).toEqual([undefined]);
    });

    it('the meal is stored, the drinks failed, the food deleted: the photo stays with the meal', async () => {
      fail.drink = true;
      await save([food, latte], true, undefined, {
        search: '?photo=p1',
        beforeRetry: () => fireEvent.click(button('Delete Buckwheat')),
      });
      await waitFor(() => expect(photosSent('/api/meals')).toEqual(['p1']));
      expect(photosSent('/api/drink-entries')).toEqual([undefined]);
    });

    it('no room for the photo: said as for a meal, with «Undo» (AC-3.2)', async () => {
      // jsdom has no object URLs.
      URL.createObjectURL = () => 'blob:photo';
      URL.revokeObjectURL = () => {};
      const put = IDBObjectStore.prototype.put;
      const spy = vi
        .spyOn(IDBObjectStore.prototype, 'put')
        .mockImplementation(function (
          this: IDBObjectStore,
          value: unknown,
          key?: IDBValidKey,
        ) {
          if (this.name === 'photos')
            throw new DOMException('full', 'QuotaExceededError');
          return put.call(this, value, key);
        });
      await save([latte], false, async () => {
        // The upload fails in this mock, so the photo waits on the device.
        fireEvent.change(screen.getByTestId('edit-photo'), {
          target: { files: [new File(['x'], 'a.jpg')] },
        });
        await waitFor(() =>
          expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
        );
      });
      spy.mockRestore();
      expect(await screen.findByText(/without the photo/i)).toBeTruthy();
      expect(button('Undo')).toBeTruthy();
      expect(photosSent('/api/drink-entries')).toEqual([undefined]);
    });

    it('saved to my drinks with other kcal: the diary and the toast keep the numbers on the screen (OCT-1453)', async () => {
      await save([latte], false, async () => {
        fireEvent.click(button('Save to my drinks: Latte'));
        const sheet = within(screen.getByRole('dialog'));
        fireEvent.change(sheet.getByRole('textbox', { name: 'Calories' }), {
          target: { value: '0' },
        });
        await act(async () =>
          fireEvent.click(sheet.getByRole('button', { name: 'Save' })),
        );
        await screen.findByText('In my drinks');
      });
      await screen.findByText(/^\+1 drink · 120.kcal$/);
      const db = await openUserDb(9);
      const [entry] = await db.getAll('drinkEntries');
      db.close();
      expect(entry).toMatchObject({
        drinkKey: 'custom:9',
        name: 'Latte',
        ml: 250,
        kcal: 120,
      });
    });
  });

  describe('«Saved for next time» (OCT-313 2.2, AC-4.5)', () => {
    const label = {
      ...saved().items[0]!,
      source: 'label' as const,
      barcode: '96385074',
    };
    const toast = () => screen.queryByText('Saved “Buckwheat” for next time');

    it('a new meal with a label dish says so on Today', async () => {
      history.replaceState({ dishes: [label] }, '');
      const at = setup(saved(), MEAL_EDIT_PATH);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Save' }, { timeout: 5000 }),
      );
      await waitFor(() => expect(at.history.at(-1)).toBe('/'));
      await screen.findByText('Saved “Buckwheat” for next time');
      history.replaceState(null, '');
      // The queue sends it before the next test clears the local copy.
      await waitFor(() =>
        expect(sent).toContainEqual(
          expect.objectContaining({ method: 'POST', url: '/api/meals' }),
        ),
      );
    });

    it('an edit of a saved meal says nothing', async () => {
      setup(saved({ items: [label] }));
      fireEvent.change(
        await screen.findByRole(
          'textbox',
          { name: 'Weight of Buckwheat' },
          { timeout: 5000 },
        ),
        { target: { value: '300' } },
      );
      fireEvent.click(button('Save'));
      await screen.findByText('Diary 2026-11-12');
      await waitFor(() =>
        expect(sent).toContainEqual(
          expect.objectContaining({ method: 'PATCH', url: '/api/meals/5' }),
        ),
      );
      expect(toast()).toBeNull();
    });
  });

  it('«Delete entry» goes back to the day, one DELETE after the undo window', async () => {
    const at = setup(onYesterday());
    const del = await screen.findByRole(
      'button',
      { name: 'Delete entry' },
      { timeout: 5000 },
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(del);
    expect(at.history.at(-1)).toBe(`/diary/${yesterday}`);
    act(() => vi.advanceTimersByTime(UNDO_MS - 1));
    expect(screen.getByText('Dinner deleted')).toBeTruthy();
    expect(sent).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    vi.useRealTimers();
    await waitFor(() =>
      expect(sent).toEqual([
        expect.objectContaining({ method: 'DELETE', url: '/api/meals/5' }),
      ]),
    );
  });

  it('a meal not in the local copy opens Today', async () => {
    const at = setup(onYesterday());
    act(() => at.navigate('/meal/unknown'));
    await waitFor(() => expect(at.history.at(-1)).toBe('/'));
  });
});

describe('recalculation from the photo (OCT-62)', () => {
  const yesterday = addDays(localToday(), -1);
  let sent: { method: string; url: string; body?: unknown }[];
  let statusCalls: number;
  let previousCalls: number;

  const withPhoto = (over: Partial<Meal> = {}) =>
    saved({
      eatenAt: new Date(`${yesterday}T19:55`).toISOString(),
      localDate: yesterday,
      photo: { id: 'p1', full: true },
      recalcOffer: true,
      ...over,
    });

  async function setup(
    meal: Meal,
    {
      recognition = 'ready',
      recognize = () => Response.json({ dishes: [porridge] }),
      refine = () =>
        Response.json({ error: { code: 'ai_no_vision' } }, { status: 409 }),
      upload = (): Response | Promise<Response> =>
        Response.json({ photoId: 'p1' }, { status: 201 }),
      offline = false,
      sync = (() => ({})) as (since: string) => Partial<SyncResponse>,
      splits = (() => Response.json({}, { status: 500 })) as (
        path: string,
        body: unknown,
      ) => Response | Promise<Response>,
      previous = (): Response | Promise<Response> => Response.json([null]),
    } = {},
  ) {
    sent = [];
    statusCalls = 0;
    previousCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        if (url.startsWith('/api/meals')) {
          const body = init?.body && JSON.parse(String(init.body));
          sent.push({ method, url, body });
          if (offline) throw new TypeError('offline');
          // The offer as sent: the local copy keeps «Not now».
          return Response.json({
            ...meal,
            recalcOffer: !!body?.recalcOffer,
            split: body?.split ?? meal.split,
          });
        }
        if (url.startsWith('/api/splits')) {
          const body = init?.body && JSON.parse(String(init.body));
          sent.push({ method, url, body });
          return splits(url.slice('/api/splits'.length), body);
        }
        if (url === '/api/ai/status') {
          statusCalls++;
          return Response.json({
            recognition,
            interview: 'ready',
            providerName: null,
            baseUrlHost: null,
            refineLimit: null,
          });
        }
        if (url === '/api/photos') return upload();
        if (url === '/api/photos/p1/recognize') return recognize();
        if (url === '/api/ai/refine') return refine();
        if (url === '/api/dishes/previous') {
          previousCalls++;
          return previous();
        }
        // A barcode dish of the previous test refreshes these in the background.
        if (url === '/api/products/mine')
          return Response.json({ products: [] });
        if (!url.startsWith('/api/sync')) {
          throw new Error(`unexpected fetch ${method} ${url}`);
        }
        const page = {
          rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
          more: false,
          // Only this test's first, full pull: a pull the previous test's queue
          // sends after its POST can land here, and must not take the meal (OCT-575).
          meals: url === '/api/sync?since=0' ? [meal] : [],
          deletedMealClientIds: [],
          ...sync(url.split('=')[1]!),
        };
        return Response.json(page);
      }),
    );
    history.replaceState(null, '', `/diary/${yesterday}`);
    history.pushState(null, '', `/meal/${meal.clientId}`);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <LeaveGuard>
            <SessionContext
              value={{
                user: null,
                refresh: async () => {},
                signedIn: async () => {},
                logout: async () => {},
              }}
            >
              <AiConsentProvider>
                <DataProvider
                  user={{ id: 9, email: 'a@example.com' } as MeResponse}
                >
                  <UndoDeleteProvider>
                    <Switch>
                      <Route path="/meal/:clientId">
                        {({ clientId }) => (
                          <MealEditExisting clientId={clientId} />
                        )}
                      </Route>
                      <Route path="/meal/:clientId/recalc">
                        {({ clientId }) => <MealRecalc clientId={clientId} />}
                      </Route>
                      <Route>
                        <p>Day page</p>
                      </Route>
                    </Switch>
                  </UndoDeleteProvider>
                </DataProvider>
              </AiConsentProvider>
            </SessionContext>
          </LeaveGuard>
        </ToastProvider>
      </I18nProvider>,
    );
    await screen.findByLabelText(/^(Date and time|Дата и время)$/);
    // Asked for every meal: «Refine» works without a photo (AC-4.2).
    await waitFor(() => expect(statusCalls).toBe(1));
    await act(async () => {}); // the status answer renders
  }

  /** The same dish eaten later, whole. */
  const later = (grams = 320, kcal = 400) =>
    Response.json([
      {
        mealId: 6,
        eatenAt: new Date().toISOString(),
        grams,
        kcal,
        proteinG: 16,
        fatG: 6,
        carbsG: 80,
        illustration: 'grains',
      },
    ]);
  const lastTime = () =>
    screen.queryByRole('button', { name: 'Same as last time' });
  const findLastTime = () =>
    screen.findByRole('button', { name: 'Same as last time' });

  const porridge = {
    name: 'Porridge',
    grams: 300,
    kcal: 330,
    proteinG: 9,
    fatG: 6,
    carbsG: 60,
    confidence: 0.9,
  };
  const recalcButton = () =>
    screen.queryByRole('button', { name: 'Recalculate from photo' });
  const banner = () => screen.queryByText('AI is back');
  const confirmWhole = () => {
    expect(within(dialog()!).getByText('Recalculate the whole?')).toBeTruthy();
    fireEvent.click(
      within(dialog()!).getByRole('button', { name: 'Recalculate' }),
    );
  };

  afterEach(() => clearLocal(9));

  it('no action without AI or without the full photo (AC-10.7)', async () => {
    await setup(withPhoto(), { recognition: 'not_configured' });
    expect(banner()).toBeNull();
    expect(recalcButton()).toBeNull();
    cleanup();
    await clearLocal(9);
    await setup(withPhoto({ photo: { id: 'p1', full: false } }));
    expect(banner()).toBeNull();
    expect(recalcButton()).toBeNull();
    // «Refine» still works with text (OCT-232 §6): no «Recognize again», the reason under the field.
    expect(
      screen.queryByRole('button', { name: 'Recognize again' }),
    ).toBeNull();
    expect(screen.getByText('The photo is no longer stored')).toBeTruthy();
  });

  it('the thumbnail opens the full photo, or only the preview once it is deleted (OCT-428)', async () => {
    const shown = () =>
      [...document.querySelectorAll('.viewer img')].map((i) =>
        i.getAttribute('src'),
      );
    await setup(withPhoto(), { recognition: 'not_configured' });
    fireEvent.click(button('Open photo full screen'));
    expect(shown()).toEqual([
      '/api/photos/p1?size=preview',
      '/api/photos/p1?size=full',
    ]);
    cleanup();
    await clearLocal(9);
    await setup(withPhoto({ photo: { id: 'p1', full: false } }));
    fireEvent.click(button('Open photo full screen'));
    expect(shown()).toEqual(['/api/photos/p1?size=preview']);
    expect(screen.getByText('The full photo was deleted')).toBeTruthy();
  });

  it('«Not now» drops the banner and patches the offer', async () => {
    await setup(withPhoto());
    expect(banner()).toBeTruthy();
    expect(recalcButton()).toBeNull(); // no duplicate while the banner is up
    fireEvent.click(button('Not now'));
    await waitFor(() => expect(banner()).toBeNull());
    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({
          method: 'PATCH',
          body: expect.objectContaining({ recalcOffer: false }),
        }),
      ),
    );
  });

  it('a saved meal without a photo takes one online, attached by PATCH on save (OCT-126)', async () => {
    const bare = withPhoto({ photo: null, recalcOffer: false });
    const picture = () =>
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Illustration: Grains & sides, change',
        }),
      );
    await setup(bare);
    const closeSheet = () =>
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Close',
        }),
      );
    // Offline: no photo items (only online, OCT-126).
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    picture();
    expect(screen.queryByRole('button', { name: 'From library' })).toBeNull();
    closeSheet();
    offline.mockRestore();
    act(() => void window.dispatchEvent(new Event('online')));

    expect(
      screen.queryByRole('button', { name: 'Recognize again' }),
    ).toBeNull();
    picture();
    fireEvent.click(button('From library'));
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    // The photo can be recognized right away; the picture sheet no longer offers one.
    expect(button('Recognize again')).toBeTruthy();
    picture();
    expect(screen.queryByRole('button', { name: 'From library' })).toBeNull();
    closeSheet();
    fireEvent.click(button('Save'));
    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({
          method: 'PATCH',
          body: expect.objectContaining({ photoId: 'p1' }),
        }),
      ),
    );
  });

  async function uploadHeld(answer: Response) {
    let release!: () => void;
    const held = new Promise<Response>(
      (done) => (release = () => done(answer)),
    );
    await setup(withPhoto({ photo: null, recalcOffer: false }), {
      upload: () => held,
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Illustration: Grains & sides, change',
      }),
    );
    fireEvent.click(button('From library'));
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    const slot = await screen.findByRole('button', { name: 'Add photo' });
    return { slot, release };
  }
  const patches = () => sent.filter((s) => s.method === 'PATCH');

  it('a saved meal waits for its photo upload: spinner slot, Save busy (OCT-317)', async () => {
    const { slot, release } = await uploadHeld(
      Response.json({ photoId: 'p1' }, { status: 201 }),
    );
    expect(slot.getAttribute('aria-busy')).toBe('true');
    expect(slot.querySelector('.button__spinner')).toBeTruthy();
    const save = button('Save');
    expect(save.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(save);
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true });
    await act(async () => {});
    expect(patches()).toEqual([]);

    await act(async () => release());
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    expect(screen.queryByRole('button', { name: 'Add photo' })).toBeNull();
    expect(button('Save').getAttribute('aria-busy')).toBeNull();
    fireEvent.click(button('Save'));
    await waitFor(() =>
      expect(patches()).toEqual([
        expect.objectContaining({
          body: expect.objectContaining({ photoId: 'p1' }),
        }),
      ]),
    );
  });

  it('Save and leave during the upload stays and says why (OCT-1575)', async () => {
    await uploadHeld(Response.json({ photoId: 'p1' }, { status: 201 }));
    fireEvent.change(when(), { target: { value: '2026-11-12T18:00' } });
    await waitFor(() => expect(isDirty()).toBe(true));
    await act(async () => void (await saveDirty()));
    expect(
      await screen.findByText(
        'The photo is still uploading. Try again in a few seconds.',
      ),
    ).toBeTruthy();
    expect(patches()).toEqual([]);
  });

  it('a failed upload frees the button: the meal saves without a photo (OCT-317)', async () => {
    const { release } = await uploadHeld(
      Response.json({ error: { code: 'internal' } }, { status: 500 }),
    );
    await act(async () => release());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Add photo' })).toBeNull(),
    );
    expect(document.querySelector('.meal-edit__thumb img')).toBeNull();
    expect(button('Done').getAttribute('aria-busy')).toBeNull();
    fireEvent.change(weight(), { target: { value: '250' } });
    fireEvent.click(button('Save'));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0]!.body).not.toHaveProperty('photoId');
  });

  it('a failed upload reopens the picture sheet with the error and a retry, no toast (OCT-318)', async () => {
    let fail = true;
    await setup(withPhoto({ photo: null, recalcOffer: false }), {
      upload: () =>
        fail
          ? Response.json({ error: { code: 'internal' } }, { status: 500 })
          : Response.json({ photoId: 'p1' }, { status: 201 }),
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Illustration: Grains & sides, change',
      }),
    );
    fireEvent.click(button('From library'));
    const file = new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [file] },
    });
    const error = await screen.findByRole('alert');
    expect(error.textContent).toBe('The photo didn’t upload. Try again.');
    const sheet = screen.getByRole('dialog');
    expect(
      within(sheet).getByRole('button', { name: 'Take photo' }),
    ).toBeTruthy();
    expect(screen.queryByText('Couldn’t upload the photo')).toBeNull();

    fail = false;
    fireEvent.click(
      within(sheet).getByRole('button', { name: 'From library' }),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offline the picture sheet has a hint in place of the photo items (OCT-318)', async () => {
    await setup(withPhoto({ photo: null, recalcOffer: false }), {
      upload: () =>
        Response.json({ error: { code: 'internal' } }, { status: 500 }),
    });
    const hint = 'You can add a photo once you’re back online';
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Illustration: Grains & sides, change',
      }),
    );
    expect(screen.queryByText(hint)).toBeNull();
    fireEvent.click(button('From library'));
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await screen.findByRole('alert');

    // Gone offline with the error on screen: only the hint stays.
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByText(hint)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'From library' })).toBeNull();

    offline.mockRestore();
    // Back online the data syncs: let it settle before the next test.
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByText(hint)).toBeNull();
    expect(button('From library')).toBeTruthy();
  });

  it('«Recognize again» shown: no «Recalculate from photo» (OCT-273)', async () => {
    await setup(withPhoto({ recalcOffer: false }));
    expect(button('Recognize again')).toBeTruthy();
    expect(recalcButton()).toBeNull();
  });

  it('no «Recognize again» (the model reads no photos): «Recalculate from photo» is back', async () => {
    await setup(withPhoto({ recalcOffer: false }));
    fireEvent.click(button('Recognize again'));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Recognize again' }),
      ).toBeNull(),
    );
    expect(recalcButton()).toBeTruthy();
  });

  it('keeps the draft; «Restore my numbers» brings it back as it was', async () => {
    await setup(withPhoto());
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
    fireEvent.change(weight(), { target: { value: '400' } });
    fireEvent.click(button('Recalculate'));
    expect(dialog()).toBeNull(); // the leave guard lets it through
    await screen.findByText('Porridge');
    expect(
      screen.getByRole('radio', { name: 'Lunch' }).getAttribute('aria-checked'),
    ).toBe('true');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Restore my numbers' }),
    );
    expect(screen.queryByText('Porridge')).toBeNull();
    expect((weight() as HTMLInputElement).value).toBe('400');
  });

  it('an imported meal is recalculated and comes back to its screen (OCT-1493)', async () => {
    await setup(withPhoto({ clientId: 'import:3:1' }));
    fireEvent.click(button('Recalculate'));
    expect(await screen.findByText('Porridge')).toBeTruthy();
    expect(location.pathname).toBe('/meal/import:3:1');
  });

  it('saving sends one PATCH with the AI dishes and the offer cleared (AC-10.10)', async () => {
    await setup(withPhoto());
    fireEvent.click(button('Recalculate'));
    await screen.findByText('Porridge');
    expect(banner()).toBeNull();
    fireEvent.click(button('Save'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      url: '/api/meals/5',
      body: {
        recalcOffer: false,
        items: [expect.objectContaining({ name: 'Porridge', source: 'ai' })],
      },
    });
  });

  it('a split entry recalculated from the photo is the whole again; the text «Refine» keeps the part (ADR-0073 §2)', async () => {
    const refine = () =>
      Response.json({ dishes: [porridge], questions: [], left: null });
    await setup(withPhoto({ split: true }));
    fireEvent.click(button('Recalculate'));
    confirmWhole();
    await screen.findByText('Porridge');
    fireEvent.click(button('Save'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toMatchObject({ recalcOffer: false, split: false });

    for (const again of [true, false]) {
      cleanup();
      await clearLocal(9);
      await setup(withPhoto({ split: true, recalcOffer: false }), { refine });
      fireEvent.change(
        screen.getByRole('textbox', { name: 'What should I fix?' }),
        { target: { value: 'porridge' } },
      );
      // With a text typed there are two «Recognize again».
      fireEvent.click(
        screen.getAllByRole('button', {
          name: again ? 'Recognize again' : 'Refine',
        })[0]!,
      );
      // The text «Refine» keeps the part, so it does not ask.
      if (again) confirmWhole();
      else expect(dialog()).toBeNull();
      await screen.findByText('Porridge');
      fireEvent.click(button('Save'));
      await waitFor(() => expect(sent).toHaveLength(1));
      const { split } = sent[0]!.body as MealPatch;
      expect(split).toBe(again ? false : undefined);
    }
  });

  describe('the consent sheet names what «Refine» sends (OCT-1492)', () => {
    const denied = () =>
      Response.json(
        {
          error: {
            code: 'ai_consent_required',
            details: {
              providerKey: 'openai',
              provider: 'openai',
              aiSource: 'server',
            },
          },
        },
        { status: 403 },
      );
    const words = {
      en: {
        field: 'What should I fix?',
        refine: 'Refine',
        again: 'Recognize again',
        photo:
          'Food photo, the dishes of the meal and your notes; if you have them, names of recipes and cooked dishes (yours and those shared with you), names of your drinks, and dietary restrictions',
        photoSub: 'No location or camera data',
        text: 'The dishes of the meal and your notes; if you have them, names of recipes and cooked dishes (yours and those shared with you), names of your drinks, and dietary restrictions',
        textSub: 'No photos',
      },
      ru: {
        field: 'Что поправить?',
        refine: 'Уточнить',
        again: 'Распознать заново',
        photo:
          'Фото еды, блюда приёма и ваши уточнения; если есть — названия рецептов и готовых блюд, ваших и открытых вам, названия ваших напитков, ограничения в питании',
        photoSub: 'Без геолокации и данных камеры',
        text: 'Блюда приёма и ваши уточнения; если есть — названия рецептов и готовых блюд, ваших и открытых вам, названия ваших напитков, ограничения в питании',
        textSub: 'Без фото',
      },
    };
    const refineBody = () => {
      const call = vi
        .mocked(fetch)
        .mock.calls.find(([url]) => url === '/api/ai/refine');
      return JSON.parse(String(call![1]!.body));
    };

    it.each(
      (['en', 'ru'] as const).flatMap((locale) => [
        {
          locale,
          action: 'refine' as const,
          sends: 'photo' as const,
          recognition: 'ready',
        },
        {
          locale,
          action: 'again' as const,
          sends: 'photo' as const,
          recognition: 'ready',
        },
        {
          locale,
          action: 'refine' as const,
          sends: 'text' as const,
          recognition: 'ready',
        },
        // The meal has a photo, but the model reads none.
        {
          locale,
          action: 'refine' as const,
          sends: 'text' as const,
          recognition: 'no_vision',
        },
      ]),
    )(
      '$locale, $action, sends $sends, $recognition',
      async ({ locale, action, sends, recognition }) => {
        localStorage.setItem(LOCALE_STORAGE_KEY, locale);
        const w = words[locale];
        await setup(
          withPhoto({
            recalcOffer: false,
            ...(sends === 'text' && recognition === 'ready' && { photo: null }),
          }),
          { recognition, refine: denied },
        );
        if (action === 'refine')
          fireEvent.change(screen.getByRole('textbox', { name: w.field }), {
            target: { value: 'porridge' },
          });
        fireEvent.click(button(w[action]));
        const sheet = within(await screen.findByRole('dialog'));
        const other = sends === 'photo' ? 'text' : 'photo';
        expect(sheet.getByText(w[sends])).toBeTruthy();
        expect(sheet.getByText(w[`${sends}Sub`])).toBeTruthy();
        expect(sheet.queryByText(w[other])).toBeNull();
        expect(sheet.queryByText(w[`${other}Sub`])).toBeNull();
        expect(refineBody().photoId).toBe(sends === 'photo' ? 'p1' : undefined);
      },
    );
  });

  it('leaving after a recalculation asks, and the entry stays (AC-10.9)', async () => {
    await setup(withPhoto());
    fireEvent.click(button('Recalculate'));
    await screen.findByText('Porridge');
    // The rows show at commit, the screen marks itself dirty in an effect right after.
    await waitFor(() => expect(isDirty()).toBe(true));
    fireEvent.click(button('Close'));
    await act(async () => fireEvent.click(button('Don’t save')));
    expect(screen.getByText('Day page')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('an expired photo: no «Try again», back to the entry unchanged (E-10.1)', async () => {
    await setup(withPhoto(), {
      recognize: () =>
        Response.json({ error: { code: 'photo_expired' } }, { status: 410 }),
    });
    fireEvent.click(button('Recalculate'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('The photo is no longer stored')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retake' })).toBeNull();
    fireEvent.click(button('Back to the entry'));
    expect(await screen.findByText('Buckwheat')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('a part asks before the recalculation, «Cancel» starts nothing (AC-I.3)', async () => {
    const recognize = vi.fn(() => Response.json({ dishes: [porridge] }));
    const refine = vi.fn(() =>
      Response.json({ dishes: [porridge], questions: [], left: null }),
    );
    // The banner, then «Recognize again».
    for (const recalcOffer of [true, false]) {
      await setup(withPhoto({ split: true, recalcOffer }), {
        recognize,
        refine,
      });
      fireEvent.click(button(recalcOffer ? 'Recalculate' : 'Recognize again'));
      fireEvent.click(
        within(dialog()!).getByRole('button', { name: 'Cancel' }),
      );
      expect(dialog()).toBeNull();
      expect(screen.getByText('Buckwheat')).toBeTruthy();
      if (!recalcOffer) break;
      cleanup();
      await clearLocal(9);
    }
    expect(recognize).not.toHaveBeenCalled();
    expect(refine).not.toHaveBeenCalled();

    // Read again and not saved yet: it is the whole already, the second time does not ask.
    fireEvent.click(button('Recognize again'));
    confirmWhole();
    await screen.findByText('Porridge');
    fireEvent.click(button('Recognize again'));
    expect(dialog()).toBeNull();
    await waitFor(() => expect(refine).toHaveBeenCalledTimes(2));
  });

  describe('«Split» → «Send» and the offers sent (OCT-1262)', () => {
    const DAY_MS = 86_400_000;
    const person = (id: number, name: string, over: Partial<Person> = {}) => ({
      id,
      name,
      shares: { dishes: true },
      sharesWithMe: { dishes: true },
      lastSharedAt: null,
      ...over,
    });
    const offer = (over: Partial<Split> = {}): Split => ({
      id: 7,
      mealClientId: 'm5',
      toName: 'Sasha',
      dishName: null,
      status: 'pending',
      parts: 2,
      mine: 1,
      expiresAt: new Date(Date.now() + 6.5 * DAY_MS).toISOString(),
      restored: false,
      seen: false,
      ...over,
    });
    const [rice] = saved().items;
    const whole = () =>
      withPhoto({
        recalcOffer: false,
        editRev: 3,
        items: [rice!, { ...rice!, name: 'Pilaf', grams: 300, kcal: 501 }],
      });
    const half = (editRev = 4) => ({
      ...whole(),
      editRev,
      split: true,
      items: whole().items.map((i) => ({
        ...i,
        grams: i.grams! / 2,
        givenG: i.grams! / 2,
        kcal: i.kcal / 2,
      })),
    });
    const refuse = (code: string, status = 409, details?: unknown) =>
      Response.json({ error: { code, details } }, { status });
    const posts = () => sent.filter((s) => s.url.startsWith('/api/splits'));
    const sheet = () => screen.queryByRole('dialog', { name: 'Split' });
    const open = () => fireEvent.click(button('Split'));
    const pick = (name: RegExp) =>
      fireEvent.click(screen.getByRole('radio', { name }));
    const press = (name: string) =>
      act(async () => fireEvent.click(button(name)));
    const people = [person(1, 'Sasha')];
    const linked = () => ({ people });
    const weightIs = (g: string) =>
      waitFor(() => expect((weight() as HTMLInputElement).value).toBe(g));

    it('in half with the photo in two taps; «Undo» brings the whole back (AC-B.8, AC-B.9)', async () => {
      await setup(whole(), {
        sync: linked,
        splits: (path) =>
          path
            ? Response.json({
                split: offer({ status: 'recalled', restored: true }),
                meal: { ...whole(), editRev: 5 },
              })
            : Response.json({ split: offer(), meal: half() }, { status: 201 }),
      });
      open();
      expect(sheet()!.textContent).toMatch(
        /Sasha will see this next time .* No notification/,
      );
      await press('Send');
      expect(await screen.findByText('Sent · Sasha')).toBeTruthy();
      expect(sheet()).toBeNull();
      expect(posts()[0]!.body).toEqual({
        clientId: expect.any(String),
        mealClientId: 'm5',
        personId: 1,
        baseRev: 3,
        parts: 2,
        mine: 1,
        withPhoto: true,
      });
      await weightIs('100');
      expect(isDirty()).toBe(false);
      expect(button('Done')).toBeTruthy();
      const row = await screen.findByText('Whole dinner · gave 1 of 2 shares');
      expect(row.closest('li')!.textContent).toMatch(
        /Waiting for a reply · 7\sdays left/,
      );

      await press('Undo');
      await weightIs('200');
      expect(button('Done')).toBeTruthy();
      expect(posts()[1]).toMatchObject({
        url: '/api/splits/7/recall',
        body: { restore: true },
      });
      expect(await screen.findByText('Taken back')).toBeTruthy();
      expect(
        await screen.findByText('What you gave is back in your diary'),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Withdraw/ })).toBeNull();
    });

    it('no «Same as last time» once a part is sent; «Undo» brings it back (OCT-1356)', async () => {
      await setup(whole(), {
        previous: later,
        sync: linked,
        splits: (path) =>
          path
            ? Response.json({
                split: offer({ status: 'recalled', restored: true }),
                meal: { ...whole(), editRev: 5 },
              })
            : Response.json({ split: offer(), meal: half() }, { status: 201 }),
      });
      await findLastTime();
      open();
      await press('Send');
      await weightIs('100');
      await waitFor(() => expect(lastTime()).toBeNull());
      await press('Undo');
      await weightIs('200');
      expect(await findLastTime()).toBeTruthy();
    });

    it('one dish without the photo; the photo of several dishes warns (AC-B.11, AC-B.12)', async () => {
      await setup(whole(), {
        sync: linked,
        splits: () =>
          Response.json({ split: offer({ dishName: 'Pilaf' }), meal: half() }),
      });
      fireEvent.click(screen.getByRole('button', { name: /^Pilaf/ }));
      fireEvent.click(button('Split this dish'));
      const warning = 'Sasha will see the whole photo, not just this dish.';
      expect(sheet()!.textContent).toContain(warning);
      fireEvent.click(screen.getByRole('switch', { name: 'Include photo' }));
      expect(sheet()!.textContent).not.toContain(warning);
      await press('Send');
      await screen.findByText('Pilaf · gave 1 of 2 shares');
      expect(posts()[0]!.body).toMatchObject({ dish: 1, withPhoto: false });
    });

    describe('a dish with parts (OCT-1429)', () => {
      const partOf = {
        id: 'plate',
        name: 'Rice plate',
        illustration: 'plate' as const,
        illustrationManual: false,
      };
      const plate = (tea = true) =>
        withPhoto({
          recalcOffer: false,
          editRev: 3,
          items: [
            { ...rice!, partOf },
            ...(tea ? [{ ...rice!, name: 'Tea', kcal: 2 }] : []),
            { ...rice!, name: 'Chicken', grams: 100, kcal: 180, partOf },
          ],
        });
      const halfPlate = () => ({
        ...plate(),
        editRev: 4,
        split: true,
        items: plate().items.map((i) =>
          i.partOf
            ? {
                ...i,
                grams: i.grams! / 2,
                givenG: i.grams! / 2,
                kcal: i.kcal / 2,
              }
            : i,
        ),
      });
      const toggle = (name = 'Rice plate') =>
        screen.getByRole('button', { name: new RegExp(`^${name}, `) });
      const label = () =>
        toggle().getAttribute('aria-label')!.replaceAll('\u00a0', ' ');
      const openDish = () => {
        fireEvent.click(toggle());
        fireEvent.click(button('Edit Rice plate'));
      };
      const setWeight = (g: string) =>
        fireEvent.change(
          within(screen.getByRole('dialog')).getByRole('textbox', {
            name: /^Whole dish weight/,
          }),
          { target: { value: g } },
        );
      const warning = 'Sasha will see the whole photo, not just this dish.';
      const grams = async () => {
        const db = await openUserDb(9);
        const meal = await db.get('meals', 'm5');
        db.close();
        return meal!.items.map((i) => i.grams);
      };

      it('goes whole, its sheet saved first; «Undo» brings the dish back', async () => {
        await setup(plate(), {
          sync: linked,
          splits: (path) =>
            path
              ? Response.json({
                  split: offer({ status: 'recalled', restored: true }),
                  meal: { ...plate(), editRev: 5 },
                })
              : Response.json({
                  split: offer({ dishName: 'Rice plate' }),
                  meal: halfPlate(),
                }),
        });
        openDish();
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
          target: { value: 'Big plate' },
        });
        fireEvent.click(button('Split this dish'));
        expect(within(sheet()!).getByText(/^Big plate · 430/)).toBeTruthy();
        expect(sheet()!.textContent).toContain(warning);
        await press('Send');
        await screen.findByText('Rice plate · gave 1 of 2 shares');
        expect(sent.map((s) => s.method)).toEqual(['PATCH', 'POST']);
        expect(
          (sent[0]!.body as Meal).items.map((i) => i.partOf?.name),
        ).toEqual(['Big plate', undefined, 'Big plate']);
        expect(posts()[0]!.body).toMatchObject({
          dish: { partOfId: 'plate' },
        });
        await waitFor(() =>
          expect(label()).toBe('Rice plate, 150 g, 215 kcal, 2 parts'),
        );
        expect(document.activeElement).toBe(toggle());

        await press('Undo');
        await waitFor(() =>
          expect(label()).toBe('Rice plate, 300 g, 430 kcal, 2 parts'),
        );
      });

      it('the only dish of the meal: the photo shows nothing else', async () => {
        await setup(plate(false), { sync: linked });
        openDish();
        fireEvent.click(button('Split this dish'));
        expect(
          screen.getByRole('switch', { name: 'Include photo' }),
        ).toBeTruthy();
        expect(sheet()!.textContent).not.toContain(warning);
      });

      it('one part goes as its row', async () => {
        await setup(plate(), {
          sync: linked,
          splits: () =>
            Response.json({
              split: offer({ dishName: 'Chicken' }),
              meal: halfPlate(),
            }),
        });
        fireEvent.click(toggle());
        fireEvent.click(button('Edit Chicken'));
        fireEvent.click(button('Split this part'));
        expect(within(sheet()!).getByText(/^Chicken · 180/)).toBeTruthy();
        expect(sheet()!.textContent).toContain(warning);
        await press('Send');
        await screen.findByText('Sent · Sasha');
        expect(posts()[0]!.body).toMatchObject({ dish: 2 });
      });

      it('an older server refuses: says so, sends nothing else, «Keep my share» still works', async () => {
        await setup(plate(), {
          sync: linked,
          splits: () => refuse('validation_failed', 400),
        });
        openDish();
        fireEvent.click(button('Split this dish'));
        await press('Send');
        await screen.findByText(/^This server can’t split a whole dish yet/);
        expect(posts()).toHaveLength(1);
        expect(await grams()).toEqual([200, 200, 100]);
        pick(/^Just my share/);
        await press('Keep my share');
        await waitFor(() => expect(sheet()).toBeNull());
        await waitFor(() =>
          expect(
            (sent.at(-1)!.body as Meal).items?.map((i) => i.grams),
          ).toEqual([100, 200, 50]),
        );
      });

      it('the same refusal of a whole meal is not about dishes', async () => {
        await setup(plate(), {
          sync: linked,
          splits: () => refuse('validation_failed', 400),
        });
        open();
        await press('Send');
        await screen.findByText(/^Couldn’t send\. Your entry hasn’t changed/);
      });

      it('«Keep my share» after a new weight: other rows stay, «Undo» returns the new weight', async () => {
        await setup(plate(), { offline: true });
        openDish();
        setWeight('600');
        fireEvent.click(button('Split this dish'));
        await press('Keep my share');
        await waitFor(() => expect(sheet()).toBeNull());
        expect(await grams()).toEqual([200, 200, 100]);
        await waitFor(() => expect(document.activeElement).toBe(toggle()));

        await press('Undo');
        await waitFor(async () =>
          expect(await grams()).toEqual([400, 200, 200]),
        );
        await waitFor(() => expect(label()).toMatch(/^Rice plate, 600 g/));
        await waitFor(() => expect(document.activeElement).toBe(toggle()));
      });

      it('a weight after the split starts from the share', async () => {
        await setup(plate(), { offline: true });
        openDish();
        setWeight('600');
        fireEvent.click(button('Split this dish'));
        await press('Keep my share');
        await waitFor(() => expect(sheet()).toBeNull());
        fireEvent.click(button('Edit Rice plate'));
        setWeight('150');
        fireEvent.click(
          within(screen.getByRole('dialog')).getByRole('button', {
            name: 'Done',
          }),
        );
        expect(button('Save')).toBeTruthy();
        expect(label()).toBe('Rice plate, 150 g, 215 kcal, 2 parts');
      });
    });

    it('unsaved edits are saved first, then sent on the new revision', async () => {
      await setup(whole(), {
        sync: linked,
        splits: () => Response.json({ split: offer(), meal: half() }),
      });
      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      open();
      await press('Send');
      await screen.findByText('Sent · Sasha');
      expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
        'PATCH /api/meals/5',
        'POST /api/splits',
      ]);
      expect(sent[0]!.body).toMatchObject({ mealType: 'lunch', baseRev: 3 });
    });

    it('edits that do not reach the server: nothing is sent, «Keep my share» still works (AC-G.2)', async () => {
      await setup(whole(), { sync: linked, offline: true });
      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      open();
      await press('Send');
      expect(
        await screen.findByText(/^This entry hasn’t synced yet, so nothing/),
      ).toBeTruthy();
      expect(posts()).toEqual([]);
      const row = await screen.findByRole('radio', { name: /^Sasha/ });
      await waitFor(() =>
        expect(row.textContent).toContain('This entry has to sync first'),
      );
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect((button('Send') as HTMLButtonElement).disabled).toBe(true);
      pick(/^Just my share/);
      await press('Keep my share');
      await waitFor(() => expect(sheet()).toBeNull());
    });

    it('no answer: the sync shows the split at once, the open sheet keeps its numbers and a repeat is the same request', async () => {
      let through = false;
      await setup(whole(), {
        sync: (since) =>
          through && since !== '0'
            ? { meals: [half()], splits: [offer()], rev: 2 }
            : linked(),
        splits: () => {
          if (through) return Response.json({ split: offer(), meal: half() });
          through = true; // it reached the server, the answer did not come back
          throw new TypeError('network');
        },
      });
      open();
      await press('Send');
      expect(
        await screen.findByText(/^No answer from the server/),
      ).toBeTruthy();
      await screen.findByText('Shared');
      await weightIs('100');
      expect(screen.getByText(/^Dinner · 751/)).toBeTruthy();
      await press('Send');
      await screen.findByText('Sent · Sasha');
      expect(posts()[1]!.body).toEqual(posts()[0]!.body);
    });

    it('no answer, then another choice: a new request on the old revision, so it cannot split twice', async () => {
      let through = false;
      await setup(whole(), {
        sync: (since) =>
          through && since !== '0'
            ? { meals: [half()], splits: [offer()], rev: 2 }
            : linked(),
        splits: () => {
          if (through) return refuse('edit_conflict', 409, { meal: half() });
          through = true;
          throw new TypeError('network');
        },
      });
      open();
      await press('Send');
      await screen.findByText(/^No answer from the server/);
      await screen.findByText('Shared');
      fireEvent.click(screen.getByRole('switch', { name: 'Include photo' }));
      await press('Send');
      expect(
        await screen.findByText(/^This entry has changed on another device/),
      ).toBeTruthy();
      const [a, b] = posts().map((p) => p.body as Record<string, unknown>);
      expect(b!.baseRev).toBe(a!.baseRev);
      expect(b!.clientId).not.toBe(a!.clientId);
      // From here on the numbers are the fresh ones.
      expect(screen.getByText(/^Dinner · 376/)).toBeTruthy();
    });

    it('no answer, then «Keep my share»: the part is not halved again', async () => {
      let through = false;
      await setup(whole(), {
        sync: (since) =>
          through && since !== '0'
            ? { meals: [half()], splits: [offer()], rev: 2 }
            : linked(),
        splits: () => {
          through = true;
          throw new TypeError('network');
        },
      });
      open();
      await press('Send');
      await screen.findByText('Shared');
      await weightIs('100');
      pick(/^Just my share/);
      await press('Keep my share');
      expect(
        await screen.findByText(/^This entry has changed on another device/),
      ).toBeTruthy();
      expect(sent.filter((s) => s.method === 'PATCH')).toEqual([]);
    });

    it('a photo that was not copied: again, or without it (E-10)', async () => {
      await setup(whole(), {
        sync: linked,
        splits: (_, body) =>
          (body as { withPhoto: boolean }).withPhoto
            ? refuse('photo_copy_failed', 500)
            : Response.json({ split: offer(), meal: half() }),
      });
      open();
      await press('Send');
      await screen.findByText(/^The photo couldn’t be copied/);
      await press('Send');
      await screen.findByText(/^The photo couldn’t be copied/);
      expect(posts()[1]!.body).toEqual(posts()[0]!.body);
      await press('Send without photo');
      await screen.findByText('Sent · Sasha');
      expect(posts()[2]!.body).toMatchObject({ withPhoto: false });
    });

    it('access closed while the sheet is open: explained, and nobody else is chosen instead', async () => {
      let closed = false;
      await setup(whole(), {
        sync: () => ({
          people: closed
            ? [person(2, 'Mom')]
            : [
                person(2, 'Mom'),
                person(1, 'Sasha', { lastSharedAt: '2026-12-20T10:00:00Z' }),
              ],
        }),
        splits: () => {
          closed = true;
          return refuse('split_not_allowed');
        },
      });
      open();
      const radios = screen
        .getAllByRole('radio')
        .filter((r) => sheet()!.contains(r));
      // The last one shared with goes first.
      expect(radios.map((r) => r.textContent)).toEqual([
        'SSasha',
        'MMom',
        'Just my shareDon’t send to anyone',
      ]);
      await press('Send');
      await screen.findByText(/^Couldn’t send: the connection or access/);
      await waitFor(() =>
        expect(screen.queryByRole('radio', { name: 'Sasha' })).toBeNull(),
      );
      expect(button('Keep my share')).toBeTruthy();
    });

    it('20 unanswered offers name the person', async () => {
      await setup(whole(), {
        sync: linked,
        splits: () => refuse('split_limit'),
      });
      open();
      await press('Send');
      await screen.findByText(/^Sasha already has 20 unanswered offers/);
    });

    it('nobody to send to: a way to People with the add sheet, or to turn «Dishes» on (AC-A.7, E-11)', async () => {
      await setup(whole());
      open();
      expect(button('Keep my share')).toBeTruthy();
      expect(screen.queryByRole('switch')).toBeNull();
      fireEvent.click(button('Add a person'));
      expect(location.pathname).toBe('/settings/people');
      expect(history.state).toEqual({ add: true });
      cleanup();
      await clearLocal(9);
      await setup(whole(), {
        sync: () => ({
          people: [person(1, 'Sasha', { shares: { dishes: false } })],
        }),
      });
      open();
      expect(screen.queryByRole('radio', { name: 'Sasha' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /^Open People/ }));
      expect(history.state).toBeNull();
    });

    it('offline: people and offers are off with a reason (AC-G.1)', async () => {
      await setup(whole(), {
        sync: () => ({ ...linked(), splits: [offer()] }),
      });
      await screen.findByText('Shared');
      const onLine = vi
        .spyOn(navigator, 'onLine', 'get')
        .mockReturnValue(false);
      await act(async () => window.dispatchEvent(new Event('offline')));
      expect(
        screen.getByText('You can change this once you’re online.'),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Withdraw/ })).toBeNull();
      open();
      expect(
        screen.getByRole('radio', { name: /^Sasha/ }).textContent,
      ).toContain('Needs a connection');
      pick(/^Sasha/);
      expect(button('Keep my share')).toBeTruthy();
      onLine.mockRestore();
    });

    it('«Withdraw» keeps my part, or saves the edits and brings the whole back (AC-D.3)', async () => {
      let splits = [offer()];
      await setup(half(), {
        sync: () => ({ ...linked(), splits }),
        splits: (_, body) => {
          const { restore } = body as { restore: boolean };
          const split = offer({ status: 'recalled', restored: restore });
          // The older offer comes only with the sync after the answer: it shows that sync has landed.
          splits = [offer({ id: 6, toName: 'Mom', status: 'declined' }), split];
          return Response.json({
            split,
            meal: restore ? { ...whole(), editRev: 6 } : half(),
          });
        },
      });
      fireEvent.change(weight(), { target: { value: '90' } });
      fireEvent.click(await screen.findByRole('button', { name: /^Withdraw/ }));
      expect(within(dialog()!).getByText('Withdraw the offer?')).toBeTruthy();
      await press('Keep my share');
      await screen.findByText('Withdrawn');
      expect(posts().at(-1)!.body).toEqual({ restore: false });
      // The edit made before is still there, and still to save (OCT-1578).
      expect((weight() as HTMLInputElement).value).toBe('90');
      expect(button('Save')).toBeTruthy();
      fireEvent.change(weight(), { target: { value: '100' } });
      expect(button('Done')).toBeTruthy();
      // The sync that follows the answer is on the screen before the next step.
      await screen.findByText('Declined');

      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      await press('Take back what I gave: Sasha');
      await waitFor(() =>
        expect(posts().at(-1)!.url).toBe('/api/splits/7/restore'),
      );
      expect(sent.at(-2)).toMatchObject({
        method: 'PATCH',
        body: { mealType: 'lunch' },
      });
      expect(await screen.findByRole('button', { name: 'Done' })).toBeTruthy();
    });

    it('past its time an offer is restored, not withdrawn, marked by the server or not', async () => {
      let split = offer({ expiresAt: '2026-12-01T00:00:00Z' });
      await setup(half(), {
        sync: () => ({ splits: [split] }),
        splits: () => {
          split = offer({ status: 'expired', restored: true });
          return Response.json({
            split,
            // The dish was edited since: the part comes back on its own.
            meal: { ...half(5), items: [...half().items, rice!] },
          });
        },
      });
      await screen.findByText('Expired');
      await press('Take back what I gave: Sasha');
      await screen.findByText('What you gave was added separately');
      expect(posts()[0]!.url).toBe('/api/splits/7/restore');
    });

    it.each([
      [
        { status: 'accepted', restored: false },
        'Sasha has already accepted, so this can’t be withdrawn.',
        'Accepted',
      ],
      [
        { status: 'declined', restored: false },
        'Sasha · Declined. Your entry hasn’t changed.',
        'Declined',
      ],
    ] as const)(
      'answered before «Withdraw»: %o (E-8)',
      async (now, text, badge) => {
        let answered = false;
        await setup(half(), {
          sync: () => ({ splits: [offer(answered ? now : {})] }),
          splits: () => {
            answered = true;
            return refuse('split_closed', 409, now);
          },
        });
        fireEvent.click(
          await screen.findByRole('button', { name: /^Withdraw/ }),
        );
        await press('Take back what I gave');
        await screen.findByText(text);
        expect(await screen.findByText(badge)).toBeTruthy();
      },
    );

    it('the meal is gone on the server: says so', async () => {
      await setup(half(), {
        sync: () => ({ splits: [offer({ status: 'declined' })] }),
        splits: () => refuse('split_meal_gone'),
      });
      await screen.findByText('Declined');
      await press('Take back what I gave: Sasha');
      await screen.findByText(/^This meal has been deleted/);
    });

    describe('«Remove» in the list of offers (OCT-1537)', () => {
      const given = [
        { name: 'Buckwheat', kcal: 100 },
        { name: 'Rice', kcal: 25 },
      ];
      const closed = (over: Partial<Split> = {}) =>
        offer({ status: 'declined', given, ...over });
      const row = (id: number) =>
        document.querySelector(`[data-split="${id}"]`);
      const cancel = () =>
        within(dialog()!).getByRole('button', { name: 'Cancel' });
      const names = (within_: Element) =>
        within(within_ as HTMLElement)
          .queryAllByRole('button')
          .map((b) => b.textContent);
      /** The server: removes a row, keeps it in the sync as hidden; `answer` replaces its reply. */
      async function list(
        splits: Split[],
        answer?: (id: number) => Response | Promise<Response> | undefined,
      ) {
        await setup(half(), {
          sync: () => ({ ...linked(), splits }),
          splits: (path, body) => {
            const id = Number(/\d+/.exec(path)![0]);
            const reply = answer?.(id);
            if (reply) return reply;
            const { restore } = body as { restore: boolean };
            splits = splits.map((s) =>
              s.id === id
                ? {
                    ...s,
                    restored: s.restored || restore,
                    hidden: true,
                    seen: true,
                    given: [],
                  }
                : s,
            );
            return Response.json({
              split: splits.find((s) => s.id === id),
              meal: restore ? { ...whole(), editRev: 6 } : half(),
            });
          },
        });
        await screen.findByText('Shared');
      }

      it('each state has its own buttons; a hidden row is not shown', async () => {
        const all = [
          offer({ id: 1, given }),
          closed({ id: 2, status: 'accepted' }),
          closed({ id: 3, status: 'declined' }),
          closed({ id: 4, status: 'expired' }),
          closed({ id: 5, status: 'recalled' }),
          closed({ id: 6, status: 'canceled', toName: null }),
          closed({ id: 7, restored: true, given: [] }),
          closed({ id: 8, hidden: true, given: [], toName: 'Ghost' }),
        ];
        await list(all);
        const back = ['Take back what I gave', 'Remove'];
        expect([1, 2, 3, 4, 5, 6, 7].map((id) => names(row(id)!))).toEqual([
          ['Withdraw'],
          ['Remove'],
          back,
          back,
          back,
          back,
          ['Remove'],
        ]);
        expect(row(8)).toBeNull();
        const remove = within(row(3) as HTMLElement).getByRole('button', {
          name: 'Remove: Sasha',
        });
        expect(
          document.getElementById(remove.getAttribute('aria-describedby')!)!
            .textContent,
        ).toBe('Declined');
      });

      it('an older server sends no `given`: no «Remove»', async () => {
        await list([
          offer({ id: 1, status: 'declined' }),
          offer({ id: 2, status: 'accepted' }),
        ]);
        expect(names(row(1)!)).toEqual(['Take back what I gave']);
        expect(names(row(2)!)).toEqual([]);
      });

      it('offline: no buttons, one reason under the list', async () => {
        await list([closed({ id: 1 }), closed({ id: 2 })]);
        const onLine = vi
          .spyOn(navigator, 'onLine', 'get')
          .mockReturnValue(false);
        await act(async () => window.dispatchEvent(new Event('offline')));
        expect(names(row(1)!)).toEqual([]);
        expect(
          screen.getAllByText('You can change this once you’re online.'),
        ).toHaveLength(1);
        onLine.mockRestore();
      });

      it.each([
        [closed(), true],
        [closed({ status: 'accepted' }), false],
      ])(
        'an unsent entry: «Remove» works, the reason only when «Take back» is hidden',
        async (split, reasoned) => {
          await list([split]);
          await act(async () => {
            const db = await openUserDb(9);
            await db.add('outbox', {
              kind: 'patchMeal',
              clientId: 'm5',
              body: {},
              error: 'validation_failed',
            } as never);
            db.close();
            emitChange();
          });
          if (reasoned)
            await screen.findByText(/^You can take back .* has synced\.$/);
          else await act(() => new Promise((r) => setTimeout(r, 50)));
          expect(names(row(7)!)).toEqual(['Remove']);
          expect(screen.queryAllByText(/^You can take back/)).toHaveLength(
            reasoned ? 1 : 0,
          );
          await press('Remove: Sasha');
          if (!reasoned) return;
          expect(names(dialog()!)).toEqual([
            'Remove without taking back',
            'Cancel',
          ]);
          expect(dialog()!.textContent).toMatch(/has synced\. If you remove/);
          await press('Remove without taking back');
          await screen.findByText('Removed from the list');
          expect(posts().at(-1)).toMatchObject({
            url: '/api/splits/7/hide',
            body: { restore: false },
          });
        },
      );

      it('taken back before: goes at once, and the section with it; the focus on «Split»', async () => {
        await list([closed({ restored: true, given: [] })]);
        await press('Remove: Sasha');
        await screen.findByText('Removed from the list');
        expect(dialog()).toBeNull();
        await waitFor(() => expect(screen.queryByText('Shared')).toBeNull());
        expect(posts().map((p) => p.body)).toEqual([{ restore: false }]);
        expect(document.activeElement).toBe(button('Split'));
      });

      it('accepted: asks, and says that the other person keeps theirs', async () => {
        await list([closed({ status: 'accepted', given: [] })]);
        await press('Remove: Sasha');
        expect(names(dialog()!)).toEqual(['Cancel', 'Remove']);
        expect(dialog()!.textContent).toContain(
          'The other person keeps their entry.',
        );
        expect(document.activeElement).toBe(
          within(dialog()!).getByRole('heading'),
        );
        fireEvent.click(cancel());
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(row(7));
        expect(posts()).toEqual([]);
        await press('Remove: Sasha');
        await press('Remove');
        await screen.findByText('Removed from the list');
        expect((weight() as HTMLInputElement).value).toBe('100');
      });

      it('accepted, the account is deleted: only about the calories', async () => {
        await list([closed({ status: 'accepted', toName: null })]);
        await press('Remove: Deleted account');
        expect(dialog()!.textContent).not.toContain('The other person');
      });

      it('not taken back: «Take back and remove» saves the edits first and brings the part back', async () => {
        let go!: () => void;
        const gate = new Promise<void>((r) => (go = r));
        let held = true;
        await list([closed()], () =>
          held
            ? gate.then(() =>
                Response.json({
                  split: closed({ restored: true, hidden: true, given: [] }),
                  meal: { ...whole(), editRev: 6 },
                }),
              )
            : undefined,
        );
        fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
        await press('Remove: Sasha');
        expect(dialog()!.textContent).toMatch(
          /Sasha · Declined\. The 125\skcal you gave/,
        );
        expect(document.activeElement).toBe(cancel());
        await press('Take back and remove');
        const busy = within(dialog()!).getByRole('button', {
          name: 'Taking back…',
        });
        expect(document.activeElement).toBe(busy);
        expect((cancel() as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(busy, { key: 'Escape' });
        expect(dialog()).toBeTruthy();
        held = false;
        await act(async () => go());
        await screen.findByText('What you gave is back in your diary');
        expect(dialog()).toBeNull();
        await weightIs('200');
        expect(sent.at(-2)).toMatchObject({
          method: 'PATCH',
          body: { mealType: 'lunch' },
        });
        expect(posts().at(-1)!.body).toEqual({ restore: true });
      });

      it('removed on another device without taking back: a success, but nothing came back', async () => {
        await list([closed()], () =>
          Response.json({
            split: closed({ hidden: true, seen: true, given: [] }),
            meal: half(),
          }),
        );
        await press('Remove: Sasha');
        await press('Take back and remove');
        await screen.findByText('Removed from the list');
        expect(screen.queryByText(/is back in your diary/)).toBeNull();
      });

      it.each([
        ['Take back and remove', refuse('split_meal_full'), /more than 50/],
        [
          'Remove without taking back',
          Response.error(),
          'No answer from the server. Try again.',
        ],
      ])(
        'refused «%s»: the question closes, says why, the focus on the row',
        async (name, reply, text) => {
          await list([closed()], () => reply);
          await press('Remove: Sasha');
          await press(name);
          await screen.findByText(text);
          expect(dialog()).toBeNull();
          await waitFor(() => expect(document.activeElement).toBe(row(7)));
          expect(names(row(7)!)).toEqual(['Take back what I gave', 'Remove']);
        },
      );

      it.each([
        ['first', 3, 2],
        ['middle', 2, 1],
        ['last', 1, 2],
      ])(
        'the %s row removed: the focus on its neighbour',
        async (_, id, next) => {
          // Newest first: 3, 2, 1.
          await list(
            [1, 2, 3].map((n) =>
              closed({ id: n, toName: `P${n}`, restored: true, given: [] }),
            ),
          );
          await press(`Remove: P${id}`);
          await waitFor(() => expect(row(id)).toBeNull());
          await waitFor(() => expect(document.activeElement).toBe(row(next)));
        },
      );
    });

    describe('the whole recognized again: nothing to take back (OCT-1543)', () => {
      const given = [{ name: 'Buckwheat', kcal: 100 }];
      const closed = (over: Partial<Split> = {}) =>
        offer({ status: 'declined', given, ...over });
      const names = () =>
        within(document.querySelector<HTMLElement>('[data-split="7"]')!)
          .queryAllByRole('button')
          .map((b) => b.textContent);
      const partButtons = ['Take back what I gave', 'Remove'];
      async function start(split: Split, meal: Meal = half()) {
        await setup(meal, {
          sync: () => ({ ...linked(), splits: [split] }),
          refine: () =>
            Response.json({ dishes: [porridge], questions: [], left: null }),
          splits: (path, body) => {
            const { restore } = (body ?? {}) as { restore?: boolean };
            split = {
              ...split,
              restored: path.endsWith('/restore') || !!restore,
              ...(path.endsWith('/hide') && { hidden: true, given: [] }),
              ...(path.endsWith('/recall') && { status: 'recalled' as const }),
            };
            return Response.json({ split, meal: null });
          },
        });
        await screen.findByText('Shared');
      }
      async function rescan() {
        fireEvent.click(button('Recognize again'));
        confirmWhole();
        await screen.findByText('Porridge');
      }

      it.each(['declined', 'expired', 'recalled', 'canceled'] as const)(
        '%s: only «Remove», before «Save» and after',
        async (status) => {
          await start(closed({ status }));
          expect(names()).toEqual(partButtons);
          await rescan();
          expect(names()).toEqual(['Remove']);
          cleanup();
          await clearLocal(9);
          await start(closed({ status }), { ...whole(), split: false });
          expect(names()).toEqual(['Remove']);
          await press('Remove: Sasha');
          expect(dialog()).toBeNull();
          await screen.findByText('Removed from the list');
          expect(posts().map((p) => [p.url, p.body])).toEqual([
            ['/api/splits/7/hide', { restore: false }],
          ]);
        },
      );

      it('«Remove» before «Save» saves the new dishes first', async () => {
        await start(closed());
        await rescan();
        await press('Remove: Sasha');
        expect(dialog()).toBeNull();
        await screen.findByText('Removed from the list');
        expect(sent.map((s) => [s.method, s.body])).toEqual([
          ['PATCH', expect.objectContaining({ split: false })],
          ['POST', { restore: false }],
        ]);
        expect(isDirty()).toBe(false);
      });

      it('«Remove» stays when the new dishes do not reach the server', async () => {
        await start(closed());
        await rescan();
        const online = fetch;
        vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
          url.startsWith('/api/meals')
            ? Promise.reject(new TypeError('offline'))
            : online(url, init),
        );
        await press('Remove: Sasha');
        await screen.findByText(/^This entry hasn’t synced yet/);
        expect(posts()).toEqual([]);
      });

      it('accepted: «Remove» still asks', async () => {
        await start(closed({ status: 'accepted' }), {
          ...whole(),
          split: false,
        });
        await press('Remove: Sasha');
        expect(dialog()!.textContent).toContain(
          'The other person keeps their entry.',
        );
      });

      it('«Withdraw» asks nothing and saves nothing; the part undone, it can be taken back', async () => {
        await start(offer({ given }));
        await rescan();
        await press('Withdraw: Sasha');
        expect(dialog()).toBeNull();
        await screen.findByText('Offer withdrawn');
        expect(sent.map((s) => [s.url, s.body])).toEqual([
          ['/api/splits/7/recall', { restore: false }],
        ]);
        await screen.findByText('Withdrawn');
        expect(names()).toEqual(['Remove']);
        await press('Undo');
        await waitFor(() => expect(names()).toEqual(partButtons));
      });

      it.each([
        ['waiting', {}, 'Offer withdrawn', ['/api/splits/7/recall']],
        [
          'declined since',
          { status: 'declined' },
          /^This meal was recognized again/,
          [],
        ],
      ] as const)(
        '«Undo» after sending, recognized again on another device, the offer %s: takes nothing back',
        async (_, now, text, urls) => {
          let split = offer({ given });
          await setup(whole(), {
            sync: () => ({
              ...linked(),
              splits: posts().length ? [split] : [],
            }),
            splits: (path) => {
              if (path) {
                split = { ...split, status: 'recalled' };
                return Response.json({ split, meal: null });
              }
              return Response.json({ split, meal: half() }, { status: 201 });
            },
          });
          open();
          await press('Send');
          const undo = within(
            (await screen.findByText('Sent · Sasha')).closest<HTMLElement>(
              '.toast',
            )!,
          ).getByRole('button', { name: 'Undo' });
          await screen.findByText('Shared');
          await act(async () => {
            split = { ...split, ...now };
            const db = await openUserDb(9);
            await db.put('splits', split);
            await db.put('meals', {
              ...whole(),
              editRev: 5,
              split: false,
            } as never);
            db.close();
            emitChange();
          });
          await screen.findByText(
            split.status === 'pending' ? /^Waiting for a reply/ : 'Declined',
          );
          await act(async () => fireEvent.click(undo));
          await screen.findByText(text);
          expect(
            posts()
              .slice(1)
              .map((p) => p.url),
          ).toEqual(urls);
          if (urls.length)
            expect(posts().at(-1)!.body).toEqual({ restore: false });
        },
      );

      it('split again after that: the old offer has nothing to take back, a new one has (OCT-1544)', async () => {
        const old = closed({ whole: true });
        await setup(half(), {
          sync: () => ({
            ...linked(),
            splits: [old, offer({ id: 8, status: 'declined', given })],
          }),
          splits: () =>
            Response.json({
              split: { ...old, hidden: true, given: [] },
              meal: half(),
            }),
        });
        await screen.findByText('Shared');
        expect(names()).toEqual(['Remove']);
        expect(
          within(document.querySelector<HTMLElement>('[data-split="8"]')!)
            .getAllByRole('button')
            .map((b) => b.textContent),
        ).toEqual(partButtons);
        const row = document.querySelector<HTMLElement>('[data-split="7"]')!;
        await act(async () =>
          fireEvent.click(within(row).getByRole('button', { name: /^Remove/ })),
        );
        expect(dialog()).toBeNull();
        await screen.findByText('Removed from the list');
        expect(posts().map((p) => p.body)).toEqual([{ restore: false }]);
      });

      it('a waiting offer from before: «Withdraw» asks nothing (OCT-1544)', async () => {
        await start(offer({ given, whole: true }));
        await press('Withdraw: Sasha');
        expect(dialog()).toBeNull();
        await screen.findByText('Offer withdrawn');
        expect(posts().map((p) => p.body)).toEqual([{ restore: false }]);
      });

      it('recognized again elsewhere while «Withdraw?» is open: does not say the part is back (OCT-1544)', async () => {
        await setup(half(), {
          sync: () => ({ ...linked(), splits: [offer({ given })] }),
          splits: () =>
            Response.json({
              split: offer({ status: 'recalled', given, whole: true }),
              meal: { ...whole(), editRev: 6, split: false },
            }),
        });
        await screen.findByText('Shared');
        await press('Withdraw: Sasha');
        await press('Take back what I gave');
        await screen.findByText('Offer withdrawn');
        expect(posts().map((p) => p.body)).toEqual([{ restore: true }]);
        await weightIs('200');
      });

      it('recognized again elsewhere while «Remove?» is open: goes without taking back', async () => {
        await start(closed());
        await press('Remove: Sasha');
        await act(async () => {
          const db = await openUserDb(9);
          await db.put('meals', { ...whole(), split: false } as never);
          db.close();
          emitChange();
        });
        await press('Take back and remove');
        await screen.findByText('Removed from the list');
        expect(posts().map((p) => p.body)).toEqual([{ restore: false }]);
      });
    });

    describe('a meal accepted from another person (OCT-1541)', () => {
      const anna = person(3, 'Anna');
      const sasha = person(1, 'Sasha');
      const from = { name: 'Anna', personId: 3 };
      const mine = (over: Partial<Meal> = {}): Meal => ({
        ...whole(),
        from,
        ...over,
      });
      const menu = () => fireEvent.click(button('Meal actions'));
      const openMenu = () => {
        menu();
        open();
      };
      const radios = () =>
        screen
          .getAllByRole('radio')
          .flatMap((r) =>
            sheet()!.contains(r) ? [r.textContent!.replace(/Don’t.*/, '')] : [],
          );
      const note = () =>
        document.getElementById(
          screen
            .getByRole('radiogroup', { name: 'Split with' })
            .getAttribute('aria-describedby') ?? '',
        )?.textContent;
      const NOTE = 'The person who shared this with you isn’t listed.';
      const focused = (name: string) =>
        waitFor(() => expect(document.activeElement).toBe(button(name)));

      it.each([null, undefined])(
        'one’s own meal or an old server (%s): the button, no row in the menu, everyone listed',
        async (none) => {
          await setup(mine({ from: none }), {
            sync: () => ({ people: [anna, sasha] }),
          });
          menu();
          expect(screen.getAllByRole('button', { name: 'Split' })).toHaveLength(
            1,
          );
          expect(button('Split').closest('.meal-edit__split')).toBeTruthy();
          fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
          open();
          expect(radios()).toEqual(['AAnna', 'SSasha', 'Just my share']);
          expect(note()).toBeUndefined();
        },
      );

      it('«Split» is the last row of «⋯»; the sender is not listed; closed, the focus is on «⋯»', async () => {
        await setup(mine(), { sync: () => ({ people: [anna, sasha] }) });
        expect(screen.queryByRole('button', { name: 'Split' })).toBeNull();
        expect(document.querySelector('.meal-edit__split')).toBeNull();
        menu();
        const rows = within(screen.getByRole('dialog')).getAllByRole('button');
        expect(rows.at(-1)).toBe(button('Split'));
        open();
        expect(radios()).toEqual(['SSasha', 'Just my share']);
        expect(note()).toBe(NOTE);
        fireEvent.keyDown(sheet()!, { key: 'Escape' });
        expect(sheet()).toBeNull();
        await focused('Meal actions');
      });

      it('is off with an invalid weight: the row stays, the menu too', async () => {
        await setup(mine(), { sync: linked });
        fireEvent.change(weight(), { target: { value: '' } });
        openMenu();
        expect(button('Split').getAttribute('aria-disabled')).toBe('true');
        expect(sheet()).toBeNull();
      });

      it('sent on to a third person: the focus is on «⋯»', async () => {
        await setup(mine(), {
          sync: () => ({ people: [anna, sasha] }),
          splits: () =>
            Response.json(
              { split: offer(), meal: { ...half(), from } },
              { status: 201 },
            ),
        });
        openMenu();
        await press('Send');
        expect(await screen.findByText('Sent · Sasha')).toBeTruthy();
        expect(posts()[0]!.body).toMatchObject({ personId: 1 });
        await focused('Meal actions');
      });

      it('a dish, added by oneself or not: a quiet row, the same list, the focus back on the dish', async () => {
        await setup(mine(), { sync: () => ({ people: [anna, sasha] }) });
        const row = screen.getByRole('button', { name: /^Pilaf/ });
        fireEvent.click(row);
        expect(button('Split this dish').className).not.toContain('accent');
        fireEvent.click(button('Split this dish'));
        expect(radios()).toEqual(['SSasha', 'Just my share']);
        expect(note()).toBe(NOTE);
        fireEvent.keyDown(sheet()!, { key: 'Escape' });
        await focused('Edit Pilaf');
      });

      it('by the connection, not the name; «Show all» counts without the sender', async () => {
        const four = [4, 5, 6, 7].map((id) => person(id, 'Anna'));
        await setup(mine(), { sync: () => ({ people: [anna, ...four] }) });
        openMenu();
        fireEvent.click(button('Show all · 4'));
        expect(radios()).toHaveLength(5);
      });

      it('the only connection: «Just my share» and «Add a person»; works offline', async () => {
        await setup(mine(), {
          sync: () => ({ people: [anna] }),
          offline: true,
        });
        openMenu();
        expect(radios()).toEqual(['Just my share']);
        expect(note()).toBe(NOTE);
        expect(button('Add a person')).toBeTruthy();
        await press('Keep my share');
        await weightIs('100');
        await focused('Meal actions');
        await press('Undo');
        await weightIs('200');
        await focused('Meal actions');
      });

      it('offline the note stays, people are off', async () => {
        await setup(mine(), { sync: () => ({ people: [anna, sasha] }) });
        const onLine = vi
          .spyOn(navigator, 'onLine', 'get')
          .mockReturnValue(false);
        await act(async () => window.dispatchEvent(new Event('offline')));
        openMenu();
        expect(radios()[0]).toContain('Needs a connection');
        expect(note()).toBe(NOTE);
        onLine.mockRestore();
      });

      it('others do not get dishes: «Open People», its hint only while true', async () => {
        const off = { shares: { dishes: false } };
        const people = [anna, person(1, 'Sasha', off)];
        await setup(mine(), { sync: () => ({ people }) });
        openMenu();
        expect(button('Open People')).toBeTruthy();
        expect(note()).toBe(NOTE);
        cleanup();
        await clearLocal(9);
        // Dishes are closed for the sender too: they would not be listed anyway.
        people[0] = person(3, 'Anna', off);
        await setup(mine(), { sync: () => ({ people }) });
        openMenu();
        expect(
          screen.getByRole('button', { name: /^Open People.*yet/ }),
        ).toBeTruthy();
        expect(note()).toBeUndefined();
      });

      it.each([3, null])(
        'the connection or the account is gone (%s): no note',
        async (personId) => {
          await setup(mine({ from: { name: null, personId } }), {
            sync: linked,
          });
          openMenu();
          expect(radios()).toEqual(['SSasha', 'Just my share']);
          expect(note()).toBeUndefined();
        },
      );

      it('«Take back first?» opens from the menu; «Cancel» returns to «⋯»', async () => {
        const splits = [
          offer({
            status: 'declined',
            given: [{ name: 'Buckwheat', kcal: 125 }],
          }),
        ];
        await setup(
          { ...half(), from },
          { sync: () => ({ ...linked(), splits }) },
        );
        await screen.findByText('Shared');
        openMenu();
        const ask = screen.getByRole('alertdialog', {
          name: 'Take back what you gave first?',
        });
        expect(sheet()).toBeNull();
        fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
        await focused('Meal actions');
      });
    });

    describe('«Take back what you gave first?» before a new split (OCT-1538)', () => {
      const closed = (over: Partial<Split> = {}) =>
        offer({
          status: 'declined',
          parts: 4,
          given: [{ name: 'Buckwheat', kcal: 216 }],
          ...over,
        });
      /** The snack of OCT-1529: 288 kcal, a quarter of it left. */
      const snack = (
        kcal: number,
        more: Partial<Meal['items'][number]>[] = [],
      ) =>
        withPhoto({
          recalcOffer: false,
          editRev: 4,
          split: true,
          items: [{ ...rice!, kcal }, ...more.map((i) => ({ ...rice!, ...i }))],
        });
      const back = { ...snack(288), editRev: 5, split: false };
      const asks = () =>
        screen.queryByRole('alertdialog', {
          name: 'Take back what you gave first?',
        });
      const body = () => asks()!.textContent!.replaceAll('\u00a0', ' ');
      const subject = () =>
        sheet()!
          .querySelector('.split__subject')!
          .textContent!.replaceAll('\u00a0', ' ');
      /** The server answers the restore with `meal`, or with `answer`. */
      async function start(
        splits: Split[],
        {
          now = snack(72),
          meal = back,
          answer,
        }: {
          now?: Meal;
          meal?: Meal;
          answer?: () => Response | Promise<Response>;
        } = {},
      ) {
        await setup(now, {
          sync: () => ({ ...linked(), splits }),
          splits: (_, sentBody) => {
            if (answer) return answer();
            const { ids } = sentBody as { ids: number[] };
            splits = splits.map((s) =>
              ids.includes(s.id) ? { ...s, restored: true, given: [] } : s,
            );
            return Response.json({
              splits: splits.filter((s) => ids.includes(s.id)),
              meal,
            });
          },
        });
        if (splits.some((s) => !s.hidden)) await screen.findByText('Shared');
      }
      const again = () => press('Take back and split');

      it('the whole comes back before the sheet: 288 kcal, one of four is 72 (OCT-1529)', async () => {
        await start([closed()]);
        open();
        expect(sheet()).toBeNull();
        expect(body()).toContain(
          'Sasha · Declined. The 216 kcal you gave aren’t in your diary. If you take them back, they’re added right away',
        );
        expect(button('Split what’s left: 72\u00a0kcal')).toBeTruthy();
        expect(document.activeElement).toBe(button('Take back and split'));
        await again();
        await waitFor(() => expect(sheet()).toBeTruthy());
        expect(asks()).toBeNull();
        expect(posts()).toMatchObject([
          { url: '/api/splits/restore', body: { ids: [7] } },
        ]);
        expect(subject()).toBe('Dinner · 288 kcal');
        const more = within(sheet()!).getByRole('button', {
          name: 'More: Total shares',
        });
        fireEvent.click(more);
        fireEvent.click(more);
        expect(sheet()!.querySelector('.split__kcal')!.textContent).toMatch(
          /^72\s/,
        );
        // Closed: what came back stays, and there is nothing more to ask about.
        fireEvent.keyDown(more, { key: 'Escape' });
        await waitFor(() => expect(sheet()).toBeNull());
        expect(document.activeElement).toBe(button('Split'));
        expect(screen.getAllByText(/288/).length).toBeGreaterThan(0);
        expect(posts()).toHaveLength(1);
        open();
        expect(asks()).toBeNull();
        expect(sheet()).toBeTruthy();
      });

      it.each([
        ['declined', closed(), 'Declined'],
        ['expired', closed({ status: 'expired' }), 'Expired'],
        [
          'overdue',
          closed({ status: 'pending', expiresAt: '2026-12-01T00:00:00Z' }),
          'Expired',
        ],
        ['withdrawn', closed({ status: 'recalled' }), 'Withdrawn'],
        [
          'canceled',
          closed({ status: 'canceled', toName: null }),
          'Canceled: no longer connected',
        ],
      ])('asks after an offer was %s', async (_, split, status) => {
        await start([split]);
        open();
        expect(body()).toContain(
          `${split.toName ?? 'Deleted account'} · ${status}. The 216 kcal`,
        );
      });

      it.each([
        ['accepted', closed({ status: 'accepted' })],
        ['waiting', closed({ status: 'pending' })],
        ['taken back', closed({ restored: true })],
        ['removed', closed({ hidden: true })],
        ['of an older server', closed({ given: undefined })],
        ['from before a new recognition', closed({ whole: true })],
      ])('does not ask about an offer %s', async (_, split) => {
        await start([split]);
        open();
        expect(asks()).toBeNull();
        expect(sheet()).toBeTruthy();
      });

      it('does not ask once the whole was recognized again: the given part would count twice', async () => {
        await start([closed()], { now: { ...snack(288), split: false } });
        open();
        expect(asks()).toBeNull();
        expect(subject()).toBe('Dinner · 288 kcal');
      });

      it('counts only the offers made since a new recognition (OCT-1544)', async () => {
        await start([closed({ whole: true }), closed({ id: 8 })]);
        open();
        expect(body()).toContain('Sasha · Declined. The 216 kcal');
        await again();
        await waitFor(() => expect(sheet()).toBeTruthy());
        expect(posts().map((p) => p.body)).toEqual([{ ids: [8] }]);
      });

      it.each([1, 2])(
        'recognized again elsewhere while the question is open, offers: %s: says so, shows and splits the new dishes (OCT-1544)',
        async (count) => {
          const splits = [closed(), closed({ id: 8 })].slice(0, count);
          await setup(snack(72), {
            sync: () => ({
              ...linked(),
              ...(posts().length
                ? {
                    splits: splits.map((s) => ({ ...s, whole: true })),
                    meals: [
                      {
                        ...snack(400),
                        editRev: 9,
                        split: false,
                        items: [{ ...rice!, name: 'Borscht', kcal: 400 }],
                      },
                    ],
                  }
                : { splits }),
            }),
            splits: () =>
              refuse('split_closed', 409, {
                status: 'declined',
                restored: false,
                whole: true,
              }),
          });
          await screen.findByText('Shared');
          // An edit saved by the request must not hide what the server has.
          fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
          open();
          await again();
          await screen.findByText(/^This meal was recognized again/);
          expect(asks()).toBeNull();
          await screen.findByText('Borscht');
          expect(screen.queryByText('Buckwheat')).toBeNull();
          expect(isDirty()).toBe(false);
          open();
          expect(asks()).toBeNull();
          expect(subject()).toMatch(/· 400 kcal$/);
          pick(/^Just my share/);
          await press('Keep my share');
          await waitFor(() => expect(sheet()).toBeNull());
          expect(sent.at(-1)).toMatchObject({
            method: 'PATCH',
            body: { baseRev: 9, items: [{ name: 'Borscht', kcal: 200 }] },
          });
        },
      );

      it('«Split what’s left» sends nothing and asks again the next time; «Cancel» gives the focus back', async () => {
        await start([closed()]);
        open();
        await press('Split what’s left: 72\u00a0kcal');
        expect(subject()).toBe('Dinner · 72 kcal');
        fireEvent.keyDown(sheet()!, { key: 'Escape' });
        await waitFor(() => expect(sheet()).toBeNull());
        open();
        fireEvent.click(
          within(asks()!).getByRole('button', { name: 'Cancel' }),
        );
        expect(asks()).toBeNull();
        expect(sheet()).toBeNull();
        await waitFor(() =>
          expect(document.activeElement).toBe(button('Split')),
        );
        expect(posts()).toEqual([]);
      });

      const pilaf = { name: 'Pilaf', kcal: 500 };
      const splitRow = (name: string) => {
        fireEvent.click(
          screen.getByRole('button', { name: new RegExp(`^${name}`) }),
        );
        fireEvent.click(button('Split this dish'));
      };

      it('several offers: one question with the sum and one request; one is about the whole meal', async () => {
        await start(
          [
            closed({ id: 7 }),
            closed({
              id: 8,
              dishName: 'Buckwheat',
              given: [{ name: 'Buckwheat', kcal: 54 }],
            }),
            closed({
              id: 9,
              dishName: 'Pilaf',
              given: [{ name: 'Pilaf', kcal: 9 }],
            }),
          ],
          {
            now: snack(18, [pilaf]),
            meal: { ...snack(288, [pilaf]), editRev: 6 },
          },
        );
        splitRow('Buckwheat');
        expect(body()).toContain('Offers not accepted: 2. The 270 kcal');
        expect(body()).toContain('Shares of every dish in the meal come back');
        expect(button('Split what’s left: 18\u00a0kcal')).toBeTruthy();
        await again();
        await waitFor(() => expect(sheet()).toBeTruthy());
        expect(subject()).toBe('Buckwheat · 288 kcal');
        const [post, ...rest] = posts();
        expect(rest).toEqual([]);
        expect((post!.body as { ids: number[] }).ids.sort()).toEqual([7, 8]);
      });

      it('another dish: no question', async () => {
        await start([closed({ dishName: 'Buckwheat' })], {
          now: snack(72, [pilaf]),
        });
        splitRow('Pilaf');
        expect(asks()).toBeNull();
        expect(subject()).toBe('Pilaf · 500 kcal');
      });

      const apart = {
        ...snack(72, [pilaf, { kcal: 216 }]),
        editRev: 5,
      };
      it('one dish, and its part came back as another row: no sheet, says so, the focus on the same row', async () => {
        await start([closed({ dishName: 'Buckwheat' })], {
          now: snack(72, [pilaf]),
          meal: apart,
        });
        splitRow('Buckwheat');
        expect(body()).not.toContain('Shares of every dish');
        await again();
        await screen.findByText(
          'What you gave was added separately. Choose what to split.',
        );
        expect(asks()).toBeNull();
        expect(sheet()).toBeNull();
        await waitFor(() => {
          const rows = document.querySelectorAll('[data-row]');
          expect(rows).toHaveLength(3);
          expect(rows[0]!.contains(document.activeElement)).toBe(true);
        });
      });

      it('the whole meal, and a part came back as another row: the sheet opens', async () => {
        await start([closed({ dishName: 'Buckwheat' })], {
          now: snack(72, [pilaf]),
          meal: apart,
        });
        open();
        await again();
        await waitFor(() => expect(sheet()).toBeTruthy());
        expect(subject()).toBe('Dinner · 788 kcal');
        expect(screen.queryByText(/added separately/)).toBeNull();
      });

      it('a dish with parts: the new weight from its sheet is what is left, and is saved before the request', async () => {
        const partOf = {
          id: 'plate',
          name: 'Rice plate',
          illustration: 'plate' as const,
          illustrationManual: false,
        };
        const plate = (kcal: number, grams: number) =>
          withPhoto({
            recalcOffer: false,
            editRev: 4,
            split: true,
            items: [
              { ...rice!, partOf, kcal, grams },
              { ...rice!, name: 'Dill', partOf, kcal: 0, grams: 0.1 },
              { ...rice!, name: 'Tea', kcal: 2 },
            ],
          });
        await start(
          [
            closed({
              dishName: 'Rice plate',
              given: [{ name: 'Buckwheat', partOfId: 'plate', kcal: 100 }],
            }),
          ],
          { now: plate(100, 100), meal: { ...plate(300, 300), editRev: 6 } },
        );
        fireEvent.click(screen.getByRole('button', { name: /^Rice plate, / }));
        fireEvent.click(button('Edit Rice plate'));
        fireEvent.change(
          within(screen.getByRole('dialog')).getByRole('textbox', {
            name: /^Whole dish weight/,
          }),
          { target: { value: '200' } },
        );
        fireEvent.click(button('Split this dish'));
        expect(button('Split what’s left: 200\u00a0kcal')).toBeTruthy();
        await again();
        await waitFor(() => expect(sheet()).toBeTruthy());
        expect(subject()).toBe('Rice plate · 300 kcal');
        expect(sent.map((s) => s.method)).toEqual(['PATCH', 'POST']);
        expect((sent[0]!.body as Meal).items[0]!.grams).toBeCloseTo(200, 0);
      });

      it('on its way: only the pressed button lives, Esc does nothing', async () => {
        let go!: (r: Response) => void;
        const reply = new Promise<Response>((r) => (go = r));
        await start([closed()], { answer: () => reply });
        open();
        await again();
        const busy = button('Taking back…');
        await waitFor(() => expect(document.activeElement).toBe(busy));
        for (const name of ['Cancel', 'Split what’s left: 72\u00a0kcal'])
          expect(
            (within(asks()!).getByRole('button', { name }) as HTMLButtonElement)
              .disabled,
          ).toBe(true);
        fireEvent.keyDown(busy, { key: 'Escape' });
        expect(asks()).toBeTruthy();
        await act(async () =>
          go(
            Response.json({
              splits: [closed({ restored: true, given: [] })],
              meal: back,
            }),
          ),
        );
        await waitFor(() => expect(sheet()).toBeTruthy());
      });

      it.each([
        ['no answer', () => Response.error(), /^No answer from the server/, 1],
        ['no room', () => refuse('split_meal_full'), /more than 50/, 1],
        [
          'answered elsewhere',
          () =>
            refuse('split_closed', 409, {
              status: 'accepted',
              restored: false,
            }),
          /^Sasha.*already/,
          1,
        ],
        [
          'one of several closed',
          () =>
            refuse('split_closed', 409, {
              status: 'accepted',
              restored: false,
            }),
          'This offer has already been answered or closed',
          2,
        ],
      ])(
        'refused, %s: the question closes, says why, the focus on «Split»',
        async (_, answer, text, count) => {
          await start([closed(), closed({ id: 8 })].slice(0, count), {
            answer,
          });
          open();
          await again();
          await screen.findByText(text);
          expect(asks()).toBeNull();
          expect(sheet()).toBeNull();
          await waitFor(() =>
            expect(document.activeElement).toBe(button('Split')),
          );
        },
      );

      it('offline: only what is left, with the reason; the focus on the title', async () => {
        await start([closed()]);
        const onLine = vi
          .spyOn(navigator, 'onLine', 'get')
          .mockReturnValue(false);
        await act(async () => window.dispatchEvent(new Event('offline')));
        open();
        expect(body()).toContain(
          'You can take back what you gave once you’re online.',
        );
        expect(body()).not.toContain('right away');
        expect(
          within(asks()!)
            .getAllByRole('button')
            .map((b) => b.textContent),
        ).toEqual(['Split what’s left: 72\u00a0kcal', 'Cancel']);
        expect(document.activeElement).toBe(
          within(asks()!).getByRole('heading'),
        );
        onLine.mockRestore();
      });
    });
  });

  describe('«Split» → «Keep my share» (OCT-1257)', () => {
    /** An AI dish with every field a split touches, and a serving of a ready dish. */
    const dinner = (over: Partial<Meal> = {}) => {
      const [rice] = saved().items;
      return withPhoto({
        recalcOffer: false,
        photo: null,
        items: [
          {
            ...rice!,
            grams: 201,
            source: 'ai',
            confidence: 0.6,
            aiGrams: 180,
            givenG: 50,
            micros: { fiberG: 5.5 },
          },
          {
            ...rice!,
            name: 'Pilaf',
            grams: 300,
            kcal: 501,
            source: 'recipe',
            recipeId: PILAF_READY.recipeId,
            readyDishId: PILAF_READY.id,
          },
        ],
        ...over,
      });
    };
    const stored = async () => {
      const db = await openUserDb(9);
      const meal = await db.get('meals', 'm5');
      db.close();
      return meal!;
    };
    const taken = (meal: Meal) =>
      meal.items[1]!.grams! + (meal.items[1]!.givenG ?? 0);
    const keep = async () => {
      await act(async () => fireEvent.click(button('Keep my share')));
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Split' })).toBeNull(),
      );
    };
    const undo = () => screen.findByRole('button', { name: 'Undo' });

    describe('an entry that is a part already (OCT-1544)', () => {
      const part = () =>
        dinner({ split: true, photo: { id: 'p1', full: true } });
      const patches = () =>
        sent.map((s) => s.body as { split?: boolean; items?: unknown[] });
      const queued = async () => {
        const db = await openUserDb(9);
        const ops = await db.getAll('outbox');
        db.close();
        return ops.map((o) => (o as { body?: Partial<Meal> }).body?.split);
      };
      const refined = {
        refine: () =>
          Response.json({ dishes: [porridge], questions: [], left: null }),
      };
      const rescan = async () => {
        fireEvent.click(button('Recognize again'));
        confirmWhole();
        await screen.findByText('Porridge');
      };

      it('recognized again: the whole is saved first, then the share; «Undo» brings the whole back', async () => {
        await setup(part(), refined);
        await rescan();
        fireEvent.click(button('Split'));
        await keep();
        await waitFor(() => expect(patches()).toHaveLength(2));
        expect(patches()).toMatchObject([
          {
            split: false,
            recalcOffer: false,
            items: [{ name: 'Pilaf' }, { name: 'Porridge' }],
          },
          { split: true, items: [{ name: 'Pilaf' }, { name: 'Porridge' }] },
        ]);
        fireEvent.click(await undo());
        await waitFor(() => expect(patches()).toHaveLength(3));
        expect(patches()[2]).toMatchObject({
          split: false,
          items: patches()[0]!.items,
        });
      });

      it('the same offline: two edits wait, «Undo» changes only the last', async () => {
        await setup(part(), { ...refined, offline: true });
        await rescan();
        fireEvent.click(button('Split'));
        await keep();
        expect(await queued()).toEqual([false, true]);
        fireEvent.click(await undo());
        await waitFor(async () =>
          expect(await queued()).toEqual([false, false]),
        );
      });

      it.each([false, true])(
        'not recognized again, offline: %s: it stays a part all along, also after «Undo»',
        async (offline) => {
          await setup(part(), { offline });
          fireEvent.click(button('Split'));
          await keep();
          fireEvent.click(await undo());
          await waitFor(async () =>
            expect((await stored()).items[0]!.grams).toBe(201),
          );
          if (offline) expect(await queued()).toEqual([true]);
          else await waitFor(() => expect(patches()).toHaveLength(2));
          expect(patches().every((p) => p.split)).toBe(true);
        },
      );
    });

    it('the whole meal offline, with unsaved edits; «Undo» brings the dishes back exactly (AC-C.2)', async () => {
      const meal = dinner();
      await setup(meal, { offline: true });
      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      fireEvent.click(button('Split'));
      expect(screen.getByText(/^Lunch · 751/)).toBeTruthy();
      await keep();
      const half = await stored();
      expect(half).toMatchObject({
        split: true,
        mealType: 'lunch',
        items: [
          { grams: 100.5, givenG: 150.5, aiGrams: 90, kcal: 125 },
          { grams: 150, givenG: 150, kcal: 250.5, readyDishId: PILAF_READY.id },
        ],
      });
      expect(half.items[0]!.micros).toEqual({ fiberG: 2.75 });
      // What is left in the pot does not change (AC-I.2).
      expect(taken(half)).toBe(300);
      expect(isDirty()).toBe(false);
      // Stored already: «Done», and nothing of it is announced over the toast (OCT-1578).
      expect(button('Done')).toBeTruthy();
      expect(
        document.querySelector('.meal-edit__footer > [role="status"]')!
          .textContent,
      ).toBe('');

      fireEvent.click(await undo());
      await waitFor(async () => expect((await stored()).split).toBe(false));
      const back = await stored();
      expect(back.items).toEqual(meal.items);
      expect(taken(back)).toBe(300);
      expect(back.mealType).toBe('lunch');
      await waitFor(() =>
        expect((weight() as HTMLInputElement).value).toBe('201'),
      );
      expect(isDirty()).toBe(false);
      expect(sent.at(-1)!.body).toMatchObject({ mealType: 'lunch' });
    });

    it('«From cooked» switched on, then split offline: the whole portion leaves the pot once (OCT-1565)', async () => {
      const meal = dinner();
      const { readyDishId, ...pilaf } = meal.items[1]!;
      const pot = {
        ...PILAF_READY,
        cookedAt: new Date(`${yesterday}T08:00`).toISOString(),
      };
      await setup(
        { ...meal, items: [meal.items[0]!, pilaf] },
        {
          offline: true,
          sync: (since) =>
            since === '0'
              ? {
                  recipes: [{ ...PILAF, id: pot.recipeId! }],
                  readyDishes: [pot],
                }
              : {},
        },
      );
      const toggle = await screen.findByRole('switch', {
        name: /^From cooked, yesterday: Pilaf$/,
      });
      fireEvent.click(toggle);
      fireEvent.click(button('Split'));
      await keep();
      const half = await stored();
      expect(half.items[1]).toMatchObject({
        grams: 150,
        givenG: 150,
        readyDishId,
      });
      expect(readyLeftG(pot, half.items)).toBe(pot.poolG - 300);
      await waitFor(() =>
        expect(
          document.querySelector('.ready-switch__notes')!.textContent,
        ).toMatch(/^Uses 300\sg, including what you gave away\. .*1,800\sg\.$/),
      );
    });

    describe('«Same as last time» (OCT-1356)', () => {
      const undone = async () => {
        fireEvent.click(await undo());
        await waitFor(() =>
          expect((weight() as HTMLInputElement).value).toBe('201'),
        );
      };

      it('is not offered in a split entry, though the dish was eaten whole later', async () => {
        await setup(dinner({ split: true }), { previous: later });
        await waitFor(() => expect(previousCalls).toBe(1));
        await act(async () => {}); // the answer renders
        expect(lastTime()).toBeNull();
      });

      it('goes away with the split and is back after «Undo»; applying it takes the later weight', async () => {
        await setup(dinner(), { offline: true, previous: later });
        await findLastTime();
        fireEvent.click(button('Split'));
        await keep();
        await waitFor(() => expect(lastTime()).toBeNull());
        await undone();
        fireEvent.click(await findLastTime());
        expect((weight() as HTMLInputElement).value).toBe('320');
      });

      it('an answer after the split shows only after «Undo»', async () => {
        let answer!: (response: Response) => void;
        const late = new Promise<Response>((resolve) => (answer = resolve));
        await setup(dinner(), { offline: true, previous: () => late });
        await waitFor(() => expect(previousCalls).toBe(1));
        fireEvent.click(button('Split'));
        await keep();
        await undo();
        await act(async () => answer(later()));
        expect(lastTime()).toBeNull();
        await undone();
        expect(await findLastTime()).toBeTruthy();
      });

      it('«Keep estimate» holds through a split and «Undo»', async () => {
        await setup(dinner(), { offline: true, previous: later });
        await findLastTime();
        fireEvent.click(button('Keep estimate'));
        fireEvent.click(button('Split'));
        await keep();
        await undone();
        await waitFor(async () => expect((await stored()).split).toBe(false));
        expect(lastTime()).toBeNull();
      });

      it('is offered again once the photo of a split entry is recognized as the whole', async () => {
        await setup(withPhoto({ split: true }), { previous: later });
        fireEvent.click(button('Recalculate'));
        confirmWhole();
        await screen.findByText('Porridge');
        expect(await findLastTime()).toBeTruthy();
      });

      it('does not flash under the part while «Undo» brings the whole back', async () => {
        // The later weight is the whole's own: the hint has nothing to say but for a moment under the part.
        await setup(dinner(), {
          offline: true,
          previous: () => later(201, 250),
        });
        await waitFor(() => expect(previousCalls).toBe(1));
        await act(async () => {}); // the answer renders
        fireEvent.click(button('Split'));
        await keep();
        await undo();
        let flashed = false;
        const seen = new MutationObserver(() => {
          flashed ||= !!lastTime();
        });
        seen.observe(document.body, { childList: true, subtree: true });
        await undone();
        seen.disconnect();
        expect(flashed).toBe(false);
      });
    });

    it('one dish from its sheet, then again; the others stay (AC-B.1, AC-B.10)', async () => {
      const meal = dinner();
      await setup(meal, { offline: true });
      for (const grams of [150, 75]) {
        fireEvent.click(screen.getByRole('button', { name: /^Pilaf/ }));
        fireEvent.click(button('Split this dish'));
        expect(await screen.findByText(/^Pilaf · /)).toBeTruthy();
        await keep();
        const { items } = await stored();
        expect(items[1]).toMatchObject({ grams, givenG: 300 - grams });
        expect(items[0]).toEqual(meal.items[0]);
      }
    });

    it('a dish recognized again and split before «Save» is a part; «Undo» makes it the whole', async () => {
      await setup(dinner({ photo: { id: 'p1', full: true }, split: true }), {
        offline: true,
        refine: () =>
          Response.json({ dishes: [porridge], questions: [], left: null }),
      });
      fireEvent.click(button('Recognize again'));
      confirmWhole();
      await screen.findByText('Porridge');
      fireEvent.click(button('Split'));
      await keep();
      expect(await stored()).toMatchObject({
        split: true,
        items: [{ grams: 150 }, { name: 'Porridge', grams: 150 }],
      });
      // The toast comes a timer after the sheet closes; count only once it is shown.
      await screen.findByText(/Only your share is left/);
      // The refinement's own «Undo» would bring the whole back under `split`.
      expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
      fireEvent.click(await undo());
      await waitFor(async () =>
        expect(await stored()).toMatchObject({
          split: false,
          items: [{ grams: 300 }, { name: 'Porridge', grams: 300 }],
        }),
      );
    });

    it('«Undo» works from the day page and goes away with the next edit', async () => {
      const meal = dinner();
      await setup(meal, { offline: true });
      fireEvent.click(button('Split'));
      await keep();
      await undo();
      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(),
      );
      fireEvent.click(screen.getByRole('radio', { name: 'Dinner' }));

      fireEvent.click(button('Split'));
      await keep();
      const toast = await undo();
      await act(async () => fireEvent.click(button('Close')));
      expect(screen.getByText('Day page')).toBeTruthy();
      fireEvent.click(toast);
      await waitFor(async () =>
        expect(await stored()).toMatchObject({
          split: true,
          items: [{ grams: 100.5 }, { grams: 150 }],
        }),
      );
    });

    it('«Undo» goes away once the AI refines the part', async () => {
      await setup(dinner({ photo: { id: 'p1', full: true } }), {
        offline: true,
        refine: () => new Promise<Response>(() => {}) as never,
      });
      fireEvent.click(button('Split'));
      await keep();
      await undo();
      fireEvent.click(button('Recognize again'));
      confirmWhole();
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(),
      );
    });

    it('offline, «Done» after the split loses nothing; an edit brings Save back (OCT-1578)', async () => {
      await setup(dinner(), { offline: true });
      fireEvent.click(button('Split'));
      await keep();
      fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
      expect(button('Save')).toBeTruthy();
      fireEvent.click(screen.getByRole('radio', { name: 'Dinner' }));
      const before = sent.length;
      unhurried(() => fireEvent.click(button('Done')));
      expect(await screen.findByText('Day page')).toBeTruthy();
      expect(await stored()).toMatchObject({
        split: true,
        items: [{ grams: 100.5 }, { grams: 150 }],
      });
      expect(sent).toHaveLength(before);
    });

    it('a part under 1 g keeps the entry valid', async () => {
      const [salt] = saved().items;
      await setup(dinner({ items: [{ ...salt!, grams: 0.4 }] }));
      expect((weight() as HTMLInputElement).value).toBe('0.4');
      expect(weight().getAttribute('aria-invalid')).toBe('false');
      expect((button('Done') as HTMLButtonElement).disabled).toBe(false);
    });

    it('off with an invalid weight and while the AI refines', async () => {
      await setup(dinner({ photo: { id: 'p1', full: true } }), {
        refine: () => new Promise<Response>(() => {}) as never,
      });
      const off = () => (button('Split') as HTMLButtonElement).disabled;
      expect(off()).toBe(false);
      fireEvent.change(weight(), { target: { value: '' } });
      expect(off()).toBe(true);
      fireEvent.change(weight(), { target: { value: '200' } });
      expect(off()).toBe(false);
      fireEvent.click(button('Recognize again'));
      expect(off()).toBe(true);
    });
  });
});
