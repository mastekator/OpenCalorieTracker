import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { largerText, pastBox, pastWindow } from '../../../.storybook/largeText';
import { DayEstimate, type EstimateState } from './DayEstimate';

const LONG_80 =
  "Grandma's soft boiled chicken egg with Rindfleischgemüseeintopfmitkräuternundknq";
const WORD_40 = 'Rindfleischgemüseeintopfmitkräuternundkn';

const meta = {
  title: 'Micros/DayEstimate',
  component: DayEstimate,
  // Each story gives its own state; the union has no common one.
  args: { idle: 6, online: true, onRun: fn() } as never,
} satisfies Meta<typeof DayEstimate>;
export default meta;
type Story = StoryObj<typeof DayEstimate>;

const dark = { theme: 'dark' };
const state = (args: object) =>
  ({ args: { idle: undefined, ...args } }) as unknown as Story;
const inDark = (story: Story): Story => ({ ...story, globals: dark });

/** The sheet's text is about 50 % known or more. */
export const Idle: Story = {};
export const IdleDark = inDark(Idle);

/** Too little data: the card says it instead of the sheet's notice. */
export const IdleLow = {
  args: { low: 'Micronutrients are known for 7% of what you ate.' },
} as Story;
export const IdleLowDark = inDark(IdleLow);

export const Busy = state({ busy: 6 });
export const BusyDark = inDark(Busy);

export const Offline = { args: { online: false } } as Story;
export const OfflineDark = inDark(Offline);

export const DoneAll = state({
  done: { estimated: 6, total: 6, missed: [], edited: [] },
});
export const DoneAllDark = inDark(DoneAll);

export const DoneSome = state({
  done: { estimated: 5, total: 6, missed: ['Chak-chak'], edited: [] },
});
export const DoneSomeDark = inDark(DoneSome);

/** One dish had no match, another was edited while AI answered. */
export const DoneEdited = state({
  done: { estimated: 4, total: 6, missed: ['Chak-chak'], edited: ['Plov'] },
});
export const DoneEditedDark = inDark(DoneEdited);

export const Nothing = state({
  done: { estimated: 0, total: 1, missed: ['Chak-chak'], edited: [] },
});
export const NothingDark = inDark(Nothing);

export const AllEdited = state({
  done: { estimated: 0, total: 1, missed: [], edited: ['Plov'] },
});
export const AllEditedDark = inDark(AllEdited);

export const Failed = state({ error: 'ai_unavailable' });
export const FailedDark = inDark(Failed);

/** Other errors keep their usual words. */
export const Quota = state({ error: 'ai_quota_exceeded' });
export const QuotaDark = inDark(Quota);
/** The server runs one estimate at a time. */
export const OtherDay = state({ error: 'too_many_attempts' });
export const OtherDayDark = inDark(OtherDay);
export const NoConnection = state({ error: 'network' });
export const NoConnectionDark = inDark(NoConnection);

/** The first try fails, the second one succeeds. */
function TwoTries() {
  const [state, setState] = useState<EstimateState | { idle: number }>({
    idle: 6,
  });
  const run = () => {
    setState({ busy: 6 });
    setTimeout(
      () =>
        setState(
          'error' in state
            ? { done: { estimated: 6, total: 6, missed: [], edited: [] } }
            : { error: 'ai_unavailable' },
        ),
      300,
    );
  };
  return <DayEstimate {...state} online onRun={run} />;
}

/** Focus stays in the card as its views replace each other (OCT-1313). */
export const KeepsFocus: Story = {
  render: () => <TwoTries />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByRole('button')).focus();
    await userEvent.keyboard('{Enter}');
    const alert = await canvas.findByRole('alert');
    await expect(within(alert).getByRole('button')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvas.getByRole('button')).toHaveAttribute('aria-busy', 'true'),
    );
    await expect(canvas.getByRole('button')).toHaveFocus();
    const result = await canvas.findByRole('status');
    await expect(result.parentElement).toHaveFocus();
  },
};
export const KeepsFocusDark = inDark(KeepsFocus);

const phone320 = { viewport: { value: 'phone320' } };
const fits: Story['play'] = async ({ canvasElement }) => {
  await expect(pastBox(canvasElement, '.day-est, .banner')).toEqual([]);
  await expect(pastWindow(canvasElement, '*')).toEqual([]);
};

/** 320 px, 175 % text: an 80-character name, a 40-letter word, more than three names. */
export const Edge: Story = {
  ...state({
    done: {
      estimated: 9,
      total: 14,
      missed: [LONG_80, WORD_40, 'Chak-chak', 'Plov', 'Borscht'],
      edited: [],
    },
  }),
  globals: phone320,
  decorators: [largerText],
  parameters: { layout: 'padded' },
  play: fits,
};
export const EdgeDark: Story = { ...Edge, globals: { ...phone320, ...dark } };
export const EdgeBusy: Story = { ...Edge, ...state({ busy: 88 }) };
export const EdgeIdle: Story = { ...Edge, ...IdleLow };
export const EdgeOtherDay: Story = { ...Edge, ...OtherDay };
export const EdgeOtherDayRu: Story = {
  ...EdgeOtherDay,
  globals: { ...phone320, locale: 'ru' },
};
