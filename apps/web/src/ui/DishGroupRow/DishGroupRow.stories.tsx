import { useState, type ComponentProps } from 'react';
import { expect, fn } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  brokenNumbers,
  cutValues,
  largerText,
  largestText,
  overlapping,
  pastBox,
  swipeOpen,
} from '../../../.storybook/largeText';
import { LONG_NAME, LONG_WORD } from '../../features/meals/parts.fixtures';
import { AiQuestion } from '../AiQuestion/AiQuestion';
import { DishGroupHint } from '../DishGroupHint/DishGroupHint';
import { DishRow } from '../DishRow/DishRow';
import { DishGroupRow } from './DishGroupRow';

type Props = ComponentProps<typeof DishGroupRow>;

const part = (name: string, grams: number, kcal: number) => (
  <li key={name}>
    <DishRow
      dish={{
        name,
        grams,
        kcal,
        proteinG: 5,
        fatG: 1,
        carbsG: 51,
        source: 'ai',
        confidence: 0.6,
        illustration: 'grains',
      }}
      units="metric"
      onGramsChange={fn()}
      onEdit={fn()}
      onDelete={fn()}
      onIllustration={fn()}
    />
  </li>
);

function Demo({ open: initial, ...props }: Props) {
  const [open, setOpen] = useState(initial);
  return (
    <DishGroupRow
      {...props}
      open={open}
      onToggle={() => setOpen(!open)}
      onQuestions={() => setOpen(true)}
    />
  );
}

const meta = {
  title: 'UI/DishGroupRow',
  component: DishGroupRow,
  parameters: { layout: 'padded' },
  render: (args) => <Demo {...args} />,
  args: {
    dish: {
      name: 'Rice with chicken and fried egg',
      grams: 400,
      kcal: 681,
      proteinG: 32,
      fatG: 29,
      carbsG: 73,
      illustration: 'poultry',
      confidence: 0.6,
    },
    parts: 2,
    questions: 0,
    units: 'metric',
    weight: { grams: 400, limits: { min: 1, max: 9090 } },
    onGramsChange: fn(),
    onEdit: fn(),
    onDelete: fn(),
    onIllustration: fn(),
    open: false,
    onToggle: fn(),
    onQuestions: fn(),
    children: [
      part('Steamed rice', 180, 234),
      part('Crispy fried chicken pieces', 220, 447),
    ],
  },
} satisfies Meta<typeof DishGroupRow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };

export const Folded: Story = {};
export const FoldedDark: Story = { globals: dark };
export const FoldedRussian: Story = { globals: ru };
export const Open: Story = { args: { open: true } };
export const OpenDark: Story = { args: { open: true }, globals: dark };
export const OpenRussian: Story = { args: { open: true }, globals: ru };
export const OpenDesktop: Story = {
  args: { open: true },
  globals: { viewport: { value: 'desktop' } },
};

const full = {
  questions: 2,
  mayContain: { items: ['dairy', 'peanuts'], allergy: true },
};
/** Questions wait, a part may contain what the user avoids. */
export const Questions: Story = { args: full };
export const QuestionsDark: Story = { args: full, globals: dark };
export const QuestionsRussian: Story = { args: full, globals: ru };
/** «Check» is stronger than «approx.». */
export const Check: Story = {
  args: { dish: { ...meta.args.dish, confidence: 0.3 } },
};
/** After «Refine» changed a part of the folded dish. */
export const Changed: Story = { args: { mark: 'changed' } };
export const ChangedDark: Story = { args: { mark: 'changed' }, globals: dark };
export const New: Story = { args: { mark: 'new' } };
/** «Refine» put the dish together: said open too. */
export const Joined: Story = { args: { change: {}, open: true } };
/** «Refine» gave the dish another name (OCT-1461). */
export const Renamed: Story = { args: { change: { was: 'Siomay' } } };
export const RenamedDark: Story = { ...Renamed, globals: dark };
export const RenamedRussian: Story = { ...Renamed, globals: ru };
export const RenamedOpen: Story = {
  args: { change: { was: 'Siomay' }, open: true },
};
export const RenamedOpenDark: Story = { ...RenamedOpen, globals: dark };

const fits: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByRole('button', { name: /10 (parts|частей)/ });
  await expect(pastBox(canvasElement, '.dish-group')).toEqual([]);
};
const long = {
  ...full,
  parts: 10,
  dish: { ...meta.args.dish, name: LONG_NAME, grams: 4300, kcal: 12690 },
};
/** 320 px: 80 characters take two lines, five digits of kcal stay whole (E-10). */
export const Long320: Story = {
  args: long,
  globals: { viewport: { value: 'phone320' } },
  play: fits,
};
export const Long320Open: Story = {
  ...Long320,
  args: { ...long, open: true },
};
export const LongWord320: Story = {
  ...Long320,
  args: { ...long, dish: { ...long.dish, name: LONG_WORD } },
};
export const Long320LargeText: Story = {
  ...LongWord320,
  decorators: [largerText],
};
/** The old name of 80 characters or a word of 40 stays inside the row. */
export const RenamedLong320: Story = {
  ...Long320,
  args: { ...long, change: { was: `${LONG_NAME}.` } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(/^(was|было) /);
    await expect(pastBox(canvasElement, '.dish-group')).toEqual([]);
    const root = document.documentElement;
    await expect(root.scrollWidth).toBe(root.clientWidth);
  },
};
export const RenamedLongWord320: Story = {
  ...RenamedLong320,
  args: { ...long, change: { was: `${LONG_WORD}.` } },
};
export const RenamedLongWord320LargestTextRussian: Story = {
  ...RenamedLongWord320,
  globals: { viewport: { value: 'phone320' }, ...ru },
  decorators: [largestText],
};
/** 200 %: «2 questions» wraps inside its pill instead of running onto the chevron. */
export const Questions320LargestText: Story = {
  args: full,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /2 (parts|части)/ });
    await expect(
      pastBox(canvasElement, '.dish-group, .dish-group__asks'),
    ).toEqual([]);
  },
};
export const Questions320LargestTextRussian: Story = {
  ...Questions320LargestText,
  globals: { ...Questions320LargestText.globals, ...ru },
};

/** 200 %: the weight field, its error and the pencil stay inside the row. */
export const Weight320LargestTextRussian: Story = {
  args: {
    open: true,
    weight: { grams: 12000, limits: { min: 1, max: 9090 } },
  },
  globals: { viewport: { value: 'phone320' }, ...ru },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /2 (parts|части)/ });
    await expect(pastBox(canvasElement, '.dish-group')).toEqual([]);
  },
};

/** A swipe opens «Delete» of the whole dish; the parts stay in place. */
export const Swiped: Story = {
  args: { open: true },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /2 (parts|части)/ });
    if (innerWidth < 1024)
      await swipeOpen(
        canvasElement.querySelector<HTMLElement>('.dish-group-swipe')!,
        '.dish-row__delete',
      );
  },
};
export const SwipedDark: Story = { ...Swiped, globals: dark };

/** «What is it?» about the dish and «Same as last time» under the folded row (OCT-1427). */
const asked = (
  text: string,
  names: string[],
  recipe: string,
  date: string,
) => ({
  ...full,
  more: true,
  question: (
    <AiQuestion
      text={text}
      options={[
        ...names.map((label) => ({ label })),
        { label: recipe, hint: '160 kcal/100 g' },
      ]}
      guess={0}
      onChoose={fn()}
      onOther={fn()}
    />
  ),
  hint: (
    <DishGroupHint
      date={date}
      grams={430}
      kcal={690}
      units="metric"
      onApply={fn()}
      onKeep={fn()}
    />
  ),
});
const whatEn = asked(
  'What is it?',
  ['Nasi campur', 'Nasi kuning'],
  'My nasi campur',
  'Dec\u00a014',
);
const whatRu = asked(
  'Что это?',
  ['Наси чампур', 'Наси кунинг'],
  'Мой наси чампур',
  '14\u00a0дек.',
);
export const Whole: Story = { args: whatEn };
export const WholeDark: Story = { args: whatEn, globals: dark };
export const WholeRussian: Story = { args: whatRu, globals: ru };
export const WholeOpen: Story = { args: { ...whatEn, open: true } };
export const WholeOpenDark: Story = { ...WholeOpen, globals: dark };
/** 200 %: options of 80 characters and a word of 40 wrap inside their chips. */
export const WholeLong320LargestText: Story = {
  args: asked('Что это?', [LONG_NAME, LONG_WORD], LONG_NAME, '14\u00a0дек.'),
  globals: { viewport: { value: 'phone320' }, ...ru },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /2 (parts|части)/ });
    await expect(
      pastBox(
        canvasElement,
        '.dish-group, .dish-row__extra, .ai-question__chip, .dish-group-hint',
      ),
    ).toEqual([]);
  },
};

/** OCT-1358: 200 % text, five digits of kcal: the unit goes under the whole number. */
export const FiveDigits320LargestText: Story = {
  args: { dish: { ...meta.args.dish, grams: 4300, kcal: 12690 } },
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
  globals: { viewport: { value: 'phone320' }, ...ru },
};

/** OCT-1437: 200 % text, the open dish: «−», «+» and the pencil never overlap, in the parts too. */
export const Pencil320LargestText: Story = {
  args: { open: true },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: /2 (parts|части)/ });
    await expect(
      overlapping(canvasElement, '.stepper__button, .dish-row__edit'),
    ).toEqual([]);
    await expect(pastBox(canvasElement, '.dish-row__weight')).toEqual([]);
  },
};
export const Pencil320LargestTextRussian: Story = {
  ...Pencil320LargestText,
  globals: { viewport: { value: 'phone320' }, ...ru },
};

/** OCT-1438: 200 % text: the weight field shows four digits and the unit whole. */
export const FourDigits320LargestText: Story = {
  ...Pencil320LargestText,
  args: { open: true, weight: { grams: 5000, limits: { min: 1, max: 9090 } } },
  play: async (context) => {
    await Pencil320LargestText.play!(context);
    const root = context.canvasElement;
    await expect(cutValues(root, '.stepper__input')).toEqual([]);
    await expect(pastBox(root, '.stepper__box')).toEqual([]);
  },
};
export const FourDigits320LargestTextRussian: Story = {
  ...FourDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, ...ru },
};
