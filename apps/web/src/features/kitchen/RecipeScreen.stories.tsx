import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import {
  brokenWords,
  largerText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { RecipeView } from './RecipeScreen';
import {
  CHEESECAKE,
  checkOf,
  GLUTEN_FREE,
  LONG_OTHERS,
  OTHER_PILAF,
  PILAF,
  PILAF_READY,
  SALAD,
  SHAKE,
} from './fixtures';

import { ApiError } from '../../api/client';
import type { Diet, Recipe } from '@oct/shared';

const meta = {
  title: 'Screens/Kitchen/RecipeScreen',
  component: RecipeView,
  parameters: { layout: 'fullscreen' },
  args: {
    recipe: PILAF,
    today: '2026-11-19',
    online: true,
    lighter: true,
    onDelete: fn(async () => {}),
    onLog: fn(async () => {}),
    onSaveWeight: fn(async () => {}),
    onKeep: fn(async () => PILAF_READY),
    onDiscard: fn(async () => {}),
  },
} satisfies Meta<typeof RecipeView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** Without AI: no «Make it lighter» row or menu item. */
export const NoAi: Story = { args: { lighter: false } };
/** 2.1, 2.2: photo, meta, Serving / 100 g / Whole, ingredients (0 g not counted), steps. */
export const WithServings: Story = {};
export const WithServingsDark: Story = { globals: dark };
export const WithServingsRussian: Story = { globals: { locale: 'ru' } };
/** OCT-629 1.4: «Left ≈ 6 servings» under the title, «Cook» and «Cooked» side by side. */
export const WithLeftovers: Story = {
  args: { ready: [{ dish: PILAF_READY, leftG: 2100 }] },
};
export const WithLeftoversDark: Story = { ...WithLeftovers, globals: dark };
export const WithLeftoversDesktop: Story = {
  ...WithLeftovers,
  globals: desktop,
};
/** 2.2: scrolled past the page title, the navbar shows the recipe name (before scrolling — 2.1, none). */
export const Scrolled: Story = {
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('heading', { level: 2, name: 'Homemade pilaf' });
    // Retried: the page may still be growing (the photo) when the play starts.
    await waitFor(() => {
      canvasElement.ownerDocument.defaultView?.scrollTo(0, 600);
      const title = canvasElement.querySelector('.navbar__title');
      if (title?.classList.contains('navbar__title--hidden'))
        throw new Error('title still hidden');
    });
  },
};
export const ScrolledDark: Story = { ...Scrolled, globals: dark };
/** §10: title over three columns. */
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** No servings: 100 g by default, no Serving option; no photo: the illustration; no steps: no block. */
export const Ounces: Story = { args: { units: 'us' } };
export const OuncesDark: Story = { args: { units: 'us' }, globals: dark };

export const NoServings: Story = { args: { recipe: SALAD } };
export const NoServingsDark: Story = { args: { recipe: SALAD }, globals: dark };
/** 2.7: «⋯» → Delete recipe → the alert (E-10.4). */
export const Delete: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    // The sheet and the alert are modal dialogs outside the canvas.
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'More' }));
    await userEvent.click(
      await body.findByRole('button', { name: 'Delete recipe' }),
    );
    await body.findByRole('alertdialog');
  },
};
export const DeleteDark: Story = { ...Delete, globals: dark };
/** Offline: read-only, delete greyed out; the offline bar above says why (OCT-25). */
export const Offline: Story = {
  args: { online: false },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'More' }));
  },
};

/** OCT-352 2.1: no ingredients — «No ingredients listed», «Make it lighter» unavailable. */
export const NoIngredients: Story = { args: { recipe: CHEESECAKE } };
export const NoIngredientsDark: Story = {
  args: { recipe: CHEESECAKE },
  globals: dark,
};
export const NoIngredientsDesktop: Story = {
  args: { recipe: CHEESECAKE },
  globals: desktop,
};

/** OCT-627 6a: ml ingredients — «Is this a drink?»; the switch stays off until confirmed. */
const ask = {
  args: { recipe: SHAKE, water: true, onDrink: fn(async () => {}) },
};
export const DrinkAsk: Story = ask;
export const DrinkAskDark: Story = { ...ask, globals: dark };
export const DrinkAskRussian: Story = { ...ask, globals: { locale: 'ru' } };

/** OCT-627 6b: a drink recipe — yield and servings in ml, kcal per 100 ml. */
const drink = {
  args: {
    recipe: { ...SHAKE, isDrink: true, photoId: 'banana.jpg' },
    water: true,
    onDrink: fn(async () => {}),
    onLogDrink: fn(async () => 'c1'),
  },
};
export const Drink: Story = drink;
export const DrinkDark: Story = { ...drink, globals: dark };
export const DrinkDesktop: Story = { ...drink, globals: desktop };
/** A drink recipe with leftovers: «Left ≈» in ml, like the rest of the card. */
const drinkLeft = {
  args: {
    ...drink.args,
    ready: [{ dish: { ...PILAF_READY, recipeId: SHAKE.id }, leftG: 700 }],
  },
};
export const DrinkWithLeftovers: Story = drinkLeft;
export const DrinkWithLeftoversDark: Story = { ...drinkLeft, globals: dark };
export const DrinkOffline: Story = {
  args: { ...drink.args, online: false },
};

const phone320 = { viewport: { value: 'phone320' } };
/** ADR-0063 §3: «Estimate fiber and vitamins» under the card, 320 px. */
export const EstimateMicros: Story = {
  args: { onMicros: fn(async () => {}) },
  globals: phone320,
};
export const EstimateMicrosRussian: Story = {
  ...EstimateMicros,
  globals: { ...phone320, locale: 'ru' },
};
export const EstimateMicrosDark: Story = {
  ...EstimateMicros,
  globals: { ...phone320, ...dark },
};
/** Waiting for the AI: the button spins and takes no taps. */
export const EstimateMicrosBusy: Story = {
  args: { onMicros: fn(() => new Promise<void>(() => {})) },
  globals: phone320,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (
      await canvas.findByRole('button', {
        name: /Estimate fiber and vitamins|Оценить клетчатку и витамины/,
      })
    ).click();
    await waitFor(() =>
      canvas.getByRole('button', { name: /Estimating|Оцениваем/ }),
    );
  },
};
/** Offline: the AI can't be asked, the button is disabled. */
export const EstimateMicrosOffline: Story = {
  args: { onMicros: fn(async () => {}), online: false },
  globals: phone320,
};
/** Edge data at 320 px: an 80-character name and a 40-character word, no horizontal scroll. */
export const EstimateMicrosLongNames: Story = {
  args: {
    onMicros: fn(async () => {}),
    recipe: {
      ...PILAF,
      name: 'Slow-cooked homemade lamb pilaf with carrots, chickpea, raisins and whole garlic',
      ingredients: [
        { ...PILAF.ingredients[0]!, name: 'Longgrainbasmatirice'.repeat(2) },
        ...PILAF.ingredients.slice(1),
      ],
    },
  },
  globals: phone320,
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await waitFor(() => {
      if (root.scrollWidth > root.clientWidth)
        throw new Error(`horizontal scroll: ${root.scrollWidth}px`);
    });
  },
};

/** «Cooking» and «Cooked» with a long name at 320 px with text at 175 %: a label that does not fit takes its own row (OCT-1182). */
export const Cook320LargeText: Story = {
  args: {
    recipe: {
      ...PILAF,
      name: 'Slow-cooked lamb pilaf, carrots, cumin. Withchickpeasandbarberriesandgarlicheads',
    },
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.recipe__cook')?.textContent).toMatch(
        /Cooked|Приготовил/,
      ),
    );
    await expect(pastWindow(canvasElement, '.recipe *')).toEqual([]);
    // A label wider than its button would be cut.
    for (const b of canvasElement.querySelectorAll('.recipe__cook > *'))
      await expect(b.scrollWidth).toBeLessThanOrEqual(b.clientWidth);
    // «3 487 kcal» over the ingredients moves under the count, not split letter by letter.
    await expect(
      [...canvasElement.querySelectorAll('.recipe__group > span')].flatMap(
        brokenWords,
      ),
    ).toEqual([]);
  },
};
export const Cook320LargeTextRussian: Story = {
  ...Cook320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1233 A2: another person's recipe — the author, no menu, nothing to change or to ask the AI. */
const theirs: Story = {
  args: {
    recipe: { ...OTHER_PILAF, note: 'Better the next day.' },
    check: {
      diet: GLUTEN_FREE,
      stored: null,
      onCheck: fn(async () => checkOf(OTHER_PILAF)),
    },
    lighter: undefined,
    onDelete: undefined,
    onSaveWeight: undefined,
    onCopy: fn(async () => 51),
  },
};
export const Theirs: Story = theirs;
export const TheirsDark: Story = { ...theirs, globals: dark };
export const TheirsRussian: Story = { ...theirs, globals: { locale: 'ru' } };
export const TheirsDesktop: Story = { ...theirs, globals: desktop };
export const TheirsLong320LargeText: Story = {
  args: { ...theirs.args, recipe: LONG_OTHERS[0]! },
  globals: phone320,
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.recipe__author')).not.toBeNull(),
    );
    await expect(pastWindow(canvasElement, '.recipe *')).toEqual([]);
  },
};
/** AC-B.10: closed while on the screen, and an old address: one text for every reason. */
export const TheirsGone: Story = { args: { ...theirs.args, gone: true } };
export const TheirsGoneDark: Story = { ...TheirsGone, globals: dark };
export const TheirsGoneRussian: Story = {
  ...TheirsGone,
  globals: { locale: 'ru' },
};

/** The copy is saved: the row leads to it, «⋯» has one more save. */
const copied: Story = { args: { ...theirs.args, copyId: 51 } };
export const TheirsCopied: Story = copied;
export const TheirsCopiedDark: Story = { ...copied, globals: dark };
/** From «⋯»: nothing is overwritten, so it asks first. */
const again: Story = {
  ...copied,
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(More|Ещё)$/ }),
    );
    await userEvent.click(
      await body.findByRole('button', {
        name: /^(Save to my recipes|Сохранить себе)$/,
      }),
    );
    const dialog = await body.findByRole('alertdialog');
    // The safe answer has the focus.
    await waitFor(() =>
      expect(document.activeElement?.textContent).toMatch(
        /^(Open the copy|Открыть копию)$/,
      ),
    );
    await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
  },
};
export const TheirsCopyAgain: Story = { ...again, globals: phone320 };
export const TheirsCopyAgainDark: Story = { ...again, globals: dark };
export const TheirsCopyAgainRussian: Story = {
  ...again,
  globals: { ...phone320, locale: 'ru' },
};
/** Saved from the keyboard: the focus stays on the row. */
export const TheirsCopying: Story = {
  args: { ...theirs.args, onCopy: fn(() => new Promise<never>(() => {})) },
  play: async ({ canvas, userEvent }) => {
    const row = await canvas.findByRole('button', {
      name: /^(Save to my recipes|Сохранить себе)/,
    });
    row.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(/^(Saving…|Сохраняем…)$/);
    await expect(document.activeElement).toBe(row);
  },
};
/** AC-B.13: a serving is logged and the steps are read; the rest waits, with the reason. */
export const TheirsOffline: Story = {
  args: { ...theirs.args, online: false },
};
export const TheirsOfflineDark: Story = { ...TheirsOffline, globals: dark };
export const TheirsOfflineRussian: Story = {
  ...TheirsOffline,
  globals: { ...phone320, locale: 'ru' },
};

/** OCT-1233 A3: the own recipe is hidden — the mark, and the way back in «⋯». */
const hidden: Story = {
  args: { recipe: { ...PILAF, hidden: true }, onHide: fn(async () => {}) },
};
export const Hidden: Story = hidden;
export const HiddenDark: Story = { ...hidden, globals: dark };
export const HiddenRussian: Story = { ...hidden, globals: { locale: 'ru' } };
const openMenu: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(
    await canvas.findByRole('button', { name: /^(More|Ещё)$/ }),
  );
};
export const HideMenu: Story = {
  args: { onHide: fn(async () => {}) },
  play: openMenu,
};
export const HideMenuDark: Story = { ...HideMenu, globals: dark };
export const HideMenuRussian: Story = {
  ...HideMenu,
  globals: { locale: 'ru' },
};
export const HideMenuHidden: Story = { ...hidden, play: openMenu };
export const HideMenuOffline: Story = {
  args: { ...HideMenu.args, online: false },
  globals: phone320,
  play: openMenu,
};

/* The check against the user's restrictions (OCT-1305), phone; the marks are in the ingredient rows. */
const onCheck = fn(async () => checkOf(PILAF));
const idle = { diet: GLUTEN_FREE, stored: null, onCheck };
const PRESS = /^(Check against my restrictions|Проверить по моим ограничениям)/;
const press: Story['play'] = async ({ canvasElement }) =>
  (await within(canvasElement).findByRole('button', { name: PRESS })).click();
const FOUND = checkOf(PILAF, {
  'Long-grain rice': ['gluten'],
  Cumin: 'unclear',
});

export const Check: Story = { args: { check: idle } };
export const CheckRussianDark: Story = {
  ...Check,
  globals: { locale: 'ru', ...dark },
};
export const CheckBusy: Story = {
  args: { check: { ...idle, onCheck: fn(() => new Promise<never>(() => {})) } },
  play: press,
};
export const CheckError: Story = {
  args: {
    check: {
      ...idle,
      onCheck: fn(() => Promise.reject(new ApiError(429, 'ai_quota_exceeded'))),
    },
  },
  play: press,
};
export const CheckErrorRussianDark: Story = {
  ...CheckError,
  globals: { locale: 'ru', ...dark },
};
export const CheckFound: Story = {
  args: { check: { ...idle, stored: FOUND } },
};
export const CheckFoundRussianDark: Story = {
  ...CheckFound,
  globals: { locale: 'ru', ...dark },
};
export const CheckFoundDesktop: Story = { ...CheckFound, globals: desktop };
export const CheckFoundOffline: Story = {
  args: { ...CheckFound.args, online: false },
};
export const CheckNothing: Story = {
  args: { check: { ...idle, stored: checkOf(PILAF) } },
};
const KOSHER: Diet = { ...GLUTEN_FREE, avoid: ['kosher', 'halal'] };
export const CheckKosherHalal: Story = {
  args: {
    check: {
      ...idle,
      diet: KOSHER,
      stored: checkOf(PILAF, { 'Pork shoulder': ['pork'] }, KOSHER),
    },
  },
};
export const CheckAllUnclear: Story = {
  args: {
    check: {
      ...idle,
      stored: checkOf(
        PILAF,
        Object.fromEntries(
          PILAF.ingredients.map((i) => [i.name, 'unclear' as const]),
        ),
      ),
    },
  },
};
/** The ingredients changed since: no old marks, the button says why. */
export const CheckStale: Story = {
  args: { check: { ...idle, stored: checkOf(SALAD) } },
};
export const CheckDietChanged: Story = {
  args: {
    check: { ...idle, diet: { ...GLUTEN_FREE, type: 'vegan' }, stored: FOUND },
  },
};
export const CheckOffline: Story = {
  args: { check: idle, online: false },
};

const NAME_80 =
  'Slow-cooked homemade lamb pilaf with carrots, chickpea, raisins and whole garlic';
const WORD_40 = 'Longgrainbasmatirice'.repeat(2);
const LONG: Recipe = {
  ...PILAF,
  ingredients: [NAME_80, WORD_40, `${WORD_40.slice(1)}s`].map((name) => ({
    ...PILAF.ingredients[0]!,
    name,
    grams: 9999,
    kcal: 99999,
  })),
};
/** An 80-character name, 40-character words and five reasons at 320 px: nothing scrolls sideways or is cut. */
export const CheckLong: Story = {
  args: {
    recipe: LONG,
    check: {
      ...idle,
      stored: checkOf(LONG, {
        [NAME_80]: ['gluten', 'dairy', 'eggs', 'meat', WORD_40],
        [WORD_40]: ['dairy'],
        [`${WORD_40.slice(1)}s`]: 'unclear',
      }),
    },
  },
  globals: phone320,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('heading', { name: /: 2$/ });
    await expect(pastWindow(canvasElement, '*')).toEqual([]);
    await expect(pastBox(canvasElement, '.recipe-check')).toEqual([]);
    await expect(
      pastBox(canvasElement, '.recipe__ingredients .list__item'),
    ).toEqual([]);
  },
};
export const CheckLongRussianDark: Story = {
  ...CheckLong,
  globals: { ...phone320, locale: 'ru', ...dark },
};
export const CheckLongLargeText: Story = {
  ...CheckLong,
  decorators: [largerText],
};

/* The same in another person's recipe: «hasn't been checked» stays until there is a fresh result. */
const ofTheirs = (
  check: Partial<NonNullable<NonNullable<Story['args']>['check']>>,
  more: Story['args'] = {},
): Story => ({
  args: {
    ...theirs.args,
    check: { ...theirs.args!.check!, ...check },
    ...more,
  },
});
const THEIRS_FOUND = checkOf(OTHER_PILAF, {
  'Long-grain rice': ['gluten'],
  Cumin: 'unclear',
});
export const TheirsCheckFound = ofTheirs({ stored: THEIRS_FOUND });
export const TheirsCheckFoundRussianDark: Story = {
  ...TheirsCheckFound,
  globals: { locale: 'ru', ...dark },
};
export const TheirsCheckFoundDesktop: Story = {
  ...TheirsCheckFound,
  globals: desktop,
};
export const TheirsCheckAllUnclear = ofTheirs({
  stored: checkOf(
    OTHER_PILAF,
    Object.fromEntries(
      PILAF.ingredients.map((i) => [i.name, 'unclear' as const]),
    ),
  ),
});
/** The author changed the ingredients. */
export const TheirsCheckStale = ofTheirs({ stored: checkOf(SALAD) });
export const TheirsCheckStaleRussianDark: Story = {
  ...TheirsCheckStale,
  globals: { locale: 'ru', ...dark },
};
export const TheirsCheckBusy: Story = {
  ...ofTheirs({ onCheck: fn(() => new Promise<never>(() => {})) }),
  play: press,
};
export const TheirsCheckError: Story = {
  ...ofTheirs({
    onCheck: fn(() => Promise.reject(new ApiError(429, 'ai_quota_exceeded'))),
  }),
  play: press,
};
export const TheirsCheckOffline = ofTheirs({}, { online: false });
/** No AI, no ingredients or no permission: only the line, without the reason. */
export const TheirsCheckUnavailable = ofTheirs({ onCheck: undefined });
export const TheirsCheckUnavailableDark: Story = {
  ...TheirsCheckUnavailable,
  globals: dark,
};
export const TheirsCheckLong: Story = {
  ...CheckLong,
  args: {
    ...theirs.args,
    recipe: { ...LONG_OTHERS[0]!, ingredients: LONG.ingredients },
    check: CheckLong.args!.check,
  },
};
/** The line and the button together at 175 %. */
export const TheirsCheckLargeTextRussian: Story = {
  ...theirs,
  globals: { ...phone320, locale: 'ru' },
  decorators: [largerText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: PRESS });
    await expect(pastWindow(canvasElement, '.recipe *')).toEqual([]);
    await expect(
      pastBox(canvasElement, '.recipe__ingredients .list__item'),
    ).toEqual([]);
  },
};
