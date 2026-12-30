import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  addDays,
  NO_DIET,
  type Diet,
  type MeResponse,
  type Offer,
  type OfferItem,
  type Meal,
  type ProfileResponse,
  type Split,
} from '@oct/shared';
import {
  brokenWords,
  largerText,
  largeText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { tr } from '../../../.storybook/tr';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { ToastProvider } from '../../ui/Toast/Toast';
import { atPath } from '../../ui/navStory';
import { localToday } from '../diary/day';
import { SplitOffers } from './SplitOffers';

const NAME_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
const NAME_60 = 'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and sisters';
const DISH_80 =
  'Homemade wholegrain pancakes with cottage cheese, wild berries and salted caramel';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';

const today = localToday();
const at = (day: string, time: string) =>
  new Date(`${day}T${time}:00`).toISOString();

const dish = (over: Partial<OfferItem> = {}): OfferItem => ({
  name: 'Pizza Margherita',
  grams: 200,
  unit: null,
  kcal: 500,
  proteinG: 22,
  fatG: 18,
  carbsG: 62,
  micros: null,
  illustration: 'pizza',
  estimated: true,
  ...over,
});
const SALAD = dish({
  name: 'Tuna salad',
  grams: 125,
  kcal: 155,
  proteinG: 12,
  fatG: 9,
  carbsG: 6,
  illustration: 'salad',
});
const offer = (id: number, over: Partial<Offer> = {}): Offer => ({
  id,
  fromName: 'Anna',
  eatenAt: at(today, '19:20'),
  mealType: 'dinner',
  prevDay: false,
  photo: { id: 'eggs.jpg', full: false },
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  items: [dish(), SALAD],
  ...over,
});
const YESTERDAY = offer(2, {
  fromName: 'Mom',
  photo: null,
  eatenAt: at(addDays(today, -1), '13:05'),
  mealType: 'lunch',
  items: [dish()],
});
const LONG = offer(1, {
  fromName: NAME_80,
  items: [
    dish({ name: DISH_80, grams: 1250, kcal: 12_345 }),
    dish({ name: WORD_40, unit: 'ml' }),
  ],
});

/** The user's own dinner after giving half away. */
const DINNER = {
  id: 9,
  clientId: 'dinner',
  eatenAt: at(today, '08:20'),
  tzOffsetMin: 0,
  localDate: today,
  mealType: 'dinner',
  photo: null,
  split: true,
  items: [dish({ kcal: 501 }), SALAD],
  kcal: 656,
} as unknown as Meal;
const split = (id: number, over: Partial<Split> = {}): Split => ({
  id,
  mealClientId: 'dinner',
  toName: 'Sasha',
  dishName: null,
  status: 'declined',
  parts: 2,
  mine: 1,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  restored: false,
  seen: false,
  ...over,
});

type Server = {
  offers?: Offer[];
  splits?: Split[];
  meal?: Meal;
  diet?: Diet;
  offline?: boolean;
  /** The answer to «Accept»: a refusal with this status, or no answer. */
  reply?: string;
};

const serve =
  ({
    offers = [],
    splits = [],
    meal = DINNER,
    diet,
    offline = false,
    reply,
  }: Server) =>
  () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: splits.length ? [meal] : [],
          splits,
          deletedMealClientIds: [],
          offers,
          ...(diet && { profile: { rev: 1, diet } as ProfileResponse }),
        });
      if (url.startsWith('/api/offers') && reply && reply !== 'network')
        return Response.json(
          { error: { code: 'offer_closed', details: { status: reply } } },
          { status: 409 },
        );
      throw new TypeError('offline');
    };
    if (offline)
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => false,
      });
    return () => {
      globalThis.fetch = real;
      if (offline) delete (navigator as { onLine?: boolean }).onLine;
    };
  };

/** A dish someone offers the user (OCT-1221 §4). Theme and language: toolbar. */
const meta = {
  title: 'People/SplitOffers',
  component: SplitOffers,
  args: { today, units: 'metric', hidden: new Set<string>() },
  decorators: [
    atPath,
    (Story) => {
      const user = {
        id: 1263,
        role: 'user',
        locale: 'en',
        name: 'Alex',
      } as MeResponse;
      return (
        <ToastProvider>
          <SessionContext
            value={{
              user,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={user}>
              <Story />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      );
    },
  ],
} satisfies Meta<typeof SplitOffers>;
export default meta;
type Story = StoryObj<typeof meta>;
type Play = NonNullable<Story['play']>;
const dark = { globals: { theme: 'dark' } };
const phone320 = { viewport: { value: 'phone320' } };

/** Sheets are modal <dialog>s: looked up in the whole page, the top one last. */
const press = async (
  { canvasElement, globals }: Parameters<Play>[0],
  key: Parameters<typeof tr>[1],
  params?: Parameters<typeof tr>[2],
) => {
  const page = within(canvasElement.ownerDocument.body);
  const label = tr(globals, key, params);
  const buttons = await page.findAllByRole('button', {
    name: (name) => name.startsWith(label),
  });
  await userEvent.click(buttons.at(-1)!);
};
const openDetails: Play = (context) => press(context, 'split_offer.where');
const accept: Play = (context) => press(context, 'split_offer.accept');

export const One: Story = { beforeEach: serve({ offers: [offer(1)] }) };
export const OneDark: Story = { ...One, ...dark };

const SIOMAY = {
  id: 'siomay',
  name: 'Siomay with peanut sauce',
  illustration: 'fish' as const,
};
/** OCT-1425: a dish with parts goes by its name and picture. */
export const DishWithParts: Story = {
  beforeEach: serve({
    offers: [
      offer(1, {
        photo: null,
        items: [
          dish({ name: 'Steamed fish dumplings', partOf: SIOMAY }),
          dish({ name: 'Peanut sauce', grams: 40, partOf: SIOMAY }),
          SALAD,
        ],
      }),
    ],
  }),
};
export const DishWithPartsDark: Story = { ...DishWithParts, ...dark };

/** The dish's illustration instead of a photo; the day in words. */
export const NoPhotoYesterday: Story = {
  beforeEach: serve({ offers: [YESTERDAY] }),
};

/** Ounces of a user with US units; the dish names stay the sender's. */
export const UsUnits: Story = { ...One, args: { units: 'us' } };

/** The user has restrictions: the dish was not checked against them. */
export const WithRestrictions: Story = {
  beforeEach: serve({
    offers: [offer(1)],
    diet: { ...NO_DIET, type: 'vegetarian' },
  }),
};

export const Several: Story = {
  beforeEach: serve({
    offers: [offer(1), YESTERDAY, offer(3, { photo: null })],
  }),
};
export const SeveralDark: Story = { ...Several, ...dark };

export const AllOffers: Story = {
  ...Several,
  play: (context) => press(context, 'split_offer.more', { count: 2 }),
};
export const AllOffersDark: Story = { ...AllOffers, ...dark };

export const Details: Story = {
  beforeEach: serve({
    offers: [offer(1)],
    diet: { ...NO_DIET, type: 'vegetarian' },
  }),
  play: openDetails,
};
export const DetailsDark: Story = { ...Details, ...dark };

/** The dish and its parts under it (OCT-1429). */
export const DetailsParts: Story = { ...DishWithParts, play: openDetails };
export const DetailsPartsDark: Story = { ...DetailsParts, ...dark };
export const DetailsPartsRussian: Story = {
  ...DetailsParts,
  globals: { locale: 'ru' },
};

/** The day row opens the days of «Copy to…». */
export const DetailsDay: Story = {
  ...Details,
  play: async (context) => {
    await openDetails(context);
    const page = within(context.canvasElement.ownerDocument.body);
    const row = (await page.findAllByRole('button', { expanded: false })).at(
      -1,
    )!;
    await userEvent.click(row);
    await expect(row.getAttribute('aria-expanded')).toBe('true');
    // In view, not under the pinned buttons.
    const body = context.canvasElement.ownerDocument.body;
    const days = body.querySelector('.copy-meal__days')!;
    const acts = body.querySelector('.split-offer__acts--stack')!;
    await waitFor(() =>
      expect(days.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        acts.getBoundingClientRect().top,
      ),
    );
  },
};

/** 00:00–03:59: the previous day is picked as the sender had it. */
export const DetailsNight: Story = {
  beforeEach: serve({
    offers: [
      offer(1, {
        photo: null,
        eatenAt: at(today, '01:20'),
        mealType: 'snack',
        prevDay: true,
      }),
    ],
  }),
  play: openDetails,
};
export const DetailsNightDark: Story = { ...DetailsNight, ...dark };

export const DeclineAsk: Story = {
  ...One,
  play: (context) => press(context, 'split_offer.decline'),
};

export const Offline: Story = {
  beforeEach: serve({ offers: [offer(1)], offline: true }),
};
export const OfflineDark: Story = { ...Offline, ...dark };

export const Failed: Story = {
  beforeEach: serve({ offers: [offer(1)], reply: 'network' }),
  play: accept,
};
export const FailedDark: Story = { ...Failed, ...dark };

const late = (reply: string): Story => ({
  beforeEach: serve({ offers: [offer(1)], reply }),
  play: accept,
});
export const Withdrawn: Story = late('recalled');
export const WithdrawnDark: Story = { ...Withdrawn, ...dark };
export const Expired: Story = late('expired');
export const Canceled: Story = late('canceled');
export const AcceptedElsewhere: Story = late('accepted');
export const DeclinedElsewhere: Story = late('declined');

/** News for the sender (OCT-1221 §3): the part stays, one tap restores the whole. */
export const NewsDeclined: Story = {
  beforeEach: serve({ splits: [split(1)] }),
};
export const NewsDeclinedDark: Story = { ...NewsDeclined, ...dark };

/** One dish of yesterday's meal. */
export const NewsExpired: Story = {
  beforeEach: serve({
    splits: [split(1, { status: 'expired', dishName: SALAD.name })],
    meal: { ...DINNER, localDate: addDays(today, -1) },
  }),
};

/** The recipient's account is gone; the dish was renamed, so no number. */
export const NewsCanceled: Story = {
  beforeEach: serve({
    splits: [split(1, { status: 'canceled', toName: null, dishName: 'Soup' })],
  }),
};

/** Recognized again from the photo, the entry is the whole: nothing to take back (OCT-1543). */
export const NewsWhole: Story = {
  beforeEach: serve({ splits: [split(1)], meal: { ...DINNER, split: false } }),
};
export const NewsWholeDark: Story = { ...NewsWhole, ...dark };
/** Recognized again, then split anew: still nothing to take back for the older offer (OCT-1544). */
export const NewsWholeBefore: Story = {
  beforeEach: serve({ splits: [split(1, { whole: true })] }),
};
export const NewsWholeBeforeDark: Story = { ...NewsWholeBefore, ...dark };
export const NewsWholeOffline: Story = {
  beforeEach: serve({
    splits: [split(1)],
    meal: { ...DINNER, split: false },
    offline: true,
  }),
};
export const NewsOffline: Story = {
  beforeEach: serve({ splits: [split(1)], offline: true }),
};
export const NewsOfflineDark: Story = { ...NewsOffline, ...dark };

/** No answer to «Leave as is»: a toast, the card stays. */
export const NewsFailed: Story = {
  ...NewsDeclined,
  play: async (context) => {
    await press(context, 'split.news.keep');
    await within(context.canvasElement.ownerDocument.body).findByText(
      tr(context.globals, 'split.news.keep_failed'),
    );
  },
};

/** An offer to answer goes first, the news waits behind it. */
export const OffersAndNews: Story = {
  beforeEach: serve({
    offers: [offer(1)],
    splits: [split(2), split(3, { status: 'expired', toName: 'Lee' })],
  }),
};
export const OffersAndNewsAll: Story = {
  ...OffersAndNews,
  play: (context) => press(context, 'split.news.more', { count: 2 }),
};
export const OffersAndNewsAllDark: Story = { ...OffersAndNewsAll, ...dark };

/** Nothing past the window, nor out of the card or the sheet. */
const fits: Play = async ({ canvas, canvasElement }) => {
  await canvas.findAllByText(new RegExp(NAME_80));
  const root = canvasElement.ownerDocument.body;
  await waitFor(() => expect(pastWindow(root, '*:not(.sr-only)')).toEqual([]));
  await expect(
    pastBox(root, '.split-offer, .split-offers, .split-offer__acts'),
  ).toEqual([]);
  for (const button of root.querySelectorAll(
    '.split-offer__acts button:not(:has(.button__spinner))',
  ))
    await expect(brokenWords(button)).toEqual([]);
};
const fitsDetails: Play = async (context) => {
  await openDetails(context);
  await fits(context);
};
const long = serve({
  offers: [LONG, YESTERDAY],
  diet: { ...NO_DIET, type: 'vegetarian' },
});

/** An 80-character name and dish, a 40-character word at 320 px (AC-J.3). */
export const Long320: Story = {
  beforeEach: long,
  globals: phone320,
  play: fits,
};
export const LongLargeText: Story = {
  ...Long320,
  decorators: [largerText],
};
export const LongDetails320: Story = { ...Long320, play: fitsDetails };
/** A dish of 80 characters, a part of 40 without a space (OCT-1429). */
export const LongPartsDetails320: Story = {
  ...LongDetails320,
  beforeEach: serve({
    offers: [
      {
        ...LONG,
        items: [
          ...LONG.items.map((i) => ({
            ...i,
            partOf: { ...SIOMAY, name: DISH_80 },
          })),
          SALAD,
        ],
      },
    ],
  }),
};
export const LongPartsDetails320RussianDark: Story = {
  ...LongPartsDetails320,
  globals: { ...phone320, locale: 'ru', theme: 'dark' },
};
export const LongPartsDetailsLargeText: Story = {
  ...LongPartsDetails320,
  decorators: [largerText],
};
export const LongDetailsLargeText: Story = {
  ...LongLargeText,
  play: fitsDetails,
};

/** A long name is cut in the title: two lines at most (three at 200 %), the rest of the phrase whole, the full name read aloud (OCT-1357). */
const shortTitle =
  (name: string, cut: boolean, lines: number): Play =>
  async (context) => {
    await openDetails(context);
    const { canvasElement, globals } = context;
    const root = canvasElement.ownerDocument.body;
    await within(root).findByRole('dialog', {
      name: tr(globals, 'split_offer.from', { name }),
    });
    const title = root.querySelector('.sheet__title')!;
    const line = parseFloat(getComputedStyle(title).lineHeight);
    await expect(title.getBoundingClientRect().height).toBeLessThanOrEqual(
      line * lines + 1,
    );
    const short = title.querySelector('.short-name')!;
    await expect(short.scrollWidth > short.clientWidth).toBe(cut);
    await expect(pastBox(root, '.sheet__title')).toEqual([]);
    await expect(pastWindow(root, '.sheet *')).toEqual([]);
  };
const titled = (
  fromName: string,
  decorator: typeof largeText,
  globals = {},
): Story => ({
  beforeEach: serve({ offers: [offer(1, { fromName })] }),
  globals: { ...phone320, ...globals },
  decorators: [decorator],
  play: shortTitle(
    fromName,
    fromName.length > 4,
    decorator === largestText ? 3 : 2,
  ),
});
export const TitleLargeText = titled(NAME_60, largeText);
export const TitleLargeTextRussianDark = titled(NAME_60, largeText, {
  locale: 'ru',
  theme: 'dark',
});
export const TitleWordLargeText = titled(WORD_40, largeText);
export const TitleWordLargestText = titled(WORD_40, largestText);
export const TitleLargestTextRussian = titled(NAME_60, largestText, {
  locale: 'ru',
});
/** A short name stays whole. */
export const TitleShort = titled('Anna', largeText);
export const TitleShortLargestText = titled('Анна', largestText, {
  locale: 'ru',
});

export const NewsLong320: Story = {
  ...Long320,
  beforeEach: serve({
    splits: [
      split(1, { toName: NAME_80, dishName: WORD_40 }),
      split(2, { toName: WORD_40 }),
    ],
  }),
};
export const NewsWholeLong320: Story = {
  ...Long320,
  beforeEach: serve({
    splits: [
      split(1, { toName: NAME_80, dishName: WORD_40 }),
      split(2, { toName: WORD_40 }),
    ],
    meal: { ...DINNER, split: false },
  }),
};
export const NewsLongLargeText: Story = {
  ...NewsLong320,
  decorators: [largerText],
};
