// Runs the supplement label cases through readSupplementLabel with the provider from env (ADR-0060 §6). Manual, not in CI.
import { readFile } from 'node:fs/promises';
import {
  checkedLabel,
  readLabelCases,
  TEST_LABELS_DIR,
} from '../src/ai/model-test/label-cases.js';
import {
  readSupplementLabel,
  SUPPLEMENT_LABEL_PROMPT_VERSION,
} from '../src/ai/supplementLabel.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('check-labels');

const rows = [];
let errors = 0;
for (const c of await readLabelCases()) {
  const jpeg = await readFile(new URL(c.photo, TEST_LABELS_DIR));
  const started = Date.now();
  let row;
  try {
    row = checkedLabel(c, await readSupplementLabel({ model }, jpeg));
  } catch (err) {
    errors++;
    row = { result: `error ${(err as { code?: string }).code ?? err}` };
  }
  rows.push({ case: c.name, ...row, ms: Date.now() - started });
}

console.table(rows);
const ok = rows.filter((r) => r.result === 'ok').length;
console.log(
  `\n${ok}/${rows.length} ok · ${settings.provider} ${model.modelId} · label prompt v${SUPPLEMENT_LABEL_PROMPT_VERSION}`,
);
if (errors === rows.length)
  fail(
    'check-labels',
    'every case failed; check the model name, key and base URL.',
  );
