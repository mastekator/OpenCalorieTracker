import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { IdeaRemaining } from '@oct/shared';
import { ApiError } from '../../api/client';
import { FORM, IDEAS, LEFT } from './fixtures';
import type { IdeasForm } from './IdeasSheet';
import { forgetIdeas, useAiIdeas } from './useAiIdeas';

const withConsent = vi.fn((_what: string, call: () => Promise<unknown>) =>
  call(),
);
vi.mock('../ai/AiConsent', () => ({ useAiConsent: () => withConsent }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });
const error = (status: number, code: string) =>
  json(status, { error: { code } });

/** Answers the AI calls in order. */
function serve(...answers: (() => Response)[]) {
  let calls = 0;
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => answers[calls++]!(),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const bodyOf = (fetch: ReturnType<typeof serve>, n = 0) =>
  JSON.parse(fetch.mock.calls[n]![1]!.body as string);

const DISHES = Array.from({ length: 25 }, (_, i) => ({ name: `Dish ${i}` }));
type P = {
  open: boolean;
  form: IdeasForm;
  remaining?: IdeaRemaining;
};
const hook = (p: Partial<P> = {}) =>
  renderHook((q: P) => useAiIdeas(q.open, q.form, q.remaining, DISHES), {
    initialProps: { open: true, form: FORM, remaining: LEFT, ...p },
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  withConsent.mockClear();
  forgetIdeas();
});

describe('useAiIdeas (ADR-0054 §3)', () => {
  it('asks once on opening: remaining, form, up to 20 history names, no exclude; with the ideas consent', async () => {
    const fetch = serve(() => json(200, { ideas: IDEAS }));
    const { result } = hook({
      form: {
        mealType: 'lunch',
        chips: ['quick'],
        wish: '  rice ',
        fridge: false,
        rest: true,
      },
    });
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(fetch.mock.calls[0]![0]).toBe('/api/ai/meal-ideas');
    expect(withConsent.mock.calls[0]![0]).toBe('ideas');
    expect(bodyOf(fetch)).toEqual({
      remaining: LEFT,
      mealType: 'lunch',
      chips: ['quick'],
      wish: 'rice',
      history: DISHES.slice(0, 20).map((d) => d.name),
      exclude: [],
    });
  });

  it('«More ideas» excludes every name shown; a changed form is stale and «Update» starts over', async () => {
    const fetch = serve(
      () => json(200, { ideas: IDEAS.slice(0, 2) }),
      () => json(200, { ideas: IDEAS.slice(2) }),
      () => json(200, { ideas: IDEAS }),
      () => json(200, { ideas: IDEAS }),
    );
    const { result, rerender } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    act(() => result.current.more());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(bodyOf(fetch, 1).exclude).toEqual(
      IDEAS.slice(0, 2).map((i) => i.name),
    );
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    act(() => result.current.more());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(bodyOf(fetch, 2).exclude).toEqual(IDEAS.map((i) => i.name));
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));

    expect(result.current.stale).toBe(false);
    const form = { ...FORM, wish: 'fish' };
    rerender({ open: true, form, remaining: LEFT });
    expect(result.current.stale).toBe(true);
    act(() => result.current.update());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
    expect(bodyOf(fetch, 3)).toMatchObject({ wish: 'fish', exclude: [] });
    await waitFor(() => expect(result.current.stale).toBe(false));
  });

  it('from the fridge: fromFridge, no remaining without «Fit today’s budget», the fridge consent; no «low» check', async () => {
    const fetch = serve(() => json(200, { ideas: IDEAS }));
    const { result } = hook({
      form: { ...FORM, fridge: true, rest: false },
      remaining: { kcal: 50 },
    });
    // With the budget on again, under 100 kcal is «low»: nothing sent.
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(withConsent.mock.calls[0]![0]).toBe('fridge');
    expect(bodyOf(fetch).fromFridge).toBe(true);
    expect(bodyOf(fetch)).not.toHaveProperty('remaining');
    act(() => result.current.update({ ...FORM, fridge: true, rest: true }));
    expect(result.current.ai.state).toBe('low');
    expect(fetch).toHaveBeenCalledTimes(1);
    // With the budget on again, under 100 kcal is «low»: nothing sent.
  });

  it('kcal-only remaining goes without macros', async () => {
    const fetch = serve(() => json(200, { ideas: IDEAS }));
    hook({ remaining: { kcal: 540 } });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(bodyOf(fetch).remaining).toEqual({ kcal: 540 });
  });

  it.each([
    ['ai_unavailable', () => error(503, 'ai_unavailable')],
    ['ai_invalid_response', () => error(502, 'ai_invalid_response')],
    ['empty', () => json(200, { ideas: [] })],
  ])(
    '%s: an error state; «Try again» repeats the request',
    async (code, answer) => {
      const fetch = serve(answer, () => json(200, { ideas: IDEAS }));
      const { result } = hook();
      await waitFor(() =>
        expect(result.current.ai).toEqual({ state: 'error', code }),
      );
      act(() => result.current.retry());
      await waitFor(() => expect(result.current.ai.state).toBe('ok'));
      expect(bodyOf(fetch, 1)).toEqual(bodyOf(fetch, 0));
    },
  );

  it('«Not now» in the consent sheet: declined, nothing sent', async () => {
    const fetch = serve();
    withConsent.mockImplementationOnce(async () => {
      throw new ApiError(403, 'ai_consent_required');
    });
    const { result } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('declined'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the demo: nothing shown', async () => {
    serve();
    withConsent.mockImplementationOnce(async () => {
      throw new ApiError(0, 'demo_unavailable');
    });
    const { result } = hook();
    await act(async () => {});
    expect(result.current.ai.state).toBe('idle');
  });

  it('under 100 kcal left or offline: not sent', async () => {
    const fetch = serve();
    const low = hook({ remaining: { kcal: 70 } });
    expect(low.result.current.ai.state).toBe('low');
    cleanup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const off = hook();
    expect(off.result.current.ai.state).toBe('offline');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('closing the sheet cancels the request and drops the ideas', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init!.signal!;
        return new Promise<Response>(() => {});
      }),
    );
    const { result, rerender } = hook();
    await waitFor(() => expect(signal).toBeDefined());
    expect(result.current.ai.state).toBe('busy');
    rerender({ open: false, form: FORM, remaining: LEFT });
    expect(signal!.aborted).toBe(true);
    expect(result.current.ai.state).toBe('idle');
  });

  it('«Back» from a draft shows the kept ideas without asking; a new sheet asks again', async () => {
    const fetch = serve(
      () => json(200, { ideas: IDEAS.slice(0, 1) }),
      () => json(200, { ideas: IDEAS.slice(1) }),
    );
    const first = hook();
    await waitFor(() => expect(first.result.current.ai.state).toBe('ok'));
    act(() => first.result.current.keep());
    first.unmount();

    const back = hook();
    expect(back.result.current.ai).toEqual({
      state: 'ok',
      ideas: IDEAS.slice(0, 1),
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    // «More ideas» still skips what was shown before the draft.
    act(() => back.result.current.more());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(bodyOf(fetch, 1).exclude).toEqual([IDEAS[0]!.name]);
    back.unmount();
  });

  it('closed and opened again after a draft: a new request', async () => {
    const fetch = serve(
      () => json(200, { ideas: IDEAS }),
      () => json(200, { ideas: IDEAS }),
    );
    const first = hook();
    await waitFor(() => expect(first.result.current.ai.state).toBe('ok'));
    act(() => first.result.current.keep());
    first.unmount();
    forgetIdeas();

    const again = hook();
    expect(again.result.current.ai.state).toBe('busy');
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});
