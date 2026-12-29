import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  Plus,
  Refrigerator,
  Users,
} from 'lucide-react';
import { expect, waitFor } from 'storybook/test';
import {
  brokenWords,
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import {
  IntegrationStatus,
  type IntegrationState,
} from '../IntegrationStatus/IntegrationStatus';
import { Switch } from '../Switch/Switch';
import { List, ListRow } from './List';

const noop = () => {};

// Sample screen copy (OCT-13 §6–7); not in the dictionary because only stories use it.
const copy = {
  ru: {
    general: 'Общие',
    language: 'Язык',
    theme: 'Тема',
    system: 'Как в системе',
    passkeys: 'Passkeys',
    passkey: 'iPhone',
    created: 'Создан 13 нояб. · использован сегодня',
    addPasskey: 'Добавить passkey на этом устройстве',
    admin: 'Администрирование',
    users: 'Пользователи',
    invites: 'Приглашения',
    invite: 'Пригласить',
    adminOffline: 'Администрирование недоступно без сети',
    logout: 'Выйти',
  },
  en: {
    general: 'General',
    language: 'Language',
    theme: 'Theme',
    system: 'System',
    passkeys: 'Passkeys',
    passkey: 'iPhone',
    created: 'Created Nov 13 · used today',
    addPasskey: 'Add a passkey on this device',
    admin: 'Administration',
    users: 'Users',
    invites: 'Invitations',
    invite: 'Invite',
    adminOffline: 'Administration is unavailable offline',
    logout: 'Sign out',
  },
};

function Settings({ disabled = false }: { disabled?: boolean }) {
  const { locale } = useT();
  const c = copy[locale === 'ru' ? 'ru' : 'en'];
  return (
    <div style={{ display: 'grid', gap: 'var(--section-gap)' }}>
      <List title={c.general}>
        <ListRow
          icon={<Globe />}
          value={locale === 'ru' ? 'Русский' : 'English'}
          onClick={noop}
        >
          {c.language}
        </ListRow>
        <ListRow icon={<Moon />} value={c.system} onClick={noop}>
          {c.theme}
        </ListRow>
      </List>
      <List title={c.passkeys}>
        <ListRow icon={<KeyRound />} description={c.created} onClick={noop}>
          {c.passkey}
        </ListRow>
        <ListRow icon={<Plus />} accent onClick={noop}>
          {c.addPasskey}
        </ListRow>
      </List>
      <List title={c.admin} footer={disabled ? c.adminOffline : undefined}>
        <ListRow icon={<Users />} value="3" disabled={disabled} href="#users">
          {c.users}
        </ListRow>
        <ListRow
          icon={<Mail />}
          value={<Badge tone="warn">2</Badge>}
          disabled={disabled}
          onClick={noop}
          action={
            <button
              type="button"
              className="list-row__action"
              aria-label={c.invite}
              disabled={disabled}
              onClick={noop}
            >
              <Plus aria-hidden="true" />
            </button>
          }
        >
          {c.invites}
        </ListRow>
      </List>
      <List>
        <ListRow icon={<LogOut />} danger onClick={noop} chevron={false}>
          {c.logout}
        </ListRow>
      </List>
    </div>
  );
}

const meta = {
  title: 'UI/List',
  component: List,
  render: () => <Settings />,
} satisfies Meta<typeof List>;
export default meta;
type Story = StoryObj;

export const Default: Story = {};
export const Disabled: Story = { render: () => <Settings disabled /> };
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const Pressed: Story = { parameters: { pseudo: { active: true } } };
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
/** descriptionNowrap: a long description stays on one line with an ellipsis. */
export const DescriptionNowrap: Story = {
  render: () => (
    <List>
      <ListRow
        icon={<KeyRound />}
        description="Created Nov 13 · used today · synced on three devices"
        descriptionNowrap
        value="80.5 kg"
        onClick={noop}
      >
        iPhone
      </ListRow>
    </List>
  ),
  globals: { viewport: { value: 'iphoneSE' } },
};
export const DescriptionNowrapDark: Story = {
  ...DescriptionNowrap,
  globals: { ...DescriptionNowrap.globals, theme: 'dark' },
};
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};
function SwitchRows() {
  const [on, setOn] = useState(true);
  return (
    <List footer="A tap anywhere on the row toggles the switch.">
      <ListRow
        description="Recognition runs on this device"
        value={
          <Switch checked={on} onChange={setOn} label="AI on this device" />
        }
      >
        AI on this device
      </ListRow>
      <ListRow
        description="Set by the server"
        value={
          <Switch checked={false} onChange={noop} label="Locked" disabled />
        }
      >
        Locked
      </ListRow>
    </List>
  );
}
/** A Switch row: the whole row is the switch's label (OCT-542). */
export const SwitchRow: Story = { render: () => <SwitchRows /> };
export const SwitchRowDark: Story = {
  ...SwitchRow,
  globals: { theme: 'dark' },
};
/** current: the item being worked on, e.g. the step in cooking mode. */
export const Current: Story = {
  render: () => (
    <List>
      {['Fry the onion', 'Add the rice', 'Simmer 20 minutes'].map((text, k) => (
        <ListRow
          key={k}
          chevron={false}
          current={k === 1 ? 'step' : undefined}
          description={`Step ${k + 1} of 3${k === 1 ? ' · now' : ''}`}
          onClick={noop}
        >
          {text}
        </ListRow>
      ))}
    </List>
  ),
};
export const CurrentDark: Story = { ...Current, globals: { theme: 'dark' } };
/** expanded: a row that unfolds more rows, chevron down and aria-expanded (OCT-153 2.6). */
export const Expand: Story = {
  render: () => (
    <List title="Days above target">
      <ListRow value="2,600 kcal" onClick={noop}>
        Tue, 3 Nov
      </ListRow>
      <ListRow accent expanded={false} onClick={noop}>
        2 more days
      </ListRow>
    </List>
  ),
};
export const ExpandDark: Story = { ...Expand, globals: { theme: 'dark' } };
/** `titleRef`: the title takes focus, e.g. «Goal» opened from the weight screen (OCT-1324). */
export const TitleFocus: Story = {
  render: () => (
    <List title="Goal" titleRef={(el) => el?.focus()}>
      <ListRow value="75 kg">Target weight</ListRow>
    </List>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading')).toHaveFocus();
  },
};
export const TitleFocusDark: Story = {
  ...TitleFocus,
  globals: { theme: 'dark' },
};

/** action: a small plain button at the title's end, e.g. «Copy day» over the meals (OCT-592 5.1). */
export const TitleAction: Story = {
  render: () => (
    <List
      title="4 meals"
      action={
        <Button variant="plain" small onClick={noop}>
          <CalendarPlus aria-hidden="true" />
          Copy day
        </Button>
      }
    >
      <ListRow onClick={noop} value="520 kcal">
        Breakfast
      </ListRow>
      <ListRow onClick={noop} value="480 kcal">
        Lunch
      </ListRow>
    </List>
  ),
};
export const TitleActionDark: Story = {
  ...TitleAction,
  globals: { theme: 'dark' },
};
/** The card's footer: the state on the left, a danger «Turn off» at the end; a long state wraps (OCT-187 1.2). */
function FooterRows({ long = false }: { long?: boolean }) {
  const { t } = useT();
  return (
    <List>
      {[
        { state: 'on', detail: '', disabled: false },
        { state: 'on', detail: t('integr.mcp.read_only'), disabled: false },
        {
          state: 'error',
          detail: t('integr.webhooks.failing', {
            name: 'ntfy.example.org/very-long-topic-name',
          }),
          disabled: false,
        },
        { state: 'on', detail: '', disabled: true },
        ...(long
          ? [
              { state: 'error', detail: NAME_80, disabled: false },
              { state: 'off', detail: WORD_40, disabled: false },
            ]
          : []),
      ].map(({ state, detail, disabled }, k) => (
        <ListRow
          key={k}
          icon={<KeyRound />}
          description={t('integr.tokens.desc')}
          onClick={noop}
          action={
            <div className="list-row__foot">
              <IntegrationStatus state={state as IntegrationState}>
                {detail && `·\u00a0${detail}`}
              </IntegrationStatus>
              <button
                type="button"
                className="list-row__action list-row__action--danger"
                disabled={disabled}
                onClick={noop}
              >
                {t('integr.turn_off')}
              </button>
            </div>
          }
        >
          {t('integr.tokens.title')}
        </ListRow>
      ))}
    </List>
  );
}
export const ActionFooter: Story = { render: () => <FooterRows /> };
export const ActionFooterDark: Story = {
  ...ActionFooter,
  globals: { theme: 'dark' },
};

/** Edge copy: 80 characters, and a 40-character word without spaces. */
const NAME_80 =
  'Chicken breast fillet baked with herbs, lemon, garlic sauce and roasted potatoes';
const WORD_40 = 'Fortydaysofbreakfastwithoutasinglemissed';

function LongRows() {
  return (
    <List title={NAME_80}>
      <ListRow
        icon={<KeyRound />}
        value={<Badge tone="ok">{WORD_40}</Badge>}
        onClick={noop}
      >
        {NAME_80}
      </ListRow>
      <ListRow
        icon={<Globe />}
        value={NAME_80}
        description={WORD_40}
        onClick={noop}
      >
        {WORD_40}
      </ListRow>
      <ListRow icon={<Mail />} value={<Badge tone="warn">{NAME_80}</Badge>}>
        {WORD_40}
      </ListRow>
    </List>
  );
}

/** OCT-1188: a state note that wraps keeps 6em beside the state or takes its own line, never a letter per line. */
function expectNotesByWords(root: HTMLElement) {
  const notes = root.querySelectorAll('.integration-status__note');
  expect(notes.length).toBeGreaterThan(0);
  for (const note of notes) {
    const n = note.getBoundingClientRect();
    const line = note.parentElement!.getBoundingClientRect();
    const { lineHeight, fontSize } = getComputedStyle(note);
    if (n.height > parseFloat(lineHeight) * 1.5)
      expect(n.width, note.textContent ?? '').toBeGreaterThanOrEqual(
        Math.min(line.width, 6 * parseFloat(fontSize)) - 0.5,
      );
  }
}

/** OCT-1188: 320 px with the default text size — state notes move under the state and wrap by words. */
export const Narrow320: Story = {
  render: () => <FooterRows long />,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(
        canvasElement.querySelectorAll('.integration-status__note'),
      ).toHaveLength(4);
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(root.clientWidth);
      expectNotesByWords(canvasElement);
    });
  },
};
export const Narrow320Dark: Story = {
  ...Narrow320,
  globals: { ...Narrow320.globals, theme: 'dark' },
};
export const Narrow320Russian: Story = {
  ...Narrow320,
  globals: { ...Narrow320.globals, locale: 'ru' },
};

/** OCT-1185, OCT-1186: 320 px with 175 % text — labels, values, badges and footer actions stay inside the row. */
export const Narrow320LargeText: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--section-gap)' }}>
      <Settings />
      <LongRows />
      <FooterRows long />
    </div>
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      // The rows render after the dictionary loads: check them, not an empty canvas.
      expect(canvasElement.querySelectorAll('.list-row__value')).toHaveLength(
        7,
      );
      const root = document.documentElement;
      expect(root.scrollWidth).toBe(root.clientWidth);
      // The card clips its rows, so compare every descendant with its row's edge.
      for (const item of canvasElement.querySelectorAll('.list__item')) {
        const end = item.getBoundingClientRect().right;
        for (const el of item.querySelectorAll('*'))
          expect(
            el.getBoundingClientRect().right,
            `${el.className} «${el.textContent?.slice(0, 40)}»`,
          ).toBeLessThanOrEqual(end + 0.5);
      }
      // A footer action never covers the state: with no room it takes its own line.
      for (const action of canvasElement.querySelectorAll(
        '.list-row__foot > .list-row__action',
      )) {
        const a = action.getBoundingClientRect();
        const state = action.parentElement!.firstElementChild!;
        if (state === action) continue;
        for (const el of [state, ...state.querySelectorAll('*')]) {
          const s = el.getBoundingClientRect();
          const apart =
            s.right <= a.left + 0.5 ||
            s.bottom <= a.top + 0.5 ||
            s.top >= a.bottom - 0.5;
          expect(apart).toBe(true);
        }
      }
      // A short one-word value («English», «3») keeps one line, not a letter per line.
      for (const value of canvasElement.querySelectorAll('.list-row__value')) {
        const text = value.textContent ?? '';
        if (/\s/.test(text) || text.length > 12) continue;
        const lh = parseFloat(getComputedStyle(value).lineHeight);
        expect(value.getBoundingClientRect().height).toBeLessThan(lh * 1.5);
      }
      expectNotesByWords(canvasElement);
    });
  },
};
export const Narrow320LargeTextDark: Story = {
  ...Narrow320LargeText,
  globals: { ...Narrow320LargeText.globals, theme: 'dark' },
};
export const Narrow320LargeTextRussian: Story = {
  ...Narrow320LargeText,
  globals: { ...Narrow320LargeText.globals, locale: 'ru' },
};

/** The person screen's pairs, a one-line description, and the edge copy as a value. */
function ShortValues() {
  const { t } = useT();
  return (
    <List>
      {(['people.on', 'people.off'] as const).flatMap((state) => [
        <ListRow
          key={`recipes ${state}`}
          icon={<BookOpen />}
          value={t(state)}
          onClick={noop}
        >
          {t('people.recipes')}
        </ListRow>,
        <ListRow
          key={`fridge ${state}`}
          icon={<Refrigerator />}
          value={t(state)}
          onClick={noop}
        >
          {t('people.fridge')}
        </ListRow>,
      ])}
      <ListRow icon={<Globe />} value={NAME_80} onClick={noop}>
        {t('people.recipes')}
      </ListRow>
      <ListRow icon={<Mail />} value={WORD_40} onClick={noop}>
        {t('people.fridge')}
      </ListRow>
      <ListRow value={t('people.on')} description={NAME_80} descriptionNowrap>
        {t('people.recipes')}
      </ListRow>
    </List>
  );
}

/** OCT-1382: 320 px with the default text size — no word breaks in a short value or its label. */
export const Narrow320Values: Story = {
  render: () => <ShortValues />,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const texts = [
        ...canvasElement.querySelectorAll('.list-row__label, .list-row__value'),
      ];
      expect(texts).toHaveLength(14);
      expect(
        texts.flatMap(brokenWords).filter((word) => word !== WORD_40),
      ).toEqual([]);
      expect(
        pastBox(
          canvasElement,
          '.list__item:not(:has(.list-row__description--nowrap))',
        ),
      ).toEqual([]);
      // The cut description leaves the value beside the label.
      const [label, value] = texts
        .slice(-2)
        .map((el) => el.getBoundingClientRect());
      expect(value!.top).toBeLessThan(label!.bottom);
    });
  },
};
export const Narrow320ValuesDark: Story = {
  ...Narrow320Values,
  globals: { ...Narrow320Values.globals, theme: 'dark' },
};
export const Narrow320ValuesRussian: Story = {
  ...Narrow320Values,
  globals: { ...Narrow320Values.globals, locale: 'ru' },
};

/** OCT-1382: with 200 % text «Холодильник» is wider than its row and breaks with a hyphen.
    Chromium on Linux has no Russian hyphenation, so the play checks the style: look at the break in WebKit. */
export const Narrow320ValuesLargestTextRussian: Story = {
  render: () => <ShortValues />,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const labels = [...canvasElement.querySelectorAll('.list-row__label')];
      expect(labels).toHaveLength(7);
      for (const label of labels)
        expect(getComputedStyle(label).hyphens).toBe('auto');
      const values = [...canvasElement.querySelectorAll('.list-row__value')];
      expect(
        values.flatMap(brokenWords).filter((word) => word !== WORD_40),
      ).toEqual([]);
      expect(
        pastBox(
          canvasElement,
          '.list__item:not(:has(.list-row__description--nowrap))',
        ),
      ).toEqual([]);
    });
  },
};

/** OCT-1436: WebKit hyphenated this English word past the edge of the row; other 40-character words fit. */
const LONG_NAME = 'Aleksandrakonstantinovnaverkhnepokrovska';

function LongWordRows() {
  const { t } = useT();
  return (
    <List>
      <ListRow>{LONG_NAME}</ListRow>
      <ListRow description={LONG_NAME}>{t('people.recipes')}</ListRow>
      <ListRow icon={<Users />} onClick={noop}>
        {LONG_NAME}
      </ListRow>
      <ListRow value={t('people.on')} onClick={noop}>
        {LONG_NAME}
      </ListRow>
      <ListRow icon={<Users />} value={t('people.on')} onClick={noop}>
        {LONG_NAME}
      </ListRow>
      <ListRow
        icon={<Users />}
        value={
          <Button small variant="plain">
            {t('split.recall')}
          </Button>
        }
      >
        {LONG_NAME}
      </ListRow>
    </List>
  );
}

export const Narrow320LongWordLargestText: Story = {
  render: () => <LongWordRows />,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findAllByRole('button');
    await expect(canvasElement.querySelectorAll('.list__item')).toHaveLength(6);
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    await expect(pastBox(canvasElement, '.list__item')).toEqual([]);
  },
};
export const Narrow320LongWordLargestTextRussian: Story = {
  ...Narrow320LongWordLargestText,
  globals: { ...Narrow320LongWordLargestText.globals, locale: 'ru' },
};
