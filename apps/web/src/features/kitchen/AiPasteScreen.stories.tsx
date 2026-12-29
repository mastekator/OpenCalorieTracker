import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, fn } from 'storybook/test';
import { checkWords, largestText } from '../../../.storybook/largeText';
import { ApiError } from '../../api/client';
import { AiPasteView } from './AiPasteScreen';

const meta = {
  title: 'Screens/Kitchen/AiPasteScreen',
  component: AiPasteView,
  parameters: { layout: 'fullscreen' },
  args: {
    online: true,
    parse: fn(() => new Promise<never>(() => {})),
    onParsed: fn(),
    onManual: fn(),
  },
} satisfies Meta<typeof AiPasteView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const TEXT =
  'Pilaf. Rice 400 g, pork 500 g, carrots 300 g, onions 2, oil 100 ml, garlic, salt to taste. Fry the meat, add the vegetables, then the rice and water; simmer 40 minutes.';

const typed: Story['play'] = async ({ canvas }) => {
  fireEvent.change(await canvas.findByRole('textbox'), {
    target: { value: TEXT },
  });
};
const parsed: Story['play'] = async (ctx) => {
  await typed(ctx);
  fireEvent.click(ctx.canvas.getByRole('button', { name: /Parse|Разобрать/ }));
};

/** 7.1: empty — «Parse» is disabled. */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: dark };
/** 7.1: text pasted, the counter follows. */
export const Typed: Story = { play: typed };
export const TypedDark: Story = { play: typed, globals: dark };
export const TypedRussian: Story = { play: typed, globals: { locale: 'ru' } };
/** «Parsing the recipe…» while the provider works. */
export const Loading: Story = { play: parsed };
export const LoadingDark: Story = { play: parsed, globals: dark };
/** E-10.6: the provider failed — the text stays, «Try again / Fill in manually». */
export const Error: Story = {
  args: { parse: fn(async () => Promise.reject(new globalThis.Error())) },
  play: parsed,
};
export const ErrorDark: Story = { ...Error, globals: dark };
/** The AI limit is used up: the server's or the user's own key's. */
const quota = (aiSource: 'server' | 'own_key'): Story => ({
  args: {
    parse: fn(async () =>
      Promise.reject(new ApiError(429, 'ai_quota_exceeded', { aiSource })),
    ),
  },
  play: parsed,
});
export const Quota: Story = quota('server');
export const QuotaDark: Story = { ...quota('server'), globals: dark };
export const QuotaOwnKey: Story = quota('own_key');
/** Offline «Parse» is disabled; the app's offline bar says why. */
export const Offline: Story = { args: { online: false }, play: typed };
/** OCT-1503: the field, the counter and «Parse» stay inside the screen at every text size. */
export const Typed320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async (context) => {
    await typed(context);
    await checkWords(
      context.canvasElement,
      '.ai-paste__label, .ai-paste__hint span, .ai-paste__sent, .ai-paste .button',
      '.ai-paste',
    );
  },
};
