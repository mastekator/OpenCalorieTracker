import type { Meta, StoryObj } from '@storybook/react-vite';
import { ListOrdered, Settings2, UserPlus, X } from 'lucide-react';
import { expect } from 'storybook/test';
import { largestText, pastWindow } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { atPath } from '../navStory';
import { Segment } from '../Segment/Segment';
import { NavBar } from './NavBar';

type Args = Parameters<typeof NavBar>[0];

const meta = {
  title: 'UI/NavBar',
  component: NavBar,
  decorators: [atPath],
  args: { title: '' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NavBar>;
export default meta;
type Story = StoryObj<typeof meta>;

// Texts come from the dictionary so the locale toolbar switches RU / EN.
function Localised({
  make,
}: {
  make: (t: ReturnType<typeof useT>['t']) => Args;
}) {
  const { t } = useT();
  return <NavBar {...make(t)} />;
}

/** Root screen: large title, action on the right (Profile → Settings). */
export const Root: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('nav.profile'),
        large: true,
        action: {
          icon: Settings2,
          label: t('nav.settings'),
          href: '/settings',
        },
      })}
    />
  ),
};

export const RootDark: Story = { ...Root, globals: { theme: 'dark' } };

/** Root screen without an action (Today): no bar row, the title right under the status bar. */
export const RootTitleOnly: Story = {
  render: () => (
    <Localised make={(t) => ({ title: t('nav.today'), large: true })} />
  ),
};

/** Root screen with a text action (Diary → «Today», OCT-19 6.1). */
export const TextAction: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('nav.diary'),
        large: true,
        action: { label: t('diary.today_btn'), onClick: () => {} },
      })}
    />
  ),
};
export const TextActionDark: Story = {
  ...TextAction,
  globals: { theme: 'dark' },
};
export const TextActionDesktop: Story = {
  ...TextAction,
  globals: { viewport: { value: 'desktop' } },
};

/** Full-screen mode: «×» on the left instead of back, an icon action on the right (OCT-160 4.1). */
export const Start: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('cook.step', { i: 2, n: 3 }),
        start: { icon: X, label: t('cook.exit'), onClick: () => {} },
        action: {
          icon: ListOrdered,
          label: t('cook.all_steps'),
          onClick: () => {},
        },
      })}
    />
  ),
};

/** Recipe editor offline: «Save» is disabled, the offline bar says why (E-10.5). */
export const DisabledAction: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('editor.new'),
        back: { href: '/kitchen', label: t('common.cancel') },
        action: { label: t('editor.save'), onClick: () => {}, disabled: true },
      })}
    />
  ),
};
export const StartDark: Story = { ...Start, globals: { theme: 'dark' } };
export const DisabledActionDark: Story = {
  ...DisabledAction,
  globals: { theme: 'dark' },
};

/** Nested screen: back to the previous screen, centred title. */
export const Nested: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('screens.invite'),
        back: { href: '/settings', label: t('nav.settings') },
        action: {
          icon: UserPlus,
          label: t('screens.invite'),
          onClick: () => {},
        },
      })}
    />
  ),
};

/** Recipe card before scrolling (OCT-160 2.1): the title is only for screen readers, the page shows its own. */
export const TitleHidden: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('screens.invite'),
        titleHidden: true,
        back: { href: '/settings', label: t('nav.settings') },
      })}
    />
  ),
};
export const TitleHiddenDark: Story = {
  ...TitleHidden,
  globals: { theme: 'dark' },
};

export const TitleOnly: Story = {
  render: () => <Localised make={(t) => ({ title: t('nav.settings') })} />,
};

/** Long title and back label are cut with an ellipsis; the title stays centred. */
export const LongTexts: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('errors.ai_not_configured'),
        back: { href: '/', label: t('screens.recover') },
        action: {
          icon: Settings2,
          label: t('nav.settings'),
          onClick: () => {},
        },
      })}
    />
  ),
};

export const Hover: Story = {
  ...Nested,
  parameters: { pseudo: { hover: ['.navbar__back', '.navbar__action'] } },
};
export const FocusVisible: Story = {
  ...Nested,
  parameters: {
    pseudo: { focusVisible: ['.navbar__back', '.navbar__action'] },
  },
};
/** Large title with controls on its right (Week, OCT-19 D.3); `aside` is the screen's own. */
export const AsideDesktop: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('nav.week'),
        large: true,
        aside: (
          <Segment
            label={t('week.mode.label')}
            options={[
              { value: 'week', label: t('week.mode.week') },
              { value: 'month', label: t('week.mode.month') },
            ]}
            value="week"
            onChange={() => {}}
          />
        ),
      })}
    />
  ),
  globals: { viewport: { value: 'desktop' } },
};

export const Desktop: Story = {
  ...Root,
  globals: { viewport: { value: 'desktop' } },
};

/** Whether «Back» is cut, down to the chevron too, once the bar is drawn. */
const backCut = async (canvas: {
  findByRole: (role: 'link') => Promise<HTMLElement>;
}) => {
  const label = (await canvas.findByRole('link')).querySelector('span')!;
  return !label.clientWidth || label.scrollWidth > label.clientWidth;
};
const phone320 = { viewport: { value: 'phone320' } };
/** OCT-1358: no title shown, 200 % text: «Back» takes the free room beside the action. */
export const TitleHidden320LargestText: Story = {
  render: () => (
    <Localised
      make={(t) => ({
        title: t('screens.invite'),
        titleHidden: true,
        back: { href: '/settings', label: t('nav.settings') },
        action: {
          icon: UserPlus,
          label: t('screens.invite'),
          onClick: () => {},
        },
      })}
    />
  ),
  globals: phone320,
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await expect(await backCut(canvas)).toBe(false);
    await expect(pastWindow(canvasElement, '.navbar *')).toEqual([]);
  },
};
export const TitleHidden320LargestTextRussian: Story = {
  ...TitleHidden320LargestText,
  globals: { ...phone320, locale: 'ru' },
};
/** A 40-character word is cut, the action stays in the window. */
export const TitleHiddenLongWord320LargestText: Story = {
  args: {
    title: 'Recipe',
    titleHidden: true,
    back: { href: '/', label: 'Superlongunbreakablehomemadegranolawordss' },
    action: { icon: UserPlus, label: 'Invite', onClick: () => {} },
  },
  globals: phone320,
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await expect(await backCut(canvas)).toBe(true);
    // Cut with an ellipsis, not down to the chevron.
    await expect(
      canvasElement.querySelector('.navbar__back span')!.clientWidth,
    ).toBeGreaterThan(0);
    await expect(pastWindow(canvasElement, '.navbar *')).toEqual([]);
  },
};
/** With the title shown a narrow place leaves only the chevron, as before. */
export const Titled320LargestText: Story = {
  args: {
    ...TitleHiddenLongWord320LargestText.args,
    title: 'Buckwheat with mushrooms',
    titleHidden: false,
  },
  globals: phone320,
  decorators: [largestText],
  play: async ({ canvas }) => {
    const label = (await canvas.findByRole('link')).querySelector('span')!;
    await expect(getComputedStyle(label).display).toBe('none');
  },
};
