import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText, pastWindow } from '../../../.storybook/largeText';
import { ENTRIES, type WhatsNewEntry } from './entries';
import { WhatsNewScreen } from './WhatsNewScreen';

const WORD = 'Supercalifragilisticexpialidociousnesses'; // 40 letters, no spaces
const SUMMARY =
  'A summary that runs exactly eighty characters long to test wrapping on phones ok';

/** Edge data from OCT-1194: an 80-character summary, a 40-letter word, 7 items; no RU, so it falls back to English. */
const EDGE: WhatsNewEntry = {
  version: '0.10.12',
  date: '2027-01-30',
  en: {
    summary: SUMMARY,
    items: [
      `A long word ${WORD} inside an item.`,
      'Second item.',
      'Third item, a little longer, so it wraps onto a second line on a narrow phone.',
      'Fourth item.',
      'Fifth item.',
      'Sixth item.',
      'Seventh item, the most an entry may have.',
    ],
  },
};

/** OCT-1194 / design OCT-1191: Settings → About → What's new. */
const meta = {
  title: 'Settings/WhatsNew',
  decorators: [
    (Story) => (
      <div className="screen__body">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  render: (args) => <WhatsNewScreen {...args} />,
} satisfies Meta<typeof WhatsNewScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
export const RussianDark: Story = { globals: { locale: 'ru', theme: 'dark' } };

/** OCT-1200: «New» on the versions released after the mark read at launch. */
export const NewTags: Story = {
  // Two versions newer than the last look, whatever the newest release is.
  args: { entries: ENTRIES, seen: ENTRIES[2]!.version },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.badge--new').length).toBe(2),
    );
  },
};
export const NewTagsDark: Story = { ...NewTags, globals: { theme: 'dark' } };
export const NewTagsRussian: Story = { ...NewTags, globals: { locale: 'ru' } };
export const NewTagsRussianDark: Story = {
  ...NewTags,
  globals: { locale: 'ru', theme: 'dark' },
};

/** 320 px with text at 175 % and «New» beside the longest dates: nothing runs past the window. */
export const Edge320LargeText: Story = {
  args: { entries: [EDGE, ...ENTRIES], seen: '0.8.0' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.whats-new__ver').length).toBe(
        ENTRIES.length + 1,
      ),
    );
    await expect(pastWindow(canvasElement, '.whats-new *')).toEqual([]);
  },
};
export const Edge320LargeTextRussianDark: Story = {
  ...Edge320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru', theme: 'dark' },
};
