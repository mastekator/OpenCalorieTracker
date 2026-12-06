import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn, userEvent, within } from 'storybook/test';
import { FORM, LEFT, own } from './fixtures';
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
const desktop = { viewport: { value: 'desktop' } };

/** D: opened; «From your dishes» at once, the omelette over fat as «+15». */
export const Opened: Story = {};
export const OpenedDark: Story = { globals: dark };
export const OpenedDesktop: Story = { globals: desktop };
export const OpenedDesktopDark: Story = { globals: { ...dark, ...desktop } };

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
  args: { remaining: { kcal: 540 }, own: own({ kcal: 540 }) },
};
export const KcalOnlyDark: Story = { ...KcalOnly, globals: dark };

/** F: typing a wish on the phone folds «From your dishes». */
export const Typing: Story = {
  args: {
    form: { mealType: 'dinner', chips: ['noCook'], wish: 'chicken and rice' },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('textbox', { name: /^(Wish|Пожелание)$/ }),
    );
  },
};
export const TypingDark: Story = { ...Typing, globals: dark };
