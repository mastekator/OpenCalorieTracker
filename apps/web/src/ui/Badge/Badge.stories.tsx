import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Badge } from './Badge';

const NAME_80 =
  'Chicken breast fillet baked with herbs, lemon, garlic sauce and roasted potatoes';
const WORD_40 = 'Fortydaysofbreakfastwithoutasinglemissed';

const tones = ['neutral', 'ok', 'warn', 'err', 'new'] as const;

const meta = {
  title: 'UI/Badge',
  component: Badge,
  args: { tone: 'neutral', children: '3' },
  argTypes: { tone: { control: 'inline-radio', options: tones } },
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};
export const Ok: Story = { args: { tone: 'ok' } };
export const Warn: Story = { args: { tone: 'warn' } };
export const Err: Story = { args: { tone: 'err' } };
export const New: Story = { args: { tone: 'new', children: 'New' } };

/** Every tone with a number and with a word from the dictionary. */
export const Matrix: Story = {
  render: () => {
    const { t } = useT();
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {tones.map((tone) => (
          <Badge key={tone} tone={tone}>
            12
          </Badge>
        ))}
        {tones.map((tone) => (
          <Badge key={tone} tone={tone}>
            {t('offline.no_network')}
          </Badge>
        ))}
      </div>
    );
  },
};

export const Desktop: Story = {
  ...Matrix,
  globals: { viewport: { value: 'desktop' } },
};

/** OCT-1179: 320 px with 175 % text — an 80-character label and a 40-character word wrap inside the badge. */
export const Narrow320LargeText: Story = {
  render: () => (
    <div
      style={{ display: 'grid', justifyItems: 'start', gap: 'var(--space-2)' }}
    >
      {tones.map((tone) => (
        <Badge key={tone} tone={tone}>
          {tone === 'new' ? WORD_40 : NAME_80}
        </Badge>
      ))}
    </div>
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(root.clientWidth);
      const end = canvasElement.getBoundingClientRect().right;
      for (const badge of canvasElement.querySelectorAll('.badge'))
        expect(badge.getBoundingClientRect().right).toBeLessThanOrEqual(end);
    });
  },
};
export const Narrow320LargeTextDark: Story = {
  ...Narrow320LargeText,
  globals: { ...Narrow320LargeText.globals, theme: 'dark' },
};

/** Short badges keep one line at normal size (OCT-1179 regression guard). */
export const Narrow320Short: Story = {
  ...Matrix,
  globals: { viewport: { value: 'phone320' } },
};
