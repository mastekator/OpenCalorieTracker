import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { checkWords, largestText } from '../../../.storybook/largeText';
import { SAMPLES } from '../../demo/samples';
import { DemoSamplePicker } from './DemoSamplePicker';

/** The demo's camera (design OCT-204): five sample photos and the user's own. */
const meta = {
  title: 'UI/DemoSamplePicker',
  component: DemoSamplePicker,
  args: {
    open: true,
    onClose: () => {},
    // The test photos are served at /api/photos in Storybook.
    samples: SAMPLES.map((s) => ({ id: s.id, src: `/api/photos/${s.file}` })),
    onSample: () => {},
    onOwn: () => {},
  },
  globals: { viewport: { value: 'phone360' } },
} satisfies Meta<typeof DemoSamplePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Phone: Story = {};
export const PhoneDark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};
/** Large text: one column instead of a cut «Breakfast» (OCT-1547). */
export const LargeText320: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await checkWords(
      canvasElement,
      '.demo-samples__label, .demo-samples__label small',
      '.demo-samples__item',
    );
    await expect(
      canvasElement.querySelectorAll('.demo-samples__item'),
    ).toHaveLength(SAMPLES.length);
  },
};
/** Titles of one and two lines in a row: every photo stays at the top of its tile (OCT-1547). */
export const Russian320: Story = {
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText('Рис с курицей');
    const photos = canvasElement.querySelectorAll('.demo-samples__item img');
    await expect(photos).toHaveLength(SAMPLES.length);
    for (const photo of photos) {
      const tile = photo.closest('.demo-samples__item')!;
      await expect(
        Math.abs(
          photo.getBoundingClientRect().top - tile.getBoundingClientRect().top,
        ),
      ).toBeLessThan(1);
    }
  },
};
