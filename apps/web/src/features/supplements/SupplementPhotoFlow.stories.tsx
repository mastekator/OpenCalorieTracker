import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import type { SupplementPhoto } from '@oct/shared';
import {
  brokenShortWords,
  largestText,
  pastBox,
} from '../../../.storybook/largeText';
import { SupplementPhotoFlow } from './SupplementPhotoFlow';

/** A drawn stand-in for a bottle: the browser must be able to decode it. */
async function bottle() {
  const canvas = new OffscreenCanvas(400, 300);
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#e9eef0';
  c.fillRect(0, 0, 400, 300);
  c.fillStyle = '#2f6b4f';
  c.fillRect(140, 40, 120, 230);
  c.fillStyle = '#f4f1e8';
  c.fillRect(150, 110, 100, 80);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
  return new File([blob], 'bottle.jpg', { type: 'image/jpeg' });
}

/** POST /api/supplements/photo answers `reply` (a Response as is); none hangs, as while reading. */
const answer = (reply?: Partial<SupplementPhoto> | Response) => () => {
  const real = window.fetch;
  window.fetch = async (input, init) =>
    String(input).includes('/api/supplements/photo')
      ? reply instanceof Response
        ? reply.clone()
        : reply
          ? Response.json({ ...NONE, ...reply })
          : new Promise(() => {})
      : real(input, init);
  return () => {
    window.fetch = real;
  };
};

const NONE: SupplementPhoto = {
  draft: { name: null, doseAmount: null, doseUnit: null },
  source: 'none',
  barcode: { code: null, status: 'unread' },
  label: null,
};
const guess: Partial<SupplementPhoto> = {
  draft: { name: 'Vitamin D3 2000 IU', doseAmount: 2000, doseUnit: 'iu' },
  source: 'label',
  label: 'guess',
};
// Edge data: 80 characters, and a 40-character word with no spaces.
const LONG =
  'Supercalifragilisticexpialidociousvitamin D3 cholecalciferol softgels 2000 IU x';

const meta = {
  title: 'Screens/Supplements/SupplementPhotoFlow',
  component: SupplementPhotoFlow,
  // The real photo comes from the loader; `file` is only here for the types.
  args: {
    file: new File([], 'bottle.jpg'),
    ai: true,
    onDone: () => {},
    onClose: () => {},
  },
  loaders: [async () => ({ file: await bottle() })],
  render: (args, { loaded }) => (
    <SupplementPhotoFlow {...args} file={loaded.file as File} />
  ),
} satisfies Meta<typeof SupplementPhotoFlow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };
const narrow = { viewport: { value: 'phone320' } };

/** Reading with AI: barcode and label; leaving cancels it. */
export const Reading: Story = { beforeEach: answer() };
export const ReadingDark: Story = { ...Reading, globals: dark };
export const ReadingRu: Story = { ...Reading, globals: ru };
/** Reading without AI: the barcode only. */
export const ReadingBarcode: Story = { ...Reading, args: { ai: false } };
export const ReadingBarcodeDark: Story = { ...ReadingBarcode, globals: dark };
/** 4.4: a guess by the bottle — «Yes, correct», «Fix», «Photograph the label». */
export const Check: Story = { beforeEach: answer(guess) };
export const CheckDark: Story = { ...Check, globals: dark };
export const CheckDesktop: Story = { ...Check, globals: desktop };
export const CheckRu: Story = { ...Check, globals: ru };
/** Edge data: an 80-character name with a 40-character word. */
export const CheckLongName: Story = {
  beforeEach: answer({ ...guess, draft: { ...guess.draft!, name: LONG } }),
  globals: narrow,
};
/** OCT-1557: 200 % text at 320 px — the buttons keep to the sheet, a long word breaks inside its button. */
export const Check320LargestText: Story = {
  ...Check,
  globals: narrow,
  decorators: [largestText],
  play: async () => {
    // The sheet is a portal outside the canvas.
    const buttons = () =>
      document.querySelectorAll<HTMLElement>('.supp-photo__footer button');
    await waitFor(() => expect(buttons()).toHaveLength(3));
    for (const el of document.querySelectorAll('.sheet, .sheet *'))
      if (getComputedStyle(el).overflowX !== 'visible')
        await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    await expect(pastBox(document.body, '.supp-photo__footer')).toEqual([]);
    for (const button of buttons()) {
      await expect(pastBox(button.parentElement!, 'button')).toEqual([]);
      const { paddingLeft, paddingRight } = getComputedStyle(button);
      const line =
        button.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      await expect(brokenShortWords(button, line)).toEqual([]);
    }
  },
};
export const Check320LargestTextDark: Story = {
  ...Check320LargestText,
  globals: { ...narrow, ...dark },
};
export const Check320LargestTextRu: Story = {
  ...Check320LargestText,
  globals: { ...narrow, ...ru },
};
/** WebKit broke «label» here, though it fits in a line. */
export const Check390LargestText: Story = {
  ...Check320LargestText,
  globals: { viewport: { value: 'iphone390' } },
};
/** 4.6 on «Check»: no dose on the bottle. */
export const CheckNoDose: Story = {
  beforeEach: answer({
    ...guess,
    draft: { name: 'Vitamin D3', doseAmount: null, doseUnit: null },
  }),
};
export const CheckNoDoseDark: Story = { ...CheckNoDose, globals: dark };
/** No AI, no barcode on the photo: «Retake», «Enter barcode digits», «Enter manually». */
export const MissCode: Story = {
  args: { ai: false, onDigits: () => {} },
  beforeEach: answer(NONE),
};
export const MissCodeDark: Story = { ...MissCode, globals: dark };
export const MissCodeRu: Story = { ...MissCode, globals: ru };
export const MissCodeNarrow: Story = { ...MissCode, globals: narrow };
export const MissCodeDesktop: Story = { ...MissCode, globals: desktop };
/** No AI, the barcode is read but not in the database: no digits button. */
export const MissBase: Story = {
  args: { ai: false, onDigits: () => {} },
  beforeEach: answer({
    barcode: {
      code: '4607001234567890123456789012345678901234',
      status: 'missing',
    },
  }),
};
export const MissBaseDark: Story = { ...MissBase, globals: dark };
export const MissBaseRu: Story = { ...MissBase, globals: ru };
export const MissBaseNarrow: Story = {
  ...MissBase,
  globals: { ...narrow, ...ru },
};
/** With AI: the barcode is read but not in the database, the label unread — the code stays. */
export const MissBaseAi: Story = {
  args: { onDigits: () => {} },
  beforeEach: answer({
    barcode: { code: '4607001234567', status: 'missing' },
    label: 'not_found',
  }),
};
export const MissBaseAiDark: Story = { ...MissBaseAi, globals: dark };
export const MissBaseAiRu: Story = { ...MissBaseAi, globals: ru };
/** With AI: neither a barcode nor a label. */
export const NotFound: Story = {
  args: { onDigits: () => {} },
  beforeEach: answer({ label: 'not_found' }),
};
export const NotFoundDark: Story = { ...NotFound, globals: dark };
export const NotFoundRu: Story = { ...NotFound, globals: ru };
/** No AI, the database didn’t answer: «Try again» with the same photo. */
export const Down: Story = {
  args: { ai: false },
  beforeEach: answer(
    Response.json(
      { error: { code: 'barcode_lookup_unavailable' } },
      { status: 503 },
    ),
  ),
};
export const DownDark: Story = { ...Down, globals: dark };
export const DownRu: Story = { ...Down, globals: ru };
/** The photo wasn’t sent: «No connection», «Try again». */
export const Offline: Story = {
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = async (input, init) =>
      String(input).includes('/api/supplements/photo')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
};
export const OfflineDark: Story = { ...Offline, globals: dark };
export const OfflineRu: Story = { ...Offline, globals: ru };
