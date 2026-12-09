// Runs the test photos through recognizeMeal with the provider from env (ADR-0007, ADR-0019). Manual, not in CI.
import {
  reportMarkdown,
  type ModelTestRun,
} from '../src/ai/model-test/format.js';
import { baseSummary, readExpected } from '../src/ai/model-test/compare.js';
import { pendingPhotos, testPhotos } from '../src/ai/model-test/runner.js';
import { RECOGNIZE_PROMPT_VERSION } from '../src/ai/recognize.js';
import { appVersion } from '../src/version.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-model');

const { set, photos } = await pendingPhotos();
const run: ModelTestRun = {
  // The settings id, never the base URL.
  provider: settings.provider,
  model: model.modelId,
  appVersion,
  promptVersion: RECOGNIZE_PROMPT_VERSION,
  testSet: set,
  startedAt: Date.now(),
  photos,
};
const tokens = { inputTokens: 0, outputTokens: 0 };
const stopped = await testPhotos(model, run.photos, {
  apiKey: settings.apiKey,
  onUsage: (u) => {
    tokens.inputTokens += u.inputTokens;
    tokens.outputTokens += u.outputTokens;
  },
});
for (const p of run.photos) if (p.result === 'pending') p.result = 'not_run';

// The same reasons as `result` on the admin screen; `misses` are its codes.
console.table(run.photos, [
  'file',
  'expected',
  'got',
  'kcal',
  'levels',
  'ms',
  'result',
  'devPct',
  'devBasePct',
  'baseResult',
]);
console.log(`\n${reportMarkdown({ ...run, ...tokens })}`);
// Not in the report or MODELS.md: those stay on the model's own numbers (ADR-0056 §4).
const b = baseSummary(run.photos, (await readExpected()).photos);
console.log(
  `\nBase (AC-9.3): ${b.simple} simple photos; median |kcal off ref| ${b.medianDevPct ?? '—'}% without base, ${b.medianDevBasePct ?? '—'}% with; ${b.wrongBase} wrong auto hints; ${b.brokenByBase} photos failed by the base`,
);
if (stopped || run.photos.every((p) => p.result.startsWith('error')))
  fail(
    'check-model',
    `${stopped ? `stopped early (${stopped})` : 'every photo failed'}; check the model name, key and base URL.`,
  );
