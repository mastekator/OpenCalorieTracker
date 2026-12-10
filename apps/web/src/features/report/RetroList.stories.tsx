import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BY_WEIGHT, EVEN, REVIEW_RETRO } from './fixtures';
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
