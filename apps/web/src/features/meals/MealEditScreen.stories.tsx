import { useEffect, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Meal } from '@oct/shared';
import { expect, fireEvent, fn, screen, waitFor, within } from 'storybook/test';
import {
  brokenNumbers,
  brokenWords,
  cutValues,
  largerText,
  largestText,
  pastBox,
  pastWindow,
  wideTexts,
} from '../../../.storybook/largeText';
import { Router, useLocation } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { LeaveGuard } from '../../app/LeaveGuard';
import { ToastProvider } from '../../ui/Toast/Toast';
import { MealEditScreen } from './MealEditScreen';
import { MEAL_EDIT_PATH } from './RecognitionScreen';
import {
  BOWL_MEAL,
  BOWL_MEAL_RU,
  CAMPUR_MEAL,
  CAMPUR_MEAL_RU,
  LONG_MEAL,
  LONG_NAME,
  LONG_WHOLE_MEAL,
  LONG_WORD,
  lastWhole,
} from './parts.fixtures';
import { CHEESECAKE, ICED, MAGIC, QUESTION_CASES } from './questions.fixtures';
import {
  LONG_AUTHOR,
  OTHER_PILAF,
  PILAF,
  READY_LEFT,
} from '../kitchen/fixtures';
import { ideaRows } from '../ideas/draft';
import { IDEAS } from '../ideas/fixtures';

type Props = ComponentProps<typeof MealEditScreen>;

const LONG_DRINK = 'Ristretto with oat milk and maple syrups';
const GUESS_80 =
  'Iced double cappuccino with oat milk, vanilla syrup, cinnamon and whipped cream!';

/** Close navigates like the app, so the leave guard asks (4.7); `leave` opens it, `deleteAll` shows 4.6. */
function Screen({
  leave,
  deleteAll,
  ...props
}: Props & { leave?: boolean; deleteAll?: boolean }) {
  const [, navigate] = useLocation();
  const close = () => {
    props.onClose();
    navigate('/');
  };
  useEffect(() => {
    if (deleteAll)
      document
        .querySelectorAll<HTMLButtonElement>('.dish-row__delete')
        .forEach((b) => b.click());
    if (!leave) return;
    if (!props.meal) return navigate('/');
    // A saved meal asks only after an edit (6.8): pick another meal type, leave once it is marked.
    document.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1]?.click();
    const timer = setTimeout(() => navigate('/'));
    return () => clearTimeout(timer);
  }, [leave, deleteAll, navigate, props.meal]);
  return <MealEditScreen {...props} onClose={close} />;
}

const dishes = [
  {
    name: 'Buckwheat',
    grams: 150,
    kcal: 165,
    proteinG: 6,
    fatG: 1.5,
    carbsG: 33,
    confidence: 0.97,
  },
  {
    name: 'Chicken cutlet',
    grams: 120,
    kcal: 260,
    proteinG: 22,
    fatG: 16,
    carbsG: 8,
    confidence: 0.6,
  },
  {
    name: 'Tomato salad',
    grams: 90,
    kcal: 70,
    proteinG: 1,
    fatG: 6,
    carbsG: 4,
    confidence: 0.3,
  },
];

const meta = {
  title: 'Meals/MealEditScreen',
  component: MealEditScreen,
  parameters: { layout: 'fullscreen' },
  decorators: (Story) => (
    <Router hook={memoryLocation({ path: MEAL_EDIT_PATH }).hook}>
      <ToastProvider>
        <LeaveGuard>
          <Story />
        </LeaveGuard>
      </ToastProvider>
    </Router>
  ),
  render: (args, { parameters }) => (
    <Screen
      {...args}
      leave={parameters.leave as boolean}
      deleteAll={parameters.deleteAll as boolean}
    />
  ),
  args: {
    dishes,
    units: 'metric',
    onSave: fn(async () => {}),
    onClose: fn(),
    now: () => new Date(2026, 10, 15, 13, 24),
  },
} satisfies Meta<typeof MealEditScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const offline = () => {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => false,
  });
  return () => {
    delete (navigator as { onLine?: boolean }).onLine;
  };
};
const failing = { onSave: fn(() => Promise.reject(new Error('quota'))) };

export const Recognized: Story = {};
export const RecognizedDark: Story = { globals: dark };

/** OCT-705 1.1–1.2: «May contain» under the marked dishes, one disclaimer above the list. */
const mayContain = {
  dishes: dishes.map((d, i) =>
    i === 0
      ? { ...d, mayContain: { items: ['dairy'], allergy: false } }
      : i === 1
        ? { ...d, mayContain: { items: ['eggs', 'gluten'], allergy: true } }
        : d,
  ),
};
export const MayContain: Story = { args: mayContain };
export const MayContainDark: Story = { args: mayContain, globals: dark };
export const MayContainRussian: Story = {
  args: mayContain,
  globals: { locale: 'ru' },
};
export const MayContainDesktopDark: Story = {
  args: mayContain,
  globals: { viewport: { value: 'desktop' }, ...dark },
};

const drink = { unit: 'ml' as const, confidence: 0.8, drink: true };
/** Two photo drinks, each with «Save to my drinks» named after it for screen readers (OCT-687). */
const saveDrinks: Story = {
  args: {
    dishes: [
      dishes[0]!,
      {
        ...drink,
        name: 'Latte',
        grams: 250,
        kcal: 120,
        proteinG: 6,
        fatG: 5,
        carbsG: 10,
      },
      {
        ...drink,
        name: 'Orange juice',
        grams: 200,
        kcal: 90,
        proteinG: 1,
        fatG: 0,
        carbsG: 21,
      },
    ],
    waterEnabled: true,
    onSaveDrink: fn(),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findAllByRole('button', { name: /Latte/ });
    await c.findAllByRole('button', { name: /Orange juice/ });
  },
};
export const SaveDrinks: Story = saveDrinks;
export const SaveDrinksDark: Story = { ...saveDrinks, globals: dark };

/**
 * OCT-1453: «In my drinks» takes the place of the button, two lines on a narrow phone with large
 * text included: the options under it stay where they are.
 */
const ownDrink: Story = {
  args: {
    ...QUESTION_CASES.own,
    waterEnabled: true,
    recognition: 'ready',
    onSaveDrink: fn(),
    ownDrinks: [MAGIC],
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const [own, , other] = await c.findAllByRole('radio', {
      name: /Magic|Cappuccino|Latte|Ristretto/,
    });
    const height = () =>
      canvasElement.querySelector('.save-drink')!.getBoundingClientRect()
        .height;
    const button = height();
    await fireEvent.click(own!);
    await waitFor(() =>
      expect(canvasElement.querySelector('.save-drink--done')).toBeTruthy(),
    );
    await expect(height()).toBeCloseTo(button, 0);
    await fireEvent.click(other!);
    await waitFor(() =>
      expect(canvasElement.querySelector('.save-drink--done')).toBeNull(),
    );
    await fireEvent.click(own!);
    await waitFor(() =>
      expect(canvasElement.querySelector('.save-drink--done')).toBeTruthy(),
    );
    await expect(pastWindow(canvasElement, '.save-drink, .dish-row')).toEqual(
      [],
    );
  },
};
const small = { viewport: { value: 'phone320' } };
export const OwnDrink: Story = ownDrink;
export const OwnDrinkDark: Story = { ...ownDrink, globals: dark };
/** A 40-character name and huge numbers. */
const ownLong: Story = {
  ...ownDrink,
  args: {
    ...ownDrink.args,
    questions: QUESTION_CASES.own.questions.map((q) => ({
      ...q,
      options: q.options.map((o, i) =>
        i
          ? o
          : {
              ...o,
              label: LONG_DRINK,
              name: LONG_DRINK,
              grams: 5000,
              kcal: 12000,
            },
      ),
    })),
    ownDrinks: [{ ...MAGIC, name: LONG_DRINK }],
  },
  decorators: [largerText],
};
export const OwnDrinkLongLargeText: Story = { ...ownLong, globals: small };
export const OwnDrinkLongLargeTextRussianDark: Story = {
  ...ownLong,
  globals: { ...small, ...dark, locale: 'ru' },
};

/**
 * OCT-1454: what each option logs, before a tap; «Is this your drink?» comes from the app. Nothing
 * is cut or runs past the window on the narrowest phone.
 */
const notes = (args: Story['args'], volume?: string): Story => ({
  args: {
    waterEnabled: true,
    recognition: 'ready',
    onSaveDrink: fn(),
    ownDrinks: [MAGIC, ICED],
    ...args,
  },
  globals: small,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('.ai-question')).toBeTruthy(),
    );
    if (volume)
      await fireEvent.change(
        (await c.findAllByRole('textbox', { name: /^(Volume of|Объём)/ }))[0]!,
        { target: { value: volume } },
      );
    await expect(pastBox(canvasElement, '.ai-question__chip')).toEqual([]);
    await expect(
      pastWindow(canvasElement, '.ai-question__chip, .dish-row'),
    ).toEqual([]);
    await expect(cutValues(canvasElement, '.stepper__input')).toEqual([]);
  },
});
const { own: ownCase, iced } = QUESTION_CASES;
const ruDark = (story: Story): Story => ({
  ...story,
  globals: { ...small, ...dark, locale: 'ru' },
});
/** The model's question and the app's one on the same photo. */
export const DrinkQuestions: Story = notes({
  dishes: [...ownCase.dishes, ...iced.dishes],
  questions: [
    ...ownCase.questions,
    ...iced.questions.map((q) => ({ ...q, dish: 1 })),
  ],
});
export const DrinkQuestionsRussianDark: Story = ruDark(DrinkQuestions);
/**
 * OCT-1566: own, another person's and cooked dishes of one name; the cooked one tapped — the switch
 * and whose fridge it is.
 */
const sharedOptions = (
  name: string,
  who: string,
  whole = false,
  tap = true,
): Story => {
  const { shared } = QUESTION_CASES;
  const base = notes({
    ...(whole
      ? {
          ...CAMPUR_MEAL,
          questions: [],
          wholeQuestions: CAMPUR_MEAL.wholeQuestions.map((q) => ({
            ...q,
            guess: 0,
            options: [
              { label: 'Nasi campur', name: 'Nasi campur' },
              ...shared.questions[0]!.options.slice(0, 3),
            ],
          })),
        }
      : shared),
    recipes: [{ ...PILAF, name }],
    otherRecipes: [{ ...OTHER_PILAF, name, author: who }],
    ready: [
      {
        ...READY_LEFT[1]!,
        dish: { ...READY_LEFT[1]!.dish, id: 7, recipeId: 99, name },
        person: 1,
        whose: who,
        shared: true,
      },
    ],
  });
  return {
    ...base,
    play: async (context) => {
      await base.play!(context);
      if (!tap) return;
      const { canvasElement } = context;
      await fireEvent.click(
        canvasElement
          .querySelector('.ai-question .lucide-cooking-pot')!
          .closest('button')!,
      );
      await waitFor(() =>
        expect(canvasElement.querySelector('.ready-switch')).toBeTruthy(),
      );
      await expect(pastWindow(canvasElement, '.meal-edit *')).toEqual([]);
    },
  };
};
export const SharedOptions: Story = sharedOptions(
  'Homemade pilaf',
  'Anna',
  false,
  false,
);
export const SharedOptionsRussianDark: Story = ruDark(SharedOptions);
export const SharedOptionsTaken: Story = sharedOptions(
  'Homemade pilaf',
  'Anna',
);
export const SharedOptionsTakenRussianDark: Story = ruDark(SharedOptionsTaken);
export const SharedOptionsWholeDish: Story = sharedOptions(
  'Homemade pilaf',
  'Anna',
  true,
  false,
);
export const SharedOptionsWholeDishRussianDark: Story = ruDark(
  SharedOptionsWholeDish,
);
/** Names of 80 letters, then one word of 40; a long person's name. */
export const SharedOptionsLongNames: Story = {
  ...sharedOptions(GUESS_80, LONG_AUTHOR),
  decorators: [largerText],
};
export const SharedOptionsLongNamesRussianDark: Story = ruDark(
  SharedOptionsLongNames,
);
export const SharedOptionsLongWord: Story = {
  ...sharedOptions('Donaudampfschifffahrtselektrizitaetenhau', LONG_AUTHOR),
  decorators: [largestText],
};
export const SharedOptionsLongWordRussianDark: Story = ruDark(
  SharedOptionsLongWord,
);
/** The volume is the user's: the note of the own drink shows it, «From the photo» has none. */
export const DrinkVolumeByHand: Story = notes(iced, '200');
export const DrinkVolumeByHandRussianDark: Story = ruDark(DrinkVolumeByHand);
export const DrinkFluidOunces: Story = {
  ...notes({ ...iced, units: 'us' }),
  decorators: [largestText],
};
export const DrinkFluidOuncesRussianDark: Story = ruDark(DrinkFluidOunces);
/** An own name of 40 characters, spaced and as one word, beside a guess of 80; the largest numbers. */
const longCase = (name: string) => ({
  dishes: ownCase.dishes.map((d) => ({ ...d, name: GUESS_80, grams: 5000 })),
  questions: ownCase.questions.map((q) => ({
    ...q,
    options: q.options.map((o, i) =>
      i === 0
        ? { ...o, name, grams: 9999, kcal: 12000 }
        : i === q.guess
          ? { ...o, name: GUESS_80, label: GUESS_80.slice(0, 25), grams: 5000 }
          : o,
    ),
  })),
  ownDrinks: [{ ...MAGIC, name }],
});
export const DrinkLongNames: Story = {
  ...notes(longCase(LONG_DRINK)),
  decorators: [largerText],
};
export const DrinkLongNamesRussianDark: Story = ruDark(DrinkLongNames);
export const DrinkLongWord: Story = {
  ...notes(longCase('Donaudampfschifffahrtselektrizitaetenhau')),
  decorators: [largestText],
};
export const DrinkLongWordRussianDark: Story = ruDark(DrinkLongWord);
/** Both the old name and the old volume are struck through, whole. */
const answeredLong = notes(longCase(LONG_DRINK));
export const DrinkAnsweredLong: Story = {
  ...answeredLong,
  play: async (context) => {
    await answeredLong.play!(context);
    const { canvasElement } = context;
    await fireEvent.click(
      canvasElement.querySelector('.ai-question [role="radio"]')!,
    );
    const was = await waitFor(() => {
      const el = canvasElement.querySelector('.dish-row__was');
      expect(el).toBeTruthy();
      return el!;
    });
    await expect(was.scrollHeight).toBeLessThanOrEqual(was.clientHeight + 1);
    await expect(
      pastWindow(canvasElement, '.dish-row__was, .refine *'),
    ).toEqual([]);
  },
};
export const DrinkAnsweredLongRussianDark: Story = ruDark(DrinkAnsweredLong);

/**
 * OCT-313 §2: a package found by barcode, an own product and a label beside the AI's dish —
 * source badges, the package caption and «we'll remember».
 */
const packages = {
  dishes: [
    {
      name: 'Greek yogurt 2%',
      grams: 140,
      kcal: 92.4,
      proteinG: 11.2,
      fatG: 2.8,
      carbsG: 5.6,
      source: 'barcode' as const,
      barcode: '4607012345677',
      from: 'off' as const,
    },
    {
      name: 'Home kefir',
      grams: 200,
      kcal: 80,
      proteinG: 6,
      fatG: 2,
      carbsG: 8,
      source: 'barcode' as const,
      barcode: '96385074',
      from: 'mine' as const,
    },
    {
      name: 'Granola bar',
      grams: 40,
      kcal: 180,
      proteinG: 3,
      fatG: 7,
      carbsG: 26,
      source: 'label' as const,
      barcode: '4006381333931',
    },
    dishes[0]!,
  ],
};
export const Packages: Story = { args: packages };
export const PackagesDark: Story = { args: packages, globals: dark };

/** OCT-313 2.4, 2.5: a package without kcal (label hint) while the Open Food Facts lookup is off. */
const packageHints = {
  dishes: [
    {
      name: 'Granola bar',
      grams: 40,
      kcal: 180,
      proteinG: 3,
      fatG: 7,
      carbsG: 26,
      confidence: 0.6,
      source: 'ai' as const,
      barcode: '4006381333931',
      check: true as const,
    },
    dishes[0]!,
  ],
  codes: [
    {
      code: '96385074',
      result: { product: null, from: null, off: 'disabled' as const },
    },
  ],
  offSuggest: true,
  onOffHint: fn(async () => []),
};
export const PackageHints: Story = { args: packageHints };
export const PackageHintsDark: Story = { args: packageHints, globals: dark };

// Only the body scrolls; the footer stays at the bottom edge with nothing below it (OCT-239).
const longList = { dishes: [...dishes, ...dishes, ...dishes] };
export const LongList: Story = { args: longList };
export const LongListDark: Story = { args: longList, globals: dark };
/** 4.10 */
export const Ounces: Story = { args: { units: 'us' } };
export const OuncesDark: Story = { args: { units: 'us' }, globals: dark };
/** OCT-783 K: «Log» on a meal idea — its ingredients as dishes, a notice above the total. */
const ideaDraft = {
  dishes: [],
  draft: ideaRows(IDEAS[0]!),
  idea: IDEAS[0]!.name,
};
export const IdeaDraft: Story = { args: ideaDraft };
export const IdeaDraftDark: Story = { args: ideaDraft, globals: dark };
export const IdeaDraftRussian: Story = {
  args: ideaDraft,
  globals: { locale: 'ru' },
};
export const IdeaDraftDesktop: Story = {
  args: ideaDraft,
  globals: { ...desktop, ...dark },
};
/** Manual entry without the sheet: «No dishes yet», the photo slot, Save disabled. */
export const NoDishes: Story = { args: { dishes: [] } };
export const NoDishesDark: Story = { args: { dishes: [] }, globals: dark };
/** AC-5.5: «Manually» on Today opens the screen with the sheet. */
const manual = { dishes: [], manual: 'user' } satisfies Partial<Props>;
export const Manual: Story = { args: manual };
export const ManualDark: Story = { args: manual, globals: dark };
/** A server test photo, served by Storybook's staticDirs as /api/photos/<id>. */
const photoId = 'salad.jpg';
/** 5.3: AI not set up; the banner shows above the header, the sheet is open. */
const notConfigured = {
  dishes: [],
  manual: 'not_configured',
  photoId,
} satisfies Partial<Props>;
export const NotConfigured: Story = { args: notConfigured };
export const NotConfiguredDark: Story = { args: notConfigured, globals: dark };
const noVision = {
  dishes: [],
  manual: 'no_vision',
  photoId,
} satisfies Partial<Props>;
export const NoVision: Story = { args: noVision };
export const NoVisionDark: Story = { args: noVision, globals: dark };
/** After 3.2–3.4 «Enter manually». */
const aiDown = {
  dishes: [],
  manual: 'ai_down',
  photoId,
} satisfies Partial<Props>;
export const AiDown: Story = { args: aiDown };
export const AiDownDark: Story = { args: aiDown, globals: dark };
/** Offline without a consent to the provider: «No connection» (OCT-541). */
const offlineManual = {
  dishes: [],
  manual: 'offline',
  photoId,
} satisfies Partial<Props>;
export const Offline: Story = { args: offlineManual };
export const OfflineDark: Story = { args: offlineManual, globals: dark };
/** 4.8: press Save to see the error banner and «Try again». */
export const SaveFails: Story = { args: failing };
export const SaveFailsDark: Story = { args: failing, globals: dark };
/** 4.6: every dish deleted, «Undo» toast for the last one, Save disabled. */
export const AllDeleted: Story = { parameters: { deleteAll: true } };
export const AllDeletedDark: Story = {
  parameters: { deleteAll: true },
  globals: dark,
};
/** 4.7: Close, Esc or «Back»; asks even without edits, focus on Stay. */
export const LeaveDialog: Story = { parameters: { leave: true } };
export const LeaveDialogDark: Story = {
  parameters: { leave: true },
  globals: dark,
};
/** §5: a trash button next to the pencil, no swipe. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** OCT-19 3.2: 00:35, «Yesterday | Today» under the meal type, a snack by default. */
const lateSnack = { now: () => new Date(2026, 10, 15, 0, 35) };
export const LateSnack: Story = { args: lateSnack };
export const LateSnackDark: Story = { args: lateSnack, globals: dark };
/** AC-2.11, AC-2.12: «Add an entry for this day», lunch at 13:00, the time field. */
const pastDay = { date: '2026-11-10' };
export const PastDay: Story = { args: pastDay };
export const PastDayDark: Story = { args: pastDay, globals: dark };
/** 4.3: a similar dish from the history under the cutlet; «Same as last time» shows the toast. */
const lastTime: Story = {
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = async (input, init) =>
      String(input) === '/api/dishes/previous'
        ? Response.json([
            null,
            {
              mealId: 1,
              eatenAt: '2026-11-12T12:30:00.000Z',
              grams: 150,
              kcal: 320,
              proteinG: 27,
              fatG: 20,
              carbsG: 10,
              illustration: 'meat',
            },
            null,
          ])
        : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
};
export const LastTime: Story = lastTime;
export const LastTimeDark: Story = { ...lastTime, globals: dark };

/** OCT-19 §3.1: a saved meal — «Dinner, Nov 12», «Date and time», «Delete entry» under Save. */
const savedMeal: Meal = {
  id: 1,
  clientId: 'saved',
  eatenAt: new Date(2026, 10, 12, 19, 55).toISOString(),
  tzOffsetMin: -new Date(2026, 10, 12, 19, 55).getTimezoneOffset(),
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: dishes.slice(0, 2).map((d) => ({
    ...d,
    unit: 'g',
    source: 'ai',
    aiProvider: null,
    aiModel: null,
    recipeId: null,
    barcode: null,
    illustration: 'grains',
    illustrationManual: false,
  })),
  kcal: 425,
  proteinG: 28,
  fatG: 17.5,
  carbsG: 41,
};
const existing = {
  meal: savedMeal,
  dishes: [],
  onPatch: fn(async () => {}),
  onSplit: fn(async () => undefined),
  onDelete: fn(),
  onRecipe: fn(),
  onCopy: fn(),
} satisfies Partial<Props>;
export const Existing: Story = { args: existing };
/** AC-2.13: «Logged by assistant» under the time; an 80-character name and a 40-character word at 320 px. */
const byAssistant = {
  ...existing,
  meal: {
    ...savedMeal,
    byAssistant: true,
    items: savedMeal.items.map((d, i) =>
      i === 0
        ? {
            ...d,
            name: 'Buckwheat with mushrooms, caramelised onion, sour cream and a little fresh dill.',
          }
        : i === 1
          ? { ...d, name: 'Chickenbreastgrilledwithlemonandthymeoil' }
          : d,
    ),
  },
} satisfies Partial<Props>;
export const ByAssistant: Story = {
  args: byAssistant,
  globals: { viewport: { value: 'phone320' } },
};
export const ByAssistantDark: Story = {
  args: byAssistant,
  globals: { viewport: { value: 'phone320' }, ...dark },
};
/** OCT-629 3.5: a serving from cooked — the «from cooked» badge and what is left under it. */
const fromCooked = {
  ...existing,
  meal: {
    ...savedMeal,
    mealType: 'lunch',
    items: [
      {
        ...savedMeal.items[0]!,
        name: 'Homemade pilaf',
        grams: 350,
        kcal: 581,
        proteinG: 24.5,
        fatG: 24.5,
        carbsG: 70,
        source: 'recipe',
        recipeId: PILAF.id,
        readyDishId: 7,
        illustration: 'grains',
      },
    ],
    kcal: 581,
    proteinG: 24.5,
    fatG: 24.5,
    carbsG: 70,
  },
  recipes: [PILAF],
  ready: READY_LEFT,
} satisfies Partial<Props>;
export const FromCooked: Story = { args: fromCooked };
export const FromCookedDark: Story = { args: fromCooked, globals: dark };
export const FromCookedRussian: Story = {
  args: fromCooked,
  globals: { locale: 'ru' },
};
export const FromCookedRussianDark: Story = {
  args: fromCooked,
  globals: { locale: 'ru', ...dark },
};
/** OCT-1565: switched off, a part given away; 320 px with a name of 80 letters and a word of 40. */
const fromCookedLong = {
  ...fromCooked,
  meal: {
    ...fromCooked.meal,
    // After the pilaf was cooked, or there is nothing to switch on.
    localDate: '2026-11-15',
    items: [
      {
        ...fromCooked.meal.items[0]!,
        name: 'Chicken pilaf with barberries, chickpeas, sweet carrots and whole garlic, homema',
        givenG: 175,
      },
      {
        ...fromCooked.meal.items[0]!,
        name: 'Featherstonehaughcholmondeleywolfeschleg',
        readyDishId: undefined,
      },
    ],
  },
} satisfies Partial<Props>;
export const FromCookedNarrow: Story = {
  args: fromCookedLong,
  globals: { viewport: { value: 'phone320' } },
};
export const FromCookedNarrowDark: Story = {
  args: fromCookedLong,
  globals: { viewport: { value: 'phone320' }, ...dark },
};
/** OCT-1568: the recipe is not visible — the switch stays, and off keeps the same numbers. */
export const FromCookedNoRecipe: Story = {
  args: { ...fromCooked, recipes: [] },
};
/** OCT-160 3.6: «⋯» of a saved meal → «Save as recipe». */
const existingMenu: Story = {
  args: existing,
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /Meal actions|Действия с приёмом пищи/,
      }),
    );
  },
};
export const ExistingMenu: Story = existingMenu;
export const ExistingMenuDark: Story = { ...existingMenu, globals: dark };
export const ExistingMenuDesktop: Story = {
  ...existingMenu,
  globals: { viewport: { value: 'desktop' } },
};
export const ExistingMenuDesktopDark: Story = {
  ...existingMenu,
  globals: { ...dark, viewport: { value: 'desktop' } },
};
export const ExistingDark: Story = { args: existing, globals: dark };
export const ExistingDesktop: Story = {
  args: existing,
  globals: { viewport: { value: 'desktop' } },
};
export const ExistingDesktopDark: Story = {
  args: existing,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** OCT-196: the photo did not load (offline, retention): a placeholder, not a broken image. */
const brokenPhoto = {
  ...existing,
  meal: { ...savedMeal, photo: { id: 'missing.jpg', full: false } },
} satisfies Partial<Props>;
export const BrokenPhoto: Story = { args: brokenPhoto };
export const BrokenPhotoDesktop: Story = {
  args: brokenPhoto,
  globals: { viewport: { value: 'desktop' } },
};
/** OCT-206: the server refused the entry (a date in the future): fix and save again, or delete. */
const refused = {
  ...existing,
  refused: 'validation_failed',
} satisfies Partial<Props>;
export const Refused: Story = { args: refused };
export const RefusedDark: Story = { args: refused, globals: dark };
/** OCT-206: the server refused the photo taken offline; saving again drops it. */
const refusedPhoto = {
  ...existing,
  refused: 'photo_invalid',
} satisfies Partial<Props>;
export const RefusedPhoto: Story = { args: refusedPhoto };
export const RefusedPhotoDark: Story = { args: refusedPhoto, globals: dark };
/** E-2.3: every dish deleted, «Delete entry» replaces Save. */
export const ExistingAllDeleted: Story = {
  args: existing,
  parameters: { deleteAll: true },
};
export const ExistingAllDeletedDark: Story = {
  args: existing,
  parameters: { deleteAll: true },
  globals: dark,
};
/** 6.8: after an edit, «Save changes?»; without one, leaving asks nothing. */
export const ExistingLeave: Story = {
  args: existing,
  parameters: { leave: true },
};
export const ExistingLeaveDark: Story = {
  args: existing,
  parameters: { leave: true },
  globals: dark,
};

/** OCT-62 (5.6): entered by hand while AI was down, AI is back — «AI is back» on top. */
const recalcOffer = {
  ...existing,
  meal: {
    ...savedMeal,
    photo: { id: 'p1', full: true },
    recalcOffer: true,
    items: savedMeal.items.map((i) => ({ ...i, source: 'manual' as const })),
  },
  onRecalc: fn(),
  onDismissRecalc: fn(),
} satisfies Partial<Props>;
export const RecalcBanner: Story = { args: recalcOffer };
export const RecalcBannerDark: Story = { args: recalcOffer, globals: dark };
/** No banner, no «Recognize again»: «Recalculate from photo» under the totals (OCT-62 design). */
const recalcAction = {
  ...recalcOffer,
  meal: { ...recalcOffer.meal, recalcOffer: false },
} satisfies Partial<Props>;
export const RecalcAction: Story = { args: recalcAction };
export const RecalcActionDark: Story = { args: recalcAction, globals: dark };
export const RecalcActionDesktop: Story = {
  args: recalcAction,
  globals: { viewport: { value: 'desktop' } },
};
export const RecalcActionDesktopDark: Story = {
  args: recalcAction,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** OCT-273: «Recognize again» is there, so no «Recalculate from photo» under the totals. */
const recalcHidden = {
  ...recalcAction,
  recognition: 'ready',
} satisfies Partial<Props>;
export const RecalcHiddenByAgain: Story = { args: recalcHidden };
export const RecalcHiddenByAgainDark: Story = {
  args: recalcHidden,
  globals: dark,
};
export const RecalcHiddenByAgainDesktop: Story = {
  args: recalcHidden,
  globals: { viewport: { value: 'desktop' } },
};
export const RecalcHiddenByAgainDesktopDark: Story = {
  args: recalcHidden,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** OCT-234 A.1: AI ready, a photo on the server — the field above Save, «Recognize again» on the estimate line. */
const refineReady = { recognition: 'ready', photoId } satisfies Partial<Props>;
export const Refine: Story = { args: refineReady };
export const RefineDark: Story = { args: refineReady, globals: dark };
export const RefineDesktop: Story = {
  args: refineReady,
  globals: { viewport: { value: 'desktop' } },
};
/** OCT-1474: no room for the list above the field and Save, so they scroll with it (e2e/edit-scroll.spec.ts). */
const lowScreen: Story = {
  args: {
    ...refineReady,
    dishes: [
      { ...dishes[0]!, name: GUESS_80 },
      { ...dishes[1]!, name: LONG_WORD },
      ...longList.dishes.slice(2),
    ],
  },
  globals: small,
  decorators: largestText,
};
export const RefineLargestText: Story = lowScreen;
export const RefineLargestTextDark: Story = {
  ...lowScreen,
  globals: { ...small, ...dark },
};
/** C.1: after «Refine» — marks on the dishes, the kcal shift, «List updated» with «Undo». */
const refineResult: Story = {
  args: refineReady,
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = async (input, init) =>
      String(input) === '/api/ai/refine'
        ? Response.json({
            dishes: [
              { ...dishes[0]!, grams: 200, kcal: 220, ref: 'd1' },
              { ...dishes[1]!, ref: 'd2' },
              {
                name: 'Fried egg',
                grams: 50,
                kcal: 98,
                proteinG: 7,
                fatG: 8,
                carbsG: 0,
                confidence: 0.9,
                ref: null,
              },
            ],
            questions: [],
            left: null,
          })
        : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
  play: async ({ canvas, userEvent }) => {
    // The dictionary loads async: find, not get.
    await userEvent.type(
      await canvas.findByRole('textbox', { name: 'What should I fix?' }),
      'more buckwheat, an egg, no salad',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Refine' }));
  },
};
export const RefineResult: Story = refineResult;
export const RefineResultDark: Story = { ...refineResult, globals: dark };
/** ADR-0020 §6: the refine limit is used up — the buttons wait, the list can still be edited by hand. */
const refineLimit: Story = {
  args: refineReady,
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = async (input, init) =>
      String(input) === '/api/ai/refine'
        ? Response.json(
            { error: { code: 'refine_limit_reached' } },
            { status: 429 },
          )
        : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      await canvas.findByRole('textbox', { name: 'What should I fix?' }),
      'more buckwheat',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Refine' }));
  },
};
export const RefineLimit: Story = refineLimit;
export const RefineLimitDark: Story = { ...refineLimit, globals: dark };
/** D.2: the model reads no photos — no «Recognize again», «Refine» goes as text. */
const refineNoVision = {
  recognition: 'no_vision',
  photoId,
} satisfies Partial<Props>;
export const RefineNoVision: Story = { args: refineNoVision };
export const RefineNoVisionDark: Story = {
  args: refineNoVision,
  globals: dark,
};
/** D.11: a manual entry without a photo — «What did you eat or what should I fix?». */
const refineText = {
  recognition: 'ready',
  dishes: [],
} satisfies Partial<Props>;
export const RefineText: Story = { args: refineText };
export const RefineTextDark: Story = { args: refineText, globals: dark };
/** D.10: a saved meal whose photo is gone — text only, the reason under the field. */
const refineGone = {
  ...brokenPhoto,
  recognition: 'ready',
} satisfies Partial<Props>;
export const RefinePhotoGone: Story = { args: refineGone };
export const RefinePhotoGoneDark: Story = { args: refineGone, globals: dark };
/** OCT-457: a narrow window keeps the phone layout; Save and Delete entry keep their gap. */
const narrow = { viewport: { value: 'narrow' } };
export const RefinePhotoGoneNarrow: Story = {
  args: refineGone,
  globals: narrow,
};
export const RefinePhotoGoneNarrowDark: Story = {
  args: refineGone,
  globals: { ...narrow, ...dark },
};

/** OCT-1578: «Done» while there is nothing to save; an edit brings Save in its place, at the same height. */
const main = (root: HTMLElement) =>
  root.querySelector<HTMLButtonElement>('.meal-edit__actions > .button')!;
const loaded = (root: HTMLElement) =>
  waitFor(() => expect(main(root)?.textContent).toMatch(/^(Done|Готово)$/));
const editType = (root: HTMLElement) =>
  fireEvent.click(within(root).getByRole('radio', { name: /^(Lunch|Обед)$/ }));
const edited: Story = {
  args: { ...byAssistant, recognition: 'ready' },
  play: async ({ canvasElement: root }) => {
    await loaded(root);
    const footer = root.querySelector('.meal-edit__footer')!;
    const check = () => expect(pastWindow(root, '.meal-edit *')).toEqual([]);
    const height = footer.getBoundingClientRect().height;
    await check();
    editType(root);
    await waitFor(() =>
      expect(main(root).textContent).toMatch(/^(Save|Сохранить)$/),
    );
    await expect(footer.getBoundingClientRect().height).toBe(height);
    await check();
  },
};
export const ExistingEdited: Story = { ...edited, globals: small };
export const ExistingEditedRussianDark: Story = {
  ...edited,
  globals: { ...small, ...dark, locale: 'ru' },
};
export const ExistingEditedDesktop: Story = { ...edited, globals: desktop };
export const ExistingEditedLargeText: Story = {
  ...edited,
  globals: small,
  decorators: largestText,
};
export const ExistingEditedLargeTextRussian: Story = {
  ...edited,
  globals: { ...small, locale: 'ru' },
  decorators: largestText,
};
/** OCT-1578: closing a saved meal with text typed in Refine and not sent. */
const unsentText: Story = {
  args: { ...byAssistant, recognition: 'ready' },
  play: async ({ canvasElement: root }) => {
    await loaded(root);
    fireEvent.change(root.querySelector('.refine__input')!, {
      target: { value: `${GUESS_80} ${LONG_WORD}` },
    });
    fireEvent.click(
      within(root).getAllByRole('button', { name: /^(Close|Закрыть)$/ })[0]!,
    );
    const dialog = await screen.findByRole('alertdialog');
    await expect(wideTexts(dialog, '*')).toEqual([]);
    await expect(pastWindow(dialog, '*')).toEqual([]);
  },
};
export const ExistingUnsentText: Story = { ...unsentText, globals: small };
export const ExistingUnsentTextRussianDark: Story = {
  ...unsentText,
  globals: { ...small, ...dark, locale: 'ru' },
};
export const ExistingUnsentTextDesktop: Story = {
  ...unsentText,
  globals: desktop,
};
export const ExistingUnsentTextLargeText: Story = {
  ...unsentText,
  globals: { ...small, locale: 'ru' },
  decorators: largestText,
};
const unsentOffline: Story = { ...unsentText, beforeEach: offline };
export const ExistingUnsentTextOffline: Story = {
  ...unsentOffline,
  globals: small,
};
export const ExistingUnsentTextOfflineRussianDark: Story = {
  ...unsentOffline,
  globals: { ...small, ...dark, locale: 'ru' },
};
/** The refine limit is used up: the reason is the limit. */
const unsentLimit: Story = {
  ...unsentText,
  beforeEach: refineLimit.beforeEach,
  play: async (context) => {
    await loaded(context.canvasElement);
    await refineLimit.play!(context);
    await context.canvas.findByText(/^(Refinement limit|Лимит уточнений)/);
    await unsentText.play!(context);
  },
};
export const ExistingUnsentTextLimit: Story = { ...unsentLimit };
export const ExistingUnsentTextLimitDark: Story = {
  ...unsentLimit,
  globals: dark,
};
/** With an edit too: the usual «Save changes?», and that the text goes either way. */
const editedUnsent: Story = {
  ...unsentText,
  play: async (context) => {
    await loaded(context.canvasElement);
    editType(context.canvasElement);
    fireEvent.change(context.canvasElement.querySelector('.refine__input')!, {
      target: { value: 'there is an egg' },
    });
    fireEvent.click(
      within(context.canvasElement).getAllByRole('button', {
        name: /^(Close|Закрыть)$/,
      })[0]!,
    );
    await expect((await screen.findByRole('alertdialog')).textContent).toMatch(
      /either way|в любом случае/,
    );
  },
};
export const ExistingEditedUnsentText: Story = {
  ...editedUnsent,
  globals: small,
};
export const ExistingEditedUnsentTextRussianDark: Story = {
  ...editedUnsent,
  globals: { ...small, ...dark, locale: 'ru' },
};

/** OCT-234 H.1: the AI's question under its dish, the guess checked, the count on the estimate line. */
const questions = {
  ...refineReady,
  ...QUESTION_CASES.k1,
} satisfies Partial<Props>;
export const Questions: Story = { args: questions };
export const QuestionsDark: Story = { args: questions, globals: dark };
/** H.2: a tap on «Yogurt» — recounted at once, «Answer applied» with «Undo». */
const answered: Story = {
  args: questions,
  play: async ({ canvas, userEvent }) =>
    userEvent.click(await canvas.findByRole('radio', { name: 'Yogurt' })),
};
export const QuestionAnswered: Story = answered;
export const QuestionAnsweredDark: Story = { ...answered, globals: dark };
/** H.8: K4 and K5 offline — the options work, «Other…» says it needs a connection. */
const offlineQuestions: Story = {
  args: { ...refineReady, ...QUESTION_CASES.k4k5 },
  beforeEach: offline,
};
export const QuestionsOffline: Story = offlineQuestions;
/** The bar spans the window above the centred one (OCT-980). */
export const OfflineDesktop: Story = {
  ...offlineQuestions,
  globals: desktop,
};
export const QuestionsOfflineDark: Story = {
  ...offlineQuestions,
  globals: dark,
};
/** OCT-283: answered offline — one «Needs a connection» line under the field, the chips stay above the footer. */
const answeredOffline: Story = {
  args: questions,
  beforeEach: offlineQuestions.beforeEach,
  play: answered.play,
};
export const QuestionAnsweredOffline: Story = answeredOffline;
export const QuestionAnsweredOfflineDark: Story = {
  ...answeredOffline,
  globals: dark,
};
export const QuestionAnsweredOfflineRu: Story = {
  ...answeredOffline,
  globals: { locale: 'ru' },
};

/** OCT-352 3.1: «Is it your recipe?» — the user's recipe as a chip with its kcal per 100 g. */
const recipeQuestion = {
  ...refineReady,
  ...QUESTION_CASES.k7,
  recipes: [CHEESECAKE],
} satisfies Partial<Props>;
export const RecipeQuestion: Story = { args: recipeQuestion };
export const RecipeQuestionDark: Story = {
  args: recipeQuestion,
  globals: dark,
};
/** 3.2: «My cheesecake» tapped — a recipe portion, «was 480 kcal», «Answer applied · by recipe». */
const recipeAnswered: Story = {
  args: recipeQuestion,
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      await canvas.findByRole('radio', { name: /My cheesecake/ }),
    ),
};
export const RecipeAnswered: Story = recipeAnswered;
export const RecipeAnsweredDark: Story = { ...recipeAnswered, globals: dark };
/** OCT-1565: the cheesecake was cooked — the portion is taken from it, the switch is under the question. */
const recipeFromCooked: Story = {
  ...recipeAnswered,
  args: {
    ...recipeQuestion,
    ready: [
      {
        ...READY_LEFT[1]!,
        dish: { ...READY_LEFT[1]!.dish, recipeId: CHEESECAKE.id },
      },
    ],
  },
};
export const RecipeFromCooked: Story = recipeFromCooked;
export const RecipeFromCookedDark: Story = {
  ...recipeFromCooked,
  globals: dark,
};
const k7 = QUESTION_CASES.k7;
const [mine, regular] = k7.questions[0]!.options;
export const RecipeAnsweredRu: Story = {
  args: {
    ...recipeQuestion,
    dishes: [{ ...k7.dishes[0]!, name: 'Чизкейк' }],
    questions: [
      {
        ...k7.questions[0]!,
        text: 'Это ваш рецепт?',
        options: [
          {
            ...mine!,
            label: 'Мой чизкейк',
            name: 'Мой чизкейк',
            recipe: 'Мой чизкейк',
          },
          { ...regular!, label: 'Обычный чизкейк', name: 'Чизкейк' },
        ],
      },
    ],
    recipes: [{ ...CHEESECAKE, name: 'Мой чизкейк' }],
  },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(await canvas.findByRole('radio', { name: /Мой чизкейк/ })),
  globals: { locale: 'ru' },
};
export const RecipeAnsweredDesktop: Story = {
  ...recipeAnswered,
  globals: { viewport: { value: 'desktop' } },
};

/** ADR-0039 §5: the server's «How much is edible?» with 5 options, the row's gross → edible line. */
const sapodilla = {
  name: 'Sapodilla',
  grams: 579,
  kcal: 480.6,
  proteinG: 2.5,
  fatG: 6.4,
  carbsG: 115.4,
  confidence: 0.6,
};
const edibleAt = (pct: number) => ({
  grossG: 772,
  pct,
  source: 'ai' as const,
  key: 'sapodilla',
});
const edibleQuestion = {
  ...refineReady,
  dishes: [{ ...sapodilla, edible: edibleAt(75) }],
  questions: [
    {
      dish: 0,
      text: 'About how much is edible?',
      guess: 1,
      options: [90, 75, 50, 25, 10].map((pct) => ({
        label: `${pct}%`,
        name: sapodilla.name,
        grams: (772 * pct) / 100,
        kcal: (772 * pct * 0.83) / 100,
        proteinG: (772 * pct * 0.0044) / 100,
        fatG: (772 * pct * 0.011) / 100,
        carbsG: (772 * pct * 0.2) / 100,
        edible: edibleAt(pct),
      })),
    },
  ],
} satisfies Partial<Props>;
export const EdibleQuestion: Story = { args: edibleQuestion };
export const EdibleQuestionDark: Story = {
  args: edibleQuestion,
  globals: dark,
};
const edibleRu = {
  ...edibleQuestion,
  dishes: [{ ...sapodilla, name: 'Саподилла', edible: edibleAt(75) }],
  questions: [
    {
      ...edibleQuestion.questions[0]!,
      text: 'Сколько примерно съедобно?',
      options: edibleQuestion.questions[0]!.options.map((o) => ({
        ...o,
        name: 'Саподилла',
        label: o.label.replaceAll('%', ' %'),
      })),
    },
  ],
} satisfies Partial<Props>;
export const EdibleQuestionRussian: Story = {
  args: edibleRu,
  globals: { locale: 'ru' },
};
export const EdibleQuestionRussianDark: Story = {
  args: edibleRu,
  globals: { locale: 'ru', ...dark },
};

/** Save with text still in «Refine»: Save turns tonal and asks first (OCT-776). */
const unsentRefine: Story = {
  args: refineReady,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    fireEvent.change(
      await c.findByRole('textbox', { name: 'What should I fix?' }),
      { target: { value: 'there is chicken' } },
    );
    fireEvent.click(c.getByRole('button', { name: 'Save' }));
  },
};
export const UnsentRefine: Story = unsentRefine;
export const UnsentRefineDark: Story = { ...unsentRefine, globals: dark };

/** ADR-0052 §5: recognized by the server's fallback model, or by the server for an own key. */
const byFallback = {
  answeredBy: {
    provider: 'openai',
    model: 'gpt-4o-mini',
    source: 'server_fallback',
  },
} satisfies Partial<Props>;
export const ByFallback: Story = { args: byFallback };
export const ByFallbackDark: Story = { args: byFallback, globals: dark };
export const ByFallbackDesktop: Story = {
  args: byFallback,
  globals: { viewport: { value: 'desktop' } },
};
const byServer = {
  answeredBy: {
    provider: 'google',
    model: 'gemini-2.5-flash',
    source: 'server_for_own',
  },
} satisfies Partial<Props>;
export const ByServerForOwn: Story = { args: byServer };
export const ByServerForOwnDark: Story = { args: byServer, globals: dark };

/** Waits for the dictionary, then nothing on the meal screen runs past the window and no number splits (OCT-1182). */
const fitsLargeText: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(
      canvasElement.querySelector('.meal-edit__unit')?.textContent,
    ).toMatch(/kcal|ккал/),
  );
  await expect(pastWindow(canvasElement, '.meal-edit *')).toEqual([]);
  await expect(
    brokenWords(canvasElement.querySelector('.meal-edit__kcal')!),
  ).toEqual([]);
};
const splitAndRecalc = {
  ...byAssistant,
  meal: { ...byAssistant.meal, photo: { id: 'p1', full: true } },
  onRecalc: fn(),
} satisfies Partial<Props>;
/** «Split» and «Recalculate from photo» share a row on a phone (OCT-1257). */
export const SplitAndRecalc: Story = { args: splitAndRecalc };
export const SplitAndRecalcDark: Story = {
  args: splitAndRecalc,
  globals: dark,
};
export const SplitAndRecalcRussian: Story = {
  args: splitAndRecalc,
  globals: { locale: 'ru' },
};
export const SplitAndRecalcDesktop: Story = {
  args: splitAndRecalc,
  globals: { viewport: { value: 'desktop' } },
};
/** After a part was sent: «Shared» above the dishes (OCT-1262). */
const shared = {
  ...existing,
  meal: { ...savedMeal, split: true },
  sharing: {
    people: [],
    connected: true,
    splits: [
      {
        id: 1,
        mealClientId: savedMeal.clientId,
        toName: 'Sasha',
        dishName: null,
        status: 'pending',
        parts: 2,
        mine: 1,
        expiresAt: new Date(Date.now() + 6.5 * 86_400_000).toISOString(),
        restored: false,
        seen: false,
      },
    ],
    sent: fn(async () => savedMeal),
    create: fn(),
    recall: fn(),
    restore: fn(),
    restoreAll: fn(),
    hide: fn(),
    onPeople: fn(),
  },
} satisfies Partial<Props>;
export const Shared: Story = { args: shared };
export const SharedDark: Story = { args: shared, globals: dark };
export const SharedDesktop: Story = {
  args: shared,
  globals: { viewport: { value: 'desktop' } },
};
/** Eaten whole later: a split entry has no «Same as last time» (OCT-1356). */
export const SharedLastTime: Story = { ...lastTime, args: shared };
export const SharedLastTimeDark: Story = { ...SharedLastTime, globals: dark };
/** An accepted meal says who it came from (OCT-1534 §1). */
const from = {
  ...existing,
  meal: { ...savedMeal, from: { name: 'Anna', personId: 1 } },
} satisfies Partial<Props>;
export const From: Story = { args: from };
export const FromDark: Story = { args: from, globals: dark };
export const FromRussian: Story = { args: from, globals: { locale: 'ru' } };
export const FromDesktop: Story = { args: from, globals: desktop };
export const FromDesktopDark: Story = {
  args: from,
  globals: { ...desktop, ...dark },
};
export const FromNoName: Story = {
  args: {
    ...from,
    meal: { ...savedMeal, from: { name: null, personId: null } },
  },
};
/** Accepted, then split further: who it came from is above «Shared»; both names of 80 characters are whole at 320 px. */
const FROM_80 =
  'Aleksandra Konstantinovna Verkhnepokrovskaya-Zagorodnaya from the third floor, 8';
const TO_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
export const FromShared: Story = {
  args: {
    ...shared,
    meal: { ...shared.meal, from: { name: FROM_80, personId: 1 } },
    sharing: {
      ...shared.sharing,
      splits: [{ ...shared.sharing.splits[0]!, toName: TO_80 }],
    },
  },
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    const sender = await canvas.findByText(FROM_80);
    const receiver = canvas.getByText(TO_80);
    for (const name of [sender, receiver])
      await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    await expect(sender.getBoundingClientRect().bottom).toBeLessThan(
      receiver.getBoundingClientRect().top,
    );
    await expect(pastWindow(canvasElement, '.meal-edit *')).toEqual([]);
  },
};
export const FromSharedDark: Story = {
  ...FromShared,
  globals: { ...FromShared.globals, ...dark },
};
export const FromSharedLargeText: Story = {
  ...FromShared,
  decorators: [largerText],
};
/** An accepted meal: no button under the calories, «Split» is the last row of «⋯» (OCT-1541). */
export const FromMenu: Story = { ...existingMenu, args: from };
export const FromMenuDark: Story = { ...FromMenu, globals: dark };
export const FromMenuRussian: Story = {
  ...FromMenu,
  globals: { locale: 'ru' },
};
export const FromMenuDesktop: Story = { ...FromMenu, globals: desktop };
/** «⋯» is there for «Split» alone, and the sheet opens from it. */
export const FromMenuOnlySplit: Story = {
  args: { ...from, onRecipe: undefined, onCopy: undefined },
  globals: { viewport: { value: 'phone320' } },
  play: async (ctx) => {
    await existingMenu.play!(ctx);
    const row = await ctx.canvas.findByRole('button', {
      name: /^(Split|Разделить)$/,
    });
    await expect(
      row.closest('.sheet__body')!.querySelectorAll('button'),
    ).toHaveLength(1);
    await ctx.userEvent.click(row);
    await expect(
      await ctx.canvas.findByRole('spinbutton', {
        name: /^(Mine|Моих|Мои)/,
      }),
    ).toBeTruthy();
  },
};
/** «Withdraw» asks what stays in the diary. */
export const SharedWithdraw: Story = {
  args: shared,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: /^(Withdraw|Отозвать)/ }),
    );
    await expect(await canvas.findByRole('alertdialog')).toBeTruthy();
  },
};
export const SharedWithdrawRussian: Story = {
  ...SharedWithdraw,
  globals: { locale: 'ru' },
};
/** The summary with a photo, the time, «Recalculate from photo» and long names at 320 px with text at 175 % (OCT-1182). */
export const Summary320LargeText: Story = {
  args: splitAndRecalc,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async (ctx) => {
    await fitsLargeText(ctx);
    await expect(
      brokenWords(ctx.canvasElement.querySelector('.meal-edit__when span')!),
    ).toEqual([]);
  },
};
export const Summary320LargeTextRussian: Story = {
  ...Summary320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** «Recognize again» and «Refine» at 320 px with text at 175 %: the second moves under the first (OCT-1182). */
export const Refine320LargeText: Story = {
  args: refineReady,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async (ctx) => {
    // The buttons show once there is something to send.
    await ctx.userEvent.type(
      await ctx.canvas.findByRole('textbox', {
        name: /What should I fix\?|Что поправить\?/,
      }),
      'more buckwheat',
    );
    await fitsLargeText(ctx);
    await expect(
      ctx.canvasElement.querySelector('.refine__actions'),
    ).not.toBeNull();
  },
};
export const Refine320LargeTextRussian: Story = {
  ...Refine320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1423: the bowl of six parts is one row; total, dish and «Save» fit 390 × 844 without scrolling (AC-B.2). */
const bowl = { ...refineReady, ...BOWL_MEAL };
export const DishWithParts: Story = {
  args: bowl,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /6 parts|6 частей/ });
    const body = canvasElement.querySelector('.meal-edit__body')!;
    await expect(
      canvasElement.querySelectorAll('.dish-group__parts'),
    ).toHaveLength(0);
    // Only at the size the criterion names: the width check opens stories at 320 px.
    if (innerWidth === 390)
      await expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight);
  },
};
export const DishWithPartsDark: Story = { ...DishWithParts, globals: dark };
export const DishWithPartsRussian: Story = {
  ...DishWithParts,
  args: { ...bowl, ...BOWL_MEAL_RU },
  globals: { locale: 'ru' },
};
export const DishWithPartsDesktop: Story = { args: bowl, globals: desktop };

/** «2 questions» opens the dish at the first of them, the focus on its checked option (AC-B.4). */
export const DishWithPartsOpen: Story = {
  args: bowl,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', {
        name: /^(Ещё )?\d+ (more )?(question|вопрос)/,
      }),
    );
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute('aria-checked', 'true'),
    );
    await expect(document.activeElement!.closest('[data-row]')).toBe(
      document.querySelector('.dish-group__parts > li'),
    );
  },
};
export const DishWithPartsOpenDark: Story = {
  ...DishWithPartsOpen,
  globals: dark,
};
export const DishWithPartsOpenRussian: Story = {
  ...DishWithPartsOpen,
  args: { ...bowl, ...BOWL_MEAL_RU },
  globals: { locale: 'ru' },
};
export const DishWithPartsOpenDesktop: Story = {
  ...DishWithPartsOpen,
  globals: desktop,
};

/** Ten parts, a name of 80 characters, a word of 40: nothing sticks out at 320 px. */
const fitsList: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByText(LONG_WORD);
  await expect(pastBox(canvasElement, '.meal-edit__list')).toEqual([]);
};
export const DishWithPartsLong320: Story = {
  ...DishWithPartsOpen,
  args: { ...refineReady, ...LONG_MEAL },
  globals: { viewport: { value: 'phone320' } },
  play: async (ctx) => {
    await DishWithPartsOpen.play!(ctx);
    await fitsList(ctx);
  },
};
export const DishWithPartsLong320Russian: Story = {
  ...DishWithPartsLong320,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const DishWithPartsLong320LargeText: Story = {
  ...DishWithPartsLong320,
  decorators: [largerText],
};

/** The pencil of the open dish: name, weight of the whole, take apart, delete (OCT-1424). */
export const DishWithPartsSheet: Story = {
  args: bowl,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: /6 parts|6 частей/ }),
    );
    await userEvent.click(
      canvasElement.querySelector('.dish-group .dish-row__edit')!,
    );
    await canvas.findByRole('dialog');
  },
};
export const DishWithPartsSheetRussianDark: Story = {
  ...DishWithPartsSheet,
  args: { ...bowl, ...BOWL_MEAL_RU },
  globals: { locale: 'ru', theme: 'dark' },
};
export const DishWithPartsSheetDesktop: Story = {
  ...DishWithPartsSheet,
  globals: desktop,
};

/** Taken apart, with «Undo». */
export const DishWithPartsUngrouped: Story = {
  args: bowl,
  play: async (ctx) => {
    await DishWithPartsSheet.play!(ctx);
    await ctx.userEvent.click(
      ctx.canvas.getByRole('button', {
        name: /^(Split into separate|Разобрать на отдельные)/,
      }),
    );
    // The toast is outside the story's root.
    await screen.findByText(/^(Dish separated|Блюдо разобрано)$/);
    await expect(
      ctx.canvasElement.querySelectorAll('.dish-row__edit'),
    ).toHaveLength(6);
  },
};
export const DishWithPartsUngroupedRussian: Story = {
  ...DishWithPartsUngrouped,
  args: { ...bowl, ...BOWL_MEAL_RU },
  globals: { locale: 'ru' },
};

/** OCT-1427: the busiest dish — its «What is it?», two more questions, «May contain», last time. */
const busy = (
  meal: typeof CAMPUR_MEAL,
  recipe: string,
): Pick<Story, 'args' | 'beforeEach'> => ({
  args: {
    ...refineReady,
    ...meal,
    recipes: [{ ...PILAF, id: 1, name: recipe }],
  },
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = async (input, init) =>
      String(input) === '/api/dishes/previous-whole'
        ? Response.json([lastWhole(meal.dishes, 1.05)])
        : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
});
const LAST = /^(Looks like|Похоже на запись)/;
const wholeShown: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByRole('group', { name: LAST });
  await canvas.findByRole('button', {
    name: /^(2 more questions|Ещё 2 вопроса): /,
  });
  await expect(
    canvasElement.querySelectorAll('.dish-group__parts'),
  ).toHaveLength(0);
  await expect(pastBox(canvasElement, '.meal-edit__list')).toEqual([]);
};
export const DishWhole: Story = {
  ...busy(CAMPUR_MEAL, 'My nasi campur'),
  play: wholeShown,
};
export const DishWholeDark: Story = { ...DishWhole, globals: dark };
export const DishWholeDesktop: Story = { ...DishWhole, globals: desktop };
export const DishWholeRussian: Story = {
  ...busy(CAMPUR_MEAL_RU, 'Мой наси чампур'),
  globals: { locale: 'ru' },
  play: wholeShown,
};
export const DishWholeRussianDark: Story = {
  ...DishWholeRussian,
  globals: { locale: 'ru', ...dark },
};
export const DishWhole320Russian: Story = {
  ...DishWholeRussian,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
/** The recipe took the place of the dish: one row of its weight, «Undo» in the toast. */
export const DishWholeRecipe: Story = {
  ...DishWhole,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('radio', { name: /My nasi campur/ }),
    );
    await screen.findByRole('button', { name: /^(Undo|Вернуть)$/ });
    await expect(canvasElement.querySelector('.dish-group')).toBeNull();
  },
};
/** Names of 80 characters and a word of 40 as options, at 320 px. */
export const DishWholeLong320: Story = {
  ...busy(LONG_WHOLE_MEAL, LONG_NAME),
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('group', { name: LAST });
    await expect(
      canvasElement.querySelectorAll('.ai-question [role="radio"]'),
    ).toHaveLength(3);
    await expect(pastBox(canvasElement, '.meal-edit__list')).toEqual([]);
  },
};
export const DishWholeLong320RussianLargeText: Story = {
  ...DishWholeLong320,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largerText],
};

/** The day and the time in the title are whole at 320 px with any text size (OCT-1551). */
const wholeTitle: Story = {
  globals: small,
  decorators: [largestText],
  play: async ({ canvasElement, globals }) => {
    // Russian loads after the first render.
    await waitFor(() =>
      expect(
        canvasElement.querySelector('.navbar__title')?.textContent,
      ).toMatch(globals.locale === 'ru' ? /[а-я]/i : /[a-z]/i),
    );
    const title = canvasElement.querySelector('.navbar__title')!;
    for (const size of ['100%', '125%', '150%', '200%']) {
      document.documentElement.style.fontSize = size;
      await expect({
        size,
        cut: wideTexts(canvasElement, '.navbar__title'),
        broken: [...brokenWords(title), ...brokenNumbers(title)],
        past: pastWindow(canvasElement, '.navbar, .navbar *'),
      }).toEqual({ size, cut: [], broken: [], past: [] });
    }
  },
};
const smallRu = { ...small, locale: 'ru' };
export const Title320LargestText: Story = wholeTitle;
export const Title320LargestTextRussian: Story = {
  ...wholeTitle,
  globals: smallRu,
};
export const TitlePastDay320LargestText: Story = {
  ...wholeTitle,
  args: pastDay,
};
export const TitlePastDay320LargestTextRussian: Story = {
  ...wholeTitle,
  args: pastDay,
  globals: smallRu,
};
export const TitleExisting320LargestText: Story = {
  ...wholeTitle,
  args: existing,
};
export const TitleExisting320LargestTextRussian: Story = {
  ...wholeTitle,
  args: existing,
  globals: smallRu,
};
