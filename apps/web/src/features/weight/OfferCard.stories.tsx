import type { Meta, StoryObj } from '@storybook/react-vite';
import { OfferCard } from './OfferCard';

const meta = {
  title: 'Screens/Weight/OfferCard',
  component: OfferCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    suggestion: {
      kcal: 2050,
      proteinPct: 24,
      fatPct: 30,
      carbsPct: 46,
      floorHit: false,
      capped: false,
    },
    currentKcal: 1800,
    burnKcal: 2050,
    online: true,
    onApply: () => {},
    onLater: () => {},
    onHow: () => {},
  },
} satisfies Meta<typeof OfferCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };

/** On Today, under «Remaining». */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const Russian: Story = { globals: ru };
export const RussianDark: Story = { globals: { ...dark, ...ru } };
/** The ±250 kcal step limit held the norm back. */
export const Step: Story = {
  args: {
    suggestion: { ...meta.args.suggestion, kcal: 2050, capped: true },
    burnKcal: 2400,
  },
};
export const StepDark: Story = { ...Step, globals: dark };
export const StepRussian: Story = { ...Step, globals: ru };
/** The sex floor raised the norm. */
export const Floor: Story = {
  args: {
    suggestion: { ...meta.args.suggestion, kcal: 1500, floorHit: true },
    currentKcal: 1700,
    burnKcal: 1350,
  },
};
export const FloorDark: Story = { ...Floor, globals: dark };
export const FloorRussian: Story = { ...Floor, globals: ru };
/** Offline: «Apply» needs the network. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRussian: Story = { ...Offline, globals: ru };
/** Inside «Actual expenditure» on the weight screen: no caption or disclaimer. */
export const InBlock: Story = { args: { onHow: undefined } };
export const InBlockDark: Story = { ...InBlock, globals: dark };
