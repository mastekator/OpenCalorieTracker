import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AiQuestion } from './AiQuestion';

/** Tapping works, as on the edit screen. */
function Demo(props: ComponentProps<typeof AiQuestion>) {
  const [chosen, setChosen] = useState(props.chosen);
  return (
    <AiQuestion
      {...props}
      chosen={chosen}
      onChoose={(i) => {
        setChosen(i);
        props.onChoose(i);
      }}
    />
  );
}

const meta = {
  title: 'UI/AiQuestion',
  component: AiQuestion,
  render: (args) => <Demo {...args} />,
  args: {
    text: 'What’s the salad dressing?',
    options: [
      { label: 'Mayo' },
      { label: 'Yogurt' },
      { label: 'Oil' },
      { label: 'No dressing' },
    ],
    guess: 0,
    onChoose: fn(),
    onOther: fn(),
  },
} satisfies Meta<typeof AiQuestion>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** H.1: the AI's guess checked, nothing answered yet. */
export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
/** H.2: «Yogurt» tapped. */
export const Answered: Story = { args: { chosen: 1 } };
export const AnsweredDark: Story = { args: { chosen: 1 }, globals: dark };
/** H.8: offline — the options work, «Other…» says why it waits. */
const offline = { otherOff: 'Needs a connection' };
export const OtherOff: Story = { args: offline };
export const OtherOffDark: Story = { args: offline, globals: dark };
/** Long texts wrap, never cut. */
const long = {
  text: 'Was the cheesecake baked with full-fat cream cheese or a lighter cottage cheese and yogurt base?',
  options: [
    { label: 'Classic, full-fat cream cheese' },
    { label: 'Light, cottage cheese and Greek yogurt' },
  ],
};
export const LongTexts: Story = { args: long };
export const LongTextsDark: Story = { args: long, globals: dark };
/** OCT-352 3.1, OCT-1566: the user's recipe — a chef's hat, whose it is and its kcal per 100 g. */
const recipe = {
  text: 'Is it your recipe?',
  options: [
    {
      label: 'My cheesecake',
      hint: 'My recipe\u00a0· 160\u00a0kcal/100\u00a0g',
      icon: 'recipe' as const,
    },
    {
      label: 'Light cheesecake',
      hint: 'My recipe\u00a0· 160\u00a0kcal/100\u00a0g',
      icon: 'recipe' as const,
    },
    { label: 'Regular cheesecake' },
  ],
  guess: 2,
};
export const Recipe: Story = { args: recipe };
export const RecipeDark: Story = { args: recipe, globals: dark };
export const RecipeChosen: Story = { args: { ...recipe, chosen: 0 } };
export const RecipeChosenDark: Story = {
  args: { ...recipe, chosen: 0 },
  globals: dark,
};
/** OCT-1566: four dishes of one name; the second line tells whose each is. */
const sharedOf = (name: string, who: string) => ({
  text: 'What is it?',
  options: [
    {
      label: name,
      hint: 'My recipe\u00a0· 166\u00a0kcal/100\u00a0g',
      icon: 'recipe' as const,
    },
    {
      label: name,
      hint: `Author: ${who}\u00a0· 181\u00a0kcal/100\u00a0g`,
      icon: 'recipe' as const,
    },
    {
      label: name,
      hint: 'From cooked\u00a0· yesterday',
      whose: `Fridge: ${who}`,
      spoken: `${name}, from cooked, yesterday, fridge: ${who}`,
      icon: 'pot' as const,
    },
    { label: name, hint: 'From the photo' },
  ],
  guess: 3,
});
const shared = sharedOf('Homemade pilaf', 'Anna');
export const Shared: Story = { args: shared };
export const SharedDark: Story = { args: shared, globals: dark };
export const SharedChosen: Story = { args: { ...shared, chosen: 2 } };
export const SharedChosenDark: Story = {
  args: { ...shared, chosen: 2 },
  globals: dark,
};
/** A one-line option keeps its height beside one of three lines. */
const mixed = { ...shared, options: [...shared.options, { label: 'Plov' }] };
export const SharedMixed: Story = { args: mixed };
export const SharedMixedDark: Story = { args: mixed, globals: dark };
/** OCT-1448: the user's own drink with the volume it logs; the app's question has no «Other…». */
const own = {
  text: 'What is it?',
  options: [
    {
      label: 'Magic coffee',
      hint: 'My drink\u00a0· 160\u00a0ml',
      spoken: 'Magic coffee, my drink, 160\u00a0ml',
      icon: 'own' as const,
    },
    { label: 'Cappuccino' },
    { label: 'Latte' },
  ],
  guess: 1,
};
export const OwnDrink: Story = { args: own };
export const OwnDrinkDark: Story = { args: own, globals: dark };
export const OwnDrinkChosen: Story = { args: { ...own, chosen: 0 } };
export const OwnDrinkChosenDark: Story = {
  args: { ...own, chosen: 0 },
  globals: dark,
};
const app = {
  text: 'Is this your drink?',
  app: true,
  options: [
    { ...own.options[0]!, label: 'Iced Americano' },
    {
      label: 'Iced Americano',
      hint: 'From the photo\u00a0· 300\u00a0ml',
      spoken: 'Iced Americano, from the photo, 300\u00a0ml',
    },
  ],
  guess: 1,
};
export const App: Story = { args: app };
export const AppDark: Story = { args: app, globals: dark };
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
