import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { lbToKg, type Weighing } from '@oct/shared';
import { largeText } from '../../../.storybook/largeText';
import { EMPTY_PROFILE } from '../../data/DataContext';
import { Button } from '../../ui/Button/Button';
import { ToastProvider } from '../../ui/Toast/Toast';
import { WeighInSheet } from './WeighInSheet';

const DIARY: Weighing[] = [
  { date: '2026-11-02', weightKg: 81.4 },
  { date: '2026-11-07', weightKg: 80.9 },
  { date: '2026-11-12', weightKg: 80.6 },
  { date: '2026-11-14', weightKg: 79.8 },
];

const PROFILE = {
  ...EMPTY_PROFILE,
  profile: {
    sex: 'male',
    birthDate: '1990-03-10',
    heightCm: 180,
    weightKg: 79.8,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 73,
    deadline: null,
  },
} satisfies ComponentProps<typeof WeighInSheet>['profile'];

type Args = Pick<
  ComponentProps<typeof WeighInSheet>,
  'units' | 'edit' | 'weighings'
>;

/** Live: saving updates the diary, «Open» brings the sheet back. */
function Demo({ units, edit, weighings }: Args) {
  const [open, setOpen] = useState(true);
  const [diary, setDiary] = useState(weighings);
  return (
    <ToastProvider>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <WeighInSheet
        open={open}
        onClose={() => setOpen(false)}
        today="2026-11-16"
        units={units}
        weighings={diary}
        profile={PROFILE}
        edit={edit}
        onPut={async (date, weightKg, bodyFatPct) =>
          setDiary((d) => [
            ...d.filter((w) => w.date !== date),
            { date, weightKg, bodyFatPct },
          ])
        }
        onDelete={async (date) =>
          setDiary((d) => d.filter((w) => w.date !== date))
        }
      />
    </ToastProvider>
  );
}

const meta = {
  title: 'Screens/Weight/WeighInSheet',
  component: Demo,
  args: { units: 'metric', weighings: DIARY },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const body = () => within(document.body);

/** 2.1: starts from the latest weighing; drag the ruler or press − / +, then «Save». */
export const New: Story = {};
export const NewDark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
/** 2.3: today is already logged — the note says saving replaces it. */
export const DayLogged: Story = {
  args: { weighings: [...DIARY, { date: '2026-11-16', weightKg: 79.5 }] },
};
const keyboard = async () =>
  fireEvent.click(
    await body().findByRole('button', { name: /keyboard|клавиатуры/ }),
  );
/** Types into the keyboard field and presses «Save». */
const typeAndSave = async (text: string) => {
  const b = body();
  await keyboard();
  fireEvent.change(await b.findByRole('textbox', { name: /^(Weight|Вес)$/ }), {
    target: { value: text },
  });
  await b.findByDisplayValue(text);
  fireEvent.click(b.getByRole('button', { name: /^(Save|Сохранить)$/ }));
};

/** 2.2: a tap on the number opens the decimal keyboard, the value selected. */
export const Keyboard: Story = {
  play: async () => {
    await keyboard();
  },
};
/** 2.6: 8,02 is out of range — «Save» offers 80,2. */
export const Typo: Story = { play: () => typeAndSave('8,02') };
/** 2.6: 5 has no obvious fix — the field turns red, the sheet stays. */
export const OutOfRange: Story = { play: () => typeAndSave('5') };
/** 2.5: 86,9 is over 5 % above 14 Nov — «Check the weight». */
export const Jump: Story = { play: () => typeAndSave('86,9') };
/** 2.4: the date row opens the month: dots for weighings, no future days. */
export const Calendar: Story = {
  play: async () => {
    fireEvent.click(
      await body().findByRole('button', { name: /^(Date|Дата)/ }),
    );
  },
};
/** 3.3: «Weigh-in · Nov 12» with «Delete weigh-in» (no confirmation, «Undo» in the toast). */
export const Edit: Story = { args: { edit: '2026-11-12' } };
export const EditDark: Story = {
  args: { edit: '2026-11-12' },
  globals: { theme: 'dark' },
};
/** US units: 180 lb stays 180 lb when saved untouched. */
export const Pounds: Story = {
  args: {
    units: 'us',
    weighings: [{ date: '2026-11-14', weightKg: lbToKg(180) }],
  },
};
/** Desktop: the sheet is a centred dialog. */
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
};

const FAT_DIARY: Weighing[] = DIARY.map((w) => ({ ...w, bodyFatPct: 25.6 }));
const fatField = async () =>
  body().findByRole('textbox', { name: /^(Body fat|Жир), / });
/** Types body fat and presses «Save». */
const fatAndSave = async (text: string) => {
  fireEvent.change(await fatField(), { target: { value: text } });
  fireEvent.click(body().getByRole('button', { name: /^(Save|Сохранить)$/ }));
};

/** OCT-1093 A/B: body fat typed with a comma; empty by default, no focus. */
export const BodyFat: Story = {
  play: async () => {
    fireEvent.change(await fatField(), { target: { value: '25,4' } });
  },
};
export const BodyFatDark: Story = { ...BodyFat, globals: { theme: 'dark' } };
/** C: 72 % is outside 3–60 % — the error under the field, focus on it. */
export const BodyFatError: Story = { play: () => fatAndSave('72') };
export const BodyFatErrorDark: Story = {
  ...BodyFatError,
  globals: { theme: 'dark', locale: 'ru' },
};
/** D: editing shows the saved percent and × to clear it. */
export const BodyFatEdit: Story = {
  args: { edit: '2026-11-12', weighings: FAT_DIARY },
};
export const BodyFatEditDark: Story = {
  ...BodyFatEdit,
  globals: { theme: 'dark' },
};
/** E: the day already has weight and fat — the note names both. */
export const BodyFatDayLogged: Story = {
  args: {
    weighings: [
      ...DIARY,
      { date: '2026-11-16', weightKg: 79.5, bodyFatPct: 25.4 },
    ],
  },
  globals: { locale: 'ru' },
};
/** Y1: 320 px, large text — the row restacks, «Save» stays on screen. */
export const BodyFatNarrow: Story = {
  args: { edit: '2026-11-12', weighings: FAT_DIARY },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largeText],
  play: () => fatAndSave('72'),
};

/** 320 px, RU, large text: the date and its chevron move under the label together. */
export const DateNarrow: Story = {
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largeText],
};

/** OCT-1141: a weighing from Health notes it until edited. */
export const FromHealth: Story = {
  args: {
    edit: '2026-11-12',
    weighings: DIARY.map((w) =>
      w.date === '2026-11-12' ? { ...w, healthId: 'hk:1' } : w,
    ),
  },
};
export const FromHealthDark: Story = {
  ...FromHealth,
  globals: { theme: 'dark' },
};
export const FromHealthConnect320: Story = {
  args: {
    edit: '2026-11-12',
    weighings: DIARY.map((w) =>
      w.date === '2026-11-12' ? { ...w, healthId: 'hc:1' } : w,
    ),
  },
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
