import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { useLocation } from 'wouter';
import { mergePackages, recipePortion } from '@oct/shared';
import type {
  DishItemInput,
  DrinkInput,
  MealInput,
  PreviousDishesInput,
  PreviousDishesResponse,
  RecognizedDish,
} from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { en } from '../../i18n/locales/en';
import { loadDict } from '../../i18n/translate';
import { renderLoaded } from '../../test-utils';
import { LeaveGuard } from '../../app/LeaveGuard';
import { ToastProvider } from '../../ui/Toast/Toast';
import { PILAF, PILAF_READY } from '../kitchen/fixtures';
import { ICED, MAGIC, QUESTION_CASES } from './questions.fixtures';
import type { HistoryDish } from '../../data/DataContext';
import { MealEditScreen } from './MealEditScreen';
import type { Recognized } from './refine';
import { MEAL_EDIT_PATH, type MealEditState } from './RecognitionScreen';

// jsdom has no canvas: the photo slot takes the file as is.
vi.mock('./prepareImage', async (original) => ({
  ...(await original<typeof import('./prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

type Previous = PreviousDishesResponse[number];
/** `POST /api/dishes/previous`: answers from `found` by dish name, null otherwise. */
const historyApi = (found: Record<string, Previous> = {}) =>
  vi.fn(async (_path: string, init?: RequestInit) =>
    Response.json(
      (JSON.parse(String(init?.body)) as PreviousDishesInput).dishes.map(
        (d) => found[d.name] ?? null,
      ),
    ),
  );
const lookups = (fetch: ReturnType<typeof historyApi>) =>
  fetch.mock.calls
    .filter(([path]) => path === '/api/dishes/previous')
    .map(([, init]) => JSON.parse(String(init?.body)) as PreviousDishesInput);

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.stubGlobal('fetch', historyApi());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const buckwheat: RecognizedDish = {
  name: 'Buckwheat',
  grams: 150,
  kcal: 300,
  proteinG: 12,
  fatG: 3,
  carbsG: 60,
  confidence: 0.6,
};

const rice: RecognizedDish = {
  name: 'Rice',
  grams: 100,
  kcal: 130,
  proteinG: 3,
  fatG: 0,
  carbsG: 28,
  confidence: 0.9,
};

async function setup(
  onSave = vi.fn(async (input: MealInput) => void input),
  dishes: Recognized[] = [buckwheat],
  mealId?: number,
) {
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <MealEditScreen
          dishes={dishes}
          photoId="p1"
          units="metric"
          onSave={onSave}
          onClose={() => {}}
          now={() => new Date(2026, 10, 15, 13, 24)}
          mealId={mealId}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  const input = screen.getByRole('textbox', {
    name: 'Weight of Buckwheat',
  }) as HTMLInputElement;
  const save = () => screen.getByRole('button', { name: 'Save' });
  return { onSave, input, save };
}

describe('MealEditScreen', () => {
  it('a fresh recognition by the fallback names its model (ADR-0052 §5)', async () => {
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[buckwheat]}
            answeredBy={{
              provider: 'openai',
              model: 'gpt-4o-mini',
              source: 'server_fallback',
            }}
            units="metric"
            onSave={async () => {}}
            onClose={() => {}}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    expect(
      screen.getByText('Recognized by the fallback model: gpt-4o-mini'),
    ).toBeTruthy();
  });

  it('recalculates the total live and drops the confidence badge after a weight edit', async () => {
    const { input } = await setup();
    expect(screen.getByText('approx.')).toBeTruthy();
    fireEvent.change(input, { target: { value: '200' } });
    expect(screen.getByText('400 kcal')).toBeTruthy(); // the row
    expect(document.querySelector('.meal-edit__kcal')!.textContent).toBe(
      '400 kcal',
    ); // the total
    expect(screen.queryByText('approx.')).toBeNull();
  });

  it.each(['0', '', '5001'])(
    'disables Save at weight «%s» (AC-3.4)',
    async (v) => {
      const { input, save } = await setup();
      fireEvent.change(input, { target: { value: v } });
      expect((save() as HTMLButtonElement).disabled).toBe(true);
    },
  );

  it('a double tap saves once, with the meal from the screen (E-4.2)', async () => {
    let done = () => {};
    const onSave = vi.fn((input: MealInput) =>
      new Promise<void>((r) => (done = r)).then(() => void input),
    );
    const { save } = await setup(onSave);
    fireEvent.click(save());
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    await act(async () => done());
    expect(onSave).toHaveBeenCalledTimes(1);
    const input = onSave.mock.calls[0]![0];
    expect(input).toMatchObject({
      mealType: 'lunch',
      photoId: 'p1',
      localDate: '2026-11-15',
      items: [{ name: 'Buckwheat', grams: 150, kcal: 300, confidence: 0.6 }],
    });
  });

  it('a failed save keeps the edits and retries with the same clientId (E-4.3)', async () => {
    const onSave = vi
      .fn(async (input: MealInput) => void input)
      .mockRejectedValueOnce(new Error('quota'));
    const { input, save } = await setup(onSave);
    fireEvent.change(input, { target: { value: '200' } });
    await act(async () => fireEvent.click(save()));
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t save');
    expect(input.value).toBe('200');
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Try again' })),
    );
    expect(onSave).toHaveBeenCalledTimes(2);
    const [first, second] = onSave.mock.calls.map((c) => c[0]);
    expect(second!.clientId).toBe(first!.clientId);
    expect(second!.items[0]).toMatchObject({ grams: 200, kcal: 400 });
    expect((second!.items[0] as DishItemInput).confidence).toBeUndefined();
  });

  it('saves with ⌘/Ctrl+Enter', async () => {
    const { onSave } = await setup();
    await act(async () =>
      fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true }),
    );
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  describe('«Dish» sheet (4.4)', () => {
    const open = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Edit Buckwheat' }));
    const sheet = () => screen.getByRole('dialog');
    const name = () => within(sheet()).getByRole('textbox', { name: 'Name' });

    it('a rename keeps kcal and macros (AC-3.5) and drops the badge', async () => {
      const { onSave, save } = await setup();
      open();
      fireEvent.change(name(), { target: { value: 'Kasha' } });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('Kasha')).toBeTruthy();
      expect(screen.getByText('300 kcal')).toBeTruthy();
      expect(screen.queryByText('approx.')).toBeNull();
      await act(async () => fireEvent.click(save()));
      expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
        name: 'Kasha',
        grams: 150,
        kcal: 300,
        proteinG: 12,
      });
    });

    it('a rename changes the illustration, except one picked by hand (AC-4.5)', async () => {
      const onSave = vi.fn(async (input: MealInput) => void input);
      await renderLoaded(
        <I18nProvider>
          <ToastProvider>
            <MealEditScreen
              // A loaded meal: rice was picked by hand (illustrationManual), buckwheat is automatic.
              dishes={[buckwheat, { ...rice, illustration: 'pizza' }]}
              units="metric"
              onSave={onSave}
              onClose={() => {}}
              choices={{ coffee: 'coffee-tea' }}
            />
          </ToastProvider>
        </I18nProvider>,
      );
      const illos = () =>
        [...document.querySelectorAll('.dish-row .dish-illo')].map((e) =>
          e.getAttribute('data-illo'),
        );
      expect(illos()).toEqual(['grains', 'pizza']);
      const rename = (dish: string, to: string) => {
        fireEvent.click(screen.getByRole('button', { name: `Edit ${dish}` }));
        fireEvent.change(
          within(sheet()).getByRole('textbox', { name: 'Name' }),
          {
            target: { value: to },
          },
        );
        fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
      };
      rename('Buckwheat', 'Borscht');
      rename('Rice', 'Pasta');
      expect(illos()).toEqual(['soup-borscht', 'pizza']);
      // A choice remembered for the name beats the dictionary.
      rename('Borscht', 'Coffee');
      expect(illos()[0]).toBe('coffee-tea');
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Save' })),
      );
      const [auto, manual] = onSave.mock.calls[0]![0].items;
      expect(auto).not.toHaveProperty('illustration');
      expect(manual).toMatchObject({ illustration: 'pizza' });
    });

    describe('«Dish picture» (OCT-33 4.1)', () => {
      async function picker(
        dishes: (RecognizedDish & { illustration?: 'pizza' })[],
        photoId?: string,
      ) {
        const onSave = vi.fn(async (input: MealInput) => void input);
        const onChoice = vi.fn();
        await renderLoaded(
          <I18nProvider>
            <ToastProvider>
              <MealEditScreen
                dishes={dishes}
                photoId={photoId}
                units="metric"
                onSave={onSave}
                onClose={() => {}}
                onChoice={onChoice}
              />
            </ToastProvider>
          </I18nProvider>,
        );
        const save = () =>
          act(async () =>
            fireEvent.click(screen.getByRole('button', { name: 'Save' })),
          );
        return { onSave, onChoice, save };
      }
      const illo = () =>
        document
          .querySelector('.dish-row .dish-illo')!
          .getAttribute('data-illo');

      it('a pick is remembered for the name and sent with the dish (AC-4.4)', async () => {
        const { onSave, onChoice, save } = await picker([buckwheat]);
        fireEvent.click(
          screen.getByRole('button', {
            name: 'Illustration: Grains & sides, change',
          }),
        );
        const sheet = screen.getByRole('dialog');
        expect(
          within(sheet).getByText('Matched by the name “Buckwheat”'),
        ).toBeTruthy();
        expect(
          within(sheet)
            .getByRole('radio', { name: 'Grains & sides' })
            .getAttribute('aria-checked'),
        ).toBe('true');
        fireEvent.click(within(sheet).getByRole('radio', { name: 'Pizza' }));
        expect(onChoice).toHaveBeenCalledWith('Buckwheat', 'pizza');
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(illo()).toBe('pizza');
        await save();
        expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
          illustration: 'pizza',
        });
      });

      it('«Restore automatic» sends null and drops the field (AC-4.7)', async () => {
        const { onSave, onChoice, save } = await picker([
          { ...buckwheat, illustration: 'pizza' },
        ]);
        fireEvent.click(
          screen.getByRole('button', { name: 'Illustration: Pizza, change' }),
        );
        const sheet = screen.getByRole('dialog');
        expect(
          within(sheet).getByText('Picked by you for “Buckwheat”'),
        ).toBeTruthy();
        fireEvent.click(
          within(sheet).getByRole('button', { name: 'Restore automatic' }),
        );
        expect(onChoice).toHaveBeenCalledWith('Buckwheat', null);
        expect(illo()).toBe('grains');
        await save();
        expect(onSave.mock.calls[0]![0].items[0]).not.toHaveProperty(
          'illustration',
        );
      });

      it('offers a photo only while the meal has none (AC-4.3)', async () => {
        await picker([buckwheat]);
        const open = () =>
          fireEvent.click(
            screen.getByRole('button', {
              name: 'Illustration: Grains & sides, change',
            }),
          );
        open();
        const camera = screen.getByTestId('edit-camera') as HTMLInputElement;
        const click = vi.spyOn(camera, 'click');
        fireEvent.click(screen.getByRole('button', { name: 'Take photo' }));
        expect(click).toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).toBeNull();
        open();
        expect(
          screen.getByRole('button', { name: 'From library' }),
        ).toBeTruthy();
        cleanup();
        await picker([buckwheat], 'p1');
        open();
        expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
        expect(
          screen.queryByRole('button', { name: 'From library' }),
        ).toBeNull();
      });
    });

    it('an empty name is not accepted', async () => {
      await setup();
      open();
      fireEvent.change(name(), { target: { value: '  ' } });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
      expect(sheet()).toBeTruthy();
      expect(within(sheet()).getByText('Enter a name')).toBeTruthy();
      expect(name().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(name());
    });

    it('the dish sheet is titled «Dish»', async () => {
      await setup();
      open();
      expect(screen.getByRole('dialog', { name: 'Dish' })).toBeTruthy();
    });

    it('the weight recalculates live in the sheet and applies on Done', async () => {
      await setup();
      open();
      fireEvent.change(
        within(sheet()).getByRole('textbox', { name: 'Weight of Buckwheat' }),
        { target: { value: '300' } },
      );
      expect(within(sheet()).getByText('600 kcal')).toBeTruthy();
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
      expect(document.querySelector('.meal-edit__kcal')!.textContent).toBe(
        '600 kcal',
      );
    });

    it('an out-of-range recognized weight stays invalid after Done (AC-3.4)', async () => {
      const { save } = await setup(undefined, [{ ...buckwheat, grams: 6000 }]);
      open();
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
      expect(sheet()).toBeTruthy();
      expect((save() as HTMLButtonElement).disabled).toBe(true);
    });

    it('closing without Done drops the draft', async () => {
      await setup();
      open();
      fireEvent.change(name(), { target: { value: 'Kasha' } });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
      expect(screen.queryByText('Kasha')).toBeNull();
      expect(screen.getByText('Buckwheat')).toBeTruthy();
    });
  });

  describe('delete (4.5, 4.6)', () => {
    const names = () =>
      [...document.querySelectorAll('.dish-row__name')].map(
        (b) => b.textContent,
      );

    it('deletes, and «Undo» puts the dish back in its place (AC-3.6)', async () => {
      await setup(undefined, [buckwheat, rice]);
      fireEvent.click(screen.getByRole('button', { name: 'Delete Buckwheat' }));
      expect(names()).toEqual(['Rice']);
      expect(await screen.findByText('Buckwheat deleted')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(names()).toEqual(['Buckwheat', 'Rice']);
    });

    it('«Delete dish» in the sheet deletes too, focus goes to the previous row', async () => {
      await setup(undefined, [buckwheat, rice]);
      fireEvent.click(screen.getByRole('button', { name: 'Edit Rice' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete dish' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(names()).toEqual(['Buckwheat']);
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Edit Buckwheat' }),
      );
    });

    it('focus goes to the next row after a delete and to the restored row after «Undo»', async () => {
      // The history answer lands after the delete: its render's effect runs right after the «Undo» click (OCT-368).
      const answer = historyApi();
      vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
        await new Promise((r) => setTimeout(r, 0));
        return answer(path, init);
      });
      await setup(undefined, [buckwheat, rice]);
      fireEvent.click(screen.getByRole('button', { name: 'Delete Buckwheat' }));
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Edit Rice' }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Edit Buckwheat' }),
      );
    });

    it('all deleted: the empty state and Save disabled (AC-3.7)', async () => {
      const { save } = await setup();
      fireEvent.click(screen.getByRole('button', { name: 'Delete Buckwheat' }));
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'No dishes in the list' }),
      );
      expect(screen.getByRole('button', { name: 'Retake' })).toBeTruthy();
      expect((save() as HTMLButtonElement).disabled).toBe(true);
    });
  });
});

describe('«May contain» (ADR-0049 §4, OCT-705)', () => {
  const marked = [
    { ...buckwheat, mayContain: { items: ['dairy'], allergy: false } },
    {
      ...rice,
      mayContain: { items: ['dairy', 'peanuts', 'gluten'], allergy: true },
    },
  ];
  const notes = () =>
    screen.queryAllByRole('note').map((n) => n.getAttribute('aria-label'));
  const disclaimer = () =>
    screen.queryByText(
      'This is a guess from the photo, not an ingredient check.',
    );
  const rename = (dish: string, to: string) => {
    fireEvent.click(screen.getByRole('button', { name: `Edit ${dish}` }));
    const sheet = screen.getByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), {
      target: { value: to },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
  };

  it('without marks the screen has no line and no disclaimer', async () => {
    await setup();
    expect(notes()).toEqual([]);
    expect(disclaimer()).toBeNull();
  });

  it('shows a line under each marked dish and one disclaimer; a rename drops that dish’s line', async () => {
    const { onSave, input, save } = await setup(undefined, marked);
    expect(notes()).toEqual([
      'May contain: dairy, check the ingredients',
      'May contain: peanuts, gluten, dairy, if you’re allergic, check the ingredients',
    ]);
    expect(disclaimer()).toBeTruthy();
    // Grams are not the dish: the mark stays.
    fireEvent.change(input, { target: { value: '200' } });
    expect(notes()).toHaveLength(2);
    rename('Buckwheat', 'Oat porridge');
    expect(notes()).toHaveLength(1);
    expect(disclaimer()).toBeTruthy();
    rename('Rice', 'Rice noodles');
    expect(notes()).toEqual([]);
    expect(disclaimer()).toBeNull();
    await act(async () => fireEvent.click(save()));
    for (const item of onSave.mock.calls[0]![0].items)
      expect(item).not.toHaveProperty('mayContain');
  });

  it('saves the mark of an untouched AI dish', async () => {
    const { onSave, save } = await setup(undefined, marked);
    await act(async () => fireEvent.click(save()));
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
      mayContain: { items: ['dairy'], allergy: false },
    });
  });
});

describe('leaving the edit screen (4.7)', () => {
  const dialog = () => screen.queryByRole('alertdialog');
  const button = (name: string) => screen.getByRole('button', { name });

  function Flow({ onSave }: { onSave: (input: MealInput) => void }) {
    const [path, navigate] = useLocation();
    if (path !== MEAL_EDIT_PATH) return <p>Today page</p>;
    return (
      <MealEditScreen
        dishes={[buckwheat]}
        units="metric"
        onSave={async (input) => {
          onSave(input);
          navigate('/', { replace: true });
        }}
        onClose={() => navigate('/')}
      />
    );
  }

  async function flow() {
    history.replaceState(null, '', '/');
    history.pushState(null, '', MEAL_EDIT_PATH);
    const onSave = vi.fn();
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <LeaveGuard>
            <Flow onSave={onSave} />
          </LeaveGuard>
        </ToastProvider>
      </I18nProvider>,
    );
    return onSave;
  }

  it('the browser «Back» asks even without edits; Stay keeps the screen (AC-3.12)', async () => {
    await flow();
    act(() => history.back());
    await waitFor(() => expect(dialog()).toBeTruthy());
    expect(dialog()!.textContent).toContain('Save this meal?');
    expect(dialog()!.textContent).toContain(
      'Otherwise the recognized dishes will be lost.',
    );
    expect(document.activeElement).toBe(button('Stay'));
    fireEvent.click(button('Stay'));
    expect(dialog()).toBeNull();
    expect(location.pathname).toBe(MEAL_EDIT_PATH);
    expect(screen.getByText('Buckwheat')).toBeTruthy();
  });

  it('the close button and Esc ask; Don’t save leaves', async () => {
    await flow();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dialog()).toBeTruthy();
    fireEvent.click(button('Stay'));
    fireEvent.click(button('Close'));
    expect(dialog()).toBeTruthy();
    fireEvent.click(button('Don’t save'));
    expect(screen.getByText('Today page')).toBeTruthy();
  });

  it('Save and leave saves once and navigates once', async () => {
    const onSave = await flow();
    const entries = history.length;
    fireEvent.click(button('Close'));
    await act(async () => fireEvent.click(button('Save and leave')));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Today page')).toBeTruthy();
    expect(location.pathname).toBe('/');
    expect(history.length).toBe(entries); // the save's own replace, no second push
  });

  it('Save and leave with an invalid weight stays (E-0.4)', async () => {
    const onSave = await flow();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Weight of Buckwheat' }),
      { target: { value: '0' } },
    );
    fireEvent.click(button('Close'));
    await act(async () => fireEvent.click(button('Save and leave')));
    expect(onSave).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(location.pathname).toBe(MEAL_EDIT_PATH);
    expect(screen.getByText('Weight from 1 to 5000 g')).toBeTruthy();
  });
});

type Manual = Extract<MealEditState, { manual: unknown }>['manual'];

describe('MealEditScreen: manual entry (OCT-60)', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function open(
    manual: Manual | undefined,
    {
      photoId,
      photoBlob,
      dishes = [],
    }: { photoId?: string; photoBlob?: Blob; dishes?: RecognizedDish[] } = {},
  ) {
    const onSave = vi.fn(async (input: MealInput, photo?: Blob) => {
      void input;
      void photo;
    });
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={dishes}
            manual={manual}
            photoId={photoId}
            photoBlob={photoBlob}
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    return onSave;
  }

  const enter = (name = 'Cottage cheese') => {
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/^Name/, name);
    type(/^Weight ·/, '200');
    type(/^Calories ·/, '150');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  };
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
  };

  it('from Today: the sheet opens at once, the dish gets the «manual» badge (AC-5.5, AC-3.9)', async () => {
    const onSave = await open('user');
    expect(
      screen.getByRole('dialog', { name: 'Add dish manually' }),
    ).toBeTruthy();
    enter();
    expect(
      screen.queryByRole('dialog', { name: 'Add dish manually' }),
    ).toBeNull();
    expect(screen.getByText('manual')).toBeTruthy();
    expect(screen.queryByText(/AI estimate/)).toBeNull();
    expect(document.body.textContent).not.toContain('set up');
    await save();
    const input = onSave.mock.calls[0]![0];
    expect(input.items).toEqual([
      {
        name: 'Cottage cheese',
        grams: 200,
        kcal: 300,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
        source: 'manual',
      },
    ]);
    expect(input).not.toHaveProperty('photoId');
    expect(input).not.toHaveProperty('recalcOffer');
  });

  it('a dish in ml is shown and saved in ml (OCT-394 AC-1)', async () => {
    const onSave = await open('user');
    fireEvent.click(screen.getByRole('radio', { name: 'Milliliters' }));
    fireEvent.change(screen.getByLabelText(/^Name/), {
      target: { value: 'Kefir' },
    });
    fireEvent.change(screen.getByLabelText(/^Volume ·/), {
      target: { value: '250' },
    });
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const field = screen.getByRole('textbox', { name: 'Volume of Kefir' });
    expect((field as HTMLInputElement).value).toBe('250');
    await save();
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
      name: 'Kefir',
      grams: 250,
      unit: 'ml',
      kcal: 100,
    });
  });

  it.each([
    ['not_configured', 'Photo recognition isn’t set up'],
    ['no_vision', 'The current model can’t read photos'],
    ['ai_down', 'AI is unavailable'],
    ['offline', 'No connection'],
  ] as const)(
    'AI %s with a photo: banner, open sheet, saved with recalcOffer (5.3, 5.6)',
    async (manual, text) => {
      const onSave = await open(manual, { photoId: 'p1' });
      expect(document.body.textContent).toContain(text);
      enter();
      await save();
      expect(onSave.mock.calls[0]![0]).toMatchObject({
        photoId: 'p1',
        recalcOffer: true,
      });
    },
  );

  it('«Add a dish manually» next to AI dishes keeps their confidence (AC-3.8)', async () => {
    const onSave = await open(undefined, {
      photoId: 'p1',
      dishes: [buckwheat],
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add a dish manually' }),
    );
    enter('Tea');
    await save();
    const input = onSave.mock.calls[0]![0];
    expect(
      (input.items as DishItemInput[]).map((i) => [i.source, i.confidence]),
    ).toEqual([
      ['ai', 0.6],
      ['manual', undefined],
    ]);
    expect(input).not.toHaveProperty('recalcOffer');
  });

  it('the photo slot uploads a photo without recognizing it (AC-5.7)', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ photoId: 'p9' }, { status: 201 }),
    );
    vi.stubGlobal('fetch', fetch);
    const onSave = await open('user');
    enter();
    const file = new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    expect(
      fetch.mock.calls
        .map((c) => (c as unknown[])[0])
        .filter((p) => p !== '/api/dishes/previous'),
    ).toEqual(['/api/photos']);
    await save();
    expect(onSave.mock.calls[0]![0]).toMatchObject({ photoId: 'p9' });
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty('recalcOffer');
    expect(onSave.mock.calls[0]![1]).toBeUndefined();
  });

  it('a thumbnail that fails to load becomes a quiet placeholder (OCT-196)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ photoId: 'gone' }, { status: 201 })),
    );
    await open('user');
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    fireEvent.error(document.querySelector('.meal-edit__thumb img')!);
    expect(document.querySelector('.meal-edit__thumb img')).toBeNull();
    expect(
      screen.getByRole('img', { name: 'Photo unavailable' }).className,
    ).toContain('meal-edit__thumb--broken');
  });

  it('the photo slot is named «Add photo» and spins while uploading', async () => {
    let upload!: (r: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string) =>
        path === '/api/photos'
          ? new Promise<Response>((r) => (upload = r))
          : Promise.resolve(Response.json([])),
      ),
    );
    await open('user');
    const slot = screen.getByRole('button', { name: 'Add photo' });
    expect(slot.querySelector('.button__spinner')).toBeNull();
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(slot.getAttribute('aria-busy')).toBe('true'));
    expect(
      slot.querySelector('.button__spinner')?.getAttribute('aria-hidden'),
    ).toBe('true');
    upload(Response.json({ photoId: 'p9' }, { status: 201 }));
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    expect(document.querySelector('.button__spinner')).toBeNull();
  });

  it.each([
    ['AI off on this device', 'user', undefined],
    ['offline without consent', 'offline', true],
  ] as const)(
    '%s: the photo taken without AI is queued with the meal, recalc offer %s',
    async (_, manual, offer) => {
      const fetch = vi.fn<(path: string) => Promise<Response>>(async () =>
        Response.json([]),
      );
      vi.stubGlobal('fetch', fetch);
      URL.createObjectURL = () => 'blob:photo';
      URL.revokeObjectURL = () => {};
      const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
      const onSave = await open(manual, { photoBlob: blob });
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy();
      enter();
      await save();
      expect(onSave.mock.calls[0]![0].recalcOffer).toBe(offer);
      expect(onSave.mock.calls[0]![1]).toBe(blob);
      // Back online nothing is recognized.
      await act(async () => window.dispatchEvent(new Event('online')));
      expect(
        fetch.mock.calls.some(([path]) => String(path).includes('recognize')),
      ).toBe(false);
    },
  );

  it('a slot photo that failed to upload is queued with the meal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );
    // jsdom has no object URLs.
    URL.createObjectURL = () => 'blob:photo';
    URL.revokeObjectURL = () => {};
    const onSave = await open('user');
    enter();
    const file = new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('edit-photo'), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(document.querySelector('.meal-edit__thumb img')).toBeTruthy(),
    );
    await save();
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty('photoId');
    expect(onSave.mock.calls[0]![1]).toBe(file);
  });
});

describe('MealEditScreen entry day (OCT-19 3.2, AC-2.11, AC-2.12)', () => {
  async function open(props: { now: () => Date; date?: string }) {
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[buckwheat]}
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            {...props}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    const save = async () => {
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Save' })),
      );
      return onSave.mock.calls[0]![0];
    };
    return { save };
  }
  const dayGroup = () => screen.queryByRole('radiogroup', { name: 'Day' });

  it('from 00:00 to 03:59 offers «Yesterday | Today», «Yesterday» and a snack by default', async () => {
    const { save } = await open({ now: () => new Date(2026, 10, 15, 0, 35) });
    // The title keeps the real day: «Yesterday, 0:35» would read as yesterday at 0:35.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Today, 12:35 AM',
    );
    const group = dayGroup()!;
    expect(
      within(group)
        .getByRole('radio', { name: 'Yesterday' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen.getByText(/late snack toward yesterday, November 14/),
    ).toBeTruthy();
    expect(await save()).toMatchObject({
      mealType: 'snack',
      localDate: '2026-11-14',
    });
  });

  it('«Today» in the window keeps today', async () => {
    const { save } = await open({ now: () => new Date(2026, 10, 15, 3, 59) });
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(await save()).toMatchObject({ localDate: '2026-11-15' });
  });

  it('has no day choice outside the window', async () => {
    await open({ now: () => new Date(2026, 10, 15, 4, 0) });
    expect(dayGroup()).toBeNull();
  });

  it('takes the day and time at Save: opened 23:59, saved 00:01 is a late snack (E-1.4)', async () => {
    let clock = new Date(2026, 10, 14, 23, 59);
    const { save } = await open({ now: () => clock });
    expect(dayGroup()).toBeNull();
    clock = new Date(2026, 10, 15, 0, 1);
    expect(await save()).toMatchObject({
      localDate: '2026-11-14',
      eatenAt: clock.toISOString(),
    });
  });

  it('a past day gets its date, lunch at 13:00, the time following the type until edited', async () => {
    const { save } = await open({
      now: () => new Date(2026, 10, 15, 0, 35),
      date: '2026-11-10',
    });
    expect(dayGroup()).toBeNull();
    const time = screen.getByLabelText('Time') as HTMLInputElement;
    // Shown in the app's format, as in the title (OCT-198).
    const shown = () => time.previousElementSibling!.textContent;
    expect(time.value).toBe('13:00');
    expect(shown()).toBe('1:00\u00a0PM');
    fireEvent.click(screen.getByRole('radio', { name: 'Dinner' }));
    expect(time.value).toBe('19:00');
    expect(shown()).toBe('7:00\u00a0PM');
    fireEvent.change(time, { target: { value: '20:15' } });
    expect(shown()).toBe('8:15\u00a0PM');
    // A cleared field keeps the time.
    fireEvent.change(time, { target: { value: '' } });
    expect(shown()).toBe('8:15\u00a0PM');
    fireEvent.click(screen.getByRole('radio', { name: 'Breakfast' }));
    expect(time.value).toBe('20:15');
    expect(await save()).toMatchObject({
      mealType: 'breakfast',
      localDate: '2026-11-10',
      eatenAt: new Date(2026, 10, 10, 20, 15).toISOString(),
    });
  });

  it('a past day shows the time in Russian as in the title', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    await loadDict('ru');
    await open({ now: () => new Date(2026, 10, 15, 9, 0), date: '2026-11-10' });
    const time = screen.getByLabelText('Время');
    expect(time.previousElementSibling!.textContent).toBe('13:00');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      '13:00',
    );
  });

  it('a past day starts at lunch, 13:00', async () => {
    const { save } = await open({
      now: () => new Date(2026, 10, 15, 9, 0),
      date: '2026-11-10',
    });
    expect(await save()).toMatchObject({
      mealType: 'lunch',
      localDate: '2026-11-10',
      eatenAt: new Date(2026, 10, 10, 13, 0).toISOString(),
    });
  });
});

describe('MealEditScreen: same as last time (4.3, OCT-61)', () => {
  const last: NonNullable<Previous> = {
    mealId: 7,
    eatenAt: '2026-11-12T12:30:00.000Z',
    grams: 200,
    unit: 'g',
    kcal: 380,
    proteinG: 14,
    fatG: 5,
    carbsG: 70,
    illustration: 'grains',
  };
  const hint = () => screen.queryByText(/^Looks like your entry from/);

  async function withHistory(mealId?: number, prev = last) {
    const fetch = historyApi({ Buckwheat: prev });
    vi.stubGlobal('fetch', fetch);
    const ctx = await setup(undefined, [buckwheat, rice], mealId);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    // Let the answer land.
    await act(() => new Promise((r) => setTimeout(r, 10)));
    return { ...ctx, fetch };
  }

  it('one request with the AI kcal per 100 g; the hint only under the match', async () => {
    const { fetch } = await withHistory();
    expect(lookups(fetch)).toEqual([
      {
        dishes: [
          { name: 'Buckwheat', kcalPer100: 200 },
          { name: 'Rice', kcalPer100: 130 },
        ],
      },
    ]);
    expect(screen.getAllByText(/^Looks like your entry from/)).toHaveLength(1);
    expect(hint()!.textContent).toBe(
      'Looks like your entry from Nov 12: 200\u00a0g\u00a0· 380\u00a0kcal',
    );
    // The previous entry's illustration (OCT-33).
    expect(
      document
        .querySelector('.history-hint .dish-illo')!
        .getAttribute('data-illo'),
    ).toBe('grains');
  });

  it('a match from the meal being edited is not shown', async () => {
    await withHistory(7);
    expect(hint()).toBeNull();
  });

  it('no hint when «Same as last time» would change nothing (OCT-836)', async () => {
    await withHistory(undefined, { ...last, grams: 150, kcal: 300 });
    expect(hint()).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Same as last time' }),
    ).toBeNull();
  });

  it('the hint shows while the weight differs and hides once it matches', async () => {
    const { input } = await withHistory(undefined, { ...last, kcal: 400 });
    expect(hint()).not.toBeNull();
    fireEvent.change(input, { target: { value: '200' } });
    expect(hint()).toBeNull();
    fireEvent.change(input, { target: { value: '250' } });
    expect(hint()).not.toBeNull();
  });

  it('without a tap the AI estimate is saved', async () => {
    const { onSave, save } = await withHistory();
    await act(async () => fireEvent.click(save()));
    // The «Save» moment goes with the meal (ADR-0032 §2).
    expect(Date.parse(onSave.mock.calls[0]![0].loggedAt!)).not.toBeNaN();
    expect(onSave.mock.calls[0]![0].items[0]).toEqual({
      ...buckwheat,
      source: 'ai',
      aiGrams: buckwheat.grams,
    });
  });

  it('«Keep estimate» hides the hint', async () => {
    await withHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Keep estimate' }));
    expect(hint()).toBeNull();
    expect(document.activeElement!.classList).toContain('dish-row__edit');
  });

  it('«Same as last time» saves the previous values from history; weight recalculates from them', async () => {
    const { onSave, save, input } = await withHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Same as last time' }));
    expect(hint()).toBeNull();
    expect(document.activeElement!.classList).toContain('dish-row__edit');
    expect(screen.getByText('as last time')).toBeTruthy();
    expect(await screen.findByText('Used your previous entry')).toBeTruthy();
    fireEvent.change(input, { target: { value: '100' } });
    await act(async () => fireEvent.click(save()));
    expect(onSave.mock.calls[0]![0].items[0]).toEqual({
      name: 'Buckwheat',
      grams: 100,
      kcal: 190,
      proteinG: 7,
      fatG: 2.5,
      carbsG: 35,
      source: 'history',
    });
  });

  it('OCT-819: «Same as last time» brings its micros, scaled with the weight', async () => {
    const { onSave, save, input } = await withHistory(undefined, {
      ...last,
      micros: { fiberG: 4, ironMg: 2 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Same as last time' }));
    fireEvent.change(input, { target: { value: '100' } });
    await act(async () => fireEvent.click(save()));
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
      micros: { fiberG: 2, ironMg: 1 },
    });
  });

  it('a drink from history shows and takes its ml (ADR-0038 §4)', async () => {
    const { onSave, save } = await withHistory(undefined, {
      ...last,
      grams: 300,
      unit: 'ml',
    });
    expect(hint()!.textContent).toBe(
      'Looks like your entry from Nov 12: 300\u00a0ml\u00a0· 380\u00a0kcal',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Same as last time' }));
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Volume of Buckwheat',
        }) as HTMLInputElement
      ).value,
    ).toBe('300');
    await act(async () => fireEvent.click(save()));
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
      grams: 300,
      unit: 'ml',
      source: 'history',
    });
  });

  it('«Undo» brings the AI estimate back', async () => {
    const { onSave, save } = await withHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Same as last time' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(screen.queryByText('as last time')).toBeNull();
    await act(async () => fireEvent.click(save()));
    expect(onSave.mock.calls[0]![0].items[0]).toEqual({
      ...buckwheat,
      source: 'ai',
      aiGrams: buckwheat.grams,
    });
  });

  it('a rename looks up after 300 ms, only the last name (AC-11.6)', async () => {
    const { fetch } = await withHistory();
    const rename = (from: string, value: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Edit ${from}` }));
      const sheet = screen.getByRole('dialog');
      fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), {
        target: { value },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    };
    vi.useFakeTimers();
    rename('Buckwheat', 'Kasha');
    expect(hint()).toBeNull(); // the old name's hint goes
    await act(async () => vi.advanceTimersByTime(200));
    rename('Kasha', 'Grechka');
    await act(async () => vi.advanceTimersByTime(299));
    expect(lookups(fetch)).toHaveLength(1);
    await act(async () => vi.advanceTimersByTime(1));
    expect(lookups(fetch).slice(1)).toEqual([
      { dishes: [{ name: 'Grechka', kcalPer100: 200 }] },
    ]);
  });
});

describe('MealEditScreen: recipes (OCT-160 §5, ADR-0023 §5–6)', () => {
  // 166.05 kcal per 100 g, 350 g per serving.
  const pilaf = { ...PILAF, name: 'Buckwheat' };

  async function open(props: Partial<Parameters<typeof MealEditScreen>[0]>) {
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[buckwheat, rice]}
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            recipes={[pilaf]}
            {...props}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    await act(() => new Promise((r) => setTimeout(r, 10)));
    return onSave;
  }
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
  };
  const hint = () => screen.queryByText(/^Your recipe:/);

  it('a dish named like a recipe gets «Your recipe» and no history lookup', async () => {
    const fetch = historyApi({
      Buckwheat: {
        mealId: 7,
        eatenAt: '2026-11-12T12:30:00.000Z',
        grams: 200,
        unit: 'g',
        kcal: 380,
        proteinG: 14,
        fatG: 5,
        carbsG: 70,
        illustration: 'grains',
      },
    });
    vi.stubGlobal('fetch', fetch);
    await open({});
    expect(hint()!.textContent).toBe(
      'Your recipe: Buckwheat\u00a0· 166 kcal/100 g',
    );
    expect(screen.queryByText(/^Looks like your entry from/)).toBeNull();
    expect(lookups(fetch)).toEqual([
      { dishes: [{ name: 'Rice', kcalPer100: 130 }] },
    ]);
  });

  it('«Use the recipe» keeps the weight and takes the recipe per 100 g; «Undo» brings the estimate back', async () => {
    const onSave = await open({});
    fireEvent.click(screen.getByRole('button', { name: 'Use the recipe' }));
    expect(hint()).toBeNull();
    expect(screen.getByText('recipe')).toBeTruthy();
    expect(await screen.findByText('Used your recipe')).toBeTruthy();
    await save();
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
      name: 'Buckwheat',
      grams: 150,
      kcal: expect.closeTo(249.1, 1),
      source: 'recipe',
      recipeId: 1,
    });

    cleanup();
    const again = await open({});
    fireEvent.click(screen.getByRole('button', { name: 'Use the recipe' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await save();
    expect(again.mock.calls[0]![0].items[0]).toEqual({
      ...buckwheat,
      source: 'ai',
      aiGrams: buckwheat.grams,
    });
  });

  it('OCT-1270: «Use the recipe» drops the photo’s ingredients, «Undo» brings them back', async () => {
    const micros = {
      ironMg: 2,
      photo: { items: [{ name: 'Groats', grams: 150, known: true }] },
    };
    const onSave = await open({
      dishes: [{ ...buckwheat, micros }],
      microsEnabled: true,
    });
    const listed = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Buckwheat' }));
      const sheet = within(screen.getByRole('dialog'));
      const found = !!sheet.queryByText('Counted from ingredients');
      fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
      return found;
    };
    expect(listed()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Use the recipe' }));
    await screen.findByRole('button', { name: 'Undo' });
    expect(listed()).toBe(false);
    // The toast has gone along with the sheet and back: a new button.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(listed()).toBe(true);
    await save();
    expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({ micros });
  });

  it('AC-4.5: «Manually» → recipe → «Add» → «Save», four taps', async () => {
    const onSave = await open({ dishes: [], manual: 'user', recipes: [PILAF] });
    expect(screen.getByText('My recipes · recent')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Homemade pilaf/ }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Homemade pilaf' })).getByRole(
        'button',
        { name: 'Add' },
      ),
    );
    await save();
    expect(onSave.mock.calls[0]![0].items).toEqual([
      expect.objectContaining({
        name: 'Homemade pilaf',
        grams: 350,
        source: 'recipe',
        recipeId: 1,
      }),
    ]);
  });

  it('a renamed recipe dish is a manual one, without the link', async () => {
    const onSave = await open({ dishes: [], manual: 'user', recipes: [PILAF] });
    fireEvent.click(screen.getByRole('button', { name: /^Homemade pilaf/ }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit Homemade pilaf' }),
    );
    const sheet = screen.getByRole('dialog');
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Plov' },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await save();
    const item = onSave.mock.calls[0]![0].items[0]!;
    expect(item).toMatchObject({ name: 'Plov', source: 'manual' });
    expect(item).not.toHaveProperty('recipeId');
  });

  describe('barcodes (OCT-313)', () => {
    it('a product found by barcode is saved with its source and code in one tap', async () => {
      const onSave = await open({
        dishes: [{ ...buckwheat, source: 'barcode', barcode: '4607012345678' }],
      });
      await save();
      expect(onSave.mock.calls[0]![0].items).toEqual([
        expect.objectContaining({
          name: 'Buckwheat',
          source: 'barcode',
          barcode: '4607012345678',
        }),
      ]);
    });

    const code = '4607012345677';
    const yogurt = {
      ...buckwheat,
      name: 'Yogurt',
      source: 'barcode' as const,
      barcode: code,
      from: 'off' as const,
    };
    const badges = (dish: string) =>
      screen
        .getByRole('button', { name: `Edit ${dish}` })
        .closest('.dish-row')!
        .querySelector('.dish-row__meta')!.textContent;

    const product = {
      code,
      name: 'Yogurt',
      brand: null,
      kcal100: 200,
      protein100: 8,
      fat100: 2,
      carbs100: 40,
      per: 'g' as const,
      servingG: null,
      servingText: null,
    };

    it('a typed package weight goes with the dish as `pack` (AC-2.5, OCT-380 3.2)', async () => {
      const onSave = await open({
        dishes: [yogurt],
        products: new Map([[code, product]]),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yogurt' }));
      const sheet = screen.getByRole('dialog');
      fireEvent.click(
        within(sheet).getByRole('button', { name: 'Add package weight' }),
      );
      fireEvent.change(within(sheet).getByLabelText('Package weight (net)'), {
        target: { value: '300' },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
      const row = screen
        .getByRole('button', { name: 'Edit Yogurt' })
        .closest('.dish-row')!;
      expect(row.querySelector('.dish-row__share')!.textContent).toBe(
        '1\u00a0pack\u00a0· 300\u00a0g',
      );
      await save();
      expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
        grams: 300,
        barcode: code,
        pack: { packG: 300, amount: { mode: 'pack', value: 1 } },
      });
    });

    it('a product found in the manual sheet goes with the meal with its amount and `pack` (OCT-418)', async () => {
      const onSave = await open({
        dishes: [],
        manual: 'user',
        onBarcode: async () => ({ product, from: 'off', off: 'found' }),
      });
      const sheet = screen.getByRole('dialog', { name: 'Add dish manually' });
      const field = within(sheet).getByLabelText('Barcode');
      fireEvent.change(field, { target: { value: code } });
      fireEvent.keyDown(field, { key: 'Enter' });
      fireEvent.click(
        await within(sheet).findByRole('button', {
          name: 'Add package weight',
        }),
      );
      fireEvent.change(within(sheet).getByLabelText('Package weight (net)'), {
        target: { value: '300' },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Add' }));
      await save();
      expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
        name: 'Yogurt',
        grams: 300,
        kcal: 600,
        barcode: code,
        pack: { packG: 300, amount: { mode: 'pack', value: 1 } },
      });
    });

    it('a product with `last` opens on the last pick (AC-5.2)', async () => {
      await open({
        dishes: [{ ...yogurt, grams: 300 }],
        products: new Map([
          [
            code,
            { ...product, servingG: 150, last: { mode: 'serving', value: 2 } },
          ],
        ]),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yogurt' }));
      const sheet = screen.getByRole('dialog');
      expect(
        within(sheet)
          .getByRole('radio', { name: 'Servings' })
          .getAttribute('aria-checked'),
      ).toBe('true');
      within(sheet).getByText('same as last time');
    });

    it('a package keeps its source badge after a weight and a name edit (2)', async () => {
      await open({ dishes: [yogurt, rice] });
      expect(badges('Yogurt')).toContain('barcode');
      fireEvent.change(
        screen.getByRole('textbox', { name: 'Weight of Yogurt' }),
        {
          target: { value: '200' },
        },
      );
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yogurt' }));
      const sheet = screen.getByRole('dialog');
      fireEvent.change(within(sheet).getByLabelText('Name'), {
        target: { value: 'Greek yogurt' },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
      await act(async () => {});
      expect(badges('Greek yogurt')).toContain('barcode');
    });

    it('mixed sources get the package caption; packages alone get none (2)', async () => {
      await open({ dishes: [yogurt, rice] });
      screen.getByText(/^Barcode and label numbers come from the package/);
      cleanup();
      await open({ dishes: [yogurt] });
      expect(screen.queryByText(/^Barcode and label numbers/)).toBeNull();
      expect(screen.queryByText('AI estimate — check the weight.')).toBeNull();
    });

    it('an own product shows «your product» and its save date in the sheet (E-8, 2.6)', async () => {
      const savedAt = '2026-11-02T10:00:00Z';
      await open({
        dishes: [{ ...yogurt, from: 'mine' }],
        products: new Map([
          [
            code,
            {
              code,
              name: 'Yogurt',
              brand: null,
              kcal100: 200,
              protein100: 8,
              fat100: 2,
              carbs100: 40,
              per: 'g',
              servingG: 150,
              servingText: null,
              savedAt,
            },
          ],
        ]),
      });
      expect(badges('Yogurt')).toContain('your product');
      // 150 g is one serving: the row and the sheet count servings (OCT-389).
      const row = screen
        .getByRole('button', { name: 'Edit Yogurt' })
        .closest('.dish-row')!;
      expect(row.querySelector('.dish-row__share')!.textContent).toBe(
        '1\u00a0serving\u00a0· 150\u00a0g',
      );
      fireEvent.click(
        within(row as HTMLElement).getByRole('button', {
          name: 'More by ½ serving',
        }),
      );
      expect(row.querySelector('.dish-row__share')!.textContent).toBe(
        '1½\u00a0servings\u00a0· 225\u00a0g',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yogurt' }));
      const sheet = screen.getByRole('dialog');
      expect(
        within(sheet)
          .getByRole('radio', { name: 'Servings' })
          .getAttribute('aria-checked'),
      ).toBe('true');
      within(sheet).getByText('Your product · saved November 2, 2026');
      expect(within(sheet).queryByRole('link')).toBeNull();
    });

    it('an Open Food Facts product is credited in the sheet with a link (2.6)', async () => {
      await open({ dishes: [yogurt] });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yogurt' }));
      const sheet = screen.getByRole('dialog');
      within(sheet).getByText('Open Food Facts · by barcode');
      within(sheet).getByText('Per 100 g: 200 kcal · P 8 · F 2 · C 40');
      expect(
        within(sheet)
          .getByRole('link', { name: 'Open in Open Food Facts' })
          .getAttribute('href'),
      ).toBe(`https://world.openfoodfacts.org/product/${code}`);
    });

    it('says a label dish with a code will be remembered; a found one won’t (AC-4.5)', async () => {
      await open({
        dishes: [yogurt, { ...rice, source: 'label', barcode: '96385074' }],
      });
      screen.getByText(
        'After saving we’ll remember Rice with its barcode — next time it’s found at once, without AI.',
      );
      expect(screen.queryByText(/remember Yogurt/)).toBeNull();
      expect(badges('Rice')).toContain('label');
    });

    it('no AI, the photo’s code not found: the manual sheet opens with it (3.4)', async () => {
      await open({
        dishes: [],
        manual: 'not_configured',
        photoBarcode: { code: '4607012345678', admin: false },
        onBarcode: vi.fn(),
      });
      const sheet = screen.getByRole('dialog');
      expect(
        (within(sheet).getByLabelText('Barcode') as HTMLInputElement).value,
      ).toBe('4607012345678');
      expect(sheet.textContent).toContain(
        'Ask your admin to connect AI to read labels.',
      );
    });

    it('the photo’s code not found: the typed package weight and pieces are saved as pack (OCT-419)', async () => {
      const onSave = await open({
        dishes: [],
        manual: 'not_configured',
        photoBarcode: { code: '4006381333931', admin: false },
        onBarcode: vi.fn(),
      });
      const sheet = screen.getByRole('dialog');
      const type = (label: RegExp, value: string) =>
        fireEvent.change(within(sheet).getByLabelText(label), {
          target: { value },
        });
      type(/^Name/, 'Muesli');
      type(/^Weight ·/, '50');
      type(/^Calories ·/, '360');
      type(/^Package weight/, '400');
      type(/^How many pieces/, '8');
      fireEvent.click(within(sheet).getByRole('button', { name: 'Add' }));
      await save();
      expect(onSave.mock.calls[0]![0].items[0]).toMatchObject({
        source: 'manual',
        barcode: '4006381333931',
        pack: { packG: 400, pieces: 8 },
      });
    });
  });
});

describe('MealEditScreen: drinks from a photo (ADR-0028 §6, OCT-147 4.5)', () => {
  const latte: RecognizedDish = {
    name: 'Latte',
    grams: 250,
    unit: 'ml',
    kcal: 120,
    proteinG: 6,
    fatG: 5,
    carbsG: 10,
    confidence: 0.8,
    drink: true,
  };
  async function open(
    waterEnabled: boolean,
    dishes: Parameters<typeof MealEditScreen>[0]['dishes'] = [buckwheat, latte],
    onSaveDrink?: Parameters<typeof MealEditScreen>[0]['onSaveDrink'],
    props?: Partial<Parameters<typeof MealEditScreen>[0]>,
  ) {
    const onSave = vi.fn(
      async (input: MealInput, photo?: Blob, drinks?: unknown[]) =>
        void [input, photo, drinks],
    );
    // A saved drink comes to the list, as from the copy on the device.
    const Screen = (p: Parameters<typeof MealEditScreen>[0]) => {
      const [ownDrinks, setOwnDrinks] = useState(p.ownDrinks ?? []);
      return (
        <MealEditScreen
          {...p}
          ownDrinks={ownDrinks}
          onSaveDrink={
            p.onSaveDrink &&
            (async (input) => {
              const drink = await p.onSaveDrink!(input);
              setOwnDrinks((all) => [...all, drink]);
              return drink;
            })
          }
        />
      );
    };
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <Screen
            dishes={dishes}
            photoId="p1"
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            waterEnabled={waterEnabled}
            onSaveDrink={onSaveDrink}
            {...props}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    const save = async () => {
      await act(async () =>
        fireEvent.click(screen.getByRole('button', { name: 'Save' })),
      );
      const [input, , drinks] = onSave.mock.calls[0]!;
      return { input, drinks };
    };
    return save;
  }

  it('OCT-593: «Same as last time» on a drink keeps ml and the drink mark', async () => {
    const fetch = historyApi({
      Latte: {
        mealId: 7,
        eatenAt: '2026-11-12T12:30:00.000Z',
        grams: 300,
        unit: 'g',
        kcal: 150,
        proteinG: 7,
        fatG: 6,
        carbsG: 12,
        illustration: 'grains',
      },
    });
    vi.stubGlobal('fetch', fetch);
    const save = await open(true);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Same as last time' }),
    );
    expect(
      screen.getByRole('textbox', { name: 'Volume of Latte' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Drink. Save as food' }),
    ).toBeTruthy();
    const { input, drinks } = await save();
    expect(input.items.map((i) => i.name)).toEqual(['Buckwheat']);
    expect(drinks).toEqual([
      expect.objectContaining({
        ml: 300,
        photo: expect.objectContaining({ name: 'Latte', kcal: 150 }),
      }),
    ]);
  });

  it('OCT-597: a bottle found by its barcode goes to drinks', async () => {
    const [juice] = mergePackages(
      [],
      [
        {
          code: '4006381333931',
          result: {
            product: {
              code: '4006381333931',
              name: 'Orange juice',
              brand: null,
              kcal100: 45,
              protein100: 0.7,
              fat100: 0.2,
              carbs100: 10,
              per: 'ml',
              servingG: 500,
              servingText: '500 ml',
            },
            from: 'off',
            off: 'found',
          },
        },
      ],
    );
    const save = await open(true, [buckwheat, juice!]);
    expect(
      screen.getByRole('button', { name: 'Drink. Save as food' }),
    ).toBeTruthy();
    const { input, drinks } = await save();
    expect(input.items.map((i) => i.name)).toEqual(['Buckwheat']);
    expect(drinks).toEqual([
      expect.objectContaining({
        ml: 500,
        photo: expect.objectContaining({ name: 'Orange juice' }),
      }),
    ]);
  });

  it('a drink row goes to drinks, the food to the meal with the photo', async () => {
    const save = await open(true);
    // Only the drink has the chip: food the AI never called a drink stays plain.
    expect(screen.getAllByRole('button', { name: /Save as/ })).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Drink. Save as food' }).textContent,
    ).toBe('Drink');
    const { input, drinks } = await save();
    expect(input).toMatchObject({ photoId: 'p1' });
    expect(input.items.map((i) => i.name)).toEqual(['Buckwheat']);
    expect(drinks).toEqual([
      {
        ml: 250,
        photo: expect.objectContaining({
          name: 'Latte',
          kcal: 120,
          countsWater: true,
        }),
      },
    ]);
  });

  it('the chip makes a drink food and back', async () => {
    const save = await open(true);
    fireEvent.click(
      screen.getByRole('button', { name: 'Drink. Save as food' }),
    );
    const chip = screen.getByRole('button', { name: 'Food. Save as a drink' });
    expect(chip.textContent).toBe('Food');
    fireEvent.click(chip);
    fireEvent.click(
      screen.getByRole('button', { name: 'Drink. Save as food' }),
    );
    const { input, drinks } = await save();
    expect(input.items.map((i) => i.name)).toEqual(['Buckwheat', 'Latte']);
    expect(drinks).toEqual([]);
  });

  it('drinks only, the food deleted here: the photo is passed on for the drinks (OCT-1516)', async () => {
    const save = await open(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Buckwheat' }));
    const { input, drinks } = await save();
    expect(input.items).toEqual([]);
    expect(input).toMatchObject({ photoId: 'p1' });
    expect(drinks).toHaveLength(1);
  });

  it('module off: no chip, everything is the meal as before', async () => {
    const save = await open(false);
    expect(screen.queryByRole('button', { name: /Save as/ })).toBeNull();
    const { input, drinks } = await save();
    expect(input.items.map((i) => i.name)).toEqual(['Buckwheat', 'Latte']);
    expect(drinks).toEqual([]);
  });

  describe('«Save to my drinks» (OCT-660)', () => {
    const drink = async (input: DrinkInput) => ({
      ...input,
      id: 9,
      photoId: input.photoId ?? null,
      defaultMl: input.defaultMl ?? null,
      deleted: false,
    });
    let own = vi.fn(drink);
    const photos = () =>
      vi.fn(async (path: string, init?: RequestInit) =>
        path === '/api/photos'
          ? Response.json({ photoId: 'd1' }, { status: 201 })
          : path.startsWith('/api/photos/')
            ? new Response(new Blob(['jpeg']))
            : Response.json(
                (
                  JSON.parse(String(init?.body)) as PreviousDishesInput
                ).dishes.map(() => null),
              ),
      );
    const sheet = () => within(screen.getByRole('dialog'));
    beforeEach(() => {
      own = vi.fn(drink);
    });

    it('saves the drink with its own copy of the shot; the entry goes as custom:<id>, the food keeps the photo', async () => {
      const fetch = photos();
      vi.stubGlobal('fetch', fetch);
      const save = await open(true, [buckwheat, latte], own);
      const button = screen.getByRole('button', {
        name: 'Save to my drinks: Latte',
      });
      // WCAG 2.5.3: the name starts with the whole visible text, then the drink.
      expect(button.textContent).toBe(en.water.save_drink);
      expect(button.getAttribute('aria-label')).toMatch(
        new RegExp(`^${en.water.save_drink}.*Latte`),
      );
      fireEvent.click(button);
      expect(sheet().getByText('To my drinks')).toBeTruthy();
      expect(sheet().getByText('The shot from the review screen')).toBeTruthy();
      expect(
        sheet().getByText(/Worked out from the recognised drink: 120/),
      ).toBeTruthy();
      expect(
        (sheet().getByRole('textbox', { name: 'Calories' }) as HTMLInputElement)
          .value,
      ).toBe('48');
      await act(async () =>
        fireEvent.click(sheet().getByRole('button', { name: 'Save' })),
      );
      expect(fetch).toHaveBeenCalledWith('/api/photos/p1?size=preview');
      expect(own).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Latte',
          photoId: 'd1',
          defaultMl: 250,
          kcal: 48,
          proteinG: 2.4,
        }),
      );
      expect(await screen.findByText('In my drinks')).toBeTruthy();
      // The button is gone: the focus is on its row, not on <body>.
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'Edit Latte',
      );
      // Saved once: no second button to make a duplicate.
      expect(screen.queryByRole('button', { name: /to my drinks/ })).toBeNull();
      const { input, drinks } = await save();
      // ADR-0008: the meal keeps the review photo, the drink has its own d1.
      expect(input).toMatchObject({ photoId: 'p1' });
      expect(input.items.map((i) => i.name)).toEqual(['Buckwheat']);
      expect(drinks).toEqual([
        {
          ml: 250,
          drinkKey: 'custom:9',
          snapshot: expect.objectContaining({ name: 'Latte', kcal: 120 }),
        },
      ]);
    });

    it('E-2: no amount recognised — per 100 ml waits for the typed amount', async () => {
      vi.stubGlobal('fetch', photos());
      await open(true, [{ ...latte, grams: 0 }], own);
      fireEvent.click(
        screen.getByRole('button', { name: 'Save to my drinks: Latte' }),
      );
      expect(sheet().getByText(/We couldn’t read the amount/)).toBeTruthy();
      const kcal = sheet().getByRole('textbox', {
        name: 'Calories',
      }) as HTMLInputElement;
      expect(kcal.disabled).toBe(true);
      const amount = sheet().getByRole('textbox', { name: 'Default amount' });
      await act(async () =>
        fireEvent.click(sheet().getByRole('button', { name: 'Save' })),
      );
      expect(own).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(amount);
      fireEvent.change(amount, { target: { value: '200' } });
      expect(kcal.disabled).toBe(false);
      expect(kcal.value).toBe('60');
      await act(async () =>
        fireEvent.click(sheet().getByRole('button', { name: 'Save' })),
      );
      expect(own).toHaveBeenCalledWith(
        expect.objectContaining({ defaultMl: 200, kcal: 60 }),
      );
    });

    it('3e offline: the button stays, the sheet explains and Save is off', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await open(true, [buckwheat, latte], own);
      fireEvent.click(
        screen.getByRole('button', { name: 'Save to my drinks: Latte' }),
      );
      expect(sheet().getByText(/Without a connection/)).toBeTruthy();
      expect(
        (sheet().getByRole('button', { name: 'Save' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      vi.restoreAllMocks();
    });

    describe('the link to an own drink (ADR-0062 §3a)', () => {
      const { dishes, questions } = QUESTION_CASES.own;
      const openOwn = (
        props?: Partial<Parameters<typeof MealEditScreen>[0]>,
        water = true,
      ) => {
        vi.stubGlobal('fetch', photos());
        return open(water, dishes, own, {
          questions,
          ownDrinks: [MAGIC],
          recognition: 'ready',
          ...props,
        });
      };
      const pick = (name: RegExp) =>
        fireEvent.click(screen.getByRole('radio', { name }));
      const label = () => !!screen.queryByText('In my drinks');
      const button = () =>
        !!screen.queryByRole('button', { name: /^Save to my drinks/ });
      const rename = (from: string, to: string) => {
        fireEvent.click(screen.getByRole('button', { name: `Edit ${from}` }));
        fireEvent.change(sheet().getByRole('textbox', { name: 'Name' }), {
          target: { value: to },
        });
        fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
      };

      it('its option: custom:<id> with the numbers on the screen, its picture and water flag', async () => {
        const save = await openOwn();
        expect([label(), button()]).toEqual([false, true]);
        pick(/^Magic coffee/);
        expect([label(), button()]).toEqual([true, false]);
        const { input, drinks } = await save();
        expect(input.items).toEqual([]);
        expect(drinks).toEqual([
          {
            ml: 160,
            drinkKey: 'custom:9',
            snapshot: {
              name: 'Magic coffee',
              illustration: 'drinks',
              kcal: 90,
              proteinG: 5,
              fatG: 5,
              carbsG: 7,
              countsWater: false,
            },
          },
        ]);
      });

      it.each([
        ['no answer', () => {}],
        [
          'back to the guess',
          () => {
            pick(/^Magic coffee/);
            pick(/^Cappuccino/);
          },
        ],
      ])('%s: the entry from the photo, no link', async (_, act) => {
        const save = await openOwn();
        act();
        expect([label(), button()]).toEqual([false, true]);
        const { drinks } = await save();
        expect(drinks).toEqual([
          {
            ml: 220,
            photo: expect.objectContaining({ name: 'Cappuccino', kcal: 110 }),
          },
        ]);
      });

      it('«Undo» brings the row back with its link', async () => {
        const save = await openOwn();
        pick(/^Magic coffee/);
        pick(/^Latte/);
        expect(label()).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        expect(label()).toBe(true);
        expect((await save()).drinks).toEqual([
          expect.objectContaining({ ml: 160, drinkKey: 'custom:9' }),
        ]);
      });

      it('another volume keeps the link and recounts the numbers', async () => {
        const save = await openOwn();
        pick(/^Magic coffee/);
        fireEvent.change(
          screen.getByRole('textbox', { name: 'Volume of Magic coffee' }),
          { target: { value: '320' } },
        );
        expect(label()).toBe(true);
        expect((await save()).drinks).toEqual([
          expect.objectContaining({
            ml: 320,
            drinkKey: 'custom:9',
            snapshot: expect.objectContaining({ kcal: 180, carbsG: 14 }),
          }),
        ]);
      });

      it('another name drops the link', async () => {
        const save = await openOwn();
        pick(/^Magic coffee/);
        rename('Magic coffee', 'Mocha');
        expect([label(), button()]).toEqual([false, true]);
        expect((await save()).drinks).toEqual([
          { ml: 160, photo: expect.objectContaining({ name: 'Mocha' }) },
        ]);
      });

      it('the name alone says «In my drinks», the entry stays from the photo', async () => {
        const save = await openOwn({
          ownDrinks: [{ ...MAGIC, name: 'cappuccino' }],
        });
        expect([label(), button()]).toEqual([true, false]);
        expect((await save()).drinks).toEqual([
          { ml: 220, photo: expect.objectContaining({ name: 'Cappuccino' }) },
        ]);
      });

      it('saved on this screen, then another option: the option is logged, not the saved drink', async () => {
        const save = await openOwn();
        fireEvent.click(
          screen.getByRole('button', { name: 'Save to my drinks: Cappuccino' }),
        );
        await act(async () =>
          fireEvent.click(sheet().getByRole('button', { name: 'Save' })),
        );
        expect([label(), button()]).toEqual([true, false]);
        pick(/^Latte/);
        expect([label(), button()]).toEqual([false, true]);
        expect((await save()).drinks).toEqual([
          {
            ml: 220,
            photo: expect.objectContaining({ name: 'Latte', kcal: 130 }),
          },
        ]);
      });

      it('deleted meanwhile: the button is back, the entry keeps the link and the numbers', async () => {
        const save = await openOwn({ ownDrinks: [] });
        pick(/^Magic coffee/);
        expect([label(), button()]).toEqual([false, true]);
        expect((await save()).drinks).toEqual([
          expect.objectContaining({
            ml: 160,
            drinkKey: 'custom:9',
            snapshot: expect.objectContaining({ kcal: 90, countsWater: true }),
          }),
        ]);
      });

      const volume = (name: string) =>
        screen.getByRole<HTMLInputElement>('textbox', {
          name: `Volume of ${name}`,
        });

      it('the note shows the volume to be logged; the hand’s one stays with any option (OCT-1454)', async () => {
        const save = await openOwn();
        const spoken = () =>
          within(screen.getByRole('radiogroup', { name: /What is it/ }))
            .getAllByRole('radio')
            .map((r) => r.getAttribute('aria-label') ?? r.textContent);
        expect(spoken()).toEqual([
          'Magic coffee, my drink, 160\u00a0ml',
          'Cappuccino, AI guess',
          'Latte',
        ]);
        expect(screen.getByText('My drink · 160 ml')).toBeTruthy();
        fireEvent.change(volume('Cappuccino'), { target: { value: '160' } });
        pick(/^Magic coffee/);
        expect(screen.getByText(/\+10.*· my drink/)).toBeTruthy();
        pick(/^Cappuccino/);
        expect(volume('Cappuccino').value).toBe('160');
        fireEvent.change(volume('Cappuccino'), { target: { value: '200' } });
        expect(spoken()[0]).toBe('Magic coffee, my drink, 200\u00a0ml');
        pick(/^Latte/);
        const { drinks } = await save();
        expect(drinks).toEqual([
          {
            ml: 200,
            photo: expect.objectContaining({ name: 'Latte', kcal: 118.2 }),
          },
        ]);
      });

      it('a volume from the «Dish» sheet is by hand too', async () => {
        await openOwn();
        fireEvent.click(
          screen.getByRole('button', { name: 'Edit Cappuccino' }),
        );
        fireEvent.change(sheet().getByRole('textbox', { name: /Volume/ }), {
          target: { value: '160' },
        });
        fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
        pick(/^Magic coffee/);
        pick(/^Cappuccino/);
        expect(volume('Cappuccino').value).toBe('160');
      });

      it('fl oz: the note and the field in ounces, kcal by ml', async () => {
        const save = await openOwn({ units: 'us' });
        expect(screen.getByText('My drink · 5.4 fl oz')).toBeTruthy();
        pick(/^Magic coffee/);
        expect(volume('Magic coffee').value).toBe('5.4');
        expect((await save()).drinks).toEqual([
          expect.objectContaining({
            ml: 160,
            snapshot: expect.objectContaining({ kcal: 90 }),
          }),
        ]);
      });

      it('the app’s question: no «Not sure», no «Other…», «from the photo» for the guess', async () => {
        const { iced } = QUESTION_CASES;
        await openOwn({
          dishes: iced.dishes,
          questions: iced.questions,
          ownDrinks: [ICED],
        });
        const group = () =>
          within(
            screen.getByRole('radiogroup', { name: 'Is this your drink?' }),
          );
        const names = () =>
          group()
            .getAllByRole('radio')
            .map((r) => r.getAttribute('aria-label'));
        expect(names()).toEqual([
          'Iced Americano, my drink, 250\u00a0ml',
          'Iced Americano, from the photo, 300\u00a0ml',
        ]);
        expect(group().queryByRole('button')).toBeNull();
        fireEvent.change(volume('Iced Americano'), {
          target: { value: '200' },
        });
        expect(names()).toEqual([
          'Iced Americano, my drink, 200\u00a0ml',
          'Iced Americano, from the photo',
        ]);
        pick(/my drink/);
        expect(volume('Iced Americano').value).toBe('200');
      });

      it('«it’s a magic»: the own drink with its link; «Undo» goes back to the field', async () => {
        const save = await openOwn();
        const asked = vi.mocked(globalThis.fetch);
        asked.mockImplementation(async (url) =>
          url === '/api/ai/refine'
            ? Response.json({
                dishes: [
                  {
                    ...dishes[0],
                    name: 'Magic coffee',
                    ref: 'd1',
                    named: true,
                  },
                ],
                questions: [],
                left: 5,
              })
            : Response.json([null]),
        );
        const send = async () => {
          fireEvent.change(
            screen.getByRole('textbox', { name: /What should I fix/ }),
            { target: { value: 'it’s a magic' } },
          );
          await act(async () =>
            fireEvent.click(screen.getByRole('button', { name: 'Refine' })),
          );
          await screen.findByText(/−20.*· my drink/);
        };
        await send();
        expect(volume('Magic coffee').value).toBe('160');
        expect(screen.getByText('was Cappuccino, 220 ml')).toBeTruthy();
        expect(
          screen.queryByRole('radiogroup', { name: /What is it/ }),
        ).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        expect(volume('Cappuccino').value).toBe('220');
        expect(label()).toBe(false);
        expect(document.activeElement?.className).toContain('refine__input');
        await send();
        expect((await save()).drinks).toEqual([
          expect.objectContaining({ ml: 160, drinkKey: 'custom:9' }),
        ]);
      });

      it('water off: into the meal with the same numbers, no link', async () => {
        const save = await openOwn({}, false);
        pick(/^Magic coffee/);
        const { input, drinks } = await save();
        expect(drinks).toEqual([]);
        expect(input.items).toEqual([
          expect.objectContaining({
            name: 'Magic coffee',
            grams: 160,
            kcal: 90,
          }),
        ]);
        expect(input.items[0]).not.toHaveProperty('drinkId');
      });
    });

    it('water off: no button', async () => {
      await open(false, [buckwheat, latte], own);
      expect(screen.queryByRole('button', { name: /to my drinks/ })).toBeNull();
    });
  });
});

describe('MealEditScreen: the food database in manual entry (OCT-601)', () => {
  it('«Manually» → a database food → «Add» → «Save»: four taps, a food dish with its foodId', async () => {
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[]}
            manual="user"
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            history={async () => []}
            foods={async () => ({
              foods: [
                {
                  id: 'usda:1',
                  name: 'Buckwheat, boiled',
                  kcal100: 110,
                  protein100: 4,
                  fat100: 1,
                  carbs100: 21,
                  per: 'g',
                  portions: [],
                  last: 150,
                },
              ],
              more: false,
            })}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'buckw' },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat, boiled/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(onSave.mock.calls[0]![0].items).toEqual([
      expect.objectContaining({
        name: 'Buckwheat, boiled',
        grams: 150,
        kcal: 165,
        source: 'food',
        foodId: 'usda:1',
      }),
    ]);
  });
});

describe('MealEditScreen: «Cooked at home» in manual entry (OCT-634)', () => {
  async function open(
    history: HistoryDish[] = [],
    microsEnabled = false,
    over: Partial<ComponentProps<typeof MealEditScreen>> = {},
  ) {
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[]}
            manual="user"
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            history={async () => history}
            foods={async () => ({ foods: [], more: false })}
            recipes={[PILAF]}
            ready={[{ dish: PILAF_READY, leftG: 2100 }]}
            onSaveReady={async () => {}}
            microsEnabled={microsEnabled}
            {...over}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    const save = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await act(async () => {});
      return onSave.mock.calls[0]![0].items;
    };
    return { save };
  }

  it('the group comes first and follows the typed name; a serving keeps the link', async () => {
    const { save } = await open();
    const group = screen.getByText('Cooked at home');
    const earlier = screen.queryByText('Earlier');
    if (earlier)
      expect(
        group.compareDocumentPosition(earlier) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'zzz' },
    });
    expect(screen.queryByText('Cooked at home')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'PILAF' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /^Homemade pilaf, .* left, / }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    const [item] = await save();
    expect(item).toMatchObject({ name: 'Homemade pilaf', readyDishId: 7 });
  });

  describe('OCT-1495: micros of a serving, as from the recipe card', () => {
    const micros = { fiberG: 2.4, ironMg: 1.2, known: { ironMg: 0.8 } };
    const per100 = { ...PILAF_READY.per100, micros };
    const add = async (
      over: Partial<ComponentProps<typeof MealEditScreen>>,
    ) => {
      const { save } = await open([], true, over);
      fireEvent.click(screen.getByRole('button', { name: /^Homemade pilaf/ }));
      const sheet = within(
        screen.getByRole('dialog', { name: 'Homemade pilaf' }),
      );
      // Not the default 350 g; leftovers are always in grams.
      const inGrams = sheet.queryByRole('radio', { name: 'Grams' });
      if (inGrams) fireEvent.click(inGrams);
      fireEvent.change(sheet.getByRole('textbox'), {
        target: { value: '200' },
      });
      fireEvent.click(sheet.getByRole('button', { name: 'Add' }));
      const [item] = await save();
      return item as DishItemInput;
    };
    const at200 = {
      fiberG: expect.closeTo(4.8),
      ironMg: expect.closeTo(2.4),
      known: { ironMg: 0.8 },
    };

    it('a recipe', async () => {
      const recipe = { ...PILAF, per100 };
      const item = await add({ recipes: [recipe], ready: [] });
      expect(item).toMatchObject({ source: 'recipe', grams: 200 });
      expect(item.micros).toEqual(at200);
      expect(item.micros).toEqual(recipePortion(recipe, 200).micros);
    });

    it('a dish cooked at home', async () => {
      const item = await add({
        recipes: [],
        ready: [{ dish: { ...PILAF_READY, per100 }, leftG: 2100 }],
      });
      expect(item).toMatchObject({ readyDishId: 7, grams: 200 });
      expect(item.micros).toEqual(at200);
    });

    it('a recipe without them', async () => {
      const item = await add({ ready: [] });
      expect(item.grams).toBe(200);
      expect(item).not.toHaveProperty('micros');
    });
  });

  it('offers the dishes of the chosen fridge only, with whose it is (AC-C.3)', async () => {
    await open([], false, {
      ready: [
        { dish: PILAF_READY, leftG: 2100 },
        {
          dish: { ...PILAF_READY, id: 8, name: 'Borscht' },
          leftG: 500,
          person: 1,
          whose: 'Anna',
          shared: true,
        },
      ],
      fridge: 1,
    });
    expect(screen.getByText(/^Cooked at home\s·\sAnna$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Borscht, / })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Homemade pilaf, / })).toBe(
      null,
    );
  });

  it('OCT-854: the untouched prefilled fiber keeps the exact value from «Earlier»', async () => {
    const { save } = await open(
      [
        {
          name: 'Lentil soup',
          grams: 300,
          kcal: 240,
          proteinG: 15,
          fatG: 6,
          carbsG: 30,
          micros: { fiberG: 5 },
          eatenAt: '2026-11-14T12:00:00.000Z',
        } as HistoryDish,
      ],
      true,
    );
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'lentil' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Lentil soup/ }));
    // 5 g in 300 g shows as 1.7 per 100 g; 1.7 × 3 would be 5.1.
    expect((screen.getByLabelText(/^Fiber/) as HTMLInputElement).value).toBe(
      '1.7',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const [item] = await save();
    expect(item).toMatchObject({ micros: { fiberG: expect.closeTo(5) } });
  });

  it('OCT-1270: «Earlier» repeats a photo dish with its ingredients', async () => {
    const micros = {
      ironMg: 2,
      photo: { items: [{ name: 'Lentils', grams: 90, known: true }] },
    };
    const { save } = await open(
      [
        {
          name: 'Lentil soup',
          grams: 300,
          kcal: 240,
          proteinG: 15,
          fatG: 6,
          carbsG: 30,
          micros,
          eatenAt: '2026-11-14T12:00:00.000Z',
        } as HistoryDish,
      ],
      true,
    );
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'lentil' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Lentil soup/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const [item] = await save();
    expect(item).toMatchObject({
      micros: {
        ironMg: expect.closeTo(2),
        photo: {
          items: [{ name: 'Lentils', grams: expect.closeTo(90), known: true }],
        },
      },
    });
  });

  it('«Earlier» repeats a dish without the cooked link (AC-12)', async () => {
    const { save } = await open([
      {
        name: 'Homemade pilaf',
        grams: 350,
        kcal: 581,
        proteinG: 24.5,
        fatG: 24.5,
        carbsG: 70,
        eatenAt: '2026-11-14T12:00:00.000Z',
        readyDishId: 7,
      } as HistoryDish,
    ]);
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'pilaf' },
    });
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Homemade pilaf.*same as last time/,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const [item] = await save();
    expect(item).toMatchObject({ name: 'Homemade pilaf', grams: 350 });
    expect(item).not.toHaveProperty('readyDishId');
  });
});

describe('MealEditScreen: «Find in database» in the dish sheet (OCT-604)', () => {
  const oatmeal: RecognizedDish = {
    name: 'Oatmeal',
    grams: 200,
    kcal: 350,
    proteinG: 12,
    fatG: 13,
    carbsG: 48,
    confidence: 0.6,
  };
  const foods = vi.fn(async () => ({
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
        micros100: { fiberG: 2.7 },
        last: null,
      },
    ],
    more: false,
  }));
  async function setup(
    extra: Partial<ComponentProps<typeof MealEditScreen>> = {},
  ) {
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[oatmeal]}
            photoId="p1"
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            history={async () => []}
            foods={foods}
            recipes={[PILAF]}
            {...extra}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    const save = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await act(async () => {});
      return onSave.mock.calls[0]![0].items;
    };
    return { save };
  }
  const open = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name: `Edit ${name}` }));
  const sheet = () => screen.getByRole('dialog');
  const find = () =>
    fireEvent.click(
      within(sheet()).getByRole('button', { name: 'Find in database' }),
    );
  const done = () =>
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
  const pickBuckwheat = async () => {
    open('Oatmeal');
    find();
    expect(
      screen.getByRole('dialog', { name: 'Replace the dish' }),
    ).toBeTruthy();
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
      'Oatmeal',
    );
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'buckw' },
    });
    // Calories for the dish's weight, not per 100 g (OCT-587 4.2).
    const row = await screen.findByRole('button', {
      name: /Buckwheat, boiled/,
    });
    expect(row.textContent).toContain('220\u00a0kcal');
    expect(row.textContent).toContain('for 200');
    fireEvent.click(row);
  };

  it('an AI dish of 200 g → «Buckwheat, boiled»: 200 g with its kcal, a food dish', async () => {
    const { save } = await setup();
    await pickBuckwheat();
    expect(screen.getByRole('dialog', { name: 'Dish' })).toBeTruthy();
    // OCT-642: «350» struck through; a screen reader hears «was 350, now 220», no arrow.
    const status = within(sheet()).getByRole('status');
    expect(status.querySelector('del')?.textContent).toBe('350');
    const heard = status.cloneNode(true) as HTMLElement;
    heard.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    expect(heard.textContent).toContain(
      'Replaced from the database: was 350, now 220\u00a0kcal',
    );
    expect(heard.textContent).not.toContain('→');
    done();
    const [item] = await save();
    expect(item).toEqual({
      name: 'Buckwheat, boiled',
      grams: 200,
      kcal: 220,
      proteinG: 8,
      fatG: 2,
      carbsG: 42,
      micros: { fiberG: 5.4 },
      source: 'food',
      foodId: 'usda:1',
    });
  });

  it('«Undo» before «Done» drops the replacement in the sheet', async () => {
    const { save } = await setup();
    await pickBuckwheat();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    expect(
      (
        within(sheet()).getByRole('textbox', {
          name: 'Name',
        }) as HTMLInputElement
      ).value,
    ).toBe('Oatmeal');
    done();
    const [item] = await save();
    expect(item).toMatchObject({ name: 'Oatmeal', kcal: 350, source: 'ai' });
  });

  it('OCT-1423: a part of a dish stays in it, replaced and undone', async () => {
    const partOf = { id: 'a', name: 'Breakfast bowl' };
    const whole = [oatmeal, { ...oatmeal, name: 'Egg' }];
    const { save } = await setup({
      dishes: whole.map((d) => ({ ...d, partOf })),
    });
    const parts = () => document.querySelectorAll('.dish-group__parts > li');
    fireEvent.click(screen.getByRole('button', { name: /^Breakfast bowl/ }));
    await pickBuckwheat();
    done();
    expect(parts()).toHaveLength(2);
    open('Buckwheat, boiled');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    expect(parts()).toHaveLength(2);
    expect(await save()).toMatchObject([
      { name: 'Oatmeal', partOf },
      { name: 'Egg', partOf },
    ]);
  });

  it('«Undo» after «Done» puts back the name, values and source; «before» is not sent', async () => {
    const { save } = await setup();
    await pickBuckwheat();
    done();
    open('Buckwheat, boiled');
    // A food dish: no second «Find in database», only «Undo».
    expect(
      within(sheet()).queryByRole('button', { name: 'Find in database' }),
    ).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const [item] = await save();
    expect(item).toEqual({
      name: 'Oatmeal',
      grams: 200,
      kcal: 350,
      proteinG: 12,
      fatG: 13,
      carbsG: 48,
      source: 'ai',
      confidence: 0.6,
      aiGrams: 200,
    });
  });

  it('OCT-819: micros in the sheet follow «Find in database» and «Undo»; module off — no block', async () => {
    const { save } = await setup({
      dishes: [{ ...oatmeal, fiberG: 3 }],
      microsEnabled: true,
    });
    open('Oatmeal');
    // An AI dish: fiber is an estimate, no micronutrients.
    expect(
      within(sheet()).getByText('How it was counted: recognized from photo'),
    ).toBeTruthy();
    expect(
      within(sheet()).getByText(/^There’s no estimate from the photo/),
    ).toBeTruthy();
    expect(within(sheet()).getByText('about 3 g')).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await pickBuckwheat();
    expect(
      within(sheet()).getByRole('heading', {
        name: /^Fiber and micronutrients for 200/,
      }).textContent,
    ).toBe('Fiber and micronutrients for 200\u00a0g');
    expect(
      within(sheet()).getByText('How it was counted: food database (USDA)'),
    ).toBeTruthy();
    expect(within(sheet()).getByText(/^5\.4/).textContent).toBe('5.4\u00a0g');
    expect(within(sheet()).getAllByText('no data')).toHaveLength(7);
    done();
    open('Buckwheat, boiled');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    const [item] = await save();
    expect(item).toMatchObject({ micros: { fiberG: 3 } });
  });

  it('OCT-1268: a plain food’s estimate — «Find in database» replaces it, «Undo» brings it back', async () => {
    const micros = { fiberG: 3, sodiumMg: 12.4, photo: {} };
    const { save } = await setup({
      dishes: [{ ...oatmeal, micros }],
      microsEnabled: true,
    });
    open('Oatmeal');
    const estimate = () =>
      within(sheet()).queryByText(
        /^How it was counted: estimated from the photo/,
      );
    expect(estimate()).toBeTruthy();
    expect(within(sheet()).getByText('added salt not included')).toBeTruthy();
    expect(within(sheet()).getByText('at least 12 mg')).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await pickBuckwheat();
    expect(estimate()).toBeNull();
    expect(within(sheet()).queryByText(/[≈≥]/)).toBeNull();
    done();
    open('Buckwheat, boiled');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    const [item] = await save();
    expect(item).toMatchObject({ source: 'ai', micros });
  });

  it('OCT-1270: a composite dish’s ingredients follow the weight, go with «Find in database», come back with «Undo»', async () => {
    const micros = {
      fiberG: 3,
      ironMg: 2,
      known: { ironMg: 0.8 },
      photo: {
        items: [
          { name: 'Stock', grams: 50, known: false },
          { name: 'Oats', grams: 150, known: true },
        ],
      },
    };
    const { save } = await setup({
      dishes: [{ ...oatmeal, micros }],
      microsEnabled: true,
    });
    const rows = () => {
      const from = within(sheet()).queryByText('Counted from ingredients');
      return from
        ? within(from.parentElement!)
            .getAllByRole('listitem')
            .map((li) => li.textContent)
        : null;
    };
    const full = ['Oats150\u00a0g', 'Stock50\u00a0g\u00a0· not counted'];
    open('Oatmeal');
    expect(rows()).toEqual(full);
    const weight = within(sheet()).getByRole('textbox', { name: /^Weight/ });
    fireEvent.change(weight, { target: { value: '' } });
    expect(rows()).toEqual(full);
    fireEvent.change(weight, { target: { value: '100' } });
    expect(rows()).toEqual([
      'Oats75\u00a0g',
      'Stock25\u00a0g\u00a0· not counted',
    ]);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await pickBuckwheat();
    expect(rows()).toBeNull();
    done();
    open('Buckwheat, boiled');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Undo' }));
    const [item] = await save();
    expect(item).toMatchObject({ source: 'ai', micros });
  });

  it('OCT-819: module off — no micros block in the dish sheet', async () => {
    await setup({ dishes: [{ ...oatmeal, fiberG: 3 }] });
    open('Oatmeal');
    expect(within(sheet()).queryByText('Fiber')).toBeNull();
    expect(within(sheet()).queryByText(/How it was counted/)).toBeNull();
  });

  it('OCT-854: a dish from «Earlier» brings its micros, scaled to the weight', async () => {
    const { save } = await setup({
      history: async () => [
        {
          name: 'Lentil soup',
          grams: 300,
          kcal: 240,
          proteinG: 15,
          fatG: 6,
          carbsG: 30,
          micros: { fiberG: 6 },
          eatenAt: '2026-11-14T12:00:00.000Z',
        } as HistoryDish,
      ],
    });
    open('Oatmeal');
    find();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'lentil' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Lentil soup/ }));
    done();
    const [item] = await save();
    expect(item).toMatchObject({
      name: 'Lentil soup',
      grams: 200,
      kcal: 160,
      micros: { fiberG: 4 },
    });
  });

  it('a recipe from «Earlier» makes a recipe dish with its recipeId', async () => {
    const { save } = await setup();
    open('Oatmeal');
    find();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'pilaf' },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /Homemade pilaf/ }),
    );
    done();
    const [item] = await save();
    expect(item).toMatchObject({
      name: 'Homemade pilaf',
      grams: 200,
      source: 'recipe',
      recipeId: PILAF.id,
    });
  });
});

describe('an AI package without a product (ADR-0050 §2–§3)', () => {
  const cutlets: Recognized = {
    name: 'Cutlets',
    grams: 480,
    kcal: 960,
    proteinG: 72,
    fatG: 48,
    carbsG: 24,
    confidence: 0.8,
    packG: 480,
    pieces: 3,
  };
  const value = () =>
    screen
      .getByRole('dialog')
      .querySelector('.amount__value')!
      .textContent!.replace(/\s/g, ' ');

  it('counts the dish in packages and pieces, saves only grams', async () => {
    const fetch = historyApi();
    vi.stubGlobal('fetch', fetch);
    const { onSave, save } = await setup(undefined, [buckwheat, cutlets]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Cutlets' }));
    const sheet = screen.getByRole('dialog');
    expect(
      within(sheet)
        .getByRole('radio', { name: 'Package' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    within(sheet).getByRole('radio', { name: 'Pieces' });
    fireEvent.click(within(sheet).getByRole('button', { name: '½' }));
    expect(value()).toBe('½pack · 240 g');
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Pieces' }));
    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Less by 1 piece' }),
    );
    expect(value()).toBe('1of 3 · 160 g');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await act(async () => {});
    const row = screen
      .getByRole('button', { name: 'Edit Cutlets' })
      .closest('.dish-row')!;
    expect(row.textContent).toContain('320');
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const item = onSave.mock.calls[0]![0].items.find(
      (i) => i.name === 'Cutlets',
    )!;
    expect(item).toMatchObject({ grams: 160, kcal: 320 });
    expect(item).not.toHaveProperty('pack');
    expect(fetch.mock.calls.every(([p]) => !p.includes('product'))).toBe(true);
  });

  it('a dish without a package weight stays in grams', async () => {
    await setup(undefined, [
      buckwheat,
      { ...cutlets, packG: undefined, pieces: undefined },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Cutlets' }));
    expect(
      within(screen.getByRole('dialog')).queryByRole('radio', {
        name: 'Package',
      }),
    ).toBeNull();
  });
});

describe('MealEditScreen: «From the package» (OCT-1104)', () => {
  it('typed offline by hand, the filled key replaces the value and goes in label', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onSave = vi.fn(async (input: MealInput) => void input);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <MealEditScreen
            dishes={[
              {
                ...buckwheat,
                source: 'barcode',
                barcode: '4607012345678',
                micros: { fiberG: 3, vitCMg: 1 },
              },
            ]}
            units="metric"
            onSave={onSave}
            onClose={() => {}}
            now={() => new Date(2026, 10, 15, 13, 24)}
            microsEnabled
          />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Buckwheat' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Add from the package',
      }),
    );
    const form = screen.getByRole('dialog', { name: 'Vitamins and minerals' });
    fireEvent.change(
      within(form).getByRole('textbox', { name: /^Vitamin C/ }),
      {
        target: { value: '20' },
      },
    );
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved and remembered for this barcode');
    const dish = screen.getByRole('dialog', { name: 'Dish' });
    expect(within(dish).getByText('from the label')).toBeTruthy();
    fireEvent.click(within(dish).getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(onSave.mock.calls[0]![0].items[0]).toHaveProperty('micros', {
      fiberG: 3,
      vitCMg: 30,
      label: ['vitCMg'],
    });
    vi.restoreAllMocks();
  });
});
