import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import {
  brokenWords,
  largerText,
  largestText,
  pastBox,
  largeText,
  pastWindow,
  wrapped,
  checkWords,
} from '../../../.storybook/largeText';
import { matchIllustration, type Meal, type Split } from '@oct/shared';
import { DataContext } from '../../data/DataContext';
import type { Db, Op } from '../../data/db';
import { useT } from '../../i18n';
import { List } from '../../ui/List/List';
import { MealRow } from './MealRow';

const meal = (over: Partial<Meal>) =>
  ({
    id: 1,
    clientId: '00000000-0000-4000-8000-000000000001',
    eatenAt: '2026-11-13T10:24:00Z',
    tzOffsetMin: 180,
    localDate: '2026-11-13',
    mealType: 'lunch',
    photo: null,
    recalcOffer: false,
    items: [],
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    ...over,
  }) as Meal;
// First dish has the most kcal, so it gives the illustration of a meal without a photo.
const dishes = (...names: string[]) =>
  names.map((name, i) => ({
    name,
    illustration: matchIllustration(name),
    kcal: 100 - i,
  })) as Meal['items'];

// No API in Storybook: the photo fails to load and falls back to the illustration, like offline.
const MEALS = [
  meal({
    id: 3,
    mealType: 'snack',
    eatenAt: '2026-11-13T21:35:00Z',
    localDate: '2026-11-13',
    tzOffsetMin: 180, // 00:35 next day: late
    items: dishes('Cottage cheese bar', 'Tea'),
    kcal: 380.4,
  }),
  meal({
    id: 2,
    photo: { id: 'demo', full: true },
    items: dishes(
      'Buckwheat with mushrooms',
      'Grilled chicken breast',
      'Egg',
      'Cucumber salad',
    ),
    kcal: 716.6,
  }),
  meal({
    id: 1,
    mealType: 'breakfast',
    eatenAt: '2026-11-13T05:12:00Z',
    items: dishes('Oatmeal with milk', 'Coffee with milk'),
    kcal: 523,
  }),
];

// OCT-1083: an 80-character dish name and a 40-character word, at 13:00 (EN «1:00 PM»).
const LONG = [
  meal({
    id: 4,
    eatenAt: '2026-11-13T10:00:00Z',
    items: dishes(
      'Buckwheat with mushrooms, onions, carrots and a spoon of sour cream on the side!!'.slice(
        0,
        80,
      ),
      'Superlongunbreakablehomemadegranolaword'.padEnd(40, 's'),
    ),
    kcal: 1716.6,
  }),
];

function Meals({
  desktop = false,
  highlight = false,
  long = false,
}: {
  desktop?: boolean;
  highlight?: boolean;
  long?: boolean;
}) {
  const { t } = useT();
  return (
    <List title={t('today.meals')}>
      {(long ? [...LONG, ...MEALS] : MEALS).map((m) => (
        <MealRow
          key={m.id}
          meal={m}
          onOpen={() => {}}
          onDelete={desktop ? () => {} : undefined}
          highlight={highlight && m.id === 3}
        />
      ))}
    </List>
  );
}

const meta = {
  title: 'Diary/MealRow',
  component: Meals,
} satisfies Meta<typeof Meals>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Photo, no photo (dish illustration), late badge, long dishes truncated. */
export const Phone: Story = {};
export const Narrow: Story = { globals: { viewport: { value: 'iphoneSE' } } };
export const Hover: Story = {
  args: { desktop: true },
  globals: { viewport: { value: 'desktop' } },
  parameters: { pseudo: { hover: true } },
};
export const FocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
/** D.2: trash button instead of swipe. */
export const Desktop: Story = {
  args: { desktop: true },
  globals: { viewport: { value: 'desktop' } },
};
/** 6.3 on the phone: «Delete» shown (by swipe, or here by keyboard focus). */
export const SwipeOpen: Story = {
  args: { desktop: true },
  parameters: {
    pseudo: { focusVisible: ['.meal-row:first-child .meal-row__delete'] },
  },
};
export const SwipeOpenDark: Story = {
  ...SwipeOpen,
  globals: { theme: 'dark' },
};
export const Dark: Story = { globals: { theme: 'dark' } };
/** A just-saved meal flashes accent-soft (OCT-16 A.6). */
export const JustSaved: Story = { args: { highlight: true } };

// Queue states by clientId: what mealStatus reads from the outbox.
const OPS: Record<string, Partial<Op>[]> = {
  queued: [{ kind: 'createMeal' }],
  refused: [{ kind: 'createMeal', error: 'validation_failed' }],
  conflicted: [
    { kind: 'patchMeal', conflict: { kind: 'deleted', deletedAt: 0 } },
  ],
};
const at = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();
const split = (toName: string | null, over: Partial<Split> = {}) =>
  ({
    toName,
    status: 'pending',
    expiresAt: at(3),
    restored: false,
    seen: false,
    ...over,
  }) as Split;
const NAME_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';
// Offers by clientId.
const SPLITS: Record<string, Split[]> = {
  waiting: [split('Sasha')],
  over: [
    split('Sasha', { status: 'declined' }),
    split(null, { status: 'expired' }),
  ],
  long: [split(NAME_80), split(WORD_40, { status: 'declined' })],
  // One badge each, for the row height (OCT-1355).
  pending60: [split(NAME_80.slice(0, 60))],
  declined60: [split(NAME_80.slice(0, 60), { status: 'declined' })],
  expired60: [split(NAME_80.slice(0, 60), { status: 'expired' })],
  word40: [split(WORD_40, { status: 'declined' })],
};
const stubDb = {
  getAllFromIndex: async (store: string, _index: string, id: string) =>
    (store === 'splits' ? SPLITS : OPS)[id] ?? [],
} as unknown as Db;

/** OCT-206: «waiting to sync», «not saved» (before «late»), «Choose version» (OCT-157 1.1), a saved meal without a badge. */
export const SyncStatus: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {[
          meal({
            clientId: 'queued',
            items: dishes('Oatmeal with milk', 'Coffee with milk'),
            kcal: 523,
          }),
          {
            ...MEALS[0]!,
            clientId: 'refused',
          },
          meal({
            clientId: 'conflicted',
            mealType: 'dinner',
            items: dishes('Chicken soup', 'Rye bread'),
            kcal: 712,
          }),
          meal({
            clientId: 'saved',
            mealType: 'breakfast',
            items: dishes('Buckwheat with mushrooms'),
            kcal: 310,
          }),
        ].map((m) => (
          <MealRow key={m.clientId} meal={m} onOpen={() => {}} />
        ))}
      </List>
    </DataContext>
  ),
};
export const SyncStatusDark: Story = {
  ...SyncStatus,
  globals: { theme: 'dark' },
};
export const SyncStatusNarrow: Story = {
  ...SyncStatus,
  globals: { viewport: { value: 'iphoneSE' } },
};

// The server sends quick entries (kcal and macros only) with the "quick" illustration, the bolt.
const quick = (name: string, kcal: number) =>
  ({
    name,
    source: 'quick',
    illustration: 'quick',
    kcal,
  }) as Meal['items'][number];

/** OCT-546: a meal of quick entries only gets the bolt; a dish next to a quick entry gives its own illustration. */
export const Quick: Story = {
  render: () => (
    <List title="Today">
      {[
        meal({
          id: 5,
          mealType: 'snack',
          items: [quick('Quick entry', 250)],
          kcal: 250,
        }),
        meal({
          id: 4,
          mealType: 'dinner',
          items: [quick('Quick entry', 400), ...dishes('Chicken soup')],
          kcal: 500,
        }),
      ].map((m) => (
        <MealRow key={m.id} meal={m} onOpen={() => {}} />
      ))}
    </List>
  ),
};
export const QuickDark: Story = { ...Quick, globals: { theme: 'dark' } };
export const QuickDesktop: Story = {
  ...Quick,
  globals: { viewport: { value: 'desktop' } },
};
export const QuickDesktopDark: Story = {
  ...Quick,
  globals: { theme: 'dark', viewport: { value: 'desktop' } },
};

/** OCT-1083: 320 px, large text: the time stays on one line, kcal beside it with a gap or under it, no sideways scroll. */
export const Narrow320LargeText: Story = {
  args: { long: true },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: async () => {
    await waitFor(() =>
      expect(document.querySelectorAll('.meal-row__time').length).toBe(4),
    );
    for (const row of document.querySelectorAll('.meal-row__open')) {
      const time = row.querySelector('.meal-row__time')!;
      const lh = parseFloat(getComputedStyle(time).lineHeight);
      await expect(time.getBoundingClientRect().height).toBeLessThan(lh * 1.5);
      const kcal = row
        .querySelector('.meal-row__kcal')!
        .getBoundingClientRect();
      const main = row
        .querySelector('.meal-row__main')!
        .getBoundingClientRect();
      // Beside the text with a gap, or under it when it does not fit.
      await expect(kcal.left - main.right >= 8 || kcal.top >= main.bottom).toBe(
        true,
      );
      await expect(time.getBoundingClientRect().right).toBeLessThanOrEqual(
        main.right + 0.5,
      );
    }
    await expect(document.documentElement.scrollWidth).toBe(innerWidth);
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

const parts = (name: string, ...names: string[]) =>
  dishes(...names).map((d) => ({
    ...d,
    partOf: {
      id: name,
      name,
      illustration: matchIllustration(name),
      illustrationManual: false,
    },
  }));
const DISH_80 =
  'Steamed siomay with potato, cabbage, boiled egg, tofu and a rich peanut sauce!!!';
/** OCT-1425: a dish with parts goes by its name; an 80-character one ends in «…» at 320 px. */
export const DishWithParts: Story = {
  globals: { viewport: { value: 'phone320' } },
  render: () => (
    <List title="Today">
      {[
        meal({
          id: 2,
          items: [
            ...parts('Chicken soup', 'Broth', 'Noodles', 'Egg'),
            ...dishes('Latte'),
          ],
          kcal: 640,
        }),
        meal({
          id: 1,
          items: [...parts(DISH_80, 'Tofu', 'Egg'), ...dishes('Latte')],
          kcal: 1640,
        }),
      ].map((m) => (
        <MealRow key={m.id} meal={m} onOpen={() => {}} />
      ))}
    </List>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText('Chicken soup, Latte')).toBeVisible();
    await expect(canvas.queryByText(/Tofu|Noodles/)).toBeNull();
    const long = canvas.getByText(`${DISH_80}, Latte`);
    await expect(long.scrollWidth).toBeGreaterThan(long.clientWidth);
    await expect(wrapped(canvasElement, '.meal-row__dishes')).toEqual([]);
    await expect(pastWindow(canvasElement, '.meal-row *')).toEqual([]);
  },
};
export const DishWithPartsDark: Story = {
  ...DishWithParts,
  globals: { ...DishWithParts.globals, theme: 'dark' },
};

/** Badges wider than the row's text column, and statuses cut by their badge. Not pastBox: it counts the text a cut name hides. */
const pastBadge = (root: HTMLElement) =>
  [...root.querySelectorAll('.meal-row__split')].flatMap((el) => {
    const badge = el.closest('.badge')!.getBoundingClientRect();
    const main = el.closest('.meal-row__main')!.getBoundingClientRect();
    const status = document.createRange();
    status.selectNodeContents(el.lastChild!);
    return badge.right > main.right + 0.5 ||
      [...status.getClientRects()].some((r) => r.right > badge.right + 0.5)
      ? [el.textContent]
      : [];
  });

/** OCT-1333: who was offered a part and what became of it. */
export const Shared: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {['waiting', 'over', 'long'].map((clientId) => (
          <MealRow
            key={clientId}
            meal={meal({ clientId, items: dishes('Pizza'), kcal: 501 })}
            onOpen={() => {}}
          />
        ))}
      </List>
    </DataContext>
  ),
};
export const SharedDark: Story = { ...Shared, globals: { theme: 'dark' } };
export const Shared320: Story = {
  ...Shared,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(new RegExp(NAME_80));
    const root = canvasElement.ownerDocument.body;
    await waitFor(() =>
      expect(pastWindow(root, '*:not(.sr-only)')).toEqual([]),
    );
    await expect(pastBadge(root)).toEqual([]);
  },
};
export const SharedLargeText: Story = {
  ...Shared320,
  decorators: [largerText],
};

/** Who an accepted meal came from (OCT-1534 §2): alone, without a name, and after the statuses, before «late». */
const FROM = [
  meal({ clientId: 'saved', from: { name: 'Anna', personId: 1 } }),
  meal({ clientId: 'gone', from: { name: null, personId: null } }),
  meal({ clientId: 'queued', from: { name: 'Anna', personId: 1 } }),
  { ...MEALS[0]!, clientId: 'waiting', from: { name: 'Anna', personId: 1 } },
].map((m) => ({ ...m, items: dishes('Pizza'), kcal: 501 }));
export const From: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {FROM.map((m) => (
          <MealRow key={m.clientId} meal={m} onOpen={() => {}} />
        ))}
      </List>
    </DataContext>
  ),
};
export const FromDark: Story = { ...From, globals: { theme: 'dark' } };
export const FromRussian: Story = { ...From, globals: { locale: 'ru' } };
export const FromDesktop: Story = {
  ...From,
  globals: { viewport: { value: 'desktop' } },
};
/** 80 characters and a word of 40 at 320 px: one line with «…», the icon whole. */
export const FromLong320: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {[
          meal({ clientId: 'saved', from: { name: NAME_80, personId: 1 } }),
          meal({ clientId: 'long', from: { name: WORD_40, personId: 1 } }),
        ].map((m) => (
          <MealRow
            key={m.clientId}
            meal={{ ...m, items: dishes('Pizza'), kcal: 501 }}
            onOpen={() => {}}
          />
        ))}
      </List>
    </DataContext>
  ),
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    for (const badge of await canvas.findAllByText(/^(From|От): /)) {
      await expect(badge.scrollWidth).toBeGreaterThan(badge.clientWidth);
      const icon = badge.previousElementSibling!.getBoundingClientRect();
      await expect(icon.width).toBeGreaterThan(10);
      await expect(
        badge.closest('.badge')!.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(
        badge.closest('.meal-row__main')!.getBoundingClientRect().right + 0.5,
      );
    }
    await expect(wrapped(canvasElement, '.meal-row__split-name')).toEqual([]);
    await expect(pastWindow(canvasElement, '.meal-row *')).toEqual([]);
  },
};
export const FromLong320Russian: Story = {
  ...FromLong320,
  globals: { ...FromLong320.globals, locale: 'ru' },
};
export const FromLong320LargeText: Story = {
  ...FromLong320,
  decorators: [largerText],
};

/** Without a name the badge is not cut: it wraps under its icon when the row is narrow (OCT-1541). */
export const FromNoName320: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {[501, 1501, 10501].map((kcal) => (
          <MealRow
            key={kcal}
            meal={meal({
              clientId: `gone${kcal}`,
              from: { name: null, personId: null },
              items: dishes('Pizza'),
              kcal,
            })}
            onOpen={() => {}}
          />
        ))}
      </List>
    </DataContext>
  ),
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    for (const text of await canvas.findAllByText(/^(Shared with|С вами)/)) {
      await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
      await expect(brokenWords(text)).toEqual([]);
    }
    await expect(pastWindow(canvasElement, '.meal-row *')).toEqual([]);
    await expect(pastBadge(canvasElement)).toEqual([]);
  },
};
export const FromNoName320RussianDark: Story = {
  ...FromNoName320,
  globals: { ...FromNoName320.globals, locale: 'ru', theme: 'dark' },
};
export const FromNoName320LargeTextRussian: Story = {
  ...FromNoName320,
  globals: { ...FromNoName320.globals, locale: 'ru' },
  decorators: [largerText],
};

/** OCT-1355: a long name is cut on one line, the status stays whole, the row stays low. */
export const SharedLongName: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {['pending60', 'declined60', 'expired60', 'word40'].map((clientId) => (
          <MealRow
            key={clientId}
            meal={meal({ clientId, items: dishes('Pizza'), kcal: 501 })}
            onOpen={() => {}}
          />
        ))}
      </List>
    </DataContext>
  ),
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.body;
    await waitFor(() =>
      expect(root.querySelectorAll('.meal-row__split-name').length).toBe(4),
    );
    await expect(wrapped(root, '.meal-row__split-name')).toEqual([]);
    for (const name of root.querySelectorAll('.meal-row__split-name'))
      await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    await expect(pastWindow(root, '*:not(.sr-only)')).toEqual([]);
    await expect(pastBadge(root)).toEqual([]);
    // Measured 106 px, was 122-186. «waiting for a reply» takes two lines of its own at 320 px: 122 px.
    const heights = [...root.querySelectorAll('.meal-row')].map(
      (row) => row.getBoundingClientRect().height,
    );
    const twoLines = innerWidth < 390 && document.documentElement.lang === 'en';
    await expect(heights[0]).toBeLessThan(twoLines ? 126 : 110);
    await expect(Math.max(...heights.slice(1))).toBeLessThan(110);
  },
};

/** OCT-1358: 200 % text, five digits of kcal stay whole. */
export const FiveDigits320LargestText: Story = {
  render: () => (
    <List title="Meals">
      <MealRow
        meal={meal({ items: dishes('Buckwheat'), kcal: 12690 })}
        onOpen={() => {}}
      />
    </List>
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(/^12[,\s]690\s(kcal|ккал)$/);
    await expect(pastBox(canvasElement, '.meal-row__open')).toEqual([]);
  },
};
export const FiveDigits320LargestTextRussian: Story = {
  ...FiveDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1500: with large text the words in the badges stay whole, kcal goes under them;
    the time never runs into kcal, with the longest time too («12:45 PM»). */
export const Badges320LargeText: Story = {
  render: () => (
    <DataContext value={stubDb}>
      <List title="Today">
        {['queued', 'refused', 'conflicted', 'waiting', 'over', 'word40'].map(
          (clientId) => (
            <MealRow
              key={clientId}
              meal={meal({
                clientId,
                eatenAt: '2026-11-13T09:45:00Z',
                items: dishes('Pizza'),
                kcal: 1716.6,
              })}
              onOpen={() => {}}
            />
          ),
        )}
      </List>
    </DataContext>
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.badge')).toHaveLength(7),
    );
    await checkWords(
      canvasElement,
      '.badge:not(:has(.meal-row__split)), .meal-row__split',
      '.meal-row__open',
      async (size) => {
        await expect(pastBadge(canvasElement)).toEqual([]);
        for (const row of canvasElement.querySelectorAll('.meal-row__open')) {
          const box = (part: string) =>
            row.querySelector(`.meal-row__${part}`)!.getBoundingClientRect();
          const [main, time, kcal] = [box('main'), box('time'), box('kcal')];
          await expect(time.right).toBeLessThanOrEqual(main.right + 0.5);
          if (size === '100%')
            await expect(kcal.left).toBeGreaterThan(main.right);
          await expect(
            kcal.left >= main.right + 8 || kcal.top >= main.bottom,
          ).toBe(true);
        }
      },
    );
  },
};
