import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiError, emptyReply, reply } from '../test/ai.js';
import { runCheck } from './check.js';
import type { AiCall } from './common.js';
import { recognizeMeal } from './recognize.js';
import {
  fallbackStats,
  recognitionStatus,
  setActiveModel,
  setFallbackModel,
} from './status.js';

// OCT-1522: an empty answer that did not end by `stop` is an answer that did not parse.
const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
const noFood = reply({ dishes: [] });
/** The tokens differ per call, so a line with another call's numbers fails. */
const empty = (finish: 'length' | 'content-filter', input: number) => {
  const r = emptyReply(finish);
  return {
    ...r,
    usage: {
      inputTokens: { ...r.usage.inputTokens, total: input },
      outputTokens: { ...r.usage.outputTokens, total: 9 },
    },
  };
};
const modelOf = (...results: (Error | typeof noFood)[]) => {
  const model = new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'vision-1',
    doGenerate: async () => {
      const next = results.shift()!;
      if (next instanceof Error) throw next;
      return next;
    },
  });
  setActiveModel(model);
  return model;
};
let log: ReturnType<typeof vi.spyOn>;
const lines = () => log.mock.calls.map((c: unknown[]) => String(c[0]));

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setFallbackModel(null);
  vi.restoreAllMocks();
});

it.each(['length', 'content-filter'] as const)(
  '%s: one retry, then ai_invalid_response; the provider stays healthy, no fallback',
  async (finish) => {
    const model = modelOf(empty(finish, 11), empty(finish, 12));
    const spare = new MockLanguageModelV4();
    setFallbackModel(spare);
    const ai: AiCall = { model, fallback: spare };
    const before = recognitionStatus();
    const onUsage = vi.fn();
    await expect(
      recognizeMeal(ai, jpeg, 'en', undefined, onUsage),
    ).rejects.toMatchObject({ status: 502, code: 'ai_invalid_response' });
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(spare.doGenerateCalls).toHaveLength(0);
    expect(fallbackStats().primaryPausedUntil).toBeNull();
    expect(recognitionStatus()).toEqual(before);
    expect(onUsage).toHaveBeenCalledExactlyOnceWith({
      inputTokens: 23,
      outputTokens: 18,
    });
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatch(
      new RegExp(
        ` result=ai_invalid_response error=\\S+ finish=${finish} chars=0 in=12 out=9$`,
      ),
    );
  },
);

it('an empty answer, then a good one: the operation succeeds', async () => {
  const model = modelOf(empty('length', 11), noFood);
  await expect(recognizeMeal({ model }, jpeg, 'en')).resolves.toMatchObject({
    dishes: [],
  });
  expect(lines()[0]).toMatch(/ result=ok$/);
});

it('an empty answer, then a 503: a provider failure without the first answer in the log', async () => {
  const model = modelOf(empty('length', 11), apiError(503));
  await expect(recognizeMeal({ model }, jpeg, 'en')).rejects.toMatchObject({
    code: 'ai_unavailable',
  });
  expect(lines()[0]).toMatch(/ status=503$/);
  expect(lines()[0]).not.toContain('finish=');
});

it('a cut answer with text logs its length, never the text', async () => {
  const cut = {
    ...empty('length', 11),
    content: [{ type: 'text' as const, text: '{"dishes":[{"name":"Egg' }],
  };
  const model = modelOf(cut, cut);
  await expect(recognizeMeal({ model }, jpeg, 'en')).rejects.toMatchObject({
    code: 'ai_invalid_response',
  });
  expect(lines()[0]).toMatch(/ finish=length chars=23 in=11 out=9$/);
  expect(lines()[0]).not.toContain('Egg');
});

it('the connection check still passes on an empty answer cut by its token limit', async () => {
  const model = modelOf(empty('length', 11));
  await expect(runCheck(model, undefined)).resolves.toMatchObject({
    state: 'ok',
  });
  expect(model.doGenerateCalls).toHaveLength(1);
});
