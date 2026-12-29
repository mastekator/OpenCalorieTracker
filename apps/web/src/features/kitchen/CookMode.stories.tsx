import type { Meta, StoryObj } from '@storybook/react-vite';
import { checkWords, largestText } from '../../../.storybook/largeText';
import { expect, fn, within } from 'storybook/test';
import { CookMode } from './CookMode';
import { PILAF } from './fixtures';

const meta = {
  title: 'Screens/Kitchen/CookMode',
  component: CookMode,
  parameters: { layout: 'fullscreen' },
  args: {
    recipe: PILAF,
    online: true,
    awake: true,
    onExit: fn(),
    onSaveWeight: fn(async () => {}),
  },
} satisfies Meta<typeof CookMode>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 4.1: step without a photo, the screen is kept on. */
export const StepNoPhoto: Story = {};
export const StepNoPhotoDark: Story = { globals: dark };
export const StepNoPhotoRussian: Story = { globals: { locale: 'ru' } };
/** No Wake Lock in this browser: no «screen stays on» line. */
export const NoWakeLock: Story = { args: { awake: false } };

/** 4.1: step with a photo. */
export const StepWithPhoto: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Next' }));
  },
};
export const StepWithPhotoDark: Story = { ...StepWithPhoto, globals: dark };

/** `list-ordered`: every step in one list; a tap goes to it. */
export const AllSteps: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'All steps' }),
    );
  },
};
export const AllStepsDark: Story = { ...AllSteps, globals: dark };

/** 4.2: after the last step, «Done!» with the cooked weight. */
export const Done: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'All steps' }),
    );
    await userEvent.click(await body.findByText(PILAF.steps[2]!.text));
    await userEvent.click(await canvas.findByRole('button', { name: 'Done' }));
    await body.findByRole('textbox', { name: 'Cooked weight' });
  },
};
export const DoneDark: Story = { ...Done, globals: dark };
/** A refined weight 3× off the ingredients: warning, Save still works (E-10.2). */
export const DoneWeightWarning: Story = {
  play: async (ctx) => {
    await Done.play!(ctx);
    const body = within(ctx.canvasElement.ownerDocument.body);
    const field = await body.findByRole('textbox', { name: 'Cooked weight' });
    await ctx.userEvent.clear(field);
    await ctx.userEvent.type(field, '500');
  },
};
/** With the portion sheet hooked up (OCT-310): «Log a serving». */
export const DoneWithLog: Story = { ...Done, args: { onLog: fn() } };

export const DoneOunces: Story = { ...Done, args: { units: 'us' } };
export const DoneOuncesDark: Story = {
  ...Done,
  args: { units: 'us' },
  globals: dark,
};
/** Offline: the weight is read-only, the footnote says why (E-10.5). */
export const DoneOffline: Story = { ...Done, args: { online: false } };

/** §10: the whole main area, ← / → page, Esc exits. */
export const Desktop: Story = { ...StepWithPhoto, globals: desktop };
export const DesktopDark: Story = {
  ...StepWithPhoto,
  globals: { ...desktop, ...dark },
};
export const DesktopDone: Story = { ...Done, globals: desktop };

const goOffline = () => {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => false,
  });
  return () => {
    delete (navigator as { onLine?: boolean }).onLine;
  };
};
/** The connection bar spans the window, not just the column (OCT-980). */
export const Offline: Story = { beforeEach: goOffline };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineDesktop: Story = { ...Offline, globals: desktop };

/** OCT-1500: with large text the buttons go one under the other; with the default size «Next» is beside «Back». */
export const Buttons320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await checkWords(
      canvasElement,
      '.cook__nav .button',
      '.cook__nav',
      async (size) => {
        const [back, next] = [
          ...canvasElement.querySelectorAll('.cook__nav .button'),
        ].map((button) => button.getBoundingClientRect());
        if (size === '100%') await expect(next!.top).toBe(back!.top);
        else if (next!.top !== back!.top)
          await expect(next!.width).toBeCloseTo(back!.width, 0);
      },
    );
  },
};
/** The last step: «Done» instead of «Next». */
export const LastStep320LargeText: Story = {
  ...Buttons320LargeText,
  args: { recipe: { ...PILAF, steps: PILAF.steps.slice(0, 1) } },
  play: async (ctx) => {
    await ctx.canvas.findByRole('button', { name: /^(Done|Готово)$/ });
    await Buttons320LargeText.play!(ctx);
  },
};
