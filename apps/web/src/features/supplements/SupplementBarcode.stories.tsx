import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import type { BarcodeResult } from '../../data/products';
import { SupplementBarcode } from './SupplementBarcode';

const CODE = '4006381333931';

const answer = (r: BarcodeResult) => async () => r;

/** Types the code and presses «Find». */
const find = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const c = within(canvasElement);
  fireEvent.change(await c.findByRole('textbox'), { target: { value: CODE } });
  fireEvent.click(c.getByRole('button'));
};

const meta = {
  title: 'Screens/Supplements/SupplementBarcode',
  component: SupplementBarcode,
  args: {
    onDone: () => {},
    onPhoto: () => {},
    lookup: answer({ product: null, from: null, off: 'missing' }),
  },
} satisfies Meta<typeof SupplementBarcode>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };

/** 3.6: the digits and «Find». */
export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Ru: Story = { globals: ru };
/** 3.4: nothing found — the digits, «By photo» first with AI. */
export const NotFound: Story = { play: find };
export const NotFoundDark: Story = { ...NotFound, globals: dark };
export const NotFoundRu: Story = { ...NotFound, globals: ru };
/** 3.4 without AI: «Enter manually» is the main one. */
export const NotFoundNoAi: Story = {
  ...NotFound,
  args: { onPhoto: undefined },
};
/** 3.5: the database didn't answer — «Try again». */
export const Down: Story = {
  args: {
    onPhoto: undefined,
    lookup: answer({ product: null, from: null, off: 'down' }),
  },
  play: find,
};
export const DownDark: Story = { ...Down, globals: dark };
export const DownRu: Story = { ...Down, globals: ru };
