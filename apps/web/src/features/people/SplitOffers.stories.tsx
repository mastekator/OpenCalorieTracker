import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  addDays,
  NO_DIET,
  type Diet,
  type MeResponse,
  type Offer,
  type OfferItem,
  type ProfileResponse,
} from '@oct/shared';
import {
  brokenWords,
  largerText,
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

type Server = {
  offers: Offer[];
  diet?: Diet;
  offline?: boolean;
  /** The answer to «Accept»: a refusal with this status, or no answer. */
  reply?: string;
};

const serve =
  ({ offers, diet, offline = false, reply }: Server) =>
  () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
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
  args: { today, units: 'metric' },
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
export const LongDetailsLargeText: Story = {
  ...LongLargeText,
  play: fitsDetails,
};
