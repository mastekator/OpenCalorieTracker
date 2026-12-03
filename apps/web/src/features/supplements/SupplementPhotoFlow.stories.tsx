import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SupplementLabel } from '@oct/shared';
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

/** POST /api/ai/supplements/label answers `label`; none hangs, as while the model reads. */
const answer = (label?: SupplementLabel) => () => {
  const real = window.fetch;
  window.fetch = async (input, init) =>
    String(input).includes('/api/ai/supplements/label')
      ? label
        ? Response.json(label)
        : new Promise(() => {})
      : real(input, init);
  return () => {
    window.fetch = real;
  };
};

const guess: SupplementLabel = {
  result: 'guess',
  name: 'Vitamin D3 2000 IU',
  doseAmount: 2000,
  doseUnit: 'iu',
};

const meta = {
  title: 'Screens/Supplements/SupplementPhotoFlow',
  component: SupplementPhotoFlow,
  args: { onDone: () => {}, onClose: () => {} },
  loaders: [async () => ({ file: await bottle() })],
} satisfies Meta<typeof SupplementPhotoFlow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };
const withPhoto: Story['render'] = (args, { loaded }) => (
  <SupplementPhotoFlow {...args} file={loaded.file as File} />
);

/** 4.1: before the shot — what to photograph, camera or library. */
export const Hint: Story = {};
export const HintDark: Story = { globals: dark };
export const HintDesktop: Story = { globals: desktop };
export const HintRu: Story = { globals: ru };
/** 4.2: reading the label; leaving cancels it. */
export const Reading: Story = { beforeEach: answer(), render: withPhoto };
export const ReadingDark: Story = { ...Reading, globals: dark };
export const ReadingRu: Story = { ...Reading, globals: ru };
/** 4.4: a guess by the bottle — «Yes, correct», «Fix», «Photograph the label». */
export const Check: Story = { beforeEach: answer(guess), render: withPhoto };
export const CheckDark: Story = { ...Check, globals: dark };
export const CheckDesktop: Story = { ...Check, globals: desktop };
export const CheckRu: Story = { ...Check, globals: ru };
/** 4.6 on «Check»: no dose on the bottle. */
export const CheckNoDose: Story = {
  beforeEach: answer({ ...guess, doseAmount: null, doseUnit: null }),
  render: withPhoto,
};
export const CheckNoDoseDark: Story = { ...CheckNoDose, globals: dark };
/** 4.7: nothing recognized — «Retake» or «Enter manually». */
export const NotFound: Story = {
  beforeEach: answer({
    result: 'not_found',
    name: null,
    doseAmount: null,
    doseUnit: null,
  }),
  render: withPhoto,
};
export const NotFoundDark: Story = { ...NotFound, globals: dark };
export const NotFoundRu: Story = { ...NotFound, globals: ru };
