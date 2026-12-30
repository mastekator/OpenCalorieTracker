// Runs the report diaries through periodReview and the check-in weeks through checkinExplain with the provider from env (ADR-0059 §4, ADR-0058 §6). Manual; CI runs the cases on a mock model. `--activity`: only the six activity cases (ADR-0079 §6). `--cases=a,checkin:b`: only these reports and check-in weeks. `--text`: print the answers.
import { readActivityCases } from '../src/ai/model-test/activity-cases.js';
import {
  CHECKIN_ROW,
  readCheckinCases,
  testCheckinCase,
  type CheckinCase,
} from '../src/ai/model-test/checkin-cases.js';
import { modelsMdRow } from '../src/ai/model-test/format.js';
import {
  readReportCases,
  REPORT_CASES_SET,
  testReportCase,
  type ReportCase,
} from '../src/ai/model-test/report-cases.js';
import { fatalReason } from '../src/ai/model-test/runner.js';
import { CHECKIN_PROMPT_VERSION } from '../src/ai/checkin.js';
import { REPORT_PROMPT_VERSION } from '../src/ai/report.js';
import { appVersion } from '../src/version.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-report');
const verbose = process.argv.includes('--text');

const activityOnly = process.argv.includes('--activity');
const names = process.argv
  .find((a) => a.startsWith('--cases='))
  ?.slice('--cases='.length)
  .split(',');
const opts = { apiKey: settings.apiKey };

const report = (c: ReportCase) => ({
  name: c.name,
  run: () => testReportCase(model, c, opts),
});
const checkin = (c: CheckinCase) => ({
  name: CHECKIN_ROW + c.name,
  run: () => testCheckinCase(model, c, opts),
});
const all = [
  ...(await readReportCases()).map(report),
  ...(await readCheckinCases()).map(checkin),
];
const unknown = names?.filter((n) => !all.some((c) => c.name === n));
if (unknown?.length)
  fail('check-report', `no case named "${unknown.join('", "')}".`);
const runs = names
  ? all.filter((c) => names.includes(c.name))
  : activityOnly
    ? (await readActivityCases()).map((a) =>
        a.kind === 'report' ? report(a.case) : checkin(a.case),
      )
    : all;
const startedAt = Date.now();
const rows = [];
let errors = 0;
let stopped: ReturnType<typeof fatalReason>;
for (const c of runs) {
  const started = Date.now();
  let result;
  try {
    const { answer, problems } = await c.run();
    result = problems.join('; ') || 'ok';
    if (verbose) console.log(`\n${c.name}: ${result}\n${answer}`);
  } catch (err) {
    errors++;
    stopped = fatalReason(err);
    result = `error ${stopped ?? (err as { code?: string }).code ?? err}`;
  }
  rows.push({ case: c.name, result, ms: Date.now() - started });
  if (stopped) break;
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
const promptVersion = `${REPORT_PROMPT_VERSION}, check-in ${CHECKIN_PROMPT_VERSION}`;
console.log(
  `\n${ok}/${runs.length} ok · ${settings.provider} ${model.modelId} · report prompt ${promptVersion}`,
);
if (stopped) {
  const at = `stopped at ${rows.at(-1)!.case} (${stopped}), ${runs.length - rows.length} case(s) not run`;
  if (stopped !== 'quota_exceeded')
    fail('check-report', `${at}; check the model name, key and base URL.`);
  // Not fail(): its hint about the AI_* variables is wrong here.
  console.error(
    `check-report: ${at}; the provider's limit is used up, try again later.`,
  );
  process.exit(1);
}
// A row of docs/MODELS.md is about the whole set.
if (!activityOnly && !names)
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
