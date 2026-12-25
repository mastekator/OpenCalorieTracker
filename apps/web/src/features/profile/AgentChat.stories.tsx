import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn } from 'storybook/test';
import {
  bodyBasis,
  calculateNorm,
  fastGain,
  goalCheck,
  monthsToGoal,
  type AgentResponse,
  type AssistantMessage,
  type InterviewField,
  type Profile,
  type Units,
} from '@oct/shared';
import {
  bannerIcon,
  brokenNumbers,
  largeText,
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { AgentChat } from './AgentChat';

const TODAY = '2026-12-22';
const PROFILE: Profile = {
  sex: 'male',
  birthDate: '1985-05-02',
  heightCm: 178,
  weightKg: 82,
  activity: 'light',
  goal: 'lose',
  targetWeightKg: 73,
  deadline: null,
  targetFatPct: 15,
};
// What the user and the model say, by the toolbar's language.
const SAY = {
  en: {
    goal: 'My body fat goal is {pct}%',
    ok: 'Got it, here is what this goal means.',
    deadline: 'By what date do you want to get there?',
  },
  ru: {
    goal: 'Цель по жиру — {pct} %',
    ok: 'Записал. Вот что значит эта цель.',
    deadline: 'К какому сроку хотите прийти к цели?',
  },
};

type Args = {
  goal?: Partial<Profile>;
  /** Current body fat; null: no readings. */
  fat?: number | null;
  units?: Units;
  ask?: InterviewField;
  /** The summary instead of the goal check. */
  summary?: boolean;
  /** Whose AI limit a sent message hits. */
  quota?: 'server' | 'own_key';
};

const messages = (
  { goal, fat = 21.2, units = 'metric', ask, summary }: Args,
  locale: 'en' | 'ru',
): AgentResponse => {
  const profile = { ...PROFILE, ...goal };
  const basis = bodyBasis(
    [{ date: TODAY, weightKg: profile.weightKg!, bodyFatPct: fat }],
    TODAY,
  );
  const norm = calculateNorm(profile, TODAY);
  if (norm.status !== 'ok') throw new Error('the story must give a norm');
  const check = goalCheck(profile, basis, monthsToGoal(profile, TODAY), units);
  const fast = fastGain(profile, basis, check, TODAY);
  const last: AssistantMessage = summary
    ? { kind: 'summary', draft: profile, norm, ...(basis && { basis }) }
    : {
        kind: 'goal_check',
        goal: profile,
        basis,
        check,
        date: norm.pace?.etaDate ?? null,
        ...(fast && { fast }),
        ...(ask && { ask }),
      };
  const say = SAY[locale];
  return {
    messages: [
      {
        role: 'user',
        kind: 'text',
        text: say.goal.replace('{pct}', String(profile.targetFatPct)),
      },
      { role: 'assistant', kind: 'text', text: ask ? say.deadline : say.ok },
      { role: 'assistant', ...last },
    ],
    draft: { profile, unknown: [], paceWarned: null },
    state: summary ? 'summary' : 'active',
    userTurns: 1,
  };
};

/** The body fat goal in the goal chat (OCT-1223 Z1–Z3, ADR-0071 §3). */
const meta = {
  title: 'Screens/Profile/AgentChat',
  component: ({ units = 'metric' }: Args) => (
    <AgentChat
      open
      onClose={fn()}
      units={units}
      today={TODAY}
      manualKcal={null}
      disclaimerHidden={false}
      onApplied={fn()}
      onManual={fn()}
      onForm={fn()}
    />
  ),
  beforeEach: ({ args, globals }) => {
    const original = window.fetch;
    window.fetch = async (_input, init) =>
      args.quota && init?.method === 'POST'
        ? Response.json(
            {
              error: {
                code: 'ai_quota_exceeded',
                details: { aiSource: args.quota },
              },
            },
            { status: 429 },
          )
        : Response.json(messages(args, globals.locale === 'ru' ? 'ru' : 'en'));
    return () => {
      window.fetch = original;
    };
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<Args>;
export default meta;
type S = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** The weight and the body fat do not agree: «Use …» and «Keep as is». */
export const LeanLoss: S = {};
export const LeanLossRussianDark: S = { globals: { ...ru, ...dark } };
/** The check came with a question: its field and answers stay. */
export const WithQuestion: S = { args: { ask: 'deadline' } };
export const WithQuestionRussianDark: S = {
  ...WithQuestion,
  globals: { ...ru, ...dark },
};
export const LeanGain: S = {
  args: { goal: { weightKg: 78, targetWeightKg: 73 }, fat: 22.3 },
};
export const LeanGainRussian: S = { ...LeanGain, globals: ru };
export const LowFat: S = {
  args: { goal: { targetWeightKg: 68.7, targetFatPct: 6 } },
};
export const LowFatRussianDark: S = {
  ...LowFat,
  globals: { ...ru, ...dark },
};
export const GainFast: S = {
  args: {
    goal: {
      sex: 'female',
      goal: 'gain',
      weightKg: 56,
      targetWeightKg: 62,
      targetFatPct: 22,
      deadline: '2027-03-01',
    },
    fat: 24,
  },
};
export const GainFastRussianDark: S = {
  ...GainFast,
  globals: { ...ru, ...dark },
};
export const NoReadings: S = { args: { fat: null, ask: 'deadline' } };
export const NoReadingsRussianDark: S = {
  ...NoReadings,
  globals: { ...ru, ...dark },
};
/** Z1 */
export const Summary: S = {
  args: { summary: true, goal: { targetWeightKg: 76 } },
};
export const SummaryRussianDark: S = {
  ...Summary,
  globals: { ...ru, ...dark },
};
/** Z2 */
export const SummaryNoReadings: S = {
  args: { ...Summary.args, fat: null },
};
export const SummaryNoReadingsRussianDark: S = {
  ...SummaryNoReadings,
  globals: { ...ru, ...dark },
};
/** Z3 */
export const SummaryMaintain: S = {
  args: { summary: true, goal: { goal: 'maintain', targetWeightKg: null } },
};
export const SummaryMaintainRussian: S = { ...SummaryMaintain, globals: ru };
export const DesktopDark: S = {
  globals: { viewport: { value: 'desktop' }, ...dark },
};

const fits: S['play'] = async ({ canvasElement, canvas }) => {
  // Text only: the numbers come after the fake server answers.
  await canvas.findAllByText(/15\s?%/);
  const feed = '.chat-feed *';
  await expect(pastWindow(canvasElement, feed)).toEqual([]);
  const clipped = [...canvasElement.querySelectorAll(feed)].filter(
    (el) =>
      el instanceof HTMLElement &&
      el.clientWidth > 0 &&
      el.scrollWidth > el.clientWidth + 1,
  );
  await expect(clipped.map((el) => el.className)).toEqual([]);
};
/** Pounds and large text on the narrowest phone. */
export const LeanLoss320LargeText: S = {
  args: { units: 'us', ask: 'deadline' },
  decorators: [largeText],
  globals: phone320,
  play: fits,
};
export const LeanLoss320LargeTextRussianDark: S = {
  ...LeanLoss320LargeText,
  globals: { ...phone320, ...ru, ...dark },
};
export const LeanLoss320Russian: S = {
  globals: { ...phone320, ...ru },
  play: fits,
};
/** OCT-1326: «23 мая» stays on one line. */
export const Summary320Russian: S = {
  args: Summary.args,
  globals: { ...phone320, ...ru },
  play: fits,
};
export const Summary320LargeTextRussian: S = {
  args: { ...Summary.args, units: 'us' },
  decorators: [largeText],
  globals: { ...phone320, ...ru },
  play: fits,
};

/** The warning whole in its card, no number torn, with the icon where it should be. */
const warning =
  (icon: 'above' | 'beside'): S['play'] =>
  async ({ canvasElement, canvas }) => {
    await canvas.findByText(/2027/, { selector: 'p' });
    await expect(pastWindow(canvasElement, '.chat-feed *')).toEqual([]);
    await expect(pastBox(canvasElement, '.banner__body')).toEqual([]);
    await expect(
      brokenNumbers(canvasElement.querySelector('.banner__text')!),
    ).toEqual([]);
    await expect(bannerIcon(canvasElement)).toBe(icon);
  };
/** OCT-1368: the year stays whole; the icon is above the text only when the text is large. */
export const GainFast320: S = {
  ...GainFast,
  globals: phone320,
  play: warning('beside'),
};
export const GainFast320Russian: S = {
  ...GainFast320,
  globals: { ...phone320, ...ru },
};
export const GainFast320LargerText: S = {
  ...GainFast320,
  decorators: [largerText],
  play: warning('above'),
};
export const GainFast320LargerTextRussian: S = {
  ...GainFast320LargerText,
  globals: { ...phone320, ...ru },
};
export const GainFast320LargestText: S = {
  ...GainFast320LargerText,
  decorators: [largestText],
};
export const GainFast320LargestTextRussian: S = {
  ...GainFast320LargestText,
  globals: { ...phone320, ...ru },
};

/** The answers are in view once the check has come, not under the feed's lower edge. */
const answersInView: S['play'] = async ({ canvas }) => {
  await canvas.findAllByText(/15\s?%/);
  await Promise.all(
    document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
      .map((a) => a.finished),
  );
  for (const name of [/^(Use|Взять) 76/, /^(Keep as is|Оставить как есть)$/]) {
    const button = canvas.getByRole('button', { name });
    const { left, top, bottom, width } = button.getBoundingClientRect();
    for (const y of [top + 2, bottom - 2])
      await expect(
        button.contains(document.elementFromPoint(left + width / 2, y)),
      ).toBe(true);
  }
};
export const LeanLossSmallPhone: S = {
  globals: { viewport: { value: 'iphoneSE' } },
  play: answersInView,
};
export const LeanLossSmallPhoneRussianDark: S = {
  ...LeanLossSmallPhone,
  globals: { viewport: { value: 'iphoneSE' }, ...ru, ...dark },
};

/** The AI limit is used up: the form instead of the field, the dialog stays. */
const quota = (source: 'server' | 'own_key'): S => ({
  args: { ask: 'deadline', quota: source },
  play: async ({ canvas }) => {
    const field = await canvas.findByRole('textbox');
    fireEvent.change(field, { target: { value: '2027-06-01' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await canvas.findByRole('button', {
      name: /Fill in the form|Заполнить форму/,
    });
  },
});
export const Quota: S = quota('server');
export const QuotaDark: S = { ...quota('server'), globals: dark };
export const QuotaOwnKey: S = quota('own_key');
