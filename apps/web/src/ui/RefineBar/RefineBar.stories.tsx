import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Ban, Clock, ImageOff, WifiOff } from 'lucide-react';
import {
  largestText,
  largerText,
  largeText,
  pastBox,
  pastWindow,
  textRect,
} from '../../../.storybook/largeText';
import { Banner } from '../Banner/Banner';
import { RefineBar } from './RefineBar';

type Props = ComponentProps<typeof RefineBar>;

/** Keeps the text like the edit screen does. */
function Demo(props: Props) {
  const [value, setValue] = useState(props.value);
  return <RefineBar {...props} value={value} onChange={setValue} />;
}

const meta = {
  title: 'UI/RefineBar',
  component: Demo,
  decorators: (Story) => (
    <div style={{ maxWidth: 390, padding: 16 }}>
      <Story />
    </div>
  ),
  args: {
    value: '',
    onChange: fn(),
    onRefine: fn(),
    onAgain: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const text = 'there’s chicken in the noodles, about 80 g';

/** A.1: one line; the buttons show on focus or with text. */
export const Idle: Story = {};
export const IdleDark: Story = { globals: dark };
/** A.3: typed or dictated; «Refine» is the main action. */
export const Typed: Story = { args: { value: text } };
export const TypedDark: Story = { args: { value: text }, globals: dark };
/** A.3: the counter from 250 characters on. */
const long = { value: 'a'.repeat(262) };
export const Counter: Story = { args: long };
export const CounterDark: Story = { args: long, globals: dark };
/** D.11 / C.3: no photo — «What did you eat», no «Recognize again». */
const textOnly = { textOnly: true, onAgain: undefined };
export const TextOnly: Story = { args: textOnly };
export const TextOnlyDark: Story = { args: textOnly, globals: dark };
/** B: the request runs; the list above is locked. */
export const Busy: Story = { args: { busy: 'busy' } };
export const BusyDark: Story = { args: { busy: 'busy' }, globals: dark };
/** B.1: the sent text under the indicator. */
const query = { busy: 'busy', value: text } satisfies Partial<Props>;
export const BusyWithQuery: Story = { args: query };
export const BusyWithQueryDark: Story = { args: query, globals: dark };

/** B.3: «Recognize again» running. */
const busyAgain = { busy: 'busy', mode: 'again' } satisfies Partial<Props>;
export const BusyAgain: Story = { args: busyAgain };
export const BusyAgainDark: Story = { args: busyAgain, globals: dark };

/** B: after 10 s. */
export const Slow: Story = { args: { busy: 'slow' } };
export const SlowDark: Story = { args: { busy: 'slow' }, globals: dark };
/** D.3: offline — text stays, the buttons wait. */
const offline = {
  value: text,
  disabled: true,
  note: (
    <>
      <WifiOff aria-hidden="true" />
      Needs a connection
    </>
  ),
} satisfies Partial<Props>;
export const Offline: Story = { args: offline };
export const OfflineDark: Story = { args: offline, globals: dark };
/** D.4: the photo is still in the offline queue. */
const queued = {
  disabled: true,
  onAgain: undefined,
  note: (
    <>
      <Clock aria-hidden="true" />
      The photo isn’t sent yet — you can refine with text once you’re online
    </>
  ),
} satisfies Partial<Props>;
export const Queued: Story = { args: queued };
export const QueuedDark: Story = { args: queued, globals: dark };
/** D.10: the photo is gone — text only. */
const gone = {
  onAgain: undefined,
  note: (
    <>
      <ImageOff aria-hidden="true" />
      The photo is no longer stored
    </>
  ),
} satisfies Partial<Props>;
export const PhotoGone: Story = { args: gone };
export const PhotoGoneDark: Story = { args: gone, globals: dark };
/** ADR-0020 §6: the admin's limit for this visit is used up — the buttons wait. */
const limit = {
  value: 'one more thing',
  disabled: true,
  note: (
    <span className="refine__note-status" role="status">
      <Ban aria-hidden="true" />
      Refinement limit reached — edit by hand
    </span>
  ),
} satisfies Partial<Props>;
export const LimitReached: Story = { args: limit };
export const LimitReachedDark: Story = { args: limit, globals: dark };
/** D.5: unavailable or timed out — «Try again». */
const unavailable = {
  value: text,
  error: (
    <Banner
      tone="danger"
      title="AI is unavailable right now"
      actions={<button type="button">Try again</button>}
    >
      The list is unchanged. Try again later or edit by hand.
    </Banner>
  ),
} satisfies Partial<Props>;
export const Unavailable: Story = { args: unavailable };
export const UnavailableDark: Story = { args: unavailable, globals: dark };
/** D.6: the provider's quota (429). */
const quota = {
  value: text,
  error: (
    <Banner tone="warning" title="AI request limit reached. Try again later">
      The list is unchanged.
    </Banner>
  ),
} satisfies Partial<Props>;
export const Quota: Story = { args: quota };
export const QuotaDark: Story = { args: quota, globals: dark };
/** D.7: invalid answer after the retry. */
const invalid = {
  value: text,
  error: (
    <Banner
      tone="warning"
      title="Couldn’t refine — try wording it differently"
    />
  ),
} satisfies Partial<Props>;
export const Invalid: Story = { args: invalid };
export const InvalidDark: Story = { args: invalid, globals: dark };
/** D.8: the AI removed every dish. */
const empty = {
  value: text,
  error: (
    <Banner
      tone="warning"
      title="AI removed every dish — the list is unchanged"
    />
  ),
} satisfies Partial<Props>;
export const Empty: Story = { args: empty };
export const EmptyDark: Story = { args: empty, globals: dark };
/** C.1 / C.2: the list was updated — the kcal shift, «Removed», «Undo». */
const result = {
  result: { kcalDelta: -115, removed: ['Baked sweet potato'], onUndo: fn() },
} satisfies Partial<Props>;
export const Result: Story = { args: result };
export const ResultDark: Story = { args: result, globals: dark };
/** OCT-234 H.2: an answer chip — «Answer applied» with «Undo». */
const answered = {
  result: { kcalDelta: -150, removed: [], onUndo: fn(), answered: true },
} satisfies Partial<Props>;
export const Answered: Story = { args: answered };
export const AnsweredDark: Story = { args: answered, globals: dark };
/** OCT-352 3.2: the answer was the user's recipe — «· by recipe». */
const byRecipe = {
  result: {
    kcalDelta: -240,
    removed: [],
    onUndo: fn(),
    answered: true,
    byRecipe: true,
  },
} satisfies Partial<Props>;
export const AnsweredByRecipe: Story = { args: byRecipe };
export const AnsweredByRecipeDark: Story = { args: byRecipe, globals: dark };
/** OCT-1448: the drink became the user's own one — «· my drink». */
const byOwn = {
  result: {
    kcalDelta: -20,
    removed: [],
    onUndo: fn(),
    answered: true,
    byOwn: true,
  },
} satisfies Partial<Props>;
export const AnsweredByOwn: Story = { args: byOwn };
export const AnsweredByOwnDark: Story = { args: byOwn, globals: dark };
const added = {
  result: { kcalDelta: 48, removed: [], onUndo: fn() },
} satisfies Partial<Props>;
export const ResultAdded: Story = { args: added };
export const ResultAddedDark: Story = { args: added, globals: dark };

/** OCT-1459, 320 px: the icon stays beside the text, nothing is cut or covered, the button is tappable. */
const fits: Story['play'] = async ({ canvasElement }) => {
  // The Russian dictionary loads first.
  const strip = await waitFor(() => {
    const el = canvasElement.querySelector('.refine__result, .refine__busy');
    expect(el).not.toBeNull();
    return el!;
  });
  await document.fonts.ready;
  expect(pastWindow(document.body, '.refine *')).toEqual([]);
  expect(pastBox(canvasElement, `.${strip.className}`)).toEqual([]);
  const [icon, text] = strip.children;
  const i = icon!.getBoundingClientRect();
  const box = text!.getBoundingClientRect();
  expect(i.right).toBeLessThanOrEqual(box.left);
  expect(i.top).toBeGreaterThanOrEqual(box.top - 0.5);
  expect(i.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
  const button = strip.querySelector('button')!;
  const b = button.getBoundingClientRect();
  // The query line ellipsizes: its text rect is wider than what shows.
  const right = Math.max(box.right, textRect(text!, '.refine__query').right);
  expect(b.left >= right - 0.5 || b.top >= box.bottom - 0.5).toBe(true);
  expect(b.height).toBeGreaterThanOrEqual(44);
  // Neither the text nor the button touches the strip's edge.
  const edge = strip.getBoundingClientRect();
  expect(box.top - edge.top).toBeGreaterThanOrEqual(3.5);
  expect(edge.bottom - b.bottom).toBeGreaterThanOrEqual(3.5);
  button.scrollIntoView({ block: 'center' });
  const at = button.getBoundingClientRect();
  expect(
    button.contains(
      document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2),
    ),
  ).toBe(true);
};
const removedLong = {
  result: {
    kcalDelta: -1240,
    removed: [
      // 80 characters, then a word of 40 letters.
      'Chicken soup with homemade noodles, carrots, parsley and a spoon of sour cream!!',
      'Donaudampfschifffahrtselektrizitaetenhau',
    ],
    onUndo: fn(),
  },
} satisfies Partial<Props>;
const slowQuery = { busy: 'slow', value: text } satisfies Partial<Props>;
const fit = (
  args: Story['args'],
  size: typeof largeText,
  globals: Record<string, string>,
): Story => ({
  args,
  decorators: [size],
  globals: { viewport: { value: 'phone320' }, ...globals },
  play: fits,
});
const ru = { locale: 'ru' };
const en = { locale: 'en' };
export const Answered320At150Ru = fit(byRecipe, largeText, ru);
export const Answered320At150RuDark = fit(byRecipe, largeText, {
  ...ru,
  ...dark,
});
export const Answered320At150En = fit(byRecipe, largeText, en);
export const Answered320At150EnDark = fit(byRecipe, largeText, {
  ...en,
  ...dark,
});
export const Answered320At175Ru = fit(byRecipe, largerText, ru);
export const Answered320At175RuDark = fit(byRecipe, largerText, {
  ...ru,
  ...dark,
});
export const Answered320At175En = fit(byRecipe, largerText, en);
export const Answered320At175EnDark = fit(byRecipe, largerText, {
  ...en,
  ...dark,
});
export const Answered320At200Ru = fit(byRecipe, largestText, ru);
export const Answered320At200RuDark = fit(byRecipe, largestText, {
  ...ru,
  ...dark,
});
export const Answered320At200En = fit(byRecipe, largestText, en);
export const Answered320At200EnDark = fit(byRecipe, largestText, {
  ...en,
  ...dark,
});
export const Own320At200Ru = fit(byOwn, largestText, ru);
export const Own320At200EnDark = fit(byOwn, largestText, { ...en, ...dark });
export const Removed320At150Ru = fit(removedLong, largeText, ru);
export const Removed320At150RuDark = fit(removedLong, largeText, {
  ...ru,
  ...dark,
});
export const Removed320At150En = fit(removedLong, largeText, en);
export const Removed320At150EnDark = fit(removedLong, largeText, {
  ...en,
  ...dark,
});
export const Removed320At175Ru = fit(removedLong, largerText, ru);
export const Removed320At175RuDark = fit(removedLong, largerText, {
  ...ru,
  ...dark,
});
export const Removed320At175En = fit(removedLong, largerText, en);
export const Removed320At175EnDark = fit(removedLong, largerText, {
  ...en,
  ...dark,
});
export const Removed320At200Ru = fit(removedLong, largestText, ru);
export const Removed320At200RuDark = fit(removedLong, largestText, {
  ...ru,
  ...dark,
});
export const Removed320At200En = fit(removedLong, largestText, en);
export const Removed320At200EnDark = fit(removedLong, largestText, {
  ...en,
  ...dark,
});
export const Busy320At150Ru = fit(slowQuery, largeText, ru);
export const Busy320At150RuDark = fit(slowQuery, largeText, { ...ru, ...dark });
export const Busy320At150En = fit(slowQuery, largeText, en);
export const Busy320At150EnDark = fit(slowQuery, largeText, { ...en, ...dark });
export const Busy320At175Ru = fit(slowQuery, largerText, ru);
export const Busy320At175RuDark = fit(slowQuery, largerText, {
  ...ru,
  ...dark,
});
export const Busy320At175En = fit(slowQuery, largerText, en);
export const Busy320At175EnDark = fit(slowQuery, largerText, {
  ...en,
  ...dark,
});
export const Busy320At200Ru = fit(slowQuery, largestText, ru);
export const Busy320At200RuDark = fit(slowQuery, largestText, {
  ...ru,
  ...dark,
});
export const Busy320At200En = fit(slowQuery, largestText, en);
export const Busy320At200EnDark = fit(slowQuery, largestText, {
  ...en,
  ...dark,
});

/** OCT-1542, 320 px: the hint is whole at every text size, before the tap and in focus. */
const hintFits: Story['play'] = async ({ canvasElement }) => {
  // The Russian dictionary loads first.
  const field = await waitFor(() => {
    const el = canvasElement.querySelector<HTMLTextAreaElement>('textarea');
    expect(el).not.toBeNull();
    return el!;
  });
  await document.fonts.ready;
  for (const size of ['100%', '125%', '150%', '175%', '200%']) {
    document.documentElement.style.fontSize = size;
    for (const focused of [false, true]) {
      if (focused) await userEvent.click(field);
      else field.blur();
      await waitFor(() =>
        expect(!!canvasElement.querySelector('.refine__actions')).toBe(focused),
      );
      // The same text in a plain box shows the height it needs.
      const probe = document.createElement('div');
      probe.style.font = getComputedStyle(field).font;
      probe.style.width = `${field.clientWidth}px`;
      probe.style.whiteSpace = 'pre-wrap';
      probe.style.overflowWrap = 'break-word';
      probe.textContent = field.placeholder;
      document.body.append(probe);
      const needs = probe.offsetHeight;
      probe.remove();
      const cut = Math.max(0, needs - field.clientHeight - 1);
      await expect({ size, focused, cut }).toEqual({ size, focused, cut: 0 });
      await expect(pastWindow(document.body, '.refine *')).toEqual([]);
    }
  }
};
const hint = (args: Story['args'], globals: Record<string, string>): Story => ({
  args,
  decorators: [largestText],
  globals: { viewport: { value: 'phone320' }, ...globals },
  play: hintFits,
});
export const Hint320Ru = hint({}, ru);
export const Hint320RuDark = hint({}, { ...ru, ...dark });
export const Hint320En = hint({}, en);
export const Hint320EnDark = hint({}, { ...en, ...dark });
export const HintTextOnly320Ru = hint(textOnly, ru);
export const HintTextOnly320RuDark = hint(textOnly, { ...ru, ...dark });
export const HintTextOnly320En = hint(textOnly, en);
export const HintTextOnly320EnDark = hint(textOnly, { ...en, ...dark });
