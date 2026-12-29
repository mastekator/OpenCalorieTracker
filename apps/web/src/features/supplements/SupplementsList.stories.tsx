import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, within } from 'storybook/test';
import type { MeResponse, Supplement } from '@oct/shared';
import {
  brokenWords,
  largerText,
  largestText,
  pastBox,
  pastWindow,
  textRect,
} from '../../../.storybook/largeText';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { SUPPS, supp } from './fixtures';
import { SupplementsList } from './SupplementsList';

const user = { id: 34, role: 'user', locale: 'en' } as MeResponse;
const OMEGA_NOTE = { ...SUPPS[1]!, note: 'after meals' };
const STOPPED = [
  supp(101, 'Zinc', {
    doseAmount: 25,
    doseUnit: 'mg',
    stoppedOn: '2026-11-20',
  }),
  supp(102, 'Iron', { stoppedOn: '2027-01-15' }),
];
const LIST = [SUPPS[0]!, OMEGA_NOTE, SUPPS[2]!, SUPPS[3]!, ...STOPPED];

/** Puts `list` into the local copy; `online = false` fakes no network. */
const seed =
  (list: Supplement[], online = true) =>
  async () => {
    const db = await openUserDb(user.id);
    await db.clear('supplements');
    for (const s of list) await db.put('supplements', s);
    db.close();
    if (online) return;
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    return () => void delete (navigator as { onLine?: boolean }).onLine;
  };

const meta = {
  title: 'Screens/Supplements/SupplementsList',
  component: SupplementsList,
  decorators: [
    (Story) => (
      <ToastProvider>
        <DataProvider user={user}>
          <Story />
        </DataProvider>
      </ToastProvider>
    ),
  ],
  beforeEach: seed(LIST),
} satisfies Meta<typeof SupplementsList>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };

/** 2.1: taking, not taking, the disclaimer. */
export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
export const Ru: Story = { globals: ru };
export const RuDark: Story = { globals: { ...ru, ...dark } };
/** Only taking: no «Not taking» group. */
export const OnlyTaking: Story = { beforeEach: seed(SUPPS) };
/** An empty list: «Add» and the disclaimer. */
export const Empty: Story = { beforeEach: seed([]) };
export const EmptyDark: Story = { ...Empty, globals: dark };
const NAME_80 =
  'Magnesium glycinate with vitamin B6 and zinc, evening capsules, a very long name';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';
const phone = { viewport: { value: 'phone320' } };

/** «Taking again» goes under the text, which takes the whole row; nothing sticks out. */
const underText: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findAllByRole('button', {
    name: /^(Taking again|Снова принимаю)$/,
  });
  for (const item of canvasElement.querySelectorAll(
    '.supp-list__stopped .list__item',
  )) {
    const label = item.querySelector('.list-row__label')!;
    const row = item.querySelector('.list-row')!;
    const { paddingLeft, paddingRight } = getComputedStyle(row);
    await expect(label.getBoundingClientRect().width).toBeCloseTo(
      item.getBoundingClientRect().width -
        parseFloat(paddingLeft) -
        parseFloat(paddingRight),
      0,
    );
    await expect(
      item.querySelector('.button')!.getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(row.getBoundingClientRect().bottom - 0.5);
    // The 40-character word is wider than the row.
    if (!label.textContent!.startsWith(WORD_40))
      await expect(brokenWords(label)).toEqual([]);
  }
  await expect(
    pastBox(canvasElement, '.supp-list__stopped .list__rows'),
  ).toEqual([]);
  await expect(pastWindow(canvasElement, '.supp-list *')).toEqual([]);
};

/** 320 px (OCT-1481): already under the text with the default text size, as in the other lists. */
export const Narrow320: Story = { globals: phone, play: underText };
export const Narrow320Ru: Story = {
  ...Narrow320,
  globals: { ...phone, ...ru },
};
export const Narrow320LargerText: Story = {
  ...Narrow320,
  decorators: [largerText],
};
export const Narrow320LargerTextRu: Story = {
  ...Narrow320LargerText,
  globals: { ...phone, ...ru },
};
export const Narrow320LargestText: Story = {
  ...Narrow320,
  decorators: [largestText],
};
export const Narrow320LargestTextDark: Story = {
  ...Narrow320LargestText,
  globals: { ...phone, ...dark },
};
export const Narrow320LargestTextRu: Story = {
  ...Narrow320LargestText,
  globals: { ...phone, ...ru },
};
/** The same with an 80-character name and a 40-character word. */
export const Narrow320LongNamesLargerText: Story = {
  ...Narrow320LargerText,
  beforeEach: seed([
    SUPPS[0]!,
    { ...STOPPED[0]!, name: NAME_80 },
    { ...STOPPED[1]!, name: WORD_40 },
  ]),
};
export const Narrow320LongNamesLargestText: Story = {
  ...Narrow320LongNamesLargerText,
  decorators: [largestText],
};
export const Narrow320LongNamesLargestTextRu: Story = {
  ...Narrow320LongNamesLargestText,
  globals: { ...phone, ...ru },
};

/** 320 px (OCT-1484): a short name is whole between the handle and the arrow; long ones wrap inside the row. */
const besideHandle: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByText(WORD_40);
  const rows = canvasElement.querySelectorAll(
    '.list__item:has(> .list-row__lead)',
  );
  await expect(rows).toHaveLength(4);
  for (const row of rows) {
    const box = (selector: string) =>
      row.querySelector(selector)!.getBoundingClientRect();
    const label = row.querySelector('.list-row__label')!;
    const chevron = box('.list-row__chevron');
    await expect(box('.list-row__lead').width).toBeGreaterThanOrEqual(44);
    await expect(box('.list-row__lead').height).toBeGreaterThanOrEqual(44);
    await expect(textRect(label).right).toBeLessThanOrEqual(chevron.left + 0.5);
    // On the name's line, not under it.
    await expect(chevron.top).toBeLessThan(box('.list-row__label').bottom);
    if (/^(Magnesium|Магний)$/.test(label.firstChild!.textContent!))
      await expect(brokenWords(label)).toEqual([]);
  }
  await expect(pastBox(canvasElement, '.list__rows')).toEqual([]);
  await expect(pastWindow(canvasElement, '.supp-list *')).toEqual([]);
};
export const Narrow320HandleLargerText: Story = {
  globals: phone,
  decorators: [largerText],
  beforeEach: seed([
    supp(1, 'Magnesium'),
    supp(2, 'Магний'),
    supp(3, NAME_80),
    supp(4, WORD_40),
  ]),
  play: besideHandle,
};
export const Narrow320HandleLargerTextRu: Story = {
  ...Narrow320HandleLargerText,
  globals: { ...phone, ...ru },
};
export const Narrow320HandleLargestText: Story = {
  ...Narrow320HandleLargerText,
  decorators: [largestText],
};
export const Narrow320HandleLargestTextDark: Story = {
  ...Narrow320HandleLargestText,
  globals: { ...phone, ...dark },
};
export const Narrow320HandleLargestTextRu: Story = {
  ...Narrow320HandleLargestText,
  globals: { ...phone, ...ru },
};

/** 2.6: offline — «Add» and «Taking again» off, the bar says why. */
export const Offline: Story = { beforeEach: seed(LIST, false) };
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRu: Story = { ...Offline, globals: ru };
/** 2.7: 30 taking — «Taking again» shows the limit alert. */
export const Limit: Story = {
  beforeEach: seed([
    ...Array.from({ length: 30 }, (_, i) => supp(i + 1, `Supplement ${i + 1}`)),
    ...STOPPED,
  ]),
  play: async () => {
    const [button] = await within(document.body).findAllByRole('button', {
      name: /^(Taking again|Снова принимаю)$/,
    });
    fireEvent.click(button!);
  },
};
export const LimitDark: Story = { ...Limit, globals: dark };
export const LimitRu: Story = { ...Limit, globals: ru };

const grip = () =>
  within(document.body).findByRole('button', {
    name: /^(Move|Переместить) Vitamin D3$/,
  });

/** 2.1: a tap or Enter on ⠿ opens «Move up / Move down». */
export const MoveMenu: Story = {
  play: async () => {
    fireEvent.click(await grip());
  },
};
export const MoveMenuDark: Story = { ...MoveMenu, globals: dark };
export const MoveMenuRu: Story = { ...MoveMenu, globals: ru };

/** 2.7: mid-drag, the row is lifted (the pointer stays down). */
export const Dragging: Story = {
  play: async () => {
    const handle = await grip();
    const { top } = handle.getBoundingClientRect();
    fireEvent.pointerDown(handle, { button: 0, clientY: top + 10 });
    fireEvent.pointerMove(window, { clientY: top + 20 });
  },
};
export const DraggingDark: Story = { ...Dragging, globals: dark };
