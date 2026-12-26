import { useState } from 'react';
import { focusPicker } from '../storyFocus';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Calendar, Hash } from 'lucide-react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/translate';
import { HeightFtIn, InlineDate, InlineNumber } from '../FormList/FormList';
import { Sheet } from '../Sheet/Sheet';
import { WheelPicker } from '../WheelPicker/WheelPicker';
import {
  answerText,
  answerWheel,
  NO_ANSWER,
  type Answer,
  type DockField,
} from '../../features/profile/answer';
import type { Profile } from '@oct/shared';
import {
  AgentMessage,
  AnswerDock,
  ChatFeed,
  Composer,
  QuickReplies,
} from './AgentChat';

type Field = 'birthDate' | 'age' | 'height' | 'weight' | 'target' | 'deadline';
type State = 'empty' | 'filled' | 'error' | 'waiting' | 'offline' | 'text';
type Props = {
  field: Field;
  state?: State;
  units?: 'metric' | 'us';
  /** 80-character question and a 40-character word in the error. */
  long?: boolean;
  /** Phone (pointer: coarse): the wheel under the row instead of the field. */
  wheel?: boolean;
};

const TODAY = '2026-12-11';
const noop = () => {};
const LABEL: Record<Field, Key> = {
  birthDate: 'field.birth',
  age: 'chat.dock.age',
  height: 'field.height',
  weight: 'field.weight',
  target: 'chat.dock.target',
  deadline: 'chat.dock.deadline',
};
const ASK: Record<Field, Key> = {
  birthDate: 'chat.ask.birthDate',
  age: 'chat.ask.birthDate',
  height: 'chat.ask.heightCm',
  weight: 'chat.ask.weightKg',
  target: 'chat.ask.targetWeightKg',
  deadline: 'chat.ask.deadline',
};
const FILLED = {
  birthDate: '1990-03-12',
  deadline: '2027-03-11',
  age: 34,
  height: 180,
  weight: 85.5,
  target: 78,
};
const ERROR = {
  birthDate: '2026-12-01',
  deadline: '2026-12-15',
  age: 140,
  height: 90,
  weight: 500,
  target: 90,
};
const DOCK: Record<Field, DockField> = {
  birthDate: 'birthDate',
  age: 'age',
  height: 'heightCm',
  weight: 'weightKg',
  target: 'targetWeightKg',
  deadline: 'deadline',
};
// Current 85.5 kg and «lose»: the target wheel stops at 85.4.
const DRAFT: Profile = {
  sex: 'male',
  birthDate: '1990-03-12',
  heightCm: 180,
  weightKg: 85.5,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: null,
  deadline: null,
};
const LONG_QUESTION =
  'Thanks! To make the goal more accurate, what weight would you like to reach then?';
const LONG_WORD = 'Supercalifragilisticexpialidociouslyyyy!';

/** The answer dock under the last question, in the chat sheet (OCT-984). */
function Dock({
  field,
  state = 'empty',
  units = 'metric',
  long,
  wheel,
}: Props) {
  const { t, locale } = useT();
  const ctx = { t, locale, units, today: TODAY, draft: DRAFT };
  const [touched, setTouched] = useState<Answer | null>(() => {
    if (state === 'empty' || state === 'text') return null;
    if (field === 'birthDate' || field === 'deadline')
      return { ...NO_ANSWER, date: FILLED[field] };
    if (field === 'height' && units === 'us')
      return { ...NO_ANSWER, ft: 5, in: 11 };
    return { ...NO_ANSWER, num: FILLED[field] };
  });
  const spin = wheel
    ? answerWheel(DOCK[field], touched ?? NO_ANSWER, ctx)
    : null;
  const spun =
    spin && touched ? answerText(DOCK[field], spin.value, ctx) : null;
  const date = field === 'birthDate' || field === 'deadline';
  const start = state === 'empty' ? null : state === 'error' ? ERROR : FILLED;
  const [num, setNum] = useState<number | null>(
    date || !start ? null : start[field],
  );
  const [day, setDay] = useState<string | null>(
    date && start ? start[field] : null,
  );
  const [ftIn, setFtIn] = useState<{ ft: number | null; in: number | null }>(
    start
      ? state === 'error'
        ? { ft: 2, in: 0 }
        : { ft: 5, in: 11 }
      : {
          ft: null,
          in: null,
        },
  );
  const [text, setText] = useState(state === 'text' ? 'about 180' : '');
  const label = t(LABEL[field]);
  const off = state === 'waiting' || state === 'offline';
  const weightUnit = t(units === 'us' ? 'unit.lb' : 'unit.kg');
  const range = (min: number, max: number, unit: string) =>
    t('range.error', { field: label, min, max, unit }).trim();
  const message = {
    birthDate: t('chat.dock.birth_check'),
    age: t('chat.dock.age_range'),
    deadline: t('chat.invalid.deadline', {
      min: 'Dec 25, 2026',
      max: 'Dec 11, 2028',
    }),
    height:
      units === 'us'
        ? range(40, 98, '').replace('40', '3′ 4″').replace('98', '8′ 2″')
        : range(100, 250, t('unit.cm')),
    weight: range(30, 300, weightUnit),
    target: range(30, 300, weightUnit),
  }[field];
  const error =
    state === 'error' ? (long ? `${message} ${LONG_WORD}` : message) : null;
  const value =
    field === 'height' && units === 'us' ? (
      <HeightFtIn
        label={label}
        value={ftIn}
        onChange={setFtIn}
        error={!!error}
        readOnly={off}
      />
    ) : date ? (
      <InlineDate
        label={label}
        value={day}
        onChange={setDay}
        max={field === 'birthDate' ? TODAY : undefined}
        error={!!error}
        readOnly={off}
      />
    ) : (
      <InlineNumber
        label={label}
        value={num}
        onChange={setNum}
        unit={
          field === 'age'
            ? undefined
            : field === 'height'
              ? t('unit.cm')
              : weightUnit
        }
        decimals={field === 'weight' || field === 'target' ? 1 : 0}
        minDecimals={0}
        error={!!error}
        readOnly={off}
      />
    );
  const capsules =
    field === 'birthDate'
      ? [t('chat.dock.only_age')]
      : field === 'age'
        ? [t('chat.dock.give_date')]
        : field === 'target' || field === 'deadline'
          ? [t('chat.dont_know')]
          : [];
  const filled =
    (date ? day : field === 'height' && units === 'us' ? ftIn.ft : num) !==
    null;
  return (
    <Sheet
      open
      full
      title={t('chat.title')}
      onClose={noop}
      footer={
        state === 'text' ? (
          <Composer
            value={text}
            onChange={setText}
            onSend={() => setText('')}
            mode={{
              label: t(date ? 'chat.dock.give_date' : 'chat.dock.to_number'),
              icon: date ? Calendar : Hash,
              onClick: noop,
            }}
          />
        ) : (
          <AnswerDock
            label={label}
            caption={
              field === 'birthDate' && day && state !== 'error'
                ? `${label} · ${t('field.age', { count: 36 })}`
                : undefined
            }
            calendar={date && !day}
            canSend={spin ? !!spun : filled}
            disabled={off}
            error={spin ? null : error}
            wheel={
              spin && (
                <WheelPicker
                  columns={spin.columns}
                  onChange={(k, n) => setTouched(spin.pick(k, n))}
                  disabled={off}
                />
              )
            }
            value={spun}
            note={state === 'offline' ? t('chat.offline_disabled') : undefined}
            onSend={noop}
            onText={noop}
          >
            {!spin && value}
          </AnswerDock>
        )
      }
    >
      <ChatFeed>
        <AgentMessage>{long ? LONG_QUESTION : t(ASK[field])}</AgentMessage>
        {capsules.length > 0 && (
          <QuickReplies
            replies={capsules.map((c) => ({ text: c }))}
            onPick={noop}
          />
        )}
      </ChatFeed>
    </Sheet>
  );
}

const meta = {
  title: 'UI/AgentChat/AnswerDock',
  component: Dock,
  args: { field: 'height' },
  argTypes: {
    field: {
      control: 'select',
      options: ['birthDate', 'age', 'height', 'weight', 'target', 'deadline'],
    },
    state: {
      control: 'select',
      options: ['empty', 'filled', 'error', 'waiting', 'offline', 'text'],
    },
    units: { control: 'inline-radio', options: ['metric', 'us'] },
  },
} satisfies Meta<typeof Dock>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' } as const;
const ru = { locale: 'ru' } as const;

export const BirthDate: Story = { args: { field: 'birthDate' } };
export const BirthDateFilledDark: Story = {
  args: { field: 'birthDate', state: 'filled' },
  globals: dark,
};
export const BirthDateErrorRussian: Story = {
  args: { field: 'birthDate', state: 'error' },
  globals: ru,
};
export const Age: Story = { args: { field: 'age', state: 'filled' } };
export const AgeErrorDark: Story = {
  args: { field: 'age', state: 'error' },
  globals: dark,
};
export const Height: Story = {};
export const HeightDark: Story = { globals: dark };
export const HeightUs: Story = {
  args: { field: 'height', state: 'filled', units: 'us' },
};
export const HeightUsErrorDark: Story = {
  args: { field: 'height', state: 'error', units: 'us' },
  globals: dark,
};
export const Weight: Story = { args: { field: 'weight', state: 'filled' } };
export const WeightRussianDark: Story = {
  args: { field: 'weight', state: 'filled' },
  globals: { ...dark, ...ru },
};
export const TargetUs: Story = {
  args: { field: 'target', state: 'filled', units: 'us' },
};
export const TargetDark: Story = { args: { field: 'target' }, globals: dark };
export const Deadline: Story = { args: { field: 'deadline' } };
export const DeadlineFilledDark: Story = {
  args: { field: 'deadline', state: 'filled' },
  globals: dark,
};
/** The reply is awaited: the value stays, faded, Send is off. */
export const Waiting: Story = { args: { field: 'height', state: 'waiting' } };
export const WaitingDark: Story = {
  args: { field: 'height', state: 'waiting' },
  globals: dark,
};
export const Offline: Story = { args: { field: 'weight', state: 'offline' } };
export const OfflineRussianDark: Story = {
  args: { field: 'weight', state: 'offline' },
  globals: { ...dark, ...ru },
};
/** «Answer in text»: the text box with the way back to the field. */
export const Text: Story = { args: { field: 'height', state: 'text' } };
export const TextDateDark: Story = {
  args: { field: 'deadline', state: 'text' },
  globals: dark,
};
export const LongTexts: Story = {
  args: { field: 'target', state: 'error', long: true },
};
export const LongTextsRussianDark: Story = {
  args: { field: 'birthDate', state: 'error', long: true },
  globals: { ...dark, ...ru },
};
export const Desktop: Story = {
  args: { field: 'birthDate', state: 'filled' },
  globals: { viewport: { value: 'desktop' } },
};

// Phone (OCT-984): the wheel, Send off until it moves; five questions, both themes, 320 px.
const phone = { wheel: true } as const;
const w320 = { viewport: { value: 'phone320' } } as const;
export const PhoneBirthDate: Story = { args: { ...phone, field: 'birthDate' } };
export const PhoneBirthDateRussianDark: Story = {
  args: { ...phone, field: 'birthDate', state: 'filled' },
  globals: { ...dark, ...ru },
};
export const PhoneHeight: Story = { args: { ...phone, field: 'height' } };
export const PhoneHeightUsDark: Story = {
  args: { ...phone, field: 'height', units: 'us', state: 'filled' },
  globals: dark,
};
export const PhoneWeight: Story = {
  args: { ...phone, field: 'weight', state: 'filled' },
};
export const PhoneWeightRussianDark: Story = {
  args: { ...phone, field: 'weight' },
  globals: { ...dark, ...ru },
};
export const PhoneTarget: Story = { args: { ...phone, field: 'target' } };
export const PhoneTargetDark: Story = {
  args: { ...phone, field: 'target', state: 'filled' },
  globals: dark,
};
export const PhoneDeadline: Story = { args: { ...phone, field: 'deadline' } };
export const PhoneDeadlineDark: Story = {
  args: { ...phone, field: 'deadline' },
  globals: dark,
};
export const PhoneAge: Story = { args: { ...phone, field: 'age' } };
export const PhoneOfflineDark: Story = {
  args: { ...phone, field: 'height', state: 'offline' },
  globals: dark,
};
export const Phone320LongRussian: Story = {
  args: { ...phone, field: 'birthDate', state: 'filled', long: true },
  globals: { ...w320, ...ru },
};
export const Phone320UsDark: Story = {
  args: { ...phone, field: 'height', units: 'us', state: 'filled', long: true },
  globals: { ...w320, ...dark },
};
/** Reached with Tab: one ring, around the whole field. */
export const DateKeyboardFocus: Story = {
  args: { field: 'birthDate', state: 'filled' },
  play: ({ canvasElement }) =>
    focusPicker(canvasElement, '.chat-answer__field'),
};
export const DateKeyboardFocusDark: Story = {
  ...DateKeyboardFocus,
  globals: dark,
};
