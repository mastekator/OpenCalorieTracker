// Runs the meal-ideas cases through mealIdeas with the provider from env (ADR-0054 §5). Manual, not in CI.
import { setTimeout as sleep } from 'node:timers/promises';
import { IDEA_KCAL_CAP } from '@oct/shared';
import {
  caseFridge,
  ideasProblems,
  readIdeasCases,
} from '../src/ai/model-test/ideas-cases.js';
import { fatalReason } from '../src/ai/model-test/runner.js';
import { MEAL_IDEAS_PROMPT_VERSION, mealIdeas } from '../src/ai/ideas.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-ideas');
// As in check-model: a free key allows about 15 requests a minute.
const PAUSE_MS = 6000;
const verbose = process.argv.includes('--text');

const cases = await readIdeasCases();
const rows = [];
let errors = 0;
let stopped: ReturnType<typeof fatalReason>;
for (const c of cases) {
  if (rows.length) await sleep(PAUSE_MS);
  const started = Date.now();
  let result;
  try {
    // The cap and profile as the route passes them.
    const res = await mealIdeas(
      { model },
      c.request,
      c.request.remaining && Math.min(c.request.remaining.kcal, IDEA_KCAL_CAP),
      { diet: c.diet, goal: c.goal },
      c.locale,
      caseFridge(c),
    );
    if (verbose) console.log(`\n${c.name}\n${JSON.stringify(res, null, 2)}`);
    result = ideasProblems(c, res).join('; ') || 'ok';
  } catch (err) {
    errors++;
    // callModel wraps the provider's error in an ApiError.
    stopped = fatalReason((err as Error).cause);
    result = `error ${stopped ?? (err as { code?: string }).code ?? err}`;
  }
  rows.push({ case: c.name, result, ms: Date.now() - started });
  if (stopped) break;
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
console.log(
  `\n${ok}/${cases.length} ok · ${settings.provider} ${model.modelId} · ideas prompt v${MEAL_IDEAS_PROMPT_VERSION}`,
);
if (stopped) {
  const at = `stopped at ${rows.at(-1)!.case} (${stopped}), ${cases.length - rows.length} case(s) not run`;
  if (stopped !== 'quota_exceeded')
    fail('check-ideas', `${at}; check the model name, key and base URL.`);
  // Not fail(): its hint about the AI_* variables is wrong here.
  console.error(
    `check-ideas: ${at}; the provider's limit is used up, try again later.`,
  );
  process.exit(1);
}
if (errors === rows.length)
  fail(
    'check-ideas',
    'every case failed; check the model name, key and base URL.',
  );
