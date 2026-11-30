import type { Meta, StoryObj } from '@storybook/react-vite';
import { SAMPLES } from '../../demo/samples';
import { DemoSamplePicker } from './DemoSamplePicker';

/** The demo's camera (design OCT-204): four sample photos and the user's own. */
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
