import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Meal } from '@oct/shared';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { sweepPhotos } from '../photos/sweep.js';

const CLOUD = {
  AI_PROVIDER: 'openai-compatible',
  AI_MODEL: 'vision-1',
  AI_BASE_URL: 'https://llm.example.com/v1',
};
const egg = {
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  confidence: 0.96,
  unit: 'g',
};

let cleanup: (() => Promise<void>) | undefined;
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

/** The primary answers `primary` in turn; the server's fallback model `v2` answers `spare`. */
async function setup(primary: unknown[], spare: unknown[] = []) {
  const t = await aiSetup(mockModel(...primary), CLOUD);
  cleanup = t.cleanup;
  await t.ai.applyFallback(
    {
      provider: 'openai-compatible',
      model: 'v2',
      apiKey: 'k',
      baseUrl: 'https://llm.example.com/v1',
      source: 'admin',
    },
    mockModel(...spare),
  );
  const call = (method: string, path: string, body?: unknown) =>
    t.app.request(`/api${path}`, {
      method,
      headers: {
        cookie: t.cookie,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const save = async (photoId?: string) =>
    (await (
      await call('POST', '/meals', {
        clientId: randomUUID(),
        eatenAt: '2026-01-10T09:00:00.000Z',
        tzOffsetMin: 0,
        localDate: '2026-01-10',
        mealType: 'lunch',
        ...(photoId && { photoId }),
        items: [{ ...egg, source: 'ai' }],
      })
    ).json()) as Meal;
  const model = (mealId: number) =>
    t.db
      .prepare('SELECT ai_model FROM meal_items WHERE meal_id = ?')
      .pluck()
      .get(mealId);
  return { ...t, call, save, model };
}

describe('the model that recognized the photo (ADR-0052 §5)', () => {
  it('recognized by the fallback: the saved meal says so, in reads and in sync', async () => {
    const t = await setup([apiError(429)], [{ dishes: [egg] }]);
    const photoId = await t.upload();
    const res = await t.recognize(photoId);
    expect(await res.json()).toMatchObject({
      answeredBy: {
        provider: 'openai-compatible',
        model: 'v2',
        source: 'server_fallback',
      },
    });
    const meal = await t.save(photoId);
    expect(meal.aiSource).toBe('server_fallback');
    expect(t.model(meal.id)).toBe('v2');
    const sync = (await (await t.call('GET', '/sync?since=0')).json()) as {
      meals: Meal[];
    };
    expect(sync.meals[0]!.aiSource).toBe('server_fallback');
  });

  it('a model change between recognition and saving keeps the one that recognized', async () => {
    const t = await setup([{ dishes: [egg] }]);
    const photoId = await t.upload();
    expect(await (await t.recognize(photoId)).json()).toMatchObject({
      answeredBy: { model: 'vision-1', source: 'server' },
    });
    await t.ai.apply(
      {
        provider: 'openai-compatible',
        model: 'v3',
        baseUrl: 'https://llm.example.com/v1',
        source: 'admin',
      },
      mockModel(),
    );
    const meal = await t.save(photoId);
    expect(t.model(meal.id)).toBe('vision-1');
    expect(meal.aiSource).toBe('server');
  });

  it('refine with the photo rewrites it; a failed one leaves it', async () => {
    const t = await setup(
      [{ dishes: [egg] }, apiError(429), apiError(400)],
      [{ dishes: [egg] }],
    );
    const photoId = await t.upload();
    await t.recognize(photoId);
    const refine = () =>
      t.call('POST', '/ai/refine', {
        mode: 'again',
        requestId: randomUUID(),
        sessionId: randomUUID(),
        photoId,
        text: '',
        dishes: [],
      });
    const ok = await refine();
    expect(await ok.json()).toMatchObject({
      answeredBy: { model: 'v2', source: 'server_fallback' },
    });
    // The primary is paused now, so this goes to the spare, which has nothing left.
    expect((await refine()).ok).toBe(false);
    expect(t.db.prepare('SELECT model, source FROM photo_ai').all()).toEqual([
      { model: 'v2', source: 'server_fallback' },
    ]);
  });

  it('an edit after a refine by the fallback is the fallback; a recalculation is the current model', async () => {
    const t = await setup(
      [{ dishes: [egg] }, apiError(429)],
      [{ dishes: [egg] }],
    );
    const photoId = await t.upload();
    await t.recognize(photoId);
    const meal = await t.save(photoId);
    expect(t.model(meal.id)).toBe('vision-1');
    await t.call('POST', '/ai/refine', {
      mode: 'again',
      requestId: randomUUID(),
      sessionId: randomUUID(),
      photoId,
      text: '',
      dishes: [],
    });
    const edit = async (body: object) =>
      (await (
        await t.call('PATCH', `/meals/${meal.id}`, {
          items: [{ ...egg, source: 'ai' }],
          ...body,
        })
      ).json()) as Meal;
    const edited = await edit({});
    expect(edited.aiSource).toBe('server_fallback');
    expect(t.model(meal.id)).toBe('v2');

    // A new fallback lifts the primary's pause, so the primary is current again.
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'v2',
        apiKey: 'k',
        baseUrl: 'https://llm.example.com/v1',
        source: 'admin',
      },
      mockModel(),
    );
    const recalculated = await edit({ recalcOffer: false });
    expect(recalculated.aiSource).toBe('server');
    expect(t.model(meal.id)).toBe('vision-1');
  });

  it('a text refine answered by the fallback: the meal saved or recalculated after it says so', async () => {
    const t = await setup(
      [apiError(429)],
      [{ dishes: [egg] }, { dishes: [egg] }],
    );
    const sessionId = randomUUID();
    const refine = async () =>
      (
        await t.call('POST', '/ai/refine', {
          mode: 'refine',
          requestId: randomUUID(),
          sessionId,
          text: 'one egg',
          dishes: [],
        })
      ).json();
    expect(await refine()).toMatchObject({
      answeredBy: { model: 'v2', source: 'server_fallback' },
    });
    const res = await t.call('POST', '/meals', {
      clientId: randomUUID(),
      eatenAt: '2026-01-10T09:00:00.000Z',
      tzOffsetMin: 0,
      localDate: '2026-01-10',
      mealType: 'lunch',
      refineSessionId: sessionId,
      items: [{ ...egg, source: 'ai' }],
    });
    const meal = (await res.json()) as Meal;
    expect(meal.aiSource).toBe('server_fallback');
    expect(t.model(meal.id)).toBe('v2');

    // Another session's refine was never answered: a recalculation with it is the current model.
    const patch = async (refineSessionId: string) =>
      (await (
        await t.call('PATCH', `/meals/${meal.id}`, {
          items: [{ ...egg, source: 'ai' }],
          recalcOffer: false,
          refineSessionId,
        })
      ).json()) as Meal;
    expect((await patch(randomUUID())).aiSource).toBe('server');
    expect(t.model(meal.id)).toBe('vision-1');
    await refine();
    expect((await patch(sessionId)).aiSource).toBe('server_fallback');
    expect(t.model(meal.id)).toBe('v2');
  });

  it('a label read by the fallback: the answer and the saved meal say so', async () => {
    const t = await setup([apiError(429)], [{ dishes: [egg] }]);
    const photoId = await t.upload();
    const res = await t.call(
      'POST',
      `/photos/${photoId}/recognize?mode=label&barcode=4006381333931`,
    );
    expect(await res.json()).toMatchObject({
      answeredBy: { model: 'v2', source: 'server_fallback' },
    });
    const meal = await t.save(photoId);
    expect(meal.aiSource).toBe('server_fallback');
    expect(t.model(meal.id)).toBe('v2');
  });

  it('a meal without a photo or a row is the current model, as before', async () => {
    const t = await setup([]);
    const plain = await t.save();
    expect(plain.aiSource).toBe('server');
    expect(t.model(plain.id)).toBe('vision-1');
    const unrecognized = await t.save(await t.upload());
    expect(unrecognized.aiSource).toBe('server');
  });

  it('the row goes with the meal, and after 30 days', async () => {
    const t = await setup([{ dishes: [egg] }, { dishes: [egg] }]);
    const rows = () =>
      t.db.prepare('SELECT count(*) FROM photo_ai').pluck().get();
    const first = await t.upload();
    await t.recognize(first);
    const meal = await t.save(first);
    expect(rows()).toBe(1);
    expect((await t.call('DELETE', `/meals/${meal.id}`)).status).toBe(204);
    expect(rows()).toBe(0);
    await t.recognize(await t.upload());
    await sweepPhotos(t.db, t.dataDir, Date.now() + 31 * 86_400_000);
    expect(rows()).toBe(0);
  });
});
