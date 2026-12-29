import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';
import { largerText, pastWindow } from '../../../.storybook/largeText';
import type { Drink } from '@oct/shared';
import { CustomDrinkSheet } from './CustomDrinkSheet';

const beer: Drink = {
  id: 3,
  name: 'Beer',
  illustration: 'drinks',
  kcal: 43,
  proteinG: 0.5,
  fatG: 0,
  carbsG: 3.6,
  countsWater: false,
  photoId: null,
  defaultMl: null,
  deleted: false,
};

const meta = {
  title: 'Screens/Water/CustomDrinkSheet',
  component: CustomDrinkSheet,
  args: {
    online: true,
    own: [beer],
    onSave: async () => {},
    onDelete: () => {},
    onClose: () => {},
  },
} satisfies Meta<typeof CustomDrinkSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const WORD = 'Erdbeermilchshakegeschmacksverstärkerpul';
const fromPhotoOf = (name: string) => ({
  draft: { name, kcal: 43, proteinG: 0.5, fatG: 0, carbsG: 3.6 },
});
const save = async () => {
  const body = within(document.body);
  fireEvent.click(await body.findByRole('button', { name: /Save|Сохранить/ }));
};

/** 3.4: a new drink, empty fields are 0. */
export const New: Story = {};
export const NewDark: Story = { globals: dark };
/** 3.4: «Save» with an empty name — the name is marked. */
export const NameError: Story = { play: save };
export const NameErrorDark: Story = { ...NameError, globals: dark };
/** OCT-1452: another own drink has the name — the error at the field, its text stays, nothing is saved. */
const nameTaken: Story = {
  args: { ...fromPhotoOf('Beer') },
  play: async () => {
    await save();
    const field = await within(document.body).findByRole('textbox', {
      name: /^(Name|Название)$/,
    });
    await expect(field).toHaveFocus();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await within(document.body).findByText(
      /^(You already have a drink with this name|Напиток с таким названием уже есть)$/,
    );
    await expect(pastWindow(document.body, '.drink-form *')).toEqual([]);
  },
};
export const NameTaken: Story = nameTaken;
export const NameTakenDark: Story = { ...nameTaken, globals: dark };
/** A 40-character word at 320 px with large text. */
export const NameTaken320: Story = {
  ...nameTaken,
  args: {
    ...fromPhotoOf(WORD),
    own: [{ ...beer, name: WORD.toUpperCase() }],
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
  decorators: [largerText],
};
export const NameTaken320Dark: Story = {
  ...NameTaken320,
  globals: { ...NameTaken320.globals, ...dark },
};
/** 3.5: an own drink not counted as water, with «Delete drink». */
export const Edit: Story = { args: { drink: beer } };
export const EditDark: Story = { ...Edit, globals: dark };
/** 3.5 offline: «Save» and «Delete drink» off, the reason above the button. */
export const Offline: Story = { args: { drink: beer, online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
/** OCT-1502: every field is off, so the form itself is a Tab stop the arrow keys scroll. */
export const OfflineScrolls: Story = {
  ...Offline,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async () => {
    const form = await within(document.body).findByRole('region');
    await userEvent.tab();
    await userEvent.tab();
    await expect(form).toHaveFocus();
  },
};
export const OfflineScrollsDark: Story = {
  ...OfflineScrolls,
  globals: { ...OfflineScrolls.globals, ...dark },
};
/** The server refused or the network dropped: the sheet stays with an error. */
export const SaveError: Story = {
  args: { drink: beer, onSave: () => Promise.reject<void>(new Error('500')) },
  play: save,
};
export const SaveErrorDark: Story = { ...SaveError, globals: dark };
/** OCT-627 3b: an own drink with a photo and a default amount — «Change photo», «Remove photo». */
const photo = {
  args: { drink: { ...beer, photoId: 'banana.jpg', defaultMl: 330 } },
};
export const WithPhoto: Story = photo;
export const WithPhotoDark: Story = { ...photo, globals: dark };
/** OCT-627 3c offline: the photo is only shown, the banner says why. */
const offlinePhoto = { args: { ...photo.args, online: false } };
export const OfflinePhoto: Story = offlinePhoto;
export const OfflinePhotoDark: Story = { ...offlinePhoto, globals: dark };
/** OCT-627 1b: from a recognised drink — the review shot, per 100 ml worked out, the source note. */
const RECOGNISED = {
  kcal: 210,
  proteinG: 3.9,
  fatG: 10.9,
  carbsG: 15,
  ml: 350,
};
const fromShot = {
  args: {
    draft: {
      name: 'Coconut latte',
      kcal: 60,
      proteinG: 1.1,
      fatG: 3.1,
      carbsG: 4.3,
      defaultMl: 350,
    },
    recognised: RECOGNISED,
    shot: '/api/photos/banana.jpg',
  },
};
export const FromShot: Story = fromShot;
export const FromShotDark: Story = { ...fromShot, globals: dark };
/** OCT-627 1c, E-2: no amount — the field takes the focus, per 100 ml waits for it. */
const noAmount = {
  args: {
    ...fromShot.args,
    draft: { name: 'Coconut latte' },
    recognised: { ...RECOGNISED, ml: null },
  },
};
export const NoAmount: Story = noAmount;
export const NoAmountDark: Story = { ...noAmount, globals: dark };
/** OCT-627 3e: offline the sheet still opens from review, with the reason; Save is off. */
const fromShotOffline = { args: { ...fromShot.args, online: false } };
export const FromShotOffline: Story = fromShotOffline;
export const FromShotOfflineDark: Story = { ...fromShotOffline, globals: dark };
