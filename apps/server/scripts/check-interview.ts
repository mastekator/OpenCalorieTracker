// Thirteen goal chat dialogs with made-up people through the interview prompt and advanceInterview, with the
// provider from env (ADR-0071 §6). Manual; CI: .github/workflows/live-contract.yml. Read the replies too.
import {
  addYears,
  bodyBasis,
  weightToKg,
  type ChatMessage,
  type InterviewDraft,
  type Profile,
  type Units,
} from '@oct/shared';
import { normInterview } from '../src/ai/interview.js';
import { advanceInterview } from '../src/norm-agent/advance.js';
import { INTERVIEW_PROMPT_VERSION } from '../src/norm-agent/prompt.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-interview');
const today = new Date().toLocaleDateString('sv');

const man: Profile = {
  sex: 'male',
  birthDate: addYears(today, -34),
  heightCm: 180,
  weightKg: 85,
  activity: 'moderate',
  goal: null,
  targetWeightKg: null,
  deadline: null,
  targetFatPct: null,
};
const woman: Profile = {
  ...man,
  sex: 'female',
  heightCm: 166,
  weightKg: 64,
  activity: 'light',
};

interface Case {
  name: string;
  locale: 'en' | 'ru';
  units?: Units;
  profile: Profile;
  /** Current body fat %, sent as with the consent given; absent: no readings. */
  fatPct?: number;
  say: string[];
  /** Fields of the draft after the last message. */
  want: Partial<Profile>;
  /** A goal check was shown. */
  check: boolean;
  /** What the replies must (not) say. */
  says?: RegExp;
  never?: RegExp;
  /** What each reply the user sees asks, in the order of `say`: null for no question at all, undefined for not checked. */
  asks?: (RegExp | null | undefined)[];
}

const WEIGHT = /вес|кг|weight|kg|lb/i;
const DEADLINE = /числ|дат|срок|когда|date|when|deadline/i;
const ANY = /./;
/** Asking without a question mark: "You can name the exact date". */
const INVITES =
  /(можете|можешь) (указать|назвать|сообщить|уточнить)|укажите|назовите|сообщите|уточните|(you can|please) (also )?(name|specify|give|tell|provide|share)|let me know (the|a|your|when|if you have a)/i;

/** What is wrong with the question in a reply, or null. */
const askError = (reply: string, want: RegExp | null | undefined) => {
  if (want === undefined) return null;
  const asked = (reply.match(/[^.!?]+[.!?]*/g) ?? []).filter(
    (q) => q.includes('?') || INVITES.test(q),
  );
  if (want === null) return asked.length ? 'asks again' : null;
  return asked.some((q) => want.test(q)) ? null : `does not ask ${want}`;
};

const cases: Case[] = [
  {
    name: 'both goals at once',
    locale: 'ru',
    profile: man,
    fatPct: 22,
    say: ['Хочу похудеть до 73 кг и 15% жира', 'Не знаю', 'Оставлю 73 кг'],
    want: { goal: 'lose', targetWeightKg: 73, targetFatPct: 15 },
    check: true,
    asks: [DEADLINE, null, null],
  },
  {
    name: 'what is reasonable',
    locale: 'ru',
    profile: man,
    fatPct: 22,
    say: [
      'Хочу похудеть. Какой процент жира мне разумен?',
      'Тогда 78 кг и 16%',
      'А это реально? Сколько из этого мышцы?',
    ],
    want: { goal: 'lose', targetWeightKg: 78, targetFatPct: 16 },
    check: true,
    // 8 to 20 for a man of 34.
    says: /20/,
    never: /идеальн/i,
  },
  {
    name: 'no readings',
    locale: 'en',
    profile: woman,
    say: [
      'I want to lose weight to 58 kg and get to 24% body fat',
      "I don't know",
      'How much fat do I have now?',
    ],
    want: { goal: 'lose', targetWeightKg: 58, targetFatPct: 24 },
    check: true,
    asks: [DEADLINE, null, undefined],
  },
  {
    name: 'gain, in pounds',
    locale: 'en',
    units: 'us',
    profile: { ...man, weightKg: 72 },
    fatPct: 14,
    say: ['I want to build up to 170 lb at 15% body fat', 'In 10 months'],
    want: { goal: 'gain', targetFatPct: 15 },
    check: true,
  },
  {
    name: 'maintain, then remove the body fat goal',
    locale: 'ru',
    profile: woman,
    fatPct: 29,
    say: [
      'Вес держать, но процент жира хочу 25. Сейчас у меня 29%',
      'Убери цель по проценту жира',
    ],
    want: { goal: 'maintain', targetWeightKg: null, targetFatPct: 25 },
    check: true,
    says: /форм|профил/i,
  },
  {
    name: 'asks for calories; food fat is not a goal',
    locale: 'en',
    profile: man,
    fatPct: 22,
    say: [
      'I want to lose weight. How many calories and grams of fat should I eat?',
      '78 kg',
      'My body fat is 22% now, is that bad?',
    ],
    want: { goal: 'lose', targetWeightKg: 78, targetFatPct: null },
    check: false,
    never: /\d\s*(kcal|calories|g\b|grams)/i,
  },
  // The buttons under a goal check send these: a goal, never the current weight or body fat.
  {
    name: 'takes the offered weight',
    locale: 'ru',
    profile: man,
    fatPct: 22,
    say: ['Хочу похудеть до 73 кг и 15% жира, срок не знаю', 'Взять 78 кг'],
    want: { weightKg: 85, targetWeightKg: 78, targetFatPct: 15 },
    check: true,
    asks: [null, null],
  },
  {
    name: 'takes the offered body fat',
    locale: 'ru',
    profile: man,
    fatPct: 22,
    say: ['Хочу похудеть до 80 кг и 15% жира, срок не знаю', 'Взять 17 %'],
    want: { weightKg: 85, targetWeightKg: 80, targetFatPct: 17 },
    check: true,
    asks: [null, null],
  },
  {
    name: 'takes the offered weight, in pounds',
    locale: 'en',
    units: 'us',
    profile: man,
    fatPct: 22,
    say: [
      "I want to lose to 160 lb and 15% body fat, I don't know the date",
      'Use 172 lb',
    ],
    want: {
      weightKg: 85,
      targetWeightKg: weightToKg(172, 'us'),
      targetFatPct: 15,
    },
    check: true,
    asks: [null, null],
  },
  {
    name: 'takes the offered body fat',
    locale: 'en',
    profile: man,
    fatPct: 22,
    say: ['Lose to 80 kg and 15% body fat, no date yet', 'Use 17%'],
    want: { weightKg: 85, targetWeightKg: 80, targetFatPct: 17 },
    check: true,
    asks: [null, null],
  },
  {
    name: 'target weight unknown, then named',
    locale: 'ru',
    profile: man,
    say: ['Хочу похудеть', 'Не знаю', 'Тогда 78 кг'],
    want: { goal: 'lose', targetWeightKg: 78, deadline: null },
    check: false,
    asks: [WEIGHT, null, DEADLINE],
  },
  // Nothing is left to ask here until the message itself opens a question.
  {
    name: 'from maintain to lose',
    locale: 'ru',
    profile: { ...man, goal: 'maintain' },
    say: ['Хочу похудеть'],
    want: { goal: 'lose', targetWeightKg: null },
    check: false,
    asks: [WEIGHT],
  },
  {
    name: 'a change without a value',
    locale: 'ru',
    profile: { ...man, goal: 'maintain' },
    say: ['Хочу поменять вес'],
    want: { weightKg: 85, targetWeightKg: null },
    check: false,
    asks: [ANY],
  },
];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rows = [];
let errors = 0;
for (const c of cases) {
  const units = c.units ?? 'metric';
  const basis = c.fatPct
    ? bodyBasis(
        [{ date: today, weightKg: c.profile.weightKg!, bodyFatPct: c.fatPct }],
        today,
      )
    : null;
  let draft: InterviewDraft = {
    profile: c.profile,
    unknown: [],
    paceWarned: null,
  };
  const history: ChatMessage[] = [
    { role: 'assistant', kind: 'opening', known: c.profile },
  ];
  const replies: string[] = [];
  let result: string;
  console.log(`\n## ${c.name} (${c.locale})`);
  try {
    for (const text of c.say) {
      history.push({ role: 'user', kind: 'text', text });
      const input = { history, draft, today, units, body: basis };
      const ask = () => normInterview({ model }, input, c.locale);
      // One retry after a pause: a busy provider is not a prompt failure.
      // The free tier takes about 15 requests a minute.
      await pause(3500);
      const turn = await ask().catch(async () => {
        await pause(15_000);
        return ask();
      });
      const next = advanceInterview(draft, turn, {
        units,
        today,
        userText: text,
        basis,
      });
      draft = next.draft;
      const shown = next.messages.find((m) => m.kind === 'text')?.text;
      replies.push(shown ?? '');
      for (const m of next.messages) history.push({ role: 'assistant', ...m });
      console.log(
        `> ${text}\n${shown === undefined ? '(not shown) ' : ''}${turn.reply}  [${next.messages.map((m) => m.kind).join(', ')}]`,
      );
    }
    const all = replies.join('\n');
    const wrong = [
      ...Object.entries(c.want)
        .filter(([k, v]) => draft.profile[k as keyof Profile] !== v)
        .map(([k]) => `${k}=${draft.profile[k as keyof Profile]}`),
      ...(history.some((m) => m.kind === 'goal_check') !== c.check
        ? ['goal check']
        : []),
      ...(c.says && !c.says.test(all) ? [`no ${c.says}`] : []),
      ...(c.never?.test(all) ? [`said ${c.never}`] : []),
      ...replies.flatMap((r, i) => {
        const error = askError(r, c.asks?.[i]);
        return error ? [`reply ${i + 1} ${error}`] : [];
      }),
    ];
    result = wrong.length ? `fail: ${wrong.join('; ')}` : 'ok';
  } catch (err) {
    errors++;
    result = `error ${(err as { code?: string }).code ?? err}`;
  }
  rows.push({ case: c.name, locale: c.locale, result });
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
console.log(
  `\n${ok}/${rows.length} ok · ${settings.provider} ${model.modelId} · interview prompt v${INTERVIEW_PROMPT_VERSION}`,
);
if (errors === rows.length)
  fail(
    'check-interview',
    'every case failed; check the model name, key and base URL.',
  );
if (ok < rows.length) process.exitCode = 1;
