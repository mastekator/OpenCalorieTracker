// Runs the report diaries through periodReview with the provider from env (ADR-0059 §4). Manual; CI runs the cases on a mock model in report.test.ts.
import { generateText, Output } from 'ai';
import { reviewTextV2Schema } from '@oct/shared';
import {
  caseData,
  caseOptions,
  readReportCases,
  reviewProblems,
} from '../src/ai/model-test/report-cases.js';
import {
  REPORT_PROMPT_VERSION,
  reviewRequest,
  reviewInput,
} from '../src/ai/report.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-report');
const verbose = process.argv.includes('--text');

const rows = [];
let errors = 0;
for (const c of await readReportCases()) {
  const data = caseData(c);
  const input = reviewInput(data, caseOptions(c));
  const started = Date.now();
  let result;
  try {
    // The raw answer, before sanitizeReview: the check reports what the server would drop.
    const { system, messages } = reviewRequest(c.locale, input);
    const { output: text } = await generateText({
      model,
      system,
      messages,
      output: Output.object({ schema: reviewTextV2Schema }),
    });
    if (verbose) console.log(`\n${c.name}\n${JSON.stringify(text, null, 2)}`);
    result = reviewProblems(text, data, c).join('; ') || 'ok';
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
