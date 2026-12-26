import { useState, type ComponentProps } from 'react';
import { focusPicker } from '../storyFocus';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { largerText, pastBox } from '../../../.storybook/largeText';
import {
  OTHER_PILAF,
  PILAF,
  PILAF_READY,
  SALAD,
  SHAKE,
} from '../../features/kitchen/fixtures';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { PortionSheet } from './PortionSheet';

type Props = Omit<ComponentProps<typeof PortionSheet>, 'open' | 'onClose'>;

// Opens on load; the button reopens it so focus return is visible.
function Demo(props: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {t('recipe.log')}
      </Button>
      {open && <PortionSheet {...props} open onClose={() => setOpen(false)} />}
    </>
  );
}

const meta = {
  title: 'UI/PortionSheet',
  component: Demo,
  args: {
    recipe: PILAF,
    onAdd: fn(),
    // 19:40: dinner by the hour, as in the design.
    now: new Date(2026, 10, 19, 19, 40),
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 3.1: «Servings / Grams», ±½ serving, ½ · 1 · 1½ · 2, «Add» to the meal being edited. */
export const WithServings: Story = {};
export const WithServingsDark: Story = { globals: dark };
/** A recipe without a photo: its illustration in the sheet. */
export const NoPhoto: Story = {
  args: { recipe: { ...PILAF, photoId: null } },
};
export const NoPhotoDark: Story = {
  args: { recipe: { ...PILAF, photoId: null } },
  globals: dark,
};
/** 3.2: in grams, ±10 g. */
export const Grams: Story = {
  // The sheet is a modal <dialog> outside the canvas.
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    (await body.findByRole('radio', { name: /Grams|Граммы/ })).click();
  },
};
/** 3.3: no servings — grams only, 100 g. */
export const Ounces: Story = { args: { units: 'us', log: true } };
export const OuncesDark: Story = {
  args: { units: 'us', log: true },
  globals: dark,
};
export const NoServings: Story = { args: { recipe: SALAD } };
export const NoServingsDark: Story = {
  args: { recipe: SALAD },
  globals: dark,
};
/** From the recipe card and «Done!»: meal and time, «Log to dinner». */
export const WithMeal: Story = { args: { log: true } };
export const WithMealDark: Story = { args: { log: true }, globals: dark };
export const WithMealRussian: Story = {
  args: { log: true },
  globals: { locale: 'ru', viewport: { value: 'iphoneSE' } },
};
export const Desktop: Story = { args: { log: true }, globals: desktop };
export const DesktopDark: Story = {
  args: { log: true },
  globals: { ...desktop, ...dark },
};

/** OCT-627 6c: a drink recipe with water on — ml, «Log to Drinks», where the serving goes. */
const toWater = {
  args: {
    recipe: { ...SHAKE, isDrink: true },
    log: true,
    drink: 'water' as const,
  },
};
export const DrinkToWater: Story = toWater;
export const DrinkToWaterDark: Story = { ...toWater, globals: dark };
export const DrinkToWaterRussian: Story = {
  ...toWater,
  globals: { locale: 'ru' },
};
/** OCT-627 6d: water tracking off — a meal as usual, with the note. */
const toMeal = { args: { ...toWater.args, drink: 'meal' as const } };
export const DrinkWaterOff: Story = toMeal;
export const DrinkWaterOffDark: Story = { ...toMeal, globals: dark };
/** Under 10 ml a serving can't go to Drinks: the button is disabled. */
export const DrinkTooSmall: Story = {
  args: {
    ...toWater.args,
    recipe: { ...SHAKE, isDrink: true, servings: 100 },
  },
};

/** OCT-629 3: a serving from cooked leftovers — the snapshot's kcal, «Left … → will be …». */
const fromCooked = {
  log: true,
  ready: { dish: PILAF_READY, leftG: 2100 },
} as const;
export const FromCooked: Story = { args: fromCooked };
export const FromCookedDark: Story = { args: fromCooked, globals: dark };
export const FromCookedRussian: Story = {
  args: fromCooked,
  globals: { locale: 'ru', viewport: { value: 'iphoneSE' } },
};
/** 320 px with text at 175 %: the long «останется …» wraps, the chips are not cut. */
export const FromCooked320LargeTextRussian: Story = {
  args: { log: true, ready: { dish: PILAF_READY, leftG: 900 } },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.portion__left')).toBeTruthy(),
    );
    await expect(pastBox(canvasElement, '.portion')).toEqual([]);
  },
};
export const FromCookedDesktop: Story = { args: fromCooked, globals: desktop };
export const FromCookedDesktopDark: Story = {
  args: fromCooked,
  globals: { ...desktop, ...dark },
};
/** 3.3: no servings — gram chips, starting from the last portion. */
const noServings = {
  log: true,
  ready: {
    dish: { ...PILAF_READY, servingG: null },
    leftG: 800,
    lastG: 250,
  },
} as const;
export const FromCookedNoServings: Story = { args: noServings };
export const FromCookedNoServingsDark: Story = {
  args: noServings,
  globals: dark,
};
/** 3.4: more than is left — a warning, «Log» stays on. */
const over = { log: true, ready: { dish: PILAF_READY, leftG: 300 } } as const;
export const FromCookedOver: Story = { args: over };
export const FromCookedOverDark: Story = { args: over, globals: dark };
/** Standing for 5 days: the same «check it» note as in the leftovers rows. */
const stale = {
  log: true,
  ready: {
    dish: { ...PILAF_READY, cookedAt: '2026-11-14T08:00:00.000Z' },
    leftG: 2100,
  },
} as const;
export const FromCookedStale: Story = { args: stale };
export const FromCookedStaleDark: Story = { args: stale, globals: dark };

/** AC-B.10: another person's recipe is gone while its serving is being logged. */
export const RecipeGone: Story = {
  args: { recipe: OTHER_PILAF, log: true, gone: true },
};
export const RecipeGoneDark: Story = { ...RecipeGone, globals: dark };
export const RecipeGoneRussian: Story = {
  ...RecipeGone,
  globals: { locale: 'ru' },
};
/** Reached with Tab: the ring is seen on the date or time. */
export const TimeKeyboardFocus: Story = {
  args: noServings,
  play: ({ canvasElement }) => focusPicker(canvasElement),
};
export const TimeKeyboardFocusDark: Story = {
  ...TimeKeyboardFocus,
  globals: dark,
};
