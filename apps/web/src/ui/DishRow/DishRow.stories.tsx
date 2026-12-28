import {
  useLayoutEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { expect, fn, waitFor } from 'storybook/test';
import {
  brokenNumbers,
  brokenWords,
  cutValues,
  largerText,
  largeText,
  largestText,
  overlapping,
  pastBox,
  textRect,
} from '../../../.storybook/largeText';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  amountGrams,
  edibleGrams,
  scaleItem,
  type Amount,
  type Product,
  type Units,
} from '@oct/shared';
import { AiQuestion } from '../AiQuestion/AiQuestion';
import { DishRow, type DishRowDish } from './DishRow';

const rice = {
  name: 'Rice with vegetables',
  grams: 150,
  kcal: 300,
  proteinG: 8,
  fatG: 6,
  carbsG: 36,
};

// Recalculates from the original values like the edit screen; an edit drops the badge (AC-2.9).
function Demo({
  dish,
  units,
  onDelete,
  onIllustration,
  mark,
  children,
  share,
  edible: initialEdible,
  drink: initialDrink,
  mayContain,
}: {
  dish: DishRowDish;
  units: Units;
  onDelete?: () => void;
  onIllustration?: () => void;
  mark?: ComponentProps<typeof DishRow>['mark'];
  children?: ComponentProps<typeof DishRow>['children'];
  /** A package share instead of grams (OCT-389). */
  share?: { product: Product; amount: Amount };
  /** Gross → edible (ADR-0039 §5): a weight edit unlinks, «Restore» relinks. */
  edible?: ComponentProps<typeof DishRow>['edible'];
  /** The «Drink ↔ Food» chip (OCT-147 4.5); a tap switches it. None: no chip. */
  drink?: boolean;
  mayContain?: ComponentProps<typeof DishRow>['mayContain'];
}) {
  const [drink, setDrink] = useState(initialDrink);
  const [row, setRow] = useState(dish);
  const [edible, setEdible] = useState(initialEdible);
  const [amount, setAmount] = useState(share?.amount);
  const original = { ...dish, grams: dish.grams ?? 1 };
  return (
    <DishRow
      dish={row}
      units={units}
      onGramsChange={(grams) => {
        setEdible((e) => e && { ...e, unlinked: true });
        setRow(
          grams === null
            ? { ...row, grams: null }
            : { ...scaleItem(original, grams), confidence: undefined },
        );
      }}
      edible={edible}
      onRelink={() => {
        if (!edible) return;
        setEdible({ ...edible, unlinked: false });
        setRow({
          ...scaleItem(original, edibleGrams(edible.grossG, edible.pct)),
          confidence: undefined,
        });
      }}
      onEdit={() => {}}
      onDelete={onDelete}
      onIllustration={onIllustration}
      mark={mark}
      mayContain={mayContain}
      kind={
        drink === undefined
          ? undefined
          : { drink, onToggle: () => setDrink(!drink) }
      }
      share={
        share &&
        amount && {
          product: share.product,
          amount,
          onChange: (a) => {
            setAmount(a);
            setRow({
              ...scaleItem(original, amountGrams(share.product, a)),
              confidence: undefined,
            });
          },
        }
      }
    >
      {children}
    </DishRow>
  );
}

const meta = {
  title: 'UI/DishRow',
  component: Demo,
  args: {
    dish: { ...rice, source: 'ai', confidence: 0.6 },
    units: 'metric',
    onDelete: fn(),
  },
  argTypes: { units: { control: 'inline-radio', options: ['metric', 'us'] } },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AiMedium: Story = {};
export const AiExact: Story = {
  args: {
    dish: {
      name: 'Boiled eggs, 3',
      grams: 150,
      kcal: 233,
      proteinG: 19,
      fatG: 16,
      carbsG: 1,
      source: 'ai',
      confidence: 0.98,
    },
  },
};
export const AiHigh: Story = {
  args: { dish: { ...rice, source: 'ai', confidence: 0.88 } },
};
export const AiLow: Story = {
  args: { dish: { ...rice, source: 'ai', confidence: 0.3 } },
};
export const Manual: Story = { args: { dish: { ...rice, source: 'manual' } } };
export const History: Story = {
  args: { dish: { ...rice, source: 'history' } },
};
/** Weight field empty: danger border and hint, numbers stay as last valid. */
/** Package numbers (OCT-313 §2): a source badge in place of the confidence one. */
export const Barcode: Story = {
  args: { dish: { ...rice, name: 'Greek yogurt 2%', source: 'barcode' } },
};
export const BarcodeDark: Story = { ...Barcode, globals: { theme: 'dark' } };
export const Label: Story = {
  args: { dish: { ...rice, name: 'Granola bar', source: 'label' } },
};
export const LabelDark: Story = { ...Label, globals: { theme: 'dark' } };
export const Mine: Story = {
  args: {
    dish: { ...rice, name: 'Home kefir', source: 'barcode', mine: true },
  },
};
export const MineDark: Story = { ...Mine, globals: { theme: 'dark' } };
export const WeightError: Story = {
  args: { dish: { ...rice, grams: null, source: 'ai', confidence: 0.6 } },
};
export const Ounces: Story = { args: { units: 'us' } };
export const LongName: Story = {
  args: {
    dish: {
      ...rice,
      name: 'Chicken breast fillet baked with herbs, lemon and garlic sauce',
      source: 'ai',
      confidence: 0.3,
    },
  },
  globals: { viewport: { value: 'iphoneSE' } },
};

/** Root font at 150 %, as with large text in the browser; reset on leaving the story. */
function LargeText({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = '';
    };
  }, []);
  return children;
}

/** OCT-1005, OCT-1058: 320 px, 150 % text, 1 234 kcal — the name takes the row, kcal drops under it. */
const narrow = (
  name: string,
  theme: string,
  illustration?: DishRowDish['illustration'],
) =>
  ({
    args: {
      dish: {
        ...rice,
        name,
        kcal: 1234,
        source: 'ai',
        illustration,
      },
    },
    globals: { viewport: { value: 'phone320' }, theme },
    decorators: [(S) => <LargeText>{S()}</LargeText>],
    play: async ({ canvasElement }) => {
      await waitFor(() => {
        const head = canvasElement.querySelector('.dish-row__head')!;
        const nameBox = head
          .querySelector('.dish-row__name')!
          .getBoundingClientRect();
        const kcal = head.querySelector('.dish-row__kcal')!;
        expect(kcal.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          nameBox.bottom,
        );
        expect(nameBox.width).toBe(head.getBoundingClientRect().width);
        const root = document.documentElement;
        expect(root.scrollWidth).toBe(root.clientWidth);
      });
    },
  }) satisfies Story;

/** Edge names: 80 characters, and a 40-character word without spaces. */
const NAME_80 =
  'Chicken breast fillet baked with herbs, lemon, garlic sauce and roasted potatoes';
const WORD_40 = 'Fortydaysofbreakfastwithoutasinglemissed';
export const Narrow320LargeText: Story = narrow(NAME_80, 'light');
export const Narrow320LargeTextDark: Story = narrow(NAME_80, 'dark');
export const Narrow320LongWord: Story = narrow(`${WORD_40} soup`, 'light');
export const Narrow320LongWordDark: Story = narrow(`${WORD_40} soup`, 'dark');
export const Narrow320Illustration: Story = narrow(
  NAME_80,
  'light',
  'poultry-breast',
);
export const Narrow320IllustrationDark: Story = narrow(
  NAME_80,
  'dark',
  'poultry-breast',
);

/** Just kcal: no weight, no edit, only delete (OCT-644). */
const dinner = {
  name: 'Cafe dinner',
  grams: null,
  kcal: 850,
  proteinG: 30,
  fatG: 40,
  carbsG: 90,
  source: 'quick' as const,
};
export const Quick: Story = { args: { dish: dinner } };
export const QuickDark: Story = { ...Quick, globals: { theme: 'dark' } };
export const QuickDesktop: Story = {
  ...Quick,
  globals: { viewport: { value: 'desktop' } },
};
export const QuickDesktopDark: Story = {
  ...Quick,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** No label: «Quick entry». */
export const QuickUntitled: Story = {
  args: { dish: { ...dinner, name: '' } },
};
export const Dark: Story = { globals: { theme: 'dark' } };
export const ErrorDark: Story = { ...WeightError, globals: { theme: 'dark' } };
export const Russian: Story = {
  args: {
    dish: {
      ...rice,
      name: 'Рис с овощами',
      source: 'ai',
      confidence: 0.3,
    },
  },
  globals: { locale: 'ru' },
};
/** §5: trash next to the pencil; on the phone swipe left (touch) or Tab to «Delete». */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** OCT-33: the illustration matched from the name, left of name and macros. */
export const Illustration: Story = {
  args: {
    dish: { ...rice, source: 'ai', confidence: 0.6, illustration: 'grains' },
  },
};
/** On the edit screen: a button with a pencil dot opens «Dish picture» (OCT-33 3.2). */
export const IllustrationEditable: Story = {
  args: { ...Illustration.args, onIllustration: fn() },
};
export const IllustrationEditableDark: Story = {
  ...IllustrationEditable,
  globals: { theme: 'dark' },
};
export const IllustrationDark: Story = {
  ...Illustration,
  globals: { theme: 'dark' },
};
export const IllustrationLongName: Story = {
  args: { dish: { ...LongName.args!.dish!, illustration: 'poultry-breast' } },
  globals: { viewport: { value: 'iphoneSE' } },
};
export const IllustrationDesktop: Story = {
  ...Illustration,
  globals: { viewport: { value: 'desktop' } },
};
/** After «Refine» (OCT-234 C.1): a new dish — accent-soft row and a filled «new». */
export const MarkNew: Story = { args: { mark: { kind: 'new' } } };
export const MarkNewDark: Story = { ...MarkNew, globals: { theme: 'dark' } };
/** A changed dish: outlined «changed» and the weight it had. */
export const MarkChanged: Story = {
  args: { mark: { kind: 'changed', name: rice.name, grams: 300 } },
};
export const MarkChangedDark: Story = {
  ...MarkChanged,
  globals: { theme: 'dark' },
};
/** Renamed by the AI: «was» shows the old name. */
export const MarkRenamed: Story = {
  args: {
    mark: { kind: 'changed', name: 'Sweet potato', grams: 150 },
    dish: { ...rice, source: 'ai', confidence: 0.6, illustration: 'grains' },
  },
};
export const MarkRenamedDark: Story = {
  ...MarkRenamed,
  globals: { theme: 'dark' },
};
/** A long old name takes its own line under the stepper, two lines at most (C.1). */
export const MarkRenamedLong: Story = {
  args: {
    mark: {
      kind: 'changed',
      name: 'Roasted sweet potato with rosemary and olive oil',
      grams: 150,
    },
  },
};
export const MarkRenamedLongDark: Story = {
  ...MarkRenamedLong,
  globals: { theme: 'dark' },
};
/** A 320 px phone: no room beside the stepper, «was» takes a line under it. */
export const MarkChangedNarrow: Story = {
  ...MarkChanged,
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
};
export const MarkChangedNarrowDark: Story = {
  ...MarkChangedNarrow,
  globals: { theme: 'dark' },
};
/** An answer chip (OCT-234 H.2): same weight, other numbers — «was» shows the old kcal; the question under the weight. */
export const MarkKcalWithQuestion: Story = {
  args: {
    mark: { kind: 'changed', name: rice.name, grams: 150, kcal: 420 },
    children: (
      <AiQuestion
        text="What’s in it?"
        options={[{ label: 'Oil' }, { label: 'No oil' }]}
        guess={0}
        chosen={1}
        onChoose={fn()}
        onOther={fn()}
      />
    ),
  },
};
export const MarkKcalWithQuestionDark: Story = {
  ...MarkKcalWithQuestion,
  globals: { theme: 'dark' },
};
/** OCT-383 1.1: another barcode read on the package, the sheet offers it. */
export const OtherBarcode: Story = {
  args: {
    dish: { ...rice, name: 'Iced lemon tea', source: 'barcode', check: true },
  },
};
export const OtherBarcodeDark: Story = {
  ...OtherBarcode,
  globals: { theme: 'dark' },
};

/** OCT-389: a barcode dish counted in shares of its package: «1 pack · 200 g», ± in the mode. */
const cookies: Product = {
  code: '4607012345678',
  name: 'Oat cookies',
  brand: null,
  kcal100: 440,
  protein100: 6,
  fat100: 16,
  carbs100: 68,
  per: 'g',
  servingG: 30,
  servingText: null,
  packG: 200,
  pieces: 12,
};
const cookieDish = {
  name: 'Oat cookies',
  grams: 200,
  kcal: 880,
  proteinG: 12,
  fatG: 32,
  carbsG: 136,
  source: 'barcode',
} as const;
export const SharePack: Story = {
  args: {
    dish: cookieDish,
    share: { product: cookies, amount: { mode: 'pack', value: 1 } },
  },
};
export const SharePackDark: Story = {
  ...SharePack,
  globals: { theme: 'dark' },
};
/** Repeat scan: the remembered «2 of 12», tagged «same as last time» until changed. */
const last = { mode: 'piece', value: 2 } as const;
const piecesArgs = {
  dish: { ...cookieDish, ...scaleItem(cookieDish, 33.3) },
  share: { product: { ...cookies, last }, amount: last },
};
export const SharePiecesLast: Story = { args: piecesArgs };
export const SharePiecesLastDark: Story = {
  args: piecesArgs,
  globals: { theme: 'dark' },
};
export const SharePiecesRussian: Story = {
  args: piecesArgs,
  globals: { locale: 'ru' },
};
export const ShareDesktop: Story = {
  ...SharePack,
  globals: { viewport: { value: 'desktop' } },
};
/** A drink: ml, fl oz in the US system (ADR-0038 §4). */
const juice = {
  ...rice,
  name: 'Orange juice',
  grams: 500,
  kcal: 225,
  proteinG: 4,
  fatG: 1,
  carbsG: 50,
  unit: 'ml',
  source: 'barcode',
} as const;
export const Millilitres: Story = { args: { dish: juice } };
/** OCT-1448: another drink in another cup — both the name and the volume it had. */
export const MarkDrink: Story = {
  args: {
    mark: { kind: 'changed', name: 'Cappuccino', grams: 220 },
    dish: { ...juice, grams: 160 },
  },
};
export const MarkDrinkDark: Story = {
  ...MarkDrink,
  globals: { theme: 'dark' },
};
export const MillilitresDark: Story = {
  ...Millilitres,
  globals: { theme: 'dark' },
};
export const FluidOunces: Story = { args: { dish: juice, units: 'us' } };
export const FluidOuncesDark: Story = {
  ...FluidOunces,
  globals: { theme: 'dark' },
};

const sapodilla = {
  name: 'Sapodilla',
  grams: 617.6,
  kcal: 513,
  proteinG: 2.7,
  fatG: 6.8,
  carbsG: 123,
  source: 'ai' as const,
  confidence: 0.8,
};
const gross = { grossG: 772, pct: 80, key: 'sapodilla' };
/** ADR-0039 §5: «772 g with skin → edible 618 g · 80% · USDA». */
export const EdibleRef: Story = {
  args: { dish: sapodilla, edible: { ...gross, source: 'ref' } },
};
export const EdibleRefDark: Story = {
  ...EdibleRef,
  globals: { theme: 'dark' },
};
export const EdibleAi: Story = {
  args: { dish: sapodilla, edible: { ...gross, source: 'ai' } },
};
export const EdibleAiDark: Story = { ...EdibleAi, globals: { theme: 'dark' } };
/** The user's share from «How much is edible?». */
export const EdibleMine: Story = {
  args: {
    dish: { ...sapodilla, grams: 579, kcal: 480.6 },
    edible: { ...gross, pct: 75, source: 'ai', chosen: true },
  },
};
export const EdibleMineDark: Story = {
  ...EdibleMine,
  globals: { theme: 'dark' },
};
/** Grams set by hand: «Weight set by hand · was 772 g with skin» and «Restore». */
export const EdibleManual: Story = {
  args: {
    dish: { ...sapodilla, grams: 500, kcal: 415.4 },
    edible: { ...gross, source: 'ref', unlinked: true },
  },
};
export const EdibleManualDark: Story = {
  ...EdibleManual,
  globals: { theme: 'dark' },
};
export const EdibleRussian: Story = {
  args: {
    dish: { ...sapodilla, name: 'Саподилла' },
    edible: { ...gross, source: 'ref' },
  },
  globals: { locale: 'ru' },
};
export const EdibleManualRussian: Story = {
  ...EdibleManual,
  args: {
    ...EdibleManual.args,
    dish: { ...sapodilla, grams: 500, kcal: 415.4, name: 'Саподилла' },
  },
  globals: { locale: 'ru' },
};
export const EdibleOunces: Story = {
  ...EdibleRef,
  args: { ...EdibleRef.args, units: 'us' },
};
/** The gross word follows the key: «in shell», «on the bone», «on the cob» (OCT-420 `gross_kind`). */
export const EdibleInShell: Story = {
  args: {
    dish: { ...sapodilla, name: 'Walnuts', grams: 90 },
    edible: { grossG: 200, pct: 45, key: 'walnut_in_shell', source: 'ref' },
  },
};
export const EdibleOnTheBoneRussian: Story = {
  args: {
    dish: { ...sapodilla, name: 'Куриная ножка', grams: 730 },
    edible: { grossG: 1000, pct: 73, key: 'chicken_leg', source: 'ref' },
  },
  globals: { locale: 'ru' },
};
export const EdibleOnTheBoneManualDark: Story = {
  args: {
    dish: { ...sapodilla, name: 'Chicken leg', grams: 700 },
    edible: {
      grossG: 1000,
      pct: 73,
      key: 'chicken_leg',
      source: 'ref',
      unlinked: true,
    },
  },
  globals: { theme: 'dark' },
};
/** No grams yet: the share line hides instead of «edible 0 g». */
export const EdibleNoGrams: Story = {
  args: {
    dish: { ...sapodilla, grams: 0, kcal: 0 },
    edible: { ...gross, source: 'ref' },
  },
};

const latte: DishRowDish = {
  name: 'Latte',
  grams: 250,
  unit: 'ml',
  kcal: 120,
  proteinG: 6,
  fatG: 5,
  carbsG: 10,
  source: 'ai',
  confidence: 0.8,
  illustration: 'coffee',
};
/** A drink from the photo: saved as a drink entry; a tap on the chip makes it food (OCT-147 4.5). */
export const Drink: Story = { args: { dish: latte, drink: true } };
export const DrinkDark: Story = { ...Drink, globals: { theme: 'dark' } };
/** The chip switched: saved with the meal; a tap makes it a drink again. */
export const DrinkAsFood: Story = { args: { dish: latte, drink: false } };
export const DrinkAsFoodDark: Story = {
  ...DrinkAsFood,
  globals: { theme: 'dark' },
};
export const DrinkRussian: Story = {
  args: { dish: { ...latte, name: 'Латте' }, drink: true },
  globals: { locale: 'ru' },
};
/** A serving from cooked leftovers (OCT-629 3.5): «from cooked» with a pot. */
export const FromCooked: Story = {
  args: {
    dish: { ...rice, name: 'Homemade pilaf', source: 'recipe', readyDishId: 7 },
  },
};
export const FromCookedDark: Story = {
  ...FromCooked,
  globals: { theme: 'dark' },
};
export const FromCookedDesktop: Story = {
  ...FromCooked,
  globals: { viewport: { value: 'desktop' } },
};
export const FromCookedDesktopDark: Story = {
  ...FromCooked,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** OCT-705: «May contain» right under the name, also beside the illustration. */
export const MayContain: Story = {
  args: {
    dish: { ...rice, source: 'ai', confidence: 0.6, illustration: 'grains' },
    mayContain: { items: ['dairy'], allergy: false },
  },
};
export const MayContainDark: Story = {
  ...MayContain,
  globals: { theme: 'dark' },
};
export const MayContainAllergyRussian: Story = {
  args: {
    dish: { ...rice, name: 'Рис с овощами', source: 'ai', confidence: 0.6 },
    mayContain: { items: ['eggs', 'gluten', 'арахис'], allergy: true },
  },
  globals: { locale: 'ru' },
};
export const MayContainAllergyRussianDark: Story = {
  ...MayContainAllergyRussian,
  globals: { locale: 'ru', theme: 'dark' },
};

/** OCT-1358: 320 px, 200 % text, five digits of kcal: the unit goes under the whole number. */
export const FiveDigits320LargestText: Story = {
  args: {
    dish: { ...rice, kcal: 12690, source: 'ai', illustration: 'grains' },
  },
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    const kcal = await canvas.findByText(/^12[,\s]690\s(kcal|ккал)$/);
    await expect(pastBox(canvasElement, '.dish-row__head')).toEqual([]);
    await expect(brokenNumbers(kcal)).toEqual([]);
  },
};
export const FiveDigits320LargestTextRussian: Story = {
  ...FiveDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1437: «−», «+» and the pencil never overlap and stay in the row; the share's text stays whole in its box. */
const weightRowFits = async (root: HTMLElement) => {
  await waitFor(() =>
    expect(root.querySelector('.dish-row__edit')).not.toBeNull(),
  );
  await expect(overlapping(root, '.stepper__button, .dish-row__edit')).toEqual(
    [],
  );
  await expect(pastBox(root, '.dish-row')).toEqual([]);
  const share = root.querySelector('.dish-row__share');
  if (!share) return;
  const box = share.getBoundingClientRect();
  const text = textRect(share);
  await expect(text.top).toBeGreaterThanOrEqual(box.top);
  await expect(text.bottom).toBeLessThanOrEqual(box.bottom);
  await expect(brokenWords(share)).toEqual([]);
};
const ru320 = { viewport: { value: 'phone320' }, locale: 'ru' };

/** 200 % text: no room beside the stepper, the pencil takes the next line. */
export const Weight320LargestText: Story = {
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) => weightRowFits(canvasElement),
};
export const Weight320LargestTextRussian: Story = {
  ...Weight320LargestText,
  globals: ru320,
};
export const Share320LargestText: Story = {
  ...Weight320LargestText,
  args: SharePack.args,
};
export const Share320LargestTextRussian: Story = {
  ...Share320LargestText,
  globals: ru320,
};
/** The longest share: its box takes a line above the buttons. */
export const ShareServings320LargestText: Story = {
  ...Weight320LargestText,
  args: {
    dish: { ...cookieDish, ...scaleItem(cookieDish, 45) },
    share: { product: cookies, amount: { mode: 'serving', value: 1.5 } },
  },
};
export const ShareServings320LargestTextRussian: Story = {
  ...ShareServings320LargestText,
  globals: ru320,
};

/** Normal text in the narrowest row, 248 px inside: the pencil stays beside the stepper. */
const oneLine = (args: Story['args']): Story => ({
  args,
  globals: { viewport: { value: 'phone320' } },
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await weightRowFits(canvasElement);
    const top = (selector: string) =>
      canvasElement.querySelector(selector)!.getBoundingClientRect().top;
    // Two lines in the share's box centre the buttons a little lower than the pencil.
    await expect(
      Math.abs(top('.dish-row__edit') - top('.stepper__button')),
    ).toBeLessThan(22);
  },
});
export const Weight320: Story = oneLine({});
/** The share's text takes two lines instead. */
export const Share320: Story = oneLine(SharePack.args);
export const Share320Russian: Story = { ...Share320, globals: ru320 };
export const Share320Dark: Story = {
  ...Share320,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
export const RenamedLongWord320: Story = oneLine({
  mark: { kind: 'changed', name: WORD_40, grams: 150 },
});
/** «Refine» took the row out of a dish with parts (OCT-1461). */
const takenOut = (from: string) => ({
  mark: { kind: 'changed' as const, name: rice.name, grams: 150, from },
});
export const TakenOut: Story = { args: takenOut('Siomay') };
export const TakenOutDark: Story = {
  ...TakenOut,
  globals: { theme: 'dark' },
};
export const TakenOutRussian: Story = {
  ...TakenOut,
  globals: { locale: 'ru' },
};
export const TakenOutLong320: Story = oneLine(takenOut(NAME_80));
export const TakenOutLongWord320Russian: Story = {
  ...oneLine(takenOut(WORD_40)),
  globals: ru320,
};
export const TakenOutLongWord320LargestText: Story = {
  ...Weight320LargestText,
  args: takenOut(WORD_40),
};
export const Edible320: Story = oneLine(EdibleRef.args);
export const EdibleManual320Russian: Story = {
  ...oneLine(EdibleManualRussian.args),
  globals: ru320,
};

/** OCT-1438: 200 % text: the grams field shows four digits and the unit whole, above the buttons. */
export const FourDigits320LargestText: Story = {
  ...Weight320LargestText,
  args: { dish: { ...rice, source: 'manual', grams: 5000 } },
  play: async ({ canvasElement }) => {
    await weightRowFits(canvasElement);
    await expect(cutValues(canvasElement, '.stepper__input')).toEqual([]);
    await expect(pastBox(canvasElement, '.stepper__box')).toEqual([]);
  },
};
export const FourDigits320LargestTextRussian: Story = {
  ...FourDigits320LargestText,
  globals: ru320,
};
export const FourDigits320LargerText: Story = {
  ...FourDigits320LargestText,
  decorators: [largerText],
};
export const FourDigits320LargeText: Story = {
  ...FourDigits320LargestText,
  decorators: [largeText],
};
/** The longest unit. */
export const FluidOunces320LargestText: Story = {
  ...FourDigits320LargestText,
  args: { dish: { ...juice, source: 'manual', grams: 5000 }, units: 'us' },
};
export const FluidOunces320LargeText: Story = {
  ...FluidOunces320LargestText,
  decorators: [largeText],
};
/** Normal text: the field keeps its width between the buttons. */
export const FourDigits320: Story = {
  ...oneLine({ dish: { ...rice, source: 'manual', grams: 5000 } }),
  play: async ({ canvasElement }) => {
    await weightRowFits(canvasElement);
    const box = canvasElement
      .querySelector('.stepper__box')!
      .getBoundingClientRect();
    const less = canvasElement
      .querySelector('.stepper__button')!
      .getBoundingClientRect();
    await expect(Math.round(box.width)).toBe(96);
    await expect(box.left).toBeGreaterThan(less.right);
  },
};
