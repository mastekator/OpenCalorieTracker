import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Meal, MealInput, SyncResponse } from '@oct/shared';
import { ApiError } from '../api/client';
import { closeServer, demoApi, SERVER_DB } from './server';

const any = z.unknown();
const sync = (since: number) =>
  demoApi(`/api/sync?since=${since}`, z.custom<SyncResponse>(), {});
const meal = z.custom<Meal>();

const input: MealInput = {
  clientId: '11111111-1111-4111-8111-111111111111',
  eatenAt: '2026-11-30T09:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-30',
  mealType: 'snack',
  items: [
    {
      name: 'Apple',
      grams: 200,
      kcal: 104,
      proteinG: 0.6,
      fatG: 0.4,
      carbsG: 28,
      source: 'manual',
    },
    {
      name: 'Tea',
      grams: 250,
      unit: 'ml',
      kcal: 2,
      proteinG: 0,
      fatG: 0,
      carbsG: 0.5,
      source: 'manual',
    },
  ],
};

afterEach(async () => {
  await closeServer();
  indexedDB.deleteDatabase(SERVER_DB);
});

describe('demoApi', () => {
  it('seeds on first start and gives everything from 0', async () => {
    const page = await sync(0);
    expect(page.more).toBe(false);
    expect(new Set(page.meals.map((m) => m.localDate)).size).toBe(13);
    expect(page.settings?.locale).toBe('en');
    expect(page.profile?.profile.goal).toBe('maintain');
    expect(
      (await demoApi('/api/auth/me', any, {})) as { role: string },
    ).toMatchObject({ role: 'user' });
  });

  it('gives only newer changes after since', async () => {
    const { rev } = await sync(0);
    expect(await sync(rev)).toEqual({
      rev,
      more: false,
      meals: [],
      deletedMealClientIds: [],
    });
  });

  it('a created, edited and deleted meal shows in the next sync', async () => {
    const { rev } = await sync(0);
    const saved = await demoApi('/api/meals', meal, {
      method: 'POST',
      body: input,
    });
    expect(saved.kcal).toBe(106);
    expect(saved.items[1]!.unit).toBe('ml');
    expect(saved.items[0]!.illustration).toBeTruthy();
    // A repeat of the queue gives the same meal.
    expect(
      (await demoApi('/api/meals', meal, { method: 'POST', body: input })).id,
    ).toBe(saved.id);

    const created = await sync(rev);
    expect(created.meals.map((m) => m.clientId)).toEqual([input.clientId]);

    await demoApi(`/api/meals/${saved.id}`, meal, {
      method: 'PATCH',
      body: { items: [input.items[0]], mealType: 'lunch' },
    });
    const edited = await sync(created.rev);
    expect(edited.meals[0]).toMatchObject({ mealType: 'lunch', kcal: 104 });

    await demoApi(`/api/meals/${saved.id}`, any, { method: 'DELETE' });
    const deleted = await sync(edited.rev);
    expect(deleted.meals).toEqual([]);
    expect(deleted.deletedMealClientIds).toEqual([input.clientId]);
    // Deleting again is fine, editing is not.
    await demoApi(`/api/meals/${saved.id}`, any, { method: 'DELETE' });
    await expect(
      demoApi(`/api/meals/${saved.id}`, meal, {
        method: 'PATCH',
        body: { mealType: 'lunch' },
      }),
    ).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });

  it('keeps settings and profile changes for the next sync', async () => {
    const { rev, profile } = await sync(0);
    await demoApi('/api/account/settings', any, {
      method: 'PATCH',
      body: { theme: 'dark' },
    });
    await demoApi('/api/profile', any, {
      method: 'PUT',
      body: { profile: { ...profile!.profile, weightKg: 60 }, manual: null },
    });
    const page = await sync(rev);
    expect(page.settings?.theme).toBe('dark');
    expect(page.profile?.profile.weightKg).toBe(60);
  });

  it('refuses a bad body like the server', async () => {
    await expect(
      demoApi('/api/meals', meal, {
        method: 'POST',
        body: { ...input, items: [] },
      }),
    ).rejects.toMatchObject({ status: 400, code: 'validation_failed' });
  });

  it('answers an unknown route with demo_unavailable', async () => {
    const err = await demoApi('/api/tokens', any, {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: 'demo_unavailable' });
    await expect(
      demoApi('/api/weighings/2026-11-30', any, { method: 'PUT', body: {} }),
    ).rejects.toMatchObject({ code: 'demo_unavailable' });
  });
});
