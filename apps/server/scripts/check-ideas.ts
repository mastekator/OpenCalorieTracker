// Runs the meal-ideas cases through mealIdeas with the provider from env (ADR-0054 §5). Manual, not in CI.
import { IDEA_KCAL_CAP } from '@oct/shared';
import {
  caseFridge,
  ideasProblems,
  readIdeasCases,
} from '../src/ai/model-test/ideas-cases.js';
import { MEAL_IDEAS_PROMPT_VERSION, mealIdeas } from '../src/ai/ideas.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-ideas');
const verbose = process.argv.includes('--text');

const rows = [];
let errors = 0;
for (const c of await readIdeasCases()) {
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
    result = `error ${(err as { code?: string }).code ?? err}`;
  }
  rows.push({ case: c.name, result, ms: Date.now() - started });
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
console.log(
  `\n${ok}/${rows.length} ok · ${settings.provider} ${model.modelId} · ideas prompt v${MEAL_IDEAS_PROMPT_VERSION}`,
);
if (errors === rows.length)
  fail(
    'check-ideas',
    'every case failed; check the model name, key and base URL.',
  );
