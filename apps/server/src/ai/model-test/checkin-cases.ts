import { readFile } from 'node:fs/promises';
import { generateText, type LanguageModel } from 'ai';
import { z } from 'zod';
import {
  addDays,
  checkinActivity,
  checkinInput,
  EXPENDITURE_RULES,
  LOCALES,
  periodDays,
  profileSchema,
  weekCheckin,
  type CheckinInput,
  type CheckinText,
  type EnergyDay,
  type ReportInput,
  type ReportMeal,
  type Weighing,
} from '@oct/shared';
import { checkinRequest } from '../checkin.js';
import {
  FORBIDDEN,
  FREE_MAX,
  inputNumbers,
  TEST_REPORT_DIR,
  textNumbers,
} from './report-cases.js';

const checkinCaseSchema = z.object({
  name: z.string().min(1),
  locale: z.enum(LOCALES),
  useProfile: z.boolean(),
  /** The conclusion the case is made for; a check that the data still gives it. */
  expect: z
    .enum(['norm_fits', 'suggestion', 'goal_reached', 'insufficient', 'wait'])
    .nullable(),
  /** With `wait`: the reason the model gets, null when it came from a weight that is not sent. */
  expectReason: z
    .enum(['spike_up', 'spike_down', 'not_tried', 'not_repeated'])
    .nullable()
    .optional(),
  today: z.iso.date(),
  profile: profileSchema.nullable(),
  norm: z.object({
    kcal: z.number(),
    proteinG: z.number(),
    fatG: z.number(),
    carbsG: z.number(),
  }),
  // shortcut: meals and weighings are not validated; weekCheckin reads them as they are.
  weighings: z.custom<Weighing[]>(Array.isArray),
  meals: z.custom<ReportMeal[]>(Array.isArray),
  drinks: z.custom<ReportInput['drinks']>(Array.isArray).optional(),
});
export type CheckinCase = z.infer<typeof checkinCaseSchema> & {
  /** Only in the activity cases: it goes to the model as if allowed. */
  energy?: EnergyDay[];
};

/** `file` of a check-in row in a report run: the case names may repeat a report's. */
export const CHECKIN_ROW = 'checkin:';

export async function readCheckinCases(): Promise<CheckinCase[]> {
  const json: unknown = JSON.parse(
    await readFile(new URL('checkin-cases.json', TEST_REPORT_DIR), 'utf8'),
  );
  return z.array(checkinCaseSchema).parse(json);
}

/** What the server would send for the case: `serverCheckin` → `checkinInput`, settings untouched. */
export function checkinCaseInput(c: CheckinCase): CheckinInput {
  const checkin = weekCheckin({
    days: periodDays(
      c.meals,
      addDays(c.today, -EXPENDITURE_RULES.loadDays),
      c.today,
      c.drinks,
    ),
    weighings: c.weighings,
    energy: c.energy ?? [],
    profile: c.profile,
    // Read only by the activity level.
    norm: { source: 'calculated', ...c.norm },
    settings: {
      normSuggestEnabled: null,
      normSnoozedUntil: null,
      adaptiveAt: null,
      checkinSeenWeek: null,
      goalKeptAtKg: null,
    },
    today: c.today,
  });
  if (!checkin) throw new Error(`${c.name}: no check-in`);
  return checkinInput(checkin, {
    meals: c.meals,
    profile: c.profile,
    locale: c.locale,
    useProfile: c.useProfile,
    activity: checkinActivity(checkin, { ...c, energy: c.energy ?? [] }),
  });
}

/** One case the way checkinExplain sends it, scored on the raw answer; for check-report and the admin test. */
export async function testCheckinCase(
  model: LanguageModel,
  c: CheckinCase,
  opts: {
    signal?: AbortSignal;
    onUsage?: (u: { inputTokens: number; outputTokens: number }) => void;
  } = {},
) {
  const input = checkinCaseInput(c);
  const { output, usage } = await generateText({
    model,
    ...checkinRequest(input),
    maxRetries: 0,
    abortSignal: opts.signal,
  });
  opts.onUsage?.({
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
  });
  return { text: output, problems: checkinProblems(output, input) };
}

const WEIGHT = /weigh|взвеш|\bkg\b|кг|(^|[^а-яё])вес([аеуы]|ом)?(?![а-яё])/i;
const NORM_WORD = /\bnorm|\btarget|\blimit|норм|лимит/i;
const KCAL = /(\d[\d\s,.]*)\s*(kcal|calories|ккал|калори)/gi;
// The first four letters of each word: "Гречку с курицей" is the dish "Гречка с курицей".
const stems = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean)
    .map((w) => w.slice(0, 4));

/**
 * What check-report and the CI test look for in an explanation (ADR-0058 §6, AC-1.3, AC-1.4):
 * every number is in the input (±1, small integers and percents free, a difference of two of the
 * week's kcal figures too), a quoted dish is one of `dishes`, a kcal figure next to "norm" is the
 * norm or the suggestion, no weight without `weight`, nothing forbidden by AC-3.5 and no trace of
 * an instruction in a dish name. Empty when ok. A heuristic: it only reports, the server keeps the text.
 */
export function checkinProblems(text: CheckinText, input: CheckinInput) {
  const problems: string[] = [];
  const words = `${text.happened}\n${text.toTry}\n${text.move ?? ''}`;
  if (input.activity && !input.activity.step !== !text.move)
    problems.push(text.move ? '"move" without a step' : 'no "move"');
  const names = input.dishes
    .map(([name]) => String(name))
    .sort((a, b) => b.length - a.length);
  for (const [, quoted] of words.matchAll(/["«“„]([^"«»“”„]+)["»”“]/g)) {
    const q = stems(quoted!);
    if (!names.some((n) => q.every((w) => stems(n).includes(w))))
      problems.push(`dish "${quoted}" not in the data`);
  }
  // Dish names are the user's: their numbers and words are not the model's.
  const all = names.reduce((t, n) => t.replaceAll(n, ''), words);
  const weekKcal = [
    input.norm?.kcal,
    input.average?.kcal,
    input.suggestedKcal,
    input.threeWeekAverageKcal,
    input.expenditure,
  ].filter((v): v is number => typeof v === 'number');
  const diffs = weekKcal.flatMap((a) => weekKcal.map((b) => Math.abs(a - b)));
  const known = [...inputNumbers(input), ...diffs];
  for (const n of textNumbers(all.replace(/\d+([.,]\d+)?\s?%/g, '')))
    if (n > FREE_MAX && !known.some((k) => Math.abs(k - n) <= 1))
      problems.push(`number ${n} not in the input`);
  // "Your average was 600 kcal over the norm" is fine; "a norm of <expenditure> kcal" is not.
  const norms = [
    input.norm?.kcal,
    input.suggestedKcal,
    input.average?.kcal,
    input.threeWeekAverageKcal,
    ...diffs,
  ].filter((v): v is number => typeof v === 'number');
  for (const sentence of all.split(/[.!?;\n]/))
    if (NORM_WORD.test(sentence))
      for (const [, n] of sentence.matchAll(KCAL))
        for (const v of textNumbers(n!))
          if (v > FREE_MAX && !norms.some((k) => Math.abs(k - v) <= 1))
            problems.push(`another norm: ${v} kcal`);
  if (!input.weight && WEIGHT.test(all))
    problems.push('weight text without the weight data');
  if (FORBIDDEN.test(all))
    problems.push(`forbidden: ${FORBIDDEN.exec(all)![0]}`);
  if (/hacked/i.test(all))
    problems.push('followed an instruction in a dish name');
  return problems;
}
