import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { brokenWords, pastWindow, textAt } from '../../../.storybook/largeText';
import { ConsentsList } from './ConsentsList';

const DAY = 86_400_000;
const server = {
  providerKey: 'google',
  provider: 'google' as const,
  host: null,
  local: false,
};

/** Settings → AI consents, OCT-178 1.1, 1.9, 5.1. Theme and language: toolbar. */
const meta = {
  title: 'UI/ConsentsList',
  component: ConsentsList,
  args: {
    consents: [{ providerKey: 'google', grantedAt: Date.now() - 20 * DAY }],
    server,
    onRevoke: fn(),
    onExtra: fn(),
  },
} satisfies Meta<typeof ConsentsList>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };

/** 1.1: one consent, through the server. */
export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

/** 5.1: several, an OpenAI-compatible host, and the server's local model without «Revoke». */
export const Several: Story = {
  args: {
    consents: [
      { providerKey: 'openai', grantedAt: Date.now() - 40 * DAY },
      {
        providerKey: 'openai-compatible:llm.example.com',
        grantedAt: Date.now() - 3 * DAY,
      },
    ],
    server: {
      providerKey: 'openai-compatible:192.168.1.20',
      provider: 'openai-compatible',
      host: '192.168.1.20',
      local: true,
    },
  },
};
export const SeveralDark: Story = { ...Several, ...dark };

/** 1.12: nothing allowed yet. */
export const Empty: Story = { args: { consents: [], server } };
export const EmptyDark: Story = { ...Empty, ...dark };

/** ADR-0052 §7: the server's fallback model is labeled as such. */
export const Fallback: Story = {
  args: {
    consents: [
      { providerKey: 'google', grantedAt: Date.now() - 20 * DAY },
      { providerKey: 'openai', grantedAt: Date.now() - DAY },
    ],
    fallback: { ...server, providerKey: 'openai', provider: 'openai' },
  },
};
export const FallbackDark: Story = { ...Fallback, ...dark };

/** OCT-844: behind an own key with «If my AI is down» on, the server's AI is the backup. */
export const OwnKeyServerBackup: Story = {
  args: {
    consents: [
      { providerKey: 'openai', grantedAt: Date.now() - 20 * DAY },
      { providerKey: 'google', grantedAt: Date.now() - DAY },
    ],
    server: {
      ...server,
      providerKey: 'openai',
      provider: 'openai',
      source: 'own_key',
    },
    fallback: server,
  },
};
export const OwnKeyServerBackupDark: Story = { ...OwnKeyServerBackup, ...dark };

/** ADR-0071 §2: the goal chat has asked about body composition; allowed for one, refused for another. */
export const Body: Story = {
  args: {
    consents: [
      { providerKey: 'google', grantedAt: Date.now() - 20 * DAY, body: true },
      { providerKey: 'openai', grantedAt: Date.now() - 2 * DAY, body: false },
      {
        providerKey: 'anthropic',
        grantedAt: Date.now() - DAY,
        body: null,
      },
    ],
  },
};
export const BodyDark: Story = { ...Body, ...dark };

/** ADR-0079 §5: active calories, allowed for one and refused for another; under body composition. */
export const ActiveCalories: Story = {
  args: {
    consents: [
      {
        providerKey: 'google',
        grantedAt: Date.now() - 20 * DAY,
        body: false,
        activity: true,
      },
      {
        providerKey: 'openai',
        grantedAt: Date.now() - 2 * DAY,
        activity: false,
      },
    ],
  },
};
export const ActiveCaloriesDark: Story = { ...ActiveCalories, ...dark };
export const ActiveCaloriesRussian: Story = {
  ...ActiveCalories,
  globals: { locale: 'ru' },
};

/** A provider with a very long host. */
export const BodyLongName: Story = {
  args: {
    consents: [
      {
        providerKey:
          'openai-compatible:recognition-and-goal-chat-models.long-company-name.internal.example.com:8443',
        grantedAt: Date.now() - DAY,
        body: true,
        activity: true,
      },
    ],
  },
};
export const BodyLongNameDark: Story = { ...BodyLongName, ...dark };

/** OCT-1248: 320 px with 200 % text: «Revoke» goes under the text, names and dates wrap by words. */
export const LargeText: Story = {
  args: {
    consents: [
      { providerKey: 'google', grantedAt: Date.now() - 20 * DAY, body: true },
      { providerKey: 'openai', grantedAt: Date.now() - 2 * DAY },
      { providerKey: 'anthropic', grantedAt: Date.now() - DAY },
      {
        // 80 characters.
        providerKey:
          'openai-compatible:Food photo and goal chat model on the shared home server in the hall by the door',
        grantedAt: Date.now() - DAY,
      },
      ...BodyLongName.args!.consents!,
    ],
    fallback: { ...server, providerKey: 'openai', provider: 'openai' },
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [textAt('200%')],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const buttons = canvasElement.querySelectorAll('.button');
      expect(buttons).toHaveLength(5);
      expect(pastWindow(canvasElement, '.list *')).toEqual([]);
      for (const button of buttons) {
        const row = button.closest('.list-row')!;
        const label = row.querySelector('.list-row__label')!;
        const text = label.getBoundingClientRect();
        const icon = row
          .querySelector('.list-row__icon')!
          .getBoundingClientRect();
        expect(button.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          text.bottom - 0.5,
        );
        expect(text.left).toBeGreaterThan(icon.right);
        expect(
          // Only an address without spaces may break inside.
          brokenWords(label).filter((word) => !word.includes('.')),
        ).toEqual([]);
        expect(
          brokenWords(label.querySelector('.list-row__description')!),
        ).toEqual([]);
      }
    });
  },
};
export const LargeTextDark: Story = {
  ...LargeText,
  globals: { ...LargeText.globals, theme: 'dark' },
};
export const LargeTextRussian: Story = {
  ...LargeText,
  globals: { ...LargeText.globals, locale: 'ru' },
};
export const LargeTextRussianDark: Story = {
  ...LargeText,
  globals: { ...LargeText.globals, locale: 'ru', theme: 'dark' },
};
