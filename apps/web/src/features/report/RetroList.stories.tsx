import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  activeMonth,
  BY_WEIGHT,
  EVEN,
  LONG_DISH,
  REVIEW_RETRO,
} from './fixtures';
import { RetroList } from './RetroList';
import './ReportScreen.css';

const meta = {
  title: 'Report/RetroList',
  component: RetroList,
  decorators: [
    (Story) => (
      <div className="report__col" style={{ maxWidth: 480 }}>
        {Story()}
      </div>
    ),
  ],
  args: { data: BY_WEIGHT.slower, text: null, units: 'metric' },
} satisfies Meta<typeof RetroList>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const w320 = { viewport: { value: 'phone320' } };

/** Steps under the items, a dish name of 80 characters with a word of 40. */
export const WithAi: Story = { args: { text: REVIEW_RETRO } };
export const WithAiDark: Story = { ...WithAi, globals: dark };
export const WithAiRussian: Story = { ...WithAi, globals: ru };
export const WithAiNarrow: Story = { ...WithAi, globals: w320 };
/** The items lead to «Details» and the calendar. */
export const Links: Story = {
  args: {
    text: REVIEW_RETRO,
    targets: new Set(['calories', 'macros', 'calendar']),
    onOpen: fn(),
  },
};
export const LinksDark: Story = { ...Links, globals: dark };
export const LinksNarrow: Story = { ...Links, globals: w320 };
/** Without AI: no steps. */
export const Template: Story = {};
export const TemplateDark: Story = { globals: dark };
export const TemplateRussian: Story = { globals: ru };
export const TemplateNarrow: Story = { globals: { ...w320, ...ru } };
/** Nothing to improve. */
export const Even: Story = { args: { data: EVEN } };
export const EvenDark: Story = { ...Even, globals: dark };
export const EvenRussian: Story = { ...Even, globals: ru };
export const EvenNarrow: Story = { ...Even, globals: { ...w320, ...ru } };
/** The AI is writing. */
export const Writing: Story = { args: { writing: true } };
export const WritingDark: Story = { ...Writing, globals: dark };
/** OCT-1339: the item about activity by level, with its step. */
const links = {
  targets: new Set(['macros', 'meals', 'activity'] as const),
  onOpen: fn(),
  onProfile: fn(),
};
export const ActivityDropped: Story = {
  args: { ...links, data: activeMonth('dropped') },
};
export const ActivityDroppedDark: Story = { ...ActivityDropped, globals: dark };
export const ActivityDroppedRussian: Story = {
  ...ActivityDropped,
  globals: ru,
};
export const ActivityDroppedNarrow: Story = {
  ...ActivityDropped,
  globals: { ...w320, ...ru },
};
/** Under the step, the link to the profile. */
export const ActivityProfileLow: Story = {
  args: { ...links, data: activeMonth('profile_low') },
};
export const ActivityProfileLowDark: Story = {
  ...ActivityProfileLow,
  globals: dark,
};
export const ActivityProfileLowRussian: Story = {
  ...ActivityProfileLow,
  globals: ru,
};
export const ActivityProfileLowNarrow: Story = {
  ...ActivityProfileLow,
  globals: { ...w320, ...ru },
};
/** As usual while the weight lags: an extra way. */
export const ActivityUsual: Story = {
  args: { ...links, data: activeMonth('usual', { perWeek: 0 }) },
};
export const ActivityUsualDark: Story = { ...ActivityUsual, globals: dark };
export const ActivityUsualRussian: Story = { ...ActivityUsual, globals: ru };
export const ActivityUsualNarrow: Story = {
  ...ActivityUsual,
  globals: { ...w320, ...ru },
};
export const ActivityAbove: Story = {
  args: { ...links, data: activeMonth('above') },
};
export const ActivityAboveDark: Story = { ...ActivityAbove, globals: dark };
export const ActivityAboveRussian: Story = { ...ActivityAbove, globals: ru };
export const ActivityAboveNarrow: Story = {
  ...ActivityAbove,
  globals: { ...w320, ...ru },
};
/** The AI's three items stay, activity stands third; the longest names. */
export const ActivityWithAi: Story = {
  args: {
    ...links,
    data: activeMonth('profile_low'),
    text: {
      ...REVIEW_RETRO,
      improve: [
        ...REVIEW_RETRO.improve,
        {
          ref: { days: ['2026-10-10'] },
          text: LONG_DISH,
          step: LONG_DISH,
        },
      ],
    },
  },
};
export const ActivityWithAiDark: Story = { ...ActivityWithAi, globals: dark };
export const ActivityWithAiRussian: Story = { ...ActivityWithAi, globals: ru };
export const ActivityWithAiNarrow: Story = {
  ...ActivityWithAi,
  globals: { ...w320, ...ru },
};
