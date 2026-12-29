import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import {
  largerText,
  largestText,
  largeText,
  overlapping,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { List } from '../List/List';
import { StepEditorRow } from './StepEditorRow';

const meta = {
  title: 'UI/StepEditorRow',
  component: StepEditorRow,
  decorators: [(Story) => <List>{Story()}</List>],
  args: {
    index: 0,
    text: 'Dice the meat into 2–3 cm cubes, cut the carrots into strips and the onion into half rings.',
    photoId: null,
    onTextChange: fn(),
    onPhoto: fn(),
    onMenu: fn(),
    onMove: fn(),
  },
} satisfies Meta<typeof StepEditorRow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** No photo: «Photo». */
export const Default: Story = {};
export const DefaultDark: Story = { globals: dark };
/** With a photo: its thumbnail and «Replace». */
export const WithPhoto: Story = {
  args: { index: 1, photoId: 'spaghetti.jpg' },
};
export const WithPhotoDark: Story = { ...WithPhoto, globals: dark };
/** A photo is uploading: its button is disabled. */
export const Uploading: Story = { args: { busy: true } };
export const UploadingDark: Story = { args: { busy: true }, globals: dark };
/** Just added: empty and focused, the placeholder shows. */
export const Empty: Story = { args: { index: 3, text: '', autoFocus: true } };
export const EmptyDark: Story = { ...Empty, globals: dark };
/** A photo but no text blocked Save: the error under the text. */
export const Error: Story = {
  args: {
    index: 1,
    text: '',
    photoId: 'spaghetti.jpg',
    error: 'Add text to step 2',
  },
};
export const ErrorDark: Story = { ...Error, globals: dark };
export const LongText: Story = {
  args: {
    text: 'Add the onion, after 5 minutes the carrots. Fry 7 more minutes, salt, add cumin. Pour in boiling water to cover by a finger, simmer 40 minutes on low heat with the lid on, then add the washed rice and level it without stirring.',
  },
};

/** Large text at 320 px (OCT-1483): the word inside its button, the thumbnail whole, nothing on the handle. */
const large = (size: typeof largeText, args: Story['args']): Story => ({
  args,
  globals: { viewport: { value: 'phone320' } },
  decorators: [size],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', {
      name: /photo|фото/i,
    });
    await expect(
      pastBox(canvasElement, '.step-editor-row__photo-button'),
    ).toEqual([]);
    await expect(pastBox(canvasElement, '.step-editor-row')).toEqual([]);
    await expect(pastWindow(canvasElement, '*')).toEqual([]);
    await expect(
      overlapping(
        canvasElement,
        '.step-editor-row__photo > *, .step-editor-row__grip',
      ),
    ).toEqual([]);
    const img = canvasElement.querySelector('img');
    if (img) await expect(img.offsetWidth).toBe(img.offsetHeight);
  },
});
export const Photo320LargeText = large(largeText, WithPhoto.args);
export const Photo320LargerText = large(largerText, WithPhoto.args);
export const Photo320LargestText = large(largestText, WithPhoto.args);
export const Photo320LargestTextDark: Story = {
  ...Photo320LargestText,
  globals: { ...Photo320LargestText.globals, ...dark },
};
export const NoPhoto320LargestText = large(largestText, {});
export const Error320LargestText = large(largestText, Error.args);
