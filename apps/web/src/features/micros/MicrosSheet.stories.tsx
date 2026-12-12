import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
import { FULL_DAY, LOW_DAY, PARTIAL_DAY } from './fixtures';
import { MicrosSheet } from './MicrosSheet';

const meta = {
  title: 'Micros/MicrosSheet',
  component: MicrosSheet,
  args: {
    open: true,
    onClose: fn(),
    day: null,
    date: '2026-12-03',
    meals: FULL_DAY,
    profile: { sex: 'female', birthDate: '1994-05-01' },
    onProfile: fn(),
    onMeal: fn(),
  },
} satisfies Meta<typeof MicrosSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** D: a normal day — coverage line, «≥» under full coverage, vitamin D without data. */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const NormalDesktop: Story = { globals: desktop };
export const NormalDesktopDark: Story = { globals: { ...dark, ...desktop } };

/** E: too little data, sex not set — notice, sums without %, the profile link. */
export const LowNoSex: Story = {
  args: { meals: LOW_DAY, profile: { sex: null, birthDate: null } },
};
export const LowNoSexDark: Story = { ...LowNoSex, globals: dark };

/** F: an empty day. */
export const Empty: Story = { args: { meals: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };

/** A past day from the diary: its date in the title. */
export const PastDay: Story = { args: { day: '2026-12-03' } };

/** G: a nutrient — top 3 dishes and the ones without data. */
export const TopSources: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Potassium|Калий)/ }),
    );
  },
};
export const TopSourcesDark: Story = { ...TopSources, globals: dark };
export const TopSourcesDesktop: Story = { ...TopSources, globals: desktop };

/** A recipe portion with a gap in its data: «≥» on its value, an 80-character name, 320 px. */
export const TopSourcesPartial: Story = {
  ...TopSources,
  args: { meals: PARTIAL_DAY },
  globals: { viewport: { value: 'phone320' } },
};
export const TopSourcesPartialDark: Story = {
  ...TopSourcesPartial,
  globals: { ...TopSourcesPartial.globals, ...dark },
};
