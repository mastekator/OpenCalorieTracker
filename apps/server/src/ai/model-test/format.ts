import type { AiTestPhoto } from '@oct/shared';

/** One photo of a model test run; the `photos` JSON of ai_test_runs (ADR-0019). */
export type ModelTestPhoto = AiTestPhoto;

/** A model test run, named after the ai_test_runs columns (ADR-0019). Holds no key or URL. */
export interface ModelTestRun {
  /** Provider id only: openai-compatible never carries its base URL. */
  provider: string;
  model: string;
  appVersion: string;
  /** A number; check-report gives both prompts, "5, check-in 1". */
  promptVersion: number | string;
  /** The `set` of expected.json the run used (ADR-0033 §4). */
  testSet: number;
  /** Epoch ms. */
  startedAt: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  costUsd?: number | null;
  photos: ModelTestPhoto[];
}

const passed = (run: ModelTestRun) =>
  run.photos.filter((p) => p.result === 'ok').length;

function secondsPer(run: ModelTestRun, unit: 'photo' | 'report') {
  const ms = run.photos.flatMap((p) => (p.ms === undefined ? [] : [p.ms]));
  if (!ms.length) return '—';
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  return `${(avg / 1000).toFixed(1)} s/${unit}`;
}

const date = (run: ModelTestRun) =>
  new Date(run.startedAt).toISOString().slice(0, 10);

const versions = (run: ModelTestRun) =>
  `OCT v${run.appVersion}, prompt ${run.promptVersion}, set ${run.testSet}`;

// A provider error text could hold a pipe or a newline; either would break the table.
const cell = (v: string | number | undefined) =>
  v === undefined ? '' : String(v).replaceAll('|', '\\|').replace(/\s+/g, ' ');

/** The docs/MODELS.md row, the same from check-model and the admin screen (AC-2.2). */
export function modelsMdRow(run: ModelTestRun) {
  return `| ${cell(run.provider)} | ${cell(run.model)} | ${passed(run)}/${run.photos.length} | ${date(run)} | ${secondsPer(run, 'photo')}; ${versions(run)} |`;
}

const seconds = (p: ModelTestPhoto) =>
  p.ms === undefined ? undefined : `${(p.ms / 1000).toFixed(1)} s`;

// An error without a code is the provider's raw text, which may name a home server's address (ADR-0089 §4).
const resultText = ({ result }: ModelTestPhoto) =>
  result.startsWith('error ') && !/^error [a-z_]+$/.test(result)
    ? 'error provider_error'
    : result;

const row = (cells: (string | number | undefined)[]) =>
  `| ${cells.map(cell).join(' | ')} |`;

function head(
  run: ModelTestRun,
  unit: 'photo' | 'report',
  questions?: { asked: number; of: number },
) {
  const tokens =
    run.inputTokens == null && run.outputTokens == null
      ? '—'
      : `${run.inputTokens ?? 0} in, ${run.outputTokens ?? 0} out`;
  return [
    `## Model test: ${cell(run.provider)} ${cell(run.model)}`,
    '',
    `- Passed: ${passed(run)}/${run.photos.length}`,
    ...(questions ? [`- Questions: ${questions.asked}/${questions.of}`] : []),
    `- Date: ${date(run)} (UTC)`,
    `- Speed: ${secondsPer(run, unit)}`,
    `- Tokens: ${tokens}`,
    ...(run.costUsd == null ? [] : [`- Cost: $${run.costUsd.toFixed(4)}`]),
    `- ${versions(run)}`,
    '',
  ];
}

/** Markdown report of a run for an issue or a PR: English, no key or address (AC-2.11). */
export function reportMarkdown(
  run: ModelTestRun,
  questions?: { asked: number; of: number },
) {
  return [
    ...head(run, 'photo', questions),
    '| Photo | Expected | Got | kcal | Confidence | Time | Result |',
    '| ----- | -------- | --- | ---- | ---------- | ---- | ------ |',
    ...run.photos.map((p) =>
      row([
        p.file,
        p.expected,
        p.got,
        p.kcal,
        p.levels,
        seconds(p),
        resultText(p),
      ]),
    ),
    '',
    'Row for docs/MODELS.md:',
    '',
    modelsMdRow(run),
  ].join('\n');
}

/** The text as is: the fence is longer than any run of backticks in it. */
function fenced(text: string) {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map(([run]) => run.length),
  );
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

/** The same for a run of the report cases: no docs/MODELS.md row (ADR-0089 §4), the answers under the table (ADR-0092 §1). */
export function reportCasesMarkdown(run: ModelTestRun) {
  return [
    ...head(run, 'report'),
    '| Case | Time | Result |',
    '| ---- | ---- | ------ |',
    ...run.photos.map((p) => row([p.file, seconds(p), resultText(p)])),
    ...run.photos.flatMap((p) =>
      p.answer ? ['', `### ${p.file}`, '', fenced(p.answer)] : [],
    ),
  ].join('\n');
}
