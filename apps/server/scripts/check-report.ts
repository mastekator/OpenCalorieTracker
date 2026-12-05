// Runs the report diaries through periodReview with the provider from env (ADR-0030 §4). Manual, not in CI.
import {
  caseData,
  readReportCases,
  reviewProblems,
} from '../src/ai/model-test/report-cases.js';
import {
  periodReview,
  REPORT_PROMPT_VERSION,
  reviewInput,
} from '../src/ai/report.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-report');
const verbose = process.argv.includes('--text');

const rows = [];
let errors = 0;
for (const c of await readReportCases()) {
  const data = caseData(c);
  const input = reviewInput(
    data,
    c.profile.goal,
    c.useProfile ? c.profile : undefined,
  );
  const started = Date.now();
  let result;
  try {
    const text = await periodReview({ model }, data, c);
    if (verbose) console.log(`\n${c.name}\n${JSON.stringify(text, null, 2)}`);
    result = reviewProblems(text, input).join('; ') || 'ok';
  } catch (err) {
    errors++;
    result = `error ${(err as { code?: string }).code ?? err}`;
  }
  rows.push({ case: c.name, result, ms: Date.now() - started });
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
console.log(
  `\n${ok}/${rows.length} ok · ${settings.provider} ${model.modelId} · report prompt v${REPORT_PROMPT_VERSION}`,
);
if (errors === rows.length)
  fail(
    'check-report',
    'every case failed; check the model name, key and base URL.',
  );
