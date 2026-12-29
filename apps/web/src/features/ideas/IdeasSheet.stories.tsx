import type { Meta, StoryObj } from '@storybook/react-vite';
import { checkWords, largestText } from '../../../.storybook/largeText';
import { useState } from 'react';
import { fn, userEvent, within } from 'storybook/test';
import { FRIDGE } from '../kitchen/fixtures';
import { FORM, FRIDGE_IDEA, IDEAS, LEFT, manyIdeas, own } from './fixtures';
import { IdeasSheet, type IdeasForm } from './IdeasSheet';

const meta = {
  title: 'Ideas/IdeasSheet',
  component: IdeasSheet,
  args: {
    open: true,
    onClose: fn(),
    remaining: LEFT,
    own: own(),
    form: FORM,
    onForm: fn(),
    onLog: fn(),
    onLogIdea: fn(),
    onRecipe: fn(),
    ai: { state: 'ok' },
    ideas: IDEAS,
    stale: false,
    onRetry: fn(),
    onAddFood: fn(),
    onMore: fn(),
    onUpdate: fn(),
  },
  // The form lives with the caller: kept here so chips and the wish respond.
  render: function Render(args) {
    const [form, setForm] = useState<IdeasForm>(args.form);
    return <IdeasSheet {...args} form={form} onForm={setForm} />;
  },
} satisfies Meta<typeof IdeasSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const phone320 = { viewport: { value: 'phone320' } };
const desktop = { viewport: { value: 'desktop' } };

/** D: opened; «From your dishes» at once, the AI still thinking. */
export const Opened: Story = { args: { ai: { state: 'busy' }, ideas: [] } };
export const OpenedDark: Story = { ...Opened, globals: dark };
export const OpenedDesktop: Story = { ...Opened, globals: desktop };
export const OpenedDesktopDark: Story = {
  ...Opened,
  globals: { ...dark, ...desktop },
};

/** E: three AI ideas, «Most protein» on the first, the bake over fat as «+4»; «More ideas» below. */
export const Ideas: Story = {};
export const IdeasDark: Story = { globals: dark };
export const IdeasDesktop: Story = { globals: desktop };
export const IdeasDesktopDark: Story = { globals: { ...dark, ...desktop } };

/** F: the wish changed — a note above the ideas, «Update ideas» in the footer. */
export const Stale: Story = {
  args: {
    stale: true,
    form: {
      mealType: 'dinner',
      chips: ['noCook'],
      wish: 'chicken and rice',
      fridge: false,
      rest: true,
    },
  },
};
export const StaleDark: Story = { ...Stale, globals: dark };
/** OCT-1502: the note on the narrowest phone with large text. */
export const Stale320LargeText: Story = {
  ...Stale,
  globals: phone320,
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement.ownerDocument.body,
      '.ideas__block > [role="status"].ideas__hint',
      '.ideas__block > .ideas__hint',
    ),
};
export const Stale320LargeTextDark: Story = {
  ...Stale320LargeText,
  globals: { ...phone320, ...dark },
};

/** «More ideas» pressed: the shown ideas stay, the loader is under them (OCT-1345). */
export const MoreLoading: Story = { args: { ai: { state: 'busy' } } };
export const MoreLoadingDark: Story = { ...MoreLoading, globals: dark };
export const MoreLoadingDesktop: Story = { ...MoreLoading, globals: desktop };

/** «More ideas» failed: the message in the footer, the button turns into «Try again». */
export const MoreFailed: Story = {
  args: { ai: { state: 'error', code: 'ai_unavailable' } },
};
export const MoreFailedDark: Story = { ...MoreFailed, globals: dark };
export const MoreFailedDesktop: Story = { ...MoreFailed, globals: desktop };
export const MoreFailed320: Story = {
  ...MoreFailed,
  globals: { viewport: { value: 'phone320' } },
};
export const MoreOffline: Story = { args: { ai: { state: 'offline' } } };
export const MoreOfflineDark: Story = { ...MoreOffline, globals: dark };

/** Nothing at home after all: «Add foods» in the message, «More ideas» under it. */
export const MoreFridgeEmpty: Story = {
  args: {
    fridge: 9,
    form: { ...FORM, fridge: true },
    ai: { state: 'error', code: 'fridge_empty' },
  },
};
export const MoreFridgeEmptyDark: Story = { ...MoreFridgeEmpty, globals: dark };

/** «More ideas» brought nothing new: the message in the footer. */
export const NoMore: Story = {
  args: { ai: { state: 'error', code: 'empty' } },
};
export const NoMoreDark: Story = { ...NoMore, globals: dark };
export const NoMoreDesktop: Story = { ...NoMore, globals: desktop };

/** 15 ideas: a hint instead of «More ideas». */
export const Full: Story = { args: { ideas: manyIdeas(15) } };
export const FullDark: Story = { ...Full, globals: dark };
export const FullDesktop: Story = { ...Full, globals: desktop };

/** An 80-character name and a 40-character word, the loader under them, at 320 px. */
export const LongNames: Story = {
  globals: { viewport: { value: 'phone320' } },
  args: {
    ai: { state: 'busy' },
    ideas: [
      {
        ...IDEAS[0]!,
        name: 'Chicken breast with bulgur, cucumber, tomatoes, fresh herbs and yogurt sauce 12',
      },
      { ...IDEAS[1]!, name: 'Donaudampfschifffahrtselektrizitaetenxyz' },
    ],
  },
};
export const LongNamesDark: Story = {
  ...LongNames,
  globals: { ...dark, viewport: { value: 'phone320' } },
};

/** The AI failed: the general text and «Try again»; the own dishes stay. */
export const Failed: Story = {
  args: { ai: { state: 'error', code: 'ai_unavailable' }, ideas: [] },
};
export const FailedDark: Story = { ...Failed, globals: dark };
export const FailedDesktop: Story = { ...Failed, globals: desktop };
export const FailedDesktopDark: Story = {
  ...Failed,
  globals: { ...dark, ...desktop },
};

/** The model's answer was unreadable. */
export const Invalid: Story = {
  args: { ai: { state: 'error', code: 'ai_invalid_response' }, ideas: [] },
};
export const InvalidDark: Story = { ...Invalid, globals: dark };

/** No idea fit the budget. */
export const NoFit: Story = {
  args: {
    ai: { state: 'error', code: 'empty' },
    ideas: [],
    form: { ...FORM, wish: 'pizza' },
  },
};
export const NoFitDark: Story = { ...NoFit, globals: dark };

/** No idea fit, then a long wish was typed: «Update ideas» in the footer, at 320 px (OCT-1346). */
export const NoFitStale: Story = {
  globals: { viewport: { value: 'phone320' } },
  args: {
    ...NoFit.args,
    stale: true,
    form: {
      ...FORM,
      wish: 'something warm with chicken, rice and Donaudampfschifffahrtselektrizitaetenxyz',
    },
  },
};
export const NoFitStaleDark: Story = {
  ...NoFitStale,
  globals: { ...dark, viewport: { value: 'phone320' } },
};

/** Offline: nothing sent, the wish kept. */
export const Offline: Story = { args: { ai: { state: 'offline' }, ideas: [] } };
export const OfflineDark: Story = { ...Offline, globals: dark };

/** «Not now» in the consent sheet. */
export const Declined: Story = {
  args: { ai: { state: 'declined' }, ideas: [] },
};
export const DeclinedDark: Story = { ...Declined, globals: dark };

/** The demo (OCT-882): no AI request, a quiet row that points to an own copy. */
export const Demo: Story = { args: { ai: { state: 'demo' }, ideas: [] } };
export const DemoDark: Story = { ...Demo, globals: dark };
export const DemoDesktop: Story = { ...Demo, globals: desktop };

/** Under 100 kcal left: nothing to ask the AI for. */
export const Low: Story = {
  args: {
    ai: { state: 'low' },
    ideas: [],
    remaining: { kcal: 70, proteinG: 5, fatG: 2, carbsG: 8 },
    own: [],
  },
};
export const LowDark: Story = { ...Low, globals: dark };

/** No dish of the user's fits (or no history): no block. */
export const NoOwn: Story = { args: { own: [] } };
export const NoOwnDark: Story = { ...NoOwn, globals: dark };

/** J: over 900 kcal left — the one-meal line. */
export const Large: Story = {
  args: {
    remaining: { kcal: 1450, proteinG: 70, fatG: 40, carbsG: 160 },
    own: own({ kcal: 1450, proteinG: 70, fatG: 40, carbsG: 160 }),
  },
};
export const LargeDark: Story = { ...Large, globals: dark };

/** J2: a kcal-only norm — no P/F/C anywhere. */
export const KcalOnly: Story = {
  args: {
    remaining: { kcal: 540 },
    own: own({ kcal: 540 }),
    ai: { state: 'ok' },
    ideas: IDEAS.map(({ left, ...i }) => ({
      ...i,
      left: { kcal: left!.kcal },
    })),
  },
};
export const KcalOnlyDark: Story = { ...KcalOnly, globals: dark };

/** F: typing a wish on the phone folds «From your dishes». */
export const Typing: Story = {
  args: {
    form: {
      mealType: 'dinner',
      chips: ['noCook'],
      wish: 'chicken and rice',
      fridge: false,
      rest: true,
    },
    ai: { state: 'idle' },
    ideas: [],
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('textbox', { name: /^(Wish|Пожелание)$/ }),
    );
  },
};
export const TypingDark: Story = { ...Typing, globals: dark };

/** P3: from Today with 9 items at home — «From fridge · 9», off by default. */
export const FridgeChip: Story = { args: { fridge: 9 } };
export const FridgeChipDark: Story = { ...FridgeChip, globals: dark };

/** P2: both inputs on — the fridge ideas per serving, the lock line above. */
export const FromFridge: Story = {
  args: {
    fridge: 9,
    form: { ...FORM, fridge: true },
    ai: { state: 'ok' },
    ideas: [{ ...FRIDGE_IDEA, left: IDEAS[0]!.left }],
  },
};
export const FromFridgeDark: Story = { ...FromFridge, globals: dark };
export const FromFridgeDesktop: Story = { ...FromFridge, globals: desktop };

/** P4: everything ran out — the chip is off with a hint. */
export const FridgeEmpty: Story = { args: { fridge: 0 } };
export const FridgeEmptyDark: Story = { ...FridgeEmpty, globals: dark };

/** The server found nothing at home after all. */
export const FridgeEmptyError: Story = {
  args: {
    fridge: 9,
    form: { ...FORM, fridge: true },
    ai: { state: 'error', code: 'fridge_empty' },
    ideas: [],
  },
};
export const FridgeEmptyErrorDark: Story = {
  ...FridgeEmptyError,
  globals: dark,
};

/** OCT-791 P: from the Kitchen — the fridge on, the budget off, «Your recipes: everything at home» instead of own dishes. */
const FROM_KITCHEN: Story = {
  args: {
    fridge: 9,
    form: { ...FORM, fridge: true, rest: false },
    own: [],
    canCook: { names: ['Homemade pilaf', 'Cheese omelette'], onOpen: fn() },
    ai: { state: 'ok' },
    ideas: [FRIDGE_IDEA],
  },
};
export const FromKitchen: Story = FROM_KITCHEN;
export const FromKitchenDark: Story = { ...FROM_KITCHEN, globals: dark };
export const FromKitchenDesktop: Story = {
  ...FROM_KITCHEN,
  globals: desktop,
};

/** From the Kitchen without a norm: no «Left» line, the budget can't be on, the fridge stays on. */
const FROM_KITCHEN_NO_NORM: Story = {
  args: { ...FROM_KITCHEN.args, remaining: undefined },
};
export const FromKitchenNoNorm: Story = FROM_KITCHEN_NO_NORM;
export const FromKitchenNoNormDark: Story = {
  ...FROM_KITCHEN_NO_NORM,
  globals: dark,
};

const ANNA_LONG =
  'Anastasia-Alexandra Konstantinopolskaya, my sister from the second floor, flat 7';
/** Whose fridge it is, with the choice of another (OCT-1233 B3); the row opens «Which fridge?». */
const ANNA_FRIDGE: Story = {
  args: {
    ...FROM_KITCHEN.args,
    form: { ...FORM, fridge: true, rest: false, whose: 1 },
    fridge: 1,
    fridges: {
      list: [
        { items: [FRIDGE[0]!, FRIDGE[1]!] },
        { person: 1, name: 'Anna', items: [FRIDGE[0]!] },
      ],
      person: 1,
      name: 'Anna',
      closed: false,
      onChoose: fn(),
    },
  },
};
export const OtherFridge: Story = ANNA_FRIDGE;
export const OtherFridgeDark: Story = { ...ANNA_FRIDGE, globals: dark };
export const OtherFridgeDesktop: Story = { ...ANNA_FRIDGE, globals: desktop };
export const OtherFridgeRu: Story = {
  ...ANNA_FRIDGE,
  globals: { ...phone320, locale: 'ru' },
};

/** Switched to the own one: the ideas of the other fridge stay under their own title with a note, nothing is asked. */
export const FridgeSwitched: Story = {
  args: {
    ...ANNA_FRIDGE.args,
    form: { ...FORM, fridge: true, rest: false, whose: 'mine' },
    asked: { ...FORM, fridge: true, rest: false, whose: 1 },
    fridge: 2,
    fridges: {
      ...ANNA_FRIDGE.args!.fridges!,
      person: undefined,
      name: 'Mine',
    },
    stale: true,
  },
};
export const FridgeSwitchedDark: Story = { ...FridgeSwitched, globals: dark };

/** Its access was closed: the message, and the row to choose another one. */
export const FridgeClosed: Story = {
  args: {
    ...ANNA_FRIDGE.args,
    fridge: undefined,
    canCook: undefined,
    fridges: {
      ...ANNA_FRIDGE.args!.fridges!,
      list: [{ items: [FRIDGE[0]!] }],
      closed: true,
    },
    ai: { state: 'error', code: 'fridge_closed' },
    ideas: [],
  },
};
export const FridgeClosedDark: Story = { ...FridgeClosed, globals: dark };
export const FridgeClosedRu: Story = {
  ...FridgeClosed,
  globals: { ...phone320, locale: 'ru' },
};

/** Then the own one is chosen, the only one left: no message about the closed one, no row. */
export const FridgeClosedSwitched: Story = {
  args: {
    ...FridgeSwitched.args,
    canCook: undefined,
    fridges: undefined,
    ai: { state: 'error', code: 'fridge_closed' },
    ideas: [],
  },
};
export const FridgeClosedSwitchedDark: Story = {
  ...FridgeClosedSwitched,
  globals: dark,
};

/** An 80-character name and a 40-character word at 320 px. */
export const LongFridgeNames: Story = {
  globals: phone320,
  args: {
    ...ANNA_FRIDGE.args,
    fridges: {
      ...ANNA_FRIDGE.args!.fridges!,
      name: ANNA_LONG,
      list: [
        { items: [FRIDGE[0]!] },
        { person: 1, name: ANNA_LONG, items: [FRIDGE[0]!] },
        { person: 2, name: 'Donaudampfschifffahrtselektrizitaetenxyz' },
      ],
    },
  },
};
export const LongFridgeNamesDark: Story = {
  ...LongFridgeNames,
  globals: { ...dark, ...phone320 },
};

/** «Which fridge?», the same as in cooking. */
export const WhichFridge: Story = {
  ...LongFridgeNames,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Fridge|Холодильник)/ }),
    );
    await body.findByRole('radiogroup');
  },
};
export const WhichFridgeDark: Story = {
  ...WhichFridge,
  globals: { ...dark, ...phone320 },
};
export const WhichFridgeRu: Story = {
  ...WhichFridge,
  globals: { ...phone320, locale: 'ru' },
};
export const WhichFridgeDesktop: Story = { ...WhichFridge, globals: desktop };

/** OCT-1500: with large text «Log» goes under the own dish, the word in its badge stays whole. */
export const OwnBadges320LargeText: Story = {
  args: { ideas: [] },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement.ownerDocument.body,
      '.ideas .list__item--action .badge',
      '.ideas .list__item--action',
    ),
};
