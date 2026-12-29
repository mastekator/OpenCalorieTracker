import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { brokenWords, pastWindow, textAt } from '../../../.storybook/largeText';
import { ConsentSheet } from './ConsentSheet';

/** OCT-178 §2: asked before the user's data first goes to an AI provider. */
const meta = {
  title: 'UI/ConsentSheet',
  component: ConsentSheet,
  args: {
    open: true,
    what: 'dishes',
    details: { providerKey: 'google', provider: 'google', aiSource: 'server' },
    onAllow: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ConsentSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const openai = {
  providerKey: 'openai',
  provider: 'openai',
  aiSource: 'server',
} as const;

/** 2.1: first photo of a meal, Gemini: the free tier warning. */
export const Dishes: Story = {};
export const DishesDark: Story = { globals: { theme: 'dark' } };
export const DishesRussian: Story = { globals: { locale: 'ru' } };
export const DishesRussianDark: Story = {
  globals: { locale: 'ru', theme: 'dark' },
};
/** Labels, packages, products: the photo goes alone (OCT-1499). */
export const Photo: Story = { args: { what: 'photo', details: openai } };
export const PhotoDark: Story = { ...Photo, globals: { theme: 'dark' } };
export const PhotoRussian: Story = { ...Photo, globals: { locale: 'ru' } };
export const PhotoRussianDark: Story = {
  ...Photo,
  globals: { locale: 'ru', theme: 'dark' },
};
/** 2.3: the goal chat. */
export const Agent: Story = { args: { what: 'agent', details: openai } };
export const AgentDark: Story = {
  args: { what: 'agent', details: openai },
  globals: { theme: 'dark' },
};
/** «Refine» and «Recognize again» with the photo (OCT-1492). */
export const Refine: Story = { args: { what: 'refine', details: openai } };
export const RefineDark: Story = { ...Refine, globals: { theme: 'dark' } };
export const RefineRussian: Story = { ...Refine, globals: { locale: 'ru' } };
export const RefineRussianDark: Story = {
  ...Refine,
  globals: { locale: 'ru', theme: 'dark' },
};
/** The longest words, 200 % text at 320 px: no sideways scroll, both buttons whole and on the screen. */
export const RefineLargeText: Story = {
  args: { what: 'refine' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [textAt('200%')],
  play: async ({ canvasElement }) => {
    const { body } = canvasElement.ownerDocument;
    const sheet = await within(body).findByRole('dialog');
    await expect(pastWindow(sheet, '*')).toEqual([]);
    const buttons = [...sheet.querySelectorAll('.button')];
    await expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      await expect(brokenWords(button)).toEqual([]);
      await waitFor(() => {
        const { top, bottom } = button.getBoundingClientRect();
        expect(top).toBeGreaterThanOrEqual(0);
        expect(bottom).toBeLessThanOrEqual(innerHeight);
      });
    }
  },
};
export const RefineLargeTextRussianDark: Story = {
  ...RefineLargeText,
  globals: { ...RefineLargeText.globals, locale: 'ru', theme: 'dark' },
};
/** «Refine» without the photo. */
export const RefineText: Story = {
  args: { what: 'refine_text', details: openai },
};
export const RefineTextDark: Story = {
  ...RefineText,
  globals: { theme: 'dark' },
};
export const RefineTextRussian: Story = {
  ...RefineText,
  globals: { locale: 'ru' },
};
export const RefineTextRussianDark: Story = {
  ...RefineText,
  globals: { locale: 'ru', theme: 'dark' },
};
/** A recipe from pasted text. */
export const Paste: Story = { args: { what: 'paste', details: openai } };
export const PasteDark: Story = { ...Paste, globals: { theme: 'dark' } };
export const PasteRussian: Story = { ...Paste, globals: { locale: 'ru' } };
export const PasteRussianDark: Story = {
  ...Paste,
  globals: { locale: 'ru', theme: 'dark' },
};
/** «Make it lighter». */
export const Lighter: Story = { args: { what: 'lighter', details: openai } };
export const LighterDark: Story = { ...Lighter, globals: { theme: 'dark' } };
export const LighterRussian: Story = { ...Lighter, globals: { locale: 'ru' } };
export const LighterRussianDark: Story = {
  ...Lighter,
  globals: { locale: 'ru', theme: 'dark' },
};
/** Fiber and vitamins of a recipe. */
export const RecipeMicros: Story = {
  args: { what: 'recipe_micros', details: openai },
};
export const RecipeMicrosDark: Story = {
  ...RecipeMicros,
  globals: { theme: 'dark' },
};
export const RecipeMicrosRussian: Story = {
  ...RecipeMicros,
  globals: { locale: 'ru' },
};
export const RecipeMicrosRussianDark: Story = {
  ...RecipeMicros,
  globals: { locale: 'ru', theme: 'dark' },
};
/** Vitamins and minerals of a day. */
export const DayMicros: Story = {
  args: { what: 'day_micros', details: openai },
};
export const DayMicrosDark: Story = {
  ...DayMicros,
  globals: { theme: 'dark' },
};
export const DayMicrosRussian: Story = {
  ...DayMicros,
  globals: { locale: 'ru' },
};
export const DayMicrosRussianDark: Story = {
  ...DayMicros,
  globals: { locale: 'ru', theme: 'dark' },
};
/** «What to eat?»: for what is left today, and from the fridge (OCT-1349). */
export const Ideas: Story = { args: { what: 'ideas', details: openai } };
export const IdeasDark: Story = { ...Ideas, globals: { theme: 'dark' } };
export const IdeasRussian: Story = { ...Ideas, globals: { locale: 'ru' } };
export const IdeasRussianDark: Story = {
  ...Ideas,
  globals: { locale: 'ru', theme: 'dark' },
};
export const Fridge: Story = { args: { what: 'fridge', details: openai } };
export const FridgeDark: Story = { ...Fridge, globals: { theme: 'dark' } };
export const FridgeRussian: Story = { ...Fridge, globals: { locale: 'ru' } };
export const FridgeRussianDark: Story = {
  ...Fridge,
  globals: { locale: 'ru', theme: 'dark' },
};
/** OpenAI-compatible: the host instead of a name, no policy link. */
const compatible = {
  providerKey: 'openai-compatible:llm.example.com',
  provider: 'openai-compatible',
  host: 'llm.example.com',
  aiSource: 'server',
} as const;
export const Report: Story = { args: { what: 'report', details: openai } };
export const ReportDark: Story = {
  args: { what: 'report', details: openai },
  globals: { theme: 'dark' },
};
export const Compatible: Story = { args: { details: compatible } };
export const CompatibleDark: Story = {
  args: { details: compatible },
  globals: { theme: 'dark' },
};
export const Saving: Story = { args: { busy: true, details: openai } };
export const SavingDark: Story = {
  args: { busy: true, details: openai },
  globals: { theme: 'dark' },
};
/** 5.2: a centered dialog on the desktop. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** ADR-0052 §7: the server has a fallback; «Allow» covers both. */
const fallback = {
  providerKey: 'openai',
  provider: 'openai',
  host: null,
  local: false,
} as const;
export const WithFallback: Story = { args: { fallback } };
export const WithFallbackDark: Story = {
  args: { fallback },
  globals: { theme: 'dark' },
};
export const WithFallbackDesktop: Story = {
  args: { fallback },
  globals: { viewport: { value: 'desktop' } },
};

/** ADR-0052 §7: the main model is allowed; the fallback alone, before the action. */
export const FallbackOnly: Story = {
  args: { details: openai, fallbackOnly: 'Google Gemini' },
};
export const FallbackOnlyDark: Story = {
  args: { details: openai, fallbackOnly: 'Google Gemini' },
  globals: { theme: 'dark' },
};
export const FallbackOnlyDesktop: Story = {
  args: { details: openai, fallbackOnly: 'Google Gemini' },
  globals: { viewport: { value: 'desktop' } },
};

/** ADR-0071 §2, Z4: the first consent, from the goal chat, names body composition too. */
export const WithBody: Story = {
  args: { what: 'agent', details: openai, body: 'with' },
};
export const WithBodyDark: Story = {
  ...WithBody,
  globals: { theme: 'dark' },
};
/** Z5: the provider is already allowed, body composition is asked about alone. */
export const BodyOnly: Story = {
  args: { what: 'agent', details: openai, body: 'only' },
};
export const BodyOnlyDark: Story = {
  ...BodyOnly,
  globals: { theme: 'dark' },
};
/** Z5 with a fallback: one answer for both. */
const google = {
  ...fallback,
  providerKey: 'google',
  provider: 'google',
} as const;
export const BodyOnlyWithFallback: Story = {
  args: { ...BodyOnly.args, fallback: google },
};
export const BodyOnlyWithFallbackDark: Story = {
  ...BodyOnlyWithFallback,
  globals: { theme: 'dark' },
};
/** E9: a very long host. */
const longHost = {
  ...compatible,
  host: 'recognition-and-goal-chat-models.long-company-name.internal.example.com:8443',
};
export const WithBodyLongName: Story = {
  args: { ...WithBody.args, details: longHost },
};
export const WithBodyLongNameDark: Story = {
  ...WithBodyLongName,
  globals: { theme: 'dark' },
};
export const BodyOnlyLongName: Story = {
  args: { ...BodyOnly.args, details: longHost },
};
export const BodyOnlyLongNameDark: Story = {
  ...BodyOnlyLongName,
  globals: { theme: 'dark' },
};
/** Both rows long: the user's own server with a fallback on another one. */
const longFallback = {
  ...fallback,
  providerKey: 'openai-compatible:long',
  provider: 'openai-compatible',
  host: 'fallbackrecognitionandgoalchatmodels.internal.example.com',
} as const;
export const WithBodyLongFallback: Story = {
  args: { ...WithBodyLongName.args, fallback: longFallback },
};
export const WithBodyLongFallbackDark: Story = {
  ...WithBodyLongFallback,
  globals: { theme: 'dark' },
};
export const BodyOnlyLongFallback: Story = {
  args: { ...BodyOnlyLongName.args, fallback: longFallback },
};
export const BodyOnlyLongFallbackDark: Story = {
  ...BodyOnlyLongFallback,
  globals: { theme: 'dark' },
};
/** OCT-1326: no link inside, so the scrolling text is a Tab stop itself; shown focused. */
export const BodyOnly320Scroll: Story = {
  ...BodyOnlyLongFallback,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    const { body } = canvasElement.ownerDocument;
    const text = await within(body).findByRole('region');
    await userEvent.tab();
    await userEvent.tab();
    await expect(text).toHaveFocus();
  },
};
export const BodyOnly320ScrollRussianDark: Story = {
  ...BodyOnly320Scroll,
  globals: { ...BodyOnly320Scroll.globals, locale: 'ru', theme: 'dark' },
};
/** The answer is being stored: neither button works. */
export const BodyOnlySaving: Story = {
  args: { ...BodyOnly.args, busy: true },
};
export const BodyOnlySavingDark: Story = {
  ...BodyOnlySaving,
  globals: { theme: 'dark' },
};

/** ADR-0079 §5: the first consent from the report names active calories. */
export const ReportWithActivity: Story = {
  args: { what: 'report', details: openai, activity: 'with' },
};
export const ReportWithActivityDark: Story = {
  ...ReportWithActivity,
  globals: { theme: 'dark' },
};
export const ReportWithActivityRussian: Story = {
  ...ReportWithActivity,
  globals: { locale: 'ru' },
};
/** «Include activity?»: the provider is already allowed. */
export const ActivityOnly: Story = {
  args: { what: 'report', activity: 'only', onSkip: fn() },
};
export const ActivityOnlyDark: Story = {
  ...ActivityOnly,
  globals: { theme: 'dark' },
};
export const ActivityOnlyRussian: Story = {
  ...ActivityOnly,
  globals: { locale: 'ru' },
};
export const ActivityOnlyDesktop: Story = {
  ...ActivityOnly,
  globals: { viewport: { value: 'desktop' } },
};
/** Two long addresses and 200 % text at 320 px: no sideways scroll, the buttons keep their words. */
export const ActivityOnlyLongFallback: Story = {
  args: {
    ...ActivityOnly.args,
    details: longHost,
    fallback: longFallback,
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [textAt('200%')],
  play: async ({ canvasElement }) => {
    const { body } = canvasElement.ownerDocument;
    const sheet = await within(body).findByRole('dialog');
    await expect(pastWindow(sheet, '*')).toEqual([]);
    for (const button of sheet.querySelectorAll('.button'))
      await expect(brokenWords(button)).toEqual([]);
  },
};
export const ActivityOnlyLongFallbackRussianDark: Story = {
  ...ActivityOnlyLongFallback,
  globals: {
    ...ActivityOnlyLongFallback.globals,
    locale: 'ru',
    theme: 'dark',
  },
};
/** The answer is being stored: neither button works. */
export const ActivityOnlySaving: Story = {
  args: { ...ActivityOnly.args, busy: true },
};

/** OCT-1305: a recipe check sends the ingredient names and the restrictions, nothing else. */
export const RecipeCheck: Story = { args: { what: 'check' } };
export const RecipeCheckRussianDark: Story = {
  ...RecipeCheck,
  globals: { locale: 'ru', theme: 'dark' },
};
