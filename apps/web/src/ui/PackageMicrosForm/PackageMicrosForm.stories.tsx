import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { largeText } from '../../../.storybook/largeText';
import type { PackRead, PackResult } from '../../features/micros/usePackRead';
import { PackageMicrosForm } from './PackageMicrosForm';

const READ: PackRead = {
  grams: 140,
  micros: { calciumMg: 1000, sodiumMg: 20, label: ['calciumMg', 'sodiumMg'] },
};

const meta = {
  title: 'UI/PackageMicrosForm',
  component: PackageMicrosForm,
  args: {
    product: 'Summer drinking yogurt 2.5% · 140 ml',
    unit: 'ml',
    grams: 140,
    micros: { fiberG: 0, calciumMg: 168, vitCMg: 1.2 },
    barcode: true,
    read: (): Promise<PackResult> => Promise.resolve(READ),
    onSave: () => {},
    onBack: () => {},
  },
} satisfies Meta<typeof PackageMicrosForm>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const desktop = { viewport: { value: 'desktop' } };
const narrow = { viewport: { value: 'phone320' }, locale: 'ru' };

/** Picks a photo for the form (the sheet renders in the body). */
const shoot = async () => {
  const input = await within(document.body).findByTestId('pack-photo');
  fireEvent.change(input, {
    target: { files: [new File(['x'], 'table.jpg', { type: 'image/jpeg' })] },
  });
};

/** Empty: fields open blank, «now …» under the known ones. */
export const Empty: Story = {};
export const EmptyDark: Story = { globals: dark };
export const EmptyRussian: Story = { globals: ru };
export const EmptyDesktop: Story = { globals: desktop };

/** Reading the table: fields locked. */
const reading = {
  args: { read: () => new Promise<PackRead | null>(() => {}) },
  play: shoot,
};
export const Reading: Story = reading;
export const ReadingDark: Story = { ...reading, globals: dark };

/** Read: «per serving», the serving and the read fields filled and tagged. */
export const Read: Story = { play: shoot };
export const ReadDark: Story = { play: shoot, globals: dark };
export const ReadRussian: Story = { play: shoot, globals: ru };

/** Not read: the warning, «Photograph again», fields stay manual. */
const unreadable = { args: { read: () => Promise.resolve(null) }, play: shoot };
export const Unreadable: Story = unreadable;
export const UnreadableDark: Story = { ...unreadable, globals: dark };

/** The AI limit is used up: the server's or the user's own key's. */
const quota: Story = {
  args: { read: () => Promise.resolve({ limit: 'errors.ai_quota_exceeded' }) },
  play: shoot,
};
export const Quota: Story = quota;
export const QuotaDark: Story = { ...quota, globals: dark };
export const QuotaOwnKey: Story = {
  args: {
    read: () => Promise.resolve({ limit: 'recog.err.key_quota.title' }),
  },
  play: shoot,
};

/** Offline: the button off with its hint; typing still works. */
const offline = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    return () => {
      delete (navigator as { onLine?: boolean }).onLine;
    };
  },
};
export const Offline: Story = offline;
export const OfflineDark: Story = { ...offline, globals: dark };

/** No AI with photos: no button, only typing. */
export const NoAi: Story = { args: { read: undefined } };
export const NoAiDark: Story = { args: { read: undefined }, globals: dark };

/** A value above the cap: the error at the field, sodium switched to salt. */
const fieldError = {
  play: async () => {
    const body = within(document.body);
    fireEvent.change(await body.findByRole('textbox', { name: /^Iron/ }), {
      target: { value: '500' },
    });
    fireEvent.click(body.getByRole('button', { name: /^Unit: mg/ }));
    fireEvent.change(
      await body.findByRole('textbox', { name: /^Sodium \(salt\)/ }),
      {
        target: { value: '1,2' },
      },
    );
  },
};
export const FieldError: Story = fieldError;
export const FieldErrorDark: Story = { ...fieldError, globals: dark };

/** An 80-character name and a 40-character word at 320 px: no sideways scroll. */
const long = {
  args: {
    product:
      'Йогурт питьевой «Летний» с клубникой и бананом, обогащённый кальцием · 140 мл'.padEnd(
        80,
        '!',
      ) + ' Суперкальцийобогащённыйпитьевойпродукт1',
  },
};
export const LongNarrow: Story = { ...long, globals: narrow };
export const LongNarrowDark: Story = {
  ...long,
  globals: { ...narrow, ...dark },
};

/** OCT-1118: large text, units switched to salt and IU; all 8 fields in one column. */
const switched = {
  decorators: [largeText],
  play: async () => {
    const body = within(document.body);
    fireEvent.click(
      await body.findByRole('button', { name: /^(Unit|Единица): (mg|мг)/ }),
    );
    fireEvent.click(
      body.getByRole('button', { name: /^(Unit|Единица): (µg|мкг)/ }),
    );
  },
};
export const LargeTextSwitchedNarrow: Story = { ...switched, globals: narrow };
export const LargeTextSwitchedNarrowDark: Story = {
  ...switched,
  globals: { ...narrow, ...dark },
};
export const LargeTextSwitchedDesktop: Story = {
  ...switched,
  globals: desktop,
};
