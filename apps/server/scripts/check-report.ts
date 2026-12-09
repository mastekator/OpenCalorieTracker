// Runs the report diaries through periodReview with the provider from env (ADR-0059 §4). Manual; CI runs the cases on a mock model in report.test.ts.
import {
  readReportCases,
  testReportCase,
} from '../src/ai/model-test/report-cases.js';
import { REPORT_PROMPT_VERSION } from '../src/ai/report.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-report');
const verbose = process.argv.includes('--text');

const rows = [];
let errors = 0;
for (const c of await readReportCases()) {
  const started = Date.now();
  let result;
  try {
    const { text, problems } = await testReportCase(model, c);
    if (verbose) console.log(`\n${c.name}\n${JSON.stringify(text, null, 2)}`);
    result = problems.join('; ') || 'ok';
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
