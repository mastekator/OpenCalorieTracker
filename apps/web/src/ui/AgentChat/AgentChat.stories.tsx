import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';
import {
  checkWords,
  largerText,
  largestText,
  largeText,
  pastBox,
  pastWindow,
  screenSides,
  wrapped,
} from '../../../.storybook/largeText';
import { Hash, Pencil } from 'lucide-react';
import {
  calculateNorm,
  DIET_TYPES,
  NO_DIET,
  type Diet,
  type Profile,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Sheet } from '../Sheet/Sheet';
import {
  AgentMessage,
  ChatFeed,
  ChatNote,
  Composer,
  NormSummary,
  QuickReplies,
  TypingIndicator,
  UserMessage,
} from './AgentChat';

type State =
  | 'start'
  | 'several'
  | 'pace'
  | 'summary'
  | 'gain_fast'
  | 'filled'
  | 'units'
  | 'minor'
  | 'apply_failed'
  | 'diet_question'
  | 'diet_summary';

type Props = {
  state: State;
  units?: 'metric' | 'us';
  applying?: boolean;
  /** The user's own restrictions text in the diet summary. */
  custom?: string;
  /** Grams of protein in the summary instead of the calculated ones. */
  proteinG?: number;
  /** The button back to the number field, left of the composer. */
  mode?: boolean;
};

const noop = () => {};
const TODAY = '2026-11-13';
const draft: Profile = {
  sex: 'male',
  birthDate: '1992-05-02',
  heightCm: 182,
  weightKg: 85,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 75,
  deadline: '2027-02-05',
};
const norm = calculateNorm(draft, TODAY);
// Gaining 5 kg in a month: capped at the gain_fast pace, the real date is later (OCT-173).
const gainDraft: Profile = {
  ...draft,
  weightKg: 70,
  goal: 'gain',
  targetWeightKg: 75,
  deadline: '2026-12-13',
};
const gainNorm = calculateNorm(gainDraft, TODAY);
// A medical reason was mentioned with these (OCT-150 A.3).
const DIET: Diet = {
  type: 'vegetarian',
  avoid: ['gluten_free'],
  custom: 'peanuts',
};

// Model replies are free text from the AI; samples in both languages (OCT-22 prototype).
const SAMPLE = {
  en: {
    q_sex: 'Which formula should I use — male or female?',
    answer: 'male, 34, 182 and 85',
    noted:
      'Noted: male formula, 34, 182 cm, 85 kg.\nWhat’s a typical day like — mostly sitting or on the move? How often do you work out?',
    day: 'office job, but gym about 4 times',
    goal: 'Sounds like “Moderate” activity. What’s your goal — lose, maintain or gain?',
    goal_answer: 'lose to 75 by new year',
    pace: 'By December 31 that’s ≈ 1.4 kg a week — more than 1.5% of body weight. This pace may harm your health.\nA safe pace gets you there by February 5. Which date should I use?',
    pace_replies: ['By February 5', 'Keep December 31'],
    done: 'Done, I have everything.',
    known:
      'I have: male formula, 30, 180 cm, 80 kg, moderate activity, goal — maintain.\nHas anything changed?',
    known_replies: ['All correct', 'My weight changed', 'Different goal'],
    weight_q: 'How much do you weigh?',
    weight_a: 'about 180',
    units: 'Is 180 in pounds? That’s about 81.6 kg.',
    units_replies: ['Yes, pounds', 'No, kilograms'],
    age_q: 'How old are you?',
    minor:
      'This calculation is for adults. For teenagers, it’s best to set a goal with a doctor — you can enter one manually.',
    manual: 'Set my own goal',
  },
  ru: {
    q_sex: 'По какой формуле считать — мужской или женской?',
    answer: 'мужчина, 34, 182 и 85',
    noted:
      'Записал: мужская формула, 34 года, 182 см, 85 кг.\nКак обычно проходит ваш день — больше сидя или в движении? Сколько раз в неделю тренируетесь?',
    day: 'сижу в офисе, но в зал хожу раза 4',
    goal: 'Похоже на «Среднюю» активность. Какая цель — похудеть, держать вес или набрать?',
    goal_answer: 'похудеть до 75 к новому году',
    pace: 'До 31 декабря это ≈ 1,4 кг в неделю — больше 1,5 % веса. Такой темп может навредить здоровью.\nБезопасный темп — к 5 февраля. Какой срок поставить?',
    pace_replies: ['К 5 февраля', 'Оставить 31 декабря'],
    done: 'Готово, всё собрал.',
    known:
      'У меня записано: мужская формула, 30 лет, 180 см, 80 кг, средняя активность, цель — держать вес.\nЧто-нибудь изменилось?',
    known_replies: ['Всё верно', 'Изменился вес', 'Другая цель'],
    weight_q: 'Сколько вы весите?',
    weight_a: 'вешу 180',
    units: '180 — это фунты? В килограммах это около 81,6.',
    units_replies: ['Да, фунты', 'Нет, килограммы'],
    age_q: 'Сколько вам лет?',
    minor:
      'Расчёт рассчитан на взрослых. Для подростков норму лучше определить с врачом — её можно задать вручную.',
    manual: 'Задать норму вручную',
  },
};

/** The chat as the container (OCT-90) will lay it out: a full-height sheet, the feed, the composer in the footer. */
function Chat({
  state,
  units = 'metric',
  applying = false,
  custom,
  proteinG,
  mode,
}: Props) {
  const { t, locale } = useT();
  const s = SAMPLE[locale === 'ru' ? 'ru' : 'en'];
  const [value, setValue] = useState('');
  const replies = (texts: string[]) => (
    <QuickReplies replies={texts.map((text) => ({ text }))} onPick={noop} />
  );
  const greeting = <AgentMessage>{t('chat.greeting')}</AgentMessage>;
  const note = <ChatNote>{t('norm.disclaimer')}</ChatNote>;
  const gain = state === 'gain_fast';
  const shown = gain ? gainNorm : norm;
  const summary = shown.status === 'ok' && (
    <NormSummary
      draft={gain ? gainDraft : draft}
      norm={proteinG ? { ...shown, proteinG } : shown}
      units={units}
      disclaimer
      applying={applying}
      failed={state === 'apply_failed'}
      diet={
        state === 'diet_summary'
          ? custom
            ? { ...DIET, custom }
            : DIET
          : NO_DIET
      }
      medical={state === 'diet_summary'}
      onApply={noop}
      onFix={noop}
      onHow={noop}
    />
  );

  const feed: Record<State, ReactNode> = {
    start: (
      <>
        {note}
        <AgentMessage>
          {t('chat.greeting')}
          {'\n'}
          {s.q_sex}
        </AgentMessage>
        {replies([t('field.male'), t('field.female')])}
      </>
    ),
    several: (
      <>
        {note}
        {greeting}
        <UserMessage>{s.answer}</UserMessage>
        <AgentMessage>{s.noted}</AgentMessage>
        <UserMessage>{s.day}</UserMessage>
        <TypingIndicator />
      </>
    ),
    pace: (
      <>
        <AgentMessage>{s.noted}</AgentMessage>
        <UserMessage>{s.day}</UserMessage>
        <AgentMessage>{s.goal}</AgentMessage>
        <UserMessage>{s.goal_answer}</UserMessage>
        <AgentMessage>{s.pace}</AgentMessage>
        {replies(s.pace_replies)}
      </>
    ),
    summary: (
      <>
        <UserMessage>{s.pace_replies[0]!}</UserMessage>
        <AgentMessage>{s.done}</AgentMessage>
        {summary}
      </>
    ),
    diet_question: (
      <>
        <AgentMessage>{s.done}</AgentMessage>
        <AgentMessage>{t('chat.diet_question')}</AgentMessage>
        {replies(DIET_TYPES.map((v) => t(`profile.diet.types.${v}`)))}
      </>
    ),
    diet_summary: (
      <>
        <AgentMessage>{s.done}</AgentMessage>
        {summary}
      </>
    ),
    gain_fast: (
      <>
        <AgentMessage>{s.done}</AgentMessage>
        {summary}
      </>
    ),
    apply_failed: (
      <>
        <AgentMessage>{s.done}</AgentMessage>
        {summary}
      </>
    ),
    filled: (
      <>
        {note}
        <AgentMessage>{s.known}</AgentMessage>
        {replies(s.known_replies)}
      </>
    ),
    units: (
      <>
        {greeting}
        <UserMessage>{s.answer}</UserMessage>
        <AgentMessage>{s.weight_q}</AgentMessage>
        <UserMessage>{s.weight_a}</UserMessage>
        <AgentMessage>{s.units}</AgentMessage>
        {replies(s.units_replies)}
      </>
    ),
    minor: (
      <>
        {note}
        <AgentMessage>{s.age_q}</AgentMessage>
        <UserMessage>16</UserMessage>
        <AgentMessage>{s.minor}</AgentMessage>
        <QuickReplies
          replies={[{ text: s.manual, primary: true, icon: Pencil }]}
          onPick={noop}
        />
      </>
    ),
  };

  // The composer hides while the summary is shown (OCT-22 §3).
  const withSummary =
    state === 'summary' ||
    state === 'gain_fast' ||
    state === 'apply_failed' ||
    state === 'diet_summary';
  return (
    <Sheet
      open
      full
      title={t('chat.title')}
      onClose={noop}
      footer={
        !withSummary && (
          <Composer
            value={value}
            onChange={setValue}
            onSend={() => setValue('')}
            disabledText={
              state === 'minor' ? t('chat.minor_disabled') : undefined
            }
            mode={
              mode
                ? { label: t('chat.dock.to_number'), icon: Hash, onClick: noop }
                : undefined
            }
          />
        )
      }
    >
      <ChatFeed>{feed[state]}</ChatFeed>
    </Sheet>
  );
}

const meta = {
  title: 'UI/AgentChat',
  component: Chat,
  args: { state: 'start' },
  argTypes: {
    state: {
      control: 'select',
      options: [
        'start',
        'several',
        'pace',
        'summary',
        'gain_fast',
        'filled',
        'units',
        'minor',
        'apply_failed',
        'diet_question',
        'diet_summary',
      ],
    },
    units: { control: 'inline-radio', options: ['metric', 'us'] },
  },
} satisfies Meta<typeof Chat>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' } as const;

/** 9.1: empty profile — disclaimer, greeting, first question with capsules. */
export const Start: Story = {};
export const StartDark: Story = { globals: dark };
/** 9.2: several facts at once, the agent is typing. */
export const SeveralAtOnce: Story = { args: { state: 'several' } };
export const SeveralAtOnceDark: Story = {
  args: { state: 'several' },
  globals: dark,
};
/** 9.3: dangerous pace, two equal capsules. */
export const Pace: Story = { args: { state: 'pace' } };
export const PaceDark: Story = { args: { state: 'pace' }, globals: dark };
/** 9.4: summary; the composer is hidden. */
export const Summary: Story = { args: { state: 'summary' } };
export const SummaryDark: Story = {
  args: { state: 'summary' },
  globals: dark,
};
export const SummaryUs: Story = { args: { state: 'summary', units: 'us' } };
export const SummaryApplying: Story = {
  args: { state: 'summary', applying: true },
};
/** OCT-173: gaining capped at the gain_fast pace — the deadline and the real date. */
export const GainFast: Story = { args: { state: 'gain_fast' } };
export const GainFastDark: Story = {
  args: { state: 'gain_fast' },
  globals: dark,
};
/** 9.5 is the confirm dialog of the container (OCT-90); 9.6: the profile is already filled. */
export const Filled: Story = { args: { state: 'filled' } };
export const FilledDark: Story = { args: { state: 'filled' }, globals: dark };
/** 9.7: unclear units. */
export const Units: Story = { args: { state: 'units' } };
export const UnitsDark: Story = { args: { state: 'units' }, globals: dark };
/** 9.8: under 18 — action capsule, composer disabled with its reason. */
export const Minor: Story = { args: { state: 'minor' } };
export const MinorDark: Story = { args: { state: 'minor' }, globals: dark };
/** 9.14: applying failed — danger banner, «Try again». */
export const ApplyFailed: Story = { args: { state: 'apply_failed' } };
export const ApplyFailedDark: Story = {
  args: { state: 'apply_failed' },
  globals: dark,
};
/** OCT-150 A.1: the diet question, last, with quick answers. */
export const DietQuestion: Story = { args: { state: 'diet_question' } };
export const DietQuestionDark: Story = {
  args: { state: 'diet_question' },
  globals: dark,
};
/** OCT-150 A.3: «Restrictions» row and the allergy note after a medical reason. */
export const DietSummary: Story = { args: { state: 'diet_summary' } };
export const DietSummaryDark: Story = {
  args: { state: 'diet_summary' },
  globals: dark,
};
export const DietSummaryRussian: Story = {
  args: { state: 'diet_summary' },
  globals: { locale: 'ru' },
};
export const DietSummaryDesktopDark: Story = {
  args: { state: 'diet_summary' },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
export const Russian: Story = {
  args: { state: 'pace' },
  globals: { locale: 'ru' },
};
/** D.2: centred dialog, 88 % high. */
export const Desktop: Story = {
  args: { state: 'pace' },
  globals: { viewport: { value: 'desktop' } },
};
export const DesktopSummaryDark: Story = {
  args: { state: 'summary' },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

/** OCT-1082: large text at 320 px, long restrictions — values wrap under their labels, nothing is cut. */
export const SummaryLargeText320: Story = {
  args: {
    state: 'diet_summary',
    // An 80-character phrase and a 40-character word.
    custom: `${'Peanuts, sesame, shellfish and anything fried in the same oil at the market stall'.slice(0, 80)} ${'Glutenfreepastaandbreadfromthebakery'.padEnd(40, 'y')}`,
  },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: async () => {
    // i18n loads async: wait for the card.
    await waitFor(() =>
      expect(document.querySelector('.chat-summary__rows div')).toBeTruthy(),
    );
    const rows = [...document.querySelectorAll('.chat-summary__rows div')];
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      const dt = row.querySelector('dt')!.getBoundingClientRect();
      const dd = row.querySelector('dd')!;
      const value = dd.getBoundingClientRect();
      await expect(value.right).toBeLessThanOrEqual(box.right + 0.5);
      await expect(dd.scrollWidth).toBeLessThanOrEqual(dd.clientWidth);
      // Beside the label or under it, never on top of it.
      await expect(value.left >= dt.right || value.top >= dt.bottom).toBe(true);
    }
    const last = rows.at(-1)!;
    await expect(
      last.querySelector('dd')!.getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(
      last.querySelector('dt')!.getBoundingClientRect().bottom,
    );
  },
};
export const SummaryLargeText320Dark: Story = {
  ...SummaryLargeText320,
  globals: { ...SummaryLargeText320.globals, ...dark },
};
export const SummaryLargeText320Russian: Story = {
  ...SummaryLargeText320,
  globals: { ...SummaryLargeText320.globals, locale: 'ru' },
};

/** OCT-1295: the longest real grams keep their unit in the summary's legend. */
export const SummaryLongGrams320: Story = {
  args: { state: 'summary', proteinG: 1500 },
  globals: { viewport: { value: 'phone320' } },
  play: async () => {
    const root = document.body;
    await waitFor(() =>
      expect(root.querySelectorAll('.macro-split__grams')).toHaveLength(3),
    );
    await expect(wrapped(root, '.macro-split__grams')).toEqual([]);
    for (const box of ['.chat-summary', '.macro-split__legend'])
      await expect(pastBox(root, box)).toEqual([]);
    await expect(pastWindow(root, '.chat-summary *')).toEqual([]);
  },
};
export const SummaryLongGrams320Russian: Story = {
  ...SummaryLongGrams320,
  globals: { ...SummaryLongGrams320.globals, locale: 'ru' },
};
export const SummaryLongGrams320LargeText: Story = {
  ...SummaryLongGrams320,
  decorators: [largerText],
};
export const SummaryLongGrams320LargeTextRussian: Story = {
  ...SummaryLongGrams320LargeText,
  globals: { ...SummaryLongGrams320.globals, locale: 'ru' },
};
export const SummaryLongGrams320LargeTextDark: Story = {
  ...SummaryLongGrams320LargeText,
  globals: { ...SummaryLongGrams320.globals, ...dark },
};

const composerField = () =>
  waitFor(() => {
    const field = document.querySelector<HTMLTextAreaElement>(
      '.chat-composer__field',
    );
    expect(field).toBeTruthy();
    return field!;
  });
/** The empty field is one line high and its hint is not cut below. */
const expectOneLine = async (field: HTMLElement) => {
  const css = getComputedStyle(field);
  const line =
    parseFloat(css.lineHeight) +
    parseFloat(css.paddingTop) +
    parseFloat(css.paddingBottom) +
    2;
  await expect(field.offsetHeight).toBeLessThanOrEqual(
    Math.ceil(Math.max(line, parseFloat(css.minHeight))),
  );
  await expect(field.scrollHeight).toBeLessThanOrEqual(field.clientHeight);
};

/** OCT-1255: the hint of the empty field keeps to one line and ends with an ellipsis. */
export const Hint320: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: async () => {
    await expectOneLine(await composerField());
    await expect(pastWindow(document.body, '.chat-composer *')).toEqual([]);
  },
};
export const Hint320Dark: Story = {
  ...Hint320,
  globals: { ...Hint320.globals, ...dark },
};
export const Hint320Russian: Story = {
  ...Hint320,
  globals: { ...Hint320.globals, locale: 'ru' },
};
export const Hint320LargeText: Story = {
  ...Hint320,
  decorators: [largerText],
};
export const Hint320LargeTextRussianDark: Story = {
  ...Hint320LargeText,
  globals: { ...Hint320.globals, ...dark, locale: 'ru' },
};
export const Hint320LargestText: Story = {
  ...Hint320,
  decorators: [largestText],
};
export const Hint320LargestTextRussian: Story = {
  ...Hint320LargestText,
  globals: { ...Hint320.globals, locale: 'ru' },
};
/** Beside the button back to the number field there is less room. */
export const HintWithMode320LargeTextRussian: Story = {
  ...Hint320LargeText,
  args: { mode: true },
  globals: { ...Hint320.globals, locale: 'ru' },
};
/** The hint of the disabled field too. */
export const HintDisabled320LargeTextRussian: Story = {
  ...Hint320LargeText,
  args: { state: 'minor' },
  globals: { ...Hint320.globals, locale: 'ru' },
};

const LONG_ANSWER = `I sit in the office most of the day,\nwalk home and go to the gym four times a week\n${'Supercalifragilisticexpialidocious'.padEnd(40, 'y')}\nand on weekends I ride a bike with the kids`;
/** A long answer wraps and grows the field to its limit, then scrolls inside; cleared, it is one line again. */
export const LongAnswer320: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: async () => {
    const field = await composerField();
    const type = (value: string) =>
      fireEvent.change(field, { target: { value } });
    await type(LONG_ANSWER);
    await type('');
    await expectOneLine(field);
    await type(LONG_ANSWER);
    await expect(field.offsetHeight).toBe(
      parseFloat(getComputedStyle(field).maxHeight),
    );
    await expect(field.scrollHeight).toBeGreaterThan(field.clientHeight);
    await expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);
    await expect(pastWindow(document.body, '.chat-composer *')).toEqual([]);
  },
};
export const LongAnswer320Dark: Story = {
  ...LongAnswer320,
  globals: { ...LongAnswer320.globals, ...dark },
};
export const LongAnswer320LargeText: Story = {
  ...LongAnswer320,
  decorators: [largerText],
};
export const LongAnswerWithMode320: Story = {
  ...LongAnswer320,
  args: { mode: true },
};

/** OCT-1433: the notice's longest word stays inside its box; e2e/stories.spec.ts runs it in both languages. */
export const Notice320LargerText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async () => {
    await waitFor(() =>
      expect(document.querySelector('.chat-note')?.textContent).toMatch(
        /not medical advice|не медицинский/,
      ),
    );
    await expect(pastBox(document.body, '.chat-note')).toEqual([]);
    await expect(pastWindow(document.body, '.chat-note')).toEqual([]);
  },
};
export const Notice320LargestText: Story = {
  ...Notice320LargerText,
  decorators: [largestText],
};

/** OCT-1504: every diet and the user's own 40-character word fit as an answer. */
function DietReplies() {
  const { t } = useT();
  return (
    <QuickReplies
      replies={[
        ...DIET_TYPES.map((d) => ({
          text: t(`profile.diet.types.${d}`),
        })),
        { text: 'Lactose'.padEnd(40, 'e') },
        { text: 'Lactose'.padEnd(40, 'e'), icon: Pencil },
      ]}
      onPick={noop}
    />
  );
}
export const Replies320LargeText: Story = {
  render: () => <DietReplies />,
  parameters: { layout: 'fullscreen' },
  decorators: [screenSides, largestText],
  play: () =>
    checkWords(document.body, '.chat-reply', '.chat-replies, .chat-reply'),
};
