import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { generateText, Output, type FinishReason } from 'ai';
import { apiError, mockModel, reply } from '../../test/ai.js';
import { callModel } from '../common.js';
import { CHECKIN_ROW, readCheckinCases } from './checkin-cases.js';
import { reportCasesMarkdown } from './format.js';
import { readReportCases } from './report-cases.js';
import { testReports } from './runner.js';

const KEY = 'my-own-key-123456';
const report = (await readReportCases())[0]!.name;
const week = CHECKIN_ROW + (await readCheckinCases())[0]!.name;

const raw = (
  text: string,
  unified: Exclude<FinishReason, undefined>,
  reason?: string,
) =>
  new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'text-1',
    doGenerate: vi.fn(async () => ({
      ...reply(null),
      content: text ? [{ type: 'text' as const, text }] : [],
      finishReason: { unified, raw: reason },
    })),
  });

/** One case through the admin test. */
async function run(model: MockLanguageModelV4, file: string) {
  const rows = [{ file, expected: '', result: 'pending' }];
  const onUsage = vi.fn();
  const stop = await testReports(model, rows, { apiKey: KEY, onUsage });
  return { row: rows[0]!, onUsage, stop };
}

const review = {
  v: 2,
  takeaway: 'The takeaway.',
  weight: {
    items: [
      { ref: { finding: 'w' }, text: 'Slow.', step: null, likelihood: 'high' },
    ],
    step: 'Weigh daily.',
  },
  good: [{ ref: { finding: 'x' }, text: 'Good one.', step: null }],
  improve: [{ ref: { finding: 'y' }, text: 'Bad one.', step: 'Do this.' }],
  gaps: [],
};

afterEach(() => vi.restoreAllMocks());

it('keeps a report as readable text', async () => {
  const { row } = await run(mockModel(review), report);
  expect(row.result).not.toBe('ok');
  expect(row).toHaveProperty(
    'answer',
    [
      'The takeaway.',
      'Weight\n- Slow. (high)\n  Step: Weigh daily.',
      'Good\n- Good one.',
      'To improve\n- Bad one.\n  Step: Do this.',
    ].join('\n\n'),
  );
});

it('keeps the text of a check-in week that passed', async () => {
  const { row } = await run(
    mockModel({ happened: 'Fine week.', toTry: 'Keep going.' }),
    week,
  );
  expect(row).toMatchObject({
    result: 'ok',
    answer: 'What happened\nFine week.\n\nTo try\nKeep going.',
  });
});

const cut = '{"v":2,"takeaway":"Fi';
it.each([
  ['', 'stop', 'empty, finish reason stop, 0 characters'],
  // The SDK throws another error here, without the reason.
  ['', 'content-filter', 'empty, finish reason content-filter, 0 characters'],
  ['', 'length', 'empty, finish reason length, 0 characters'],
  [cut, 'length', 'not valid JSON, finish reason length, 21 characters'],
  ['Sorry, no.', 'stop', 'not valid JSON, finish reason stop, 10 characters'],
] as const)('names why %j (%s) did not parse', async (text, finish, why) => {
  for (const file of [report, week]) {
    const model = raw(text, finish);
    const { row, onUsage, stop } = await run(model, file);
    expect(row).toMatchObject({
      result: `answer not parsed: ${why}`,
      problems: [`answer not parsed: ${why}`],
    });
    expect((row as { answer?: string }).answer).toBe(text || undefined);
    expect(stop).toBeUndefined();
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(onUsage.mock.calls).toEqual([[{ inputTokens: 1, outputTokens: 1 }]]);
  }
});

it.each([
  [cut, 'not valid JSON', 21],
  ['', 'empty', 0],
])(
  "shows the provider's own reason next to `other` (%j)",
  async (text, why, chars) => {
    const reason = 'schema_enforcement_failed';
    for (const file of [report, week]) {
      const { row } = await run(raw(text, 'other', reason), file);
      expect(row.result).toBe(
        `answer not parsed: ${why}, finish reason other(${reason}), ${chars} characters`,
      );
      const plain = await run(raw(text, 'other'), file);
      expect(plain.row.result).toContain('finish reason other, ');
      const known = await run(raw(text, 'length', 'max_tokens'), file);
      expect(known.row.result).toContain('finish reason length, ');
      const leak = await run(raw(text, 'other', `bad ${KEY}`), file);
      expect(leak.row.result).toContain('other(bad [redacted])');
    }
  },
);

it('names the wrong fields', async () => {
  const bad = { ...review, takeaway: 'x'.repeat(201), good: [] };
  expect((await run(mockModel(bad), report)).row.result).toMatch(
    /^answer not parsed: wrong fields \(takeaway, good\), finish reason stop, /,
  );
  const long = { happened: 'x'.repeat(290), toTry: 'x'.repeat(240) };
  expect((await run(mockModel(long), week)).row.result).toContain(
    'wrong fields (too_long)',
  );
});

it('cuts the key out before the limit', async () => {
  const text = `${'a'.repeat(19_990)}${KEY}${'b'.repeat(100)}`;
  const { row } = await run(raw(text, 'stop'), report);
  const { answer } = row as { answer?: string };
  expect(answer).toHaveLength(20_000);
  expect(answer!.slice(19_990)).toBe('[redacted]');
});

it('copies an answer that did not parse as such, a provider failure as a failure', async () => {
  const text = 'a | b\n```\n````json';
  const { row } = await run(raw(text, 'stop'), report);
  const down = await run(mockModel(apiError(500, 'at 192.168.1.20')), week);
  expect(down.row).not.toHaveProperty('answer');
  const md = reportCasesMarkdown({
    provider: 'openai-compatible',
    model: 'm',
    appVersion: '1',
    promptVersion: 1,
    testSet: 1,
    startedAt: 0,
    photos: [row, down.row],
  });
  expect(md).toMatch(
    /\| answer not parsed: not valid JSON, finish reason stop/,
  );
  expect(md).toContain('| error provider_error |');
  expect(md).not.toContain('192.168');
  expect(
    md.endsWith(`\n\n### ${report}\n\n\`\`\`\`\`text\n${text}\n\`\`\`\`\``),
  ).toBe(true);
});

it.each([
  ['{"secret dinner', 'length', 'max_tokens', 'NoObject', 'length chars=15'],
  [
    '{"secret dinner',
    'other',
    'schema_enforcement_failed',
    'NoObject',
    'other(schema_enforcement_failed) chars=15',
  ],
  [
    '',
    'other',
    'schema_enforcement_failed',
    'NoOutput',
    'other(schema_enforcement_failed) chars=0',
  ],
] as const)(
  'logs the reason, length and tokens of a real call, never its text: %j %s',
  async (text, unified, reason, error, finish) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const model = raw(text, unified, reason);
    await expect(
      callModel(
        { model },
        { op: 'x', promptVersion: 1, timeoutMs: 1000, logExtra: () => 'n=0' },
        async (abortSignal, m) =>
          (
            await generateText({
              model: m,
              prompt: 'x',
              output: Output.object({ schema: z.object({ a: z.string() }) }),
              maxRetries: 0,
              abortSignal,
            })
          ).output,
      ),
    ).rejects.toMatchObject({ code: 'ai_invalid_response' });
    const line = log.mock.calls.flat().join('\n');
    expect(line).toContain(
      `error=AI_${error}GeneratedError finish=${finish} in=1 out=1`,
    );
    expect(line).not.toContain('dinner');
  },
);
