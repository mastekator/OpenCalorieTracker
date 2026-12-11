import type { Meta, StoryObj } from '@storybook/react-vite';
import { RecognitionScreen } from './RecognitionScreen';

const goOffline = () => {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => false,
  });
  return () => {
    delete (navigator as { onLine?: boolean }).onLine;
  };
};

/** The whole screen 3 with the connection bar above its header (OCT-980); the states are in Meals/RecognitionState. */
const meta = {
  title: 'Meals/RecognitionScreen',
  component: RecognitionScreen,
  args: { pending: { url: '', status: 'offline' } },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RecognitionScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const recalc = { onDishes: () => {}, onBack: () => {} };

export const Offline: Story = { beforeEach: goOffline };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRu320: Story = {
  ...Offline,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const OfflineDesktop: Story = {
  ...Offline,
  globals: { viewport: { value: 'desktop' } },
};
/** Still uploading when the network goes. */
export const Waiting: Story = {
  ...Offline,
  args: { pending: { url: '', status: 'uploading' } },
};
export const WaitingDark: Story = { ...Waiting, globals: dark };
/** Recalculating a saved meal: «×» on the right. */
export const Recalc: Story = { ...Offline, args: { recalc } };
export const RecalcDark: Story = { ...Recalc, globals: dark };
/** Online: no bar. */
export const Online: Story = {
  args: { pending: { url: '', status: 'upload_failed' } },
};
