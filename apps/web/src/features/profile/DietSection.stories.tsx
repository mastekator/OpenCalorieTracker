import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText, pastWindow } from '../../../.storybook/largeText';
import { NO_DIET, type Diet } from '@oct/shared';
import { DietSection } from './DietSection';
import './ProfileForm.css';

// `offline` stands for the profile's disabled fieldset (P.7).
function Demo({
  initial,
  aiEnabled,
  offline = false,
}: {
  initial: Diet;
  aiEnabled: boolean;
  offline?: boolean;
}) {
  const [diet, setDiet] = useState(initial);
  return (
    <fieldset disabled={offline} style={{ border: 0, padding: 0, margin: 0 }}>
      <DietSection value={diet} onChange={setDiet} aiEnabled={aiEnabled} />
    </fieldset>
  );
}

const chosen: Diet = {
  type: 'vegetarian',
  avoid: ['gluten_free'],
  custom: 'no pork or mushrooms',
};

const meta = {
  title: 'Screens/Profile/DietSection',
  component: Demo,
  args: { initial: NO_DIET, aiEnabled: true },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** P.1: nothing chosen, no «fill in». */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: { theme: 'dark' } };
/** P.2–P.3: type with its meaning, extras, own text. */
export const Chosen: Story = { args: { initial: chosen } };
export const ChosenDark: Story = {
  args: { initial: chosen },
  globals: { theme: 'dark' },
};
export const ChosenRussian: Story = {
  args: { initial: { ...chosen, custom: 'не ем свинину и грибы' } },
  globals: { locale: 'ru' },
};
/** P.4: the counter from 80 characters. */
export const NearLimit: Story = {
  args: {
    initial: {
      ...chosen,
      custom:
        'no pork or mushrooms, nuts only in baking; no peanuts at all, not even traces — allergy',
    },
  },
};
/** P.6: no AI, the note without the provider. */
export const NoAi: Story = { args: { aiEnabled: false } };
/** P.7: offline, read only. */
export const Offline: Story = { args: { initial: chosen, offline: true } };
export const OfflineDark: Story = {
  args: { initial: chosen, offline: true },
  globals: { theme: 'dark' },
};
/** D.1: chips wrap across the left column. */
export const Desktop: Story = {
  args: { initial: chosen },
  globals: { viewport: { value: 'desktop' } },
};

/** The chips at 320 px with text at 175 %: they wrap, none runs past the window (OCT-1182). */
export const Chosen320LargeText: Story = {
  args: { initial: chosen },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll('.choice-chips__chip').length,
      ).toBeGreaterThan(0),
    );
    await expect(pastWindow(canvasElement, '.choice-chips *')).toEqual([]);
  },
};
export const Chosen320LargeTextRussian: Story = {
  ...Chosen320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
