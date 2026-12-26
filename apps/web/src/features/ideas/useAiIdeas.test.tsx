import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { addDays, type IdeaRemaining, type MealIdea } from '@oct/shared';
import { ApiError } from '../../api/client';
import { DataContext, type FrequentDish } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { clearLocal } from '../../data/user';
import { localToday } from '../diary/useToday';
import { FORM, IDEAS, LEFT, manyIdeas, NAMED_IDEA } from './fixtures';
import type { IdeasForm } from './IdeasSheet';
import type { RecentIdea } from './recentIdeas';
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

// The last five are breakfast dishes, the rest are eaten at lunch.
const DISHES = Array.from({ length: 25 }, (_, i): FrequentDish => ({
  name: `Dish ${i}`,
  grams: 100,
  kcal: 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  eatenAt: '2026-11-01T12:00:00.000Z',
  times: 1,
  byMeal: i < 20 ? { lunch: 1 } : { breakfast: 1 },
}));
type P = {
  open: boolean;
  form: IdeasForm;
  remaining?: IdeaRemaining | undefined;
};
let db: Db;
const hook = (p: Partial<P> = {}) =>
  renderHook((q: P) => useAiIdeas(q.open, q.form, q.remaining, DISHES), {
    initialProps: { open: true, form: FORM, remaining: LEFT, ...p } as P,
    wrapper: ({ children }) => <DataContext value={db}>{children}</DataContext>,
  });

beforeEach(async () => {
  db = await openUserDb(1);
});
afterEach(async () => {
  cleanup();
  await clearLocal(1);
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

  it('history: this meal’s dishes first; a switched meal asks nothing, «More ideas» keeps the asked one (ADR-0080 §5)', async () => {
    const fetch = serve(
      () => json(200, { ideas: IDEAS.slice(0, 1) }),
      () => json(200, { ideas: IDEAS.slice(1) }),
    );
    const { result, rerender } = hook({
      form: { ...FORM, mealType: 'breakfast' },
    });
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    const history = [...DISHES.slice(20), ...DISHES.slice(0, 15)].map(
      (d) => d.name,
    );
    expect(bodyOf(fetch).history).toEqual(history);

    rerender({
      open: true,
      form: { ...FORM, mealType: 'lunch' },
      remaining: LEFT,
    });
    expect(result.current.stale).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    act(() => result.current.more());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(bodyOf(fetch, 1)).toMatchObject({ mealType: 'breakfast', history });
  });

  it('«More ideas» excludes every name shown; a changed form is stale and «Update» starts over', async () => {
    const fetch = serve(
      () => json(200, { ideas: IDEAS.slice(0, 2) }),
      () => json(200, { ideas: IDEAS.slice(2) }),
      () => json(200, { ideas: manyIdeas(4).slice(3) }),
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
    expect(result.current.ideas.slice(0, 3)).toEqual(IDEAS);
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
    expect(back.result.current.ai).toEqual({ state: 'ok' });
    expect(back.result.current.ideas).toEqual(IDEAS.slice(0, 1));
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

describe('«More ideas» adds to the list (OCT-1345)', () => {
  const ok = (ideas: MealIdea[]) => () => json(200, { ideas });
  const [A, B, C] = IDEAS as [MealIdea, MealIdea, MealIdea];
  const settled = (r: { current: ReturnType<typeof useAiIdeas> }) =>
    waitFor(() => expect(r.current.ai.state).not.toBe('busy'));

  it('under the shown ones, one «Most protein» in the list; the shown ideas stay while it loads', async () => {
    serve(ok([{ ...B, topProtein: true }]), ok([{ ...A, topProtein: true }]));
    const { result } = hook();
    await settled(result);
    act(() => result.current.more());
    expect(result.current.ai.state).toBe('busy');
    expect(result.current.ideas.map((i) => i.name)).toEqual([B.name]);
    await settled(result);
    expect(result.current.ai).toEqual({ state: 'ok', added: 1 });
    expect(result.current.ideas.map((i) => [i.name, i.topProtein])).toEqual([
      [B.name, false],
      [A.name, true],
    ]);
  });

  it('skips a shown name in another case, a repeat inside the answer and a second dish of the wish', async () => {
    serve(
      ok([NAMED_IDEA, A]),
      ok([
        { ...NAMED_IDEA, name: 'Noodle soup' },
        { ...A, name: ` ${A.name.toUpperCase()} ` },
        B,
        B,
      ]),
      ok([A, B]),
    );
    const { result } = hook();
    await settled(result);
    act(() => result.current.more());
    await settled(result);
    const names = [NAMED_IDEA.name, A.name, B.name];
    expect(result.current.ideas.map((i) => i.name)).toEqual(names);
    act(() => result.current.more());
    await settled(result);
    expect(result.current.ai).toEqual({ state: 'error', code: 'empty' });
    expect(result.current.ideas.map((i) => i.name)).toEqual(names);
  });

  it('error, «Not now», offline: the ideas stay, «Try again» adds', async () => {
    const fetch = serve(
      ok([A]),
      () => error(503, 'ai_unavailable'),
      ok([B]),
      ok([C]),
    );
    const { result, rerender } = hook();
    await settled(result);
    act(() => result.current.more());
    await settled(result);
    expect(result.current.ai).toEqual({
      state: 'error',
      code: 'ai_unavailable',
    });
    expect(result.current.ideas).toHaveLength(1);

    withConsent.mockImplementationOnce(async () => {
      throw new ApiError(403, 'ai_consent_required');
    });
    act(() => result.current.retry());
    await settled(result);
    expect(result.current.ai.state).toBe('declined');
    act(() => result.current.retry());
    await settled(result);
    expect(result.current.ideas).toEqual([A, B]);
    expect(bodyOf(fetch, 2).exclude).toEqual([A.name]);

    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    rerender({ open: true, form: FORM, remaining: LEFT });
    act(() => result.current.more());
    expect(result.current.ai.state).toBe('offline');
    expect(result.current.ideas).toEqual([A, B]);
    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    act(() => result.current.retry());
    await settled(result);
    expect(result.current.ideas).toEqual([A, B, C]);
  });

  it('at most 15 ideas', async () => {
    const all = manyIdeas(20);
    const fetch = serve(ok(all.slice(0, 12)), ok(all.slice(12)));
    const { result } = hook();
    await settled(result);
    act(() => result.current.more());
    await settled(result);
    expect(bodyOf(fetch, 1).exclude).toHaveLength(12);
    expect(result.current.ai).toEqual({ state: 'ok', added: 3 });
    expect(result.current.ideas).toHaveLength(15);
  });

  it('what is left changed: stale in whole numbers, not while it loads; «Update» starts over with it', async () => {
    const fetch = serve(ok([A]), ok([B]));
    const { result, rerender } = hook();
    await settled(result);
    const props = { open: true, form: FORM };
    rerender({ ...props, remaining: { ...LEFT, kcal: LEFT.kcal + 0.2 } });
    expect(result.current.stale).toBe(false);
    rerender({ ...props, remaining: undefined });
    expect(result.current.stale).toBe(false);
    const less = { ...LEFT, proteinG: 20 };
    rerender({ ...props, remaining: less });
    expect(result.current.stale).toBe(true);
    act(() => result.current.update());
    expect(result.current.ideas).toEqual([]);
    await settled(result);
    expect(bodyOf(fetch, 1)).toMatchObject({ remaining: less, exclude: [] });
    expect(result.current.stale).toBe(false);
  });

  it('from the fridge without «Fit today’s budget»: what is left does not matter', async () => {
    serve(ok([A]));
    const form = { ...FORM, fridge: true, rest: false };
    const { result, rerender } = hook({ form });
    await settled(result);
    rerender({ open: true, form, remaining: { kcal: 200 } });
    expect(result.current.stale).toBe(false);
  });

  it('left for a draft while loading: back with the ideas and no loader; with none yet, asks again', async () => {
    const answers = [ok([A])];
    const fetch = vi.fn(() =>
      answers.length
        ? Promise.resolve(answers.shift()!())
        : new Promise<Response>(() => {}),
    );
    vi.stubGlobal('fetch', fetch);
    const first = hook();
    await settled(first.result);
    act(() => first.result.current.more());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    act(() => first.result.current.keep());
    first.unmount();
    const back = hook();
    expect(back.result.current.ai).toEqual({ state: 'ok' });
    expect(back.result.current.ideas).toEqual([A]);
    expect(fetch).toHaveBeenCalledTimes(2);
    back.unmount();

    const empty = hook();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    act(() => empty.result.current.keep());
    empty.unmount();
    answers.push(ok([B]));
    const again = hook();
    await waitFor(() =>
      expect(again.result.current.ideas).toEqual([{ ...B, topProtein: true }]),
    );
  });
});

describe('no ideas yet, the form changed (OCT-1346)', () => {
  const fish = { ...FORM, wish: 'fish' };
  const props = { open: true, form: FORM, remaining: LEFT };
  const goOffline = () =>
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const decline = () =>
    withConsent.mockImplementationOnce(async () => {
      throw new ApiError(403, 'ai_consent_required');
    });

  it.each([
    ['empty', () => serve(() => json(200, { ideas: [] }))],
    ['failed', () => serve(() => error(503, 'ai_unavailable'))],
    ['declined', decline],
    ['offline', goOffline],
  ])('%s: stale until the old wish is back', async (_name, given) => {
    given();
    const { result, rerender } = hook();
    await waitFor(() =>
      expect(result.current.ai.state).toMatch(/^(error|declined|offline)$/),
    );
    expect(result.current.stale).toBe(false);
    rerender({ ...props, form: fish });
    expect(result.current.stale).toBe(true);
    rerender(props);
    expect(result.current.stale).toBe(false);
  });

  it('not while the first request runs; «Update» sends the new wish', async () => {
    const fetch = serve(
      () => json(200, { ideas: [] }),
      () => json(200, { ideas: IDEAS }),
    );
    const { result, rerender } = hook();
    rerender({ ...props, form: fish });
    expect(result.current.ai.state).toBe('busy');
    expect(result.current.stale).toBe(false);
    await waitFor(() => expect(result.current.stale).toBe(true));
    act(() => result.current.update());
    expect(result.current.stale).toBe(false);
    await waitFor(() => expect(result.current.ideas).toHaveLength(3));
    expect(bodyOf(fetch, 1)).toMatchObject({ wish: 'fish', exclude: [] });
  });

  it('still offline after «Update»: the message stays, not stale', () => {
    goOffline();
    const { result, rerender } = hook();
    rerender({ ...props, form: fish });
    act(() => result.current.update());
    expect(result.current.ai.state).toBe('offline');
    expect(result.current.stale).toBe(false);
  });

  it('under 100 kcal: not stale, until more is left; the fridge alone does not need it', async () => {
    serve(() => json(200, { ideas: [] }));
    const low = { kcal: 70 };
    const { result, rerender } = hook({ remaining: low });
    rerender({ ...props, form: fish, remaining: low });
    expect(result.current.stale).toBe(false);
    rerender({ ...props, remaining: LEFT });
    expect(result.current.stale).toBe(true);
    cleanup();

    const form = { ...FORM, fridge: true, rest: false };
    const fridge = hook({ form, remaining: low });
    await waitFor(() => expect(fridge.result.current.ai.state).toBe('error'));
    fridge.rerender({
      open: true,
      form: { ...form, wish: 'fish' },
      remaining: low,
    });
    expect(fridge.result.current.stale).toBe(true);
  });

  it('with ideas shown: stale even when less than 100 kcal is left', async () => {
    serve(() => json(200, { ideas: IDEAS }));
    const { result, rerender } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    rerender({ ...props, remaining: { kcal: 70 } });
    expect(result.current.stale).toBe(true);
  });
});

describe('recent ideas (ADR-0080)', () => {
  const [A, B, C] = IDEAS as [MealIdea, MealIdea, MealIdea];
  const ok = (ideas: MealIdea[]) => () => json(200, { ideas });
  const stored = async () =>
    ((await db.get('kv', 'recentIdeas')) as RecentIdea[] | undefined) ?? [];
  const row = (name: string, days = 1): RecentIdea => ({
    name,
    mealType: 'dinner',
    date: addDays(localToday(), -days),
  });

  it('sends the names only; remembers what the answer added, with the meal and the day', async () => {
    await db.put('kv', [row('Old soup'), row('Expired', 15)], 'recentIdeas');
    const fetch = serve(ok([A]), ok([A, B]));
    const { result } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(bodyOf(fetch).recent).toEqual(['Old soup']);
    await waitFor(async () =>
      expect(await stored()).toEqual([row('Old soup'), row(A.name, 0)]),
    );
    act(() => result.current.more());
    await waitFor(() => expect(result.current.ideas).toHaveLength(2));
    // Shown today for the same meal: in `exclude`, not in `recent`.
    expect(bodyOf(fetch, 1).recent).toEqual(['Old soup']);
    await waitFor(async () =>
      expect((await stored()).map((r) => r.name)).toEqual([
        'Old soup',
        A.name,
        B.name,
      ]),
    );
  });

  it('nothing to send: no `recent` in the body', async () => {
    const fetch = serve(ok([A]));
    hook();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(bodyOf(fetch)).not.toHaveProperty('recent');
  });

  it('is read only once the consent lets the call through; «Not now» and an error remember nothing', async () => {
    const read = vi.spyOn(db, 'transaction');
    withConsent.mockImplementationOnce(async () => {
      throw new ApiError(403, 'ai_consent_required');
    });
    serve(() => error(503, 'ai_unavailable'));
    const { result } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('declined'));
    expect(read).not.toHaveBeenCalled();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.ai.state).toBe('error'));
    expect(await stored()).toEqual([]);
  });

  it('closed before the answer: remembers nothing', async () => {
    let answer!: (r: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((r) => (answer = r)));
    vi.stubGlobal('fetch', fetch);
    const { result, rerender } = hook();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    rerender({ open: false, form: FORM, remaining: LEFT });
    await act(async () => {
      answer(ok([C])());
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.ideas).toEqual([]);
    expect(await stored()).toEqual([]);
  });

  it('closed while the memory is read: no request', async () => {
    const fetch = serve();
    const { unmount } = hook();
    unmount();
    await new Promise((r) => setTimeout(r, 20));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a closed database: the ideas come as before', async () => {
    db.close();
    const fetch = serve(ok([A]));
    const { result } = hook();
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(bodyOf(fetch)).not.toHaveProperty('recent');
  });
});

describe('another person’s fridge (OCT-1373)', () => {
  const FROM_ANNA: IdeasForm = { ...FORM, fridge: true, whose: 1 };
  const linked = (fridge: boolean) =>
    db.put('kv', [{ id: 1, sharesWithMe: { fridge } }] as never, 'people');

  it('its person goes into the request; for the own one the request is as before', async () => {
    await linked(true);
    const fetch = serve(
      () => json(200, { ideas: IDEAS }),
      () => json(200, { ideas: IDEAS }),
    );
    const { result, rerender } = hook({ form: FROM_ANNA });
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(bodyOf(fetch).fromFridge).toEqual({ person: 1 });

    const mine: IdeasForm = { ...FROM_ANNA, whose: 'mine' };
    rerender({ open: true, form: mine, remaining: LEFT });
    expect(result.current.stale).toBe(true);
    expect(result.current.asked).toEqual(FROM_ANNA);
    expect(fetch).toHaveBeenCalledTimes(1);
    act(() => result.current.update());
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(bodyOf(fetch, 1).fromFridge).toBe(true);
    expect(result.current.stale).toBe(false);
  });

  it('without «From fridge» another choice changes nothing', async () => {
    const fetch = serve(() => json(200, { ideas: IDEAS }));
    const { result, rerender } = hook({ form: { ...FORM, whose: 1 } });
    await waitFor(() => expect(result.current.ai.state).toBe('ok'));
    expect(bodyOf(fetch)).not.toHaveProperty('fromFridge');
    rerender({
      open: true,
      form: { ...FORM, whose: 'mine' },
      remaining: LEFT,
    });
    expect(result.current.stale).toBe(false);
  });

  it('closed before the request: says so, and the people are read anew', async () => {
    const fetch = vi.fn(async (url: string) =>
      url === '/api/ai/meal-ideas'
        ? error(404, 'not_found')
        : error(500, 'internal'),
    );
    vi.stubGlobal('fetch', fetch);
    const { result } = hook({ form: FROM_ANNA });
    await waitFor(() =>
      expect(result.current.ai).toEqual({
        state: 'error',
        code: 'fridge_closed',
      }),
    );
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(([url]) => url.startsWith('/api/sync')),
      ).toBe(true),
    );
  });

  it('closed while the AI was thinking: its ideas are not shown', async () => {
    await linked(true);
    let answer!: (r: Response) => void;
    const fetch = vi.fn((url: string) =>
      url === '/api/ai/meal-ideas'
        ? new Promise<Response>((r) => (answer = r))
        : Promise.resolve(error(500, 'internal')),
    );
    vi.stubGlobal('fetch', fetch);
    const { result } = hook({ form: FROM_ANNA });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await linked(false);
    answer(json(200, { ideas: IDEAS }));
    await waitFor(() =>
      expect(result.current.ai).toEqual({
        state: 'error',
        code: 'fridge_closed',
      }),
    );
    expect(result.current.ideas).toEqual([]);
  });
});
