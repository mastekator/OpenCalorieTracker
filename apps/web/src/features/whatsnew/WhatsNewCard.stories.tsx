import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText } from '../../../.storybook/largeText';
import { WhatsNewCard } from './WhatsNewCard';

const meta = {
  title: 'Screens/Today/WhatsNewCard',
  component: WhatsNewCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    version: '0.9.0',
    summary: 'The weekly check-in explains your weight in plain words',
    onOpen: () => {},
    onDismiss: () => {},
  },
} satisfies Meta<typeof WhatsNewCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const ruSummary = {
  summary: 'Итоги недели объясняют изменение веса простыми словами',
};

export const Card: Story = {};
export const CardDark: Story = { globals: dark };
export const CardRussian: Story = { args: ruSummary, globals: ru };
export const CardRussianDark: Story = {
  args: ruSummary,
  globals: { ...dark, ...ru },
};
/** No entry for the running version: no summary line. */
export const NoSummary: Story = { args: { summary: undefined } };

/** Extremes at 320 px and 175 % text: long version, 80-char summary, a 40-char word. No sideways scroll. */
const extreme = {
  version: '12.10.3',
  summary:
    'Supercalifragilisticexpialidociousnesses and an eighty-character summary line ok',
};
const fits: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('.ci__x')).toBeTruthy(),
  );
  const card = canvasElement.querySelector('.ci')!.getBoundingClientRect();
  for (const el of canvasElement.querySelectorAll('.ci *')) {
    await expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(
      card.right + 0.5,
    );
  }
  const x = canvasElement.querySelector('.ci__x')!.getBoundingClientRect();
  await expect(x.width).toBeGreaterThanOrEqual(44);
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
    window.innerWidth,
  );
};
export const LargeText320: Story = {
  args: extreme,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: fits,
};
export const LargeText320Dark: Story = {
  ...LargeText320,
  globals: { ...LargeText320.globals, ...dark },
};
export const LargeText320Russian: Story = {
  ...LargeText320,
  args: {
    version: '12.10.3',
    summary:
      'Суперкалифраджилистикэкспиалидоциозность и вот строка сути на восемьдесят знаков',
  },
  globals: { ...LargeText320.globals, ...ru },
};
