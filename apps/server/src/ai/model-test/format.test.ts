import { describe, expect, it } from 'vitest';
import {
  modelsMdRow,
  reportCasesMarkdown,
  reportMarkdown,
  type ModelTestRun,
} from './format.js';

const run: ModelTestRun = {
  provider: 'google',
  model: 'gemini-3.5-flash-lite',
  appVersion: '0.2.0',
  promptVersion: 1,
  testSet: 2,
  startedAt: Date.UTC(2026, 10, 17, 23, 59),
  inputTokens: 12000,
  outputTokens: 900,
  photos: [
    ...Array.from({ length: 8 }, (_, i) => ({
      file: `p${i}.jpg`,
      expected: 'egg; 70-160 kcal; exact',
      got: 'Egg',
      kcal: 78,
      levels: 'exact',
      ms: 4000,
      result: 'ok',
    })),
    {
      file: 'chair.jpg',
      expected: '(none)',
      ms: 4900,
      got: 'Chair | x',
      result: 'error ai_invalid_response',
    },
  ],
};

describe('modelsMdRow', () => {
  it('formats the docs/MODELS.md row (AC-2.2)', () => {
    expect(modelsMdRow(run)).toBe(
      '| google | gemini-3.5-flash-lite | 8/9 | 2026-11-17 | 4.1 s/photo; OCT v0.2.0, prompt 1, set 2 |',
    );
  });

  it('has no address for openai-compatible', () => {
    const local = { ...run, provider: 'openai-compatible', model: 'llava' };
    expect(modelsMdRow(local)).toMatch(/^\| openai-compatible \| llava \|/);
    expect(reportMarkdown(local)).not.toMatch(
      /http|localhost|\d+\.\d+\.\d+\.\d+/,
    );
  });
});

describe('reportMarkdown', () => {
  it('lists tokens, every photo and the row, escaping pipes', () => {
    const md = reportMarkdown(run);
    expect(md).toContain('- Tokens: 12000 in, 900 out');
    expect(md).toContain(
      '| chair.jpg | (none) | Chair \\| x |  |  | 4.9 s | error ai_invalid_response |',
    );
    expect(md.endsWith(modelsMdRow(run))).toBe(true);
    expect(md).not.toContain('Cost');
  });

  it('adds the questions line only when given (ADR-0062 §5)', () => {
    expect(reportMarkdown(run)).not.toContain('Questions');
    expect(reportMarkdown(run, { asked: 1, of: 2 })).toContain(
      '- Passed: 8/9\n- Questions: 1/2\n',
    );
  });
});

describe('ADR-0089 §4', () => {
  const raw = {
    file: 'week',
    expected: '',
    ms: 2000,
    result: 'error connect ECONNREFUSED 192.168.1.20:11434',
  };

  it('writes the report cases without a MODELS.md row', () => {
    const md = reportCasesMarkdown({
      ...run,
      photos: [
        { file: 'month', expected: '', ms: 4000, result: 'ok' },
        { file: 'checkin:a', expected: '', result: 'weight text; a | b' },
        raw,
      ],
    });
    expect(md).toBe(
      [
        '## Model test: google gemini-3.5-flash-lite',
        '',
        '- Passed: 1/3',
        '- Date: 2026-11-17 (UTC)',
        '- Speed: 3.0 s/report',
        '- Tokens: 12000 in, 900 out',
        '- OCT v0.2.0, prompt 1, set 2',
        '',
        '| Case | Time | Result |',
        '| ---- | ---- | ------ |',
        '| month | 4.0 s | ok |',
        '| checkin:a |  | weight text; a \\| b |',
        '| week | 2.0 s | error provider_error |',
      ].join('\n'),
    );
  });

  it('never copies the raw text of a provider error, which may hold an address', () => {
    for (const md of [
      reportMarkdown({ ...run, photos: [raw] }),
      reportCasesMarkdown({ ...run, photos: [raw] }),
    ]) {
      expect(md).toContain('error provider_error');
      expect(md).not.toContain('192.168');
    }
  });
});
