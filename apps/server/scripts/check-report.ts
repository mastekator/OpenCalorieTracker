// Runs the report diaries through periodReview and the check-in weeks through checkinExplain with the provider from env (ADR-0059 §4, ADR-0058 §6). Manual; CI runs the cases on a mock model.
import {
  CHECKIN_ROW,
  readCheckinCases,
  testCheckinCase,
} from '../src/ai/model-test/checkin-cases.js';
import { modelsMdRow } from '../src/ai/model-test/format.js';
import {
  readReportCases,
  REPORT_CASES_SET,
  testReportCase,
} from '../src/ai/model-test/report-cases.js';
import { CHECKIN_PROMPT_VERSION } from '../src/ai/checkin.js';
import { REPORT_PROMPT_VERSION } from '../src/ai/report.js';
import { appVersion } from '../src/version.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-report');
const verbose = process.argv.includes('--text');

const runs = [
  ...(await readReportCases()).map((c) => ({
    name: c.name,
    run: () => testReportCase(model, c),
  })),
  ...(await readCheckinCases()).map((c) => ({
    name: CHECKIN_ROW + c.name,
    run: () => testCheckinCase(model, c),
  })),
];
const startedAt = Date.now();
const rows = [];
let errors = 0;
for (const c of runs) {
  const started = Date.now();
  let result;
  try {
    const { text, problems } = await c.run();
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
const promptVersion = `${REPORT_PROMPT_VERSION}, check-in ${CHECKIN_PROMPT_VERSION}`;
console.log(
  `\n${ok}/${rows.length} ok · ${settings.provider} ${model.modelId} · report prompt ${promptVersion}`,
);
console.log(
  modelsMdRow({
    provider: settings.provider,
    model: model.modelId,
    appVersion,
    promptVersion,
    testSet: REPORT_CASES_SET,
    startedAt,
    photos: rows.map((r) => ({
      file: r.case,
      expected: '',
      result: r.result,
      ms: r.ms,
    })),
  }),
);
if (errors === rows.length)
  fail(
    'check-report',
    'every case failed; check the model name, key and base URL.',
  );
