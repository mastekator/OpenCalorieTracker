import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type {
  CheckinExplanation,
  Cook,
  FridgeItem,
  Meal,
  MealInput,
  ReadyDish,
  Recipe,
  SyncResponse,
} from '@oct/shared';
import {
  addDays,
  octExportSupplementDoseSchema,
  octExportSupplementSchema,
  recipeInputSchema,
  supplementPhotoSchema,
  weekOf,
} from '@oct/shared';
import { deleteDB, openDB } from 'idb';
import { ApiError } from '../api/client';
import { dbName } from '../data/db';
import { demoPhotoUrl } from './photos';
import {
  closeServer,
  DEMO_DATA_VERSION,
  demoApi,
  noStore,
  resetDemo,
  SERVER_DB,
  UNAVAILABLE_EVENT,
} from './server';
import { sampleFileName } from './samples';
import { localToday } from '../features/diary/day';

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
  vi.unstubAllGlobals();
  await closeServer();
  indexedDB.deleteDatabase(SERVER_DB);
});

const put = (path: string, body: unknown) =>
  demoApi(path, any, { method: 'PUT', body });
const today = new Date().toISOString().slice(0, 10);
const drink = {
  clientId: '22222222-2222-4222-8222-222222222222',
  date: today,
  takenAt: new Date().toISOString(),
  ml: 250,
  drinkKey: 'milk',
};

/** Reopens the server, as a page reload does. */
const reopen = async () => {
  await closeServer();
  return sync(0);
};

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

  it('gives a dish with parts and its picture (ADR-0084)', async () => {
    await sync(0);
    const partOf = { id: 'a', name: 'Xyzzy' };
    const saved = await demoApi('/api/meals', meal, {
      method: 'POST',
      body: { ...input, items: input.items.map((i) => ({ ...i, partOf })) },
    });
    const whole = {
      ...partOf,
      illustration: saved.items[0]!.illustration,
      illustrationManual: false,
    };
    expect(saved.items.map((i) => i.partOf)).toEqual([whole, whole]);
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

  it('OCT-854: «same as last time» carries the micros, like the server', async () => {
    await sync(0);
    const [apple, tea] = input.items;
    await demoApi('/api/meals', meal, {
      method: 'POST',
      body: {
        ...input,
        eatenAt: new Date().toISOString(),
        items: [
          { ...apple!, micros: { fiberG: 4.8 } },
          tea!,
          { ...apple!, name: 'Old', source: 'ai', micros: { fiberG: 2 } },
        ],
      },
    });
    const [a, t, old] = await demoApi('/api/dishes/previous', z.array(any), {
      method: 'POST',
      body: { dishes: [{ name: 'Apple' }, { name: 'Tea' }, { name: 'Old' }] },
    });
    expect(a).toMatchObject({ grams: 200, micros: { fiberG: 4.8 } });
    expect(t).not.toHaveProperty('micros');
    // OCT-1495: an old AI estimate stays one.
    expect(old).toMatchObject({ micros: { fiberG: 2, photo: {} } });
  });

  it('OCT-1427: finds the latest dish with parts by its name', async () => {
    await sync(0);
    const partOf = { id: 'b', name: 'Fruit tea' };
    await demoApi('/api/meals', meal, {
      method: 'POST',
      body: {
        ...input,
        eatenAt: new Date().toISOString(),
        items: input.items.map((i) => ({ ...i, partOf })),
      },
    });
    const [found, none] = await demoApi(
      '/api/dishes/previous-whole',
      z.array(any),
      { method: 'POST', body: { names: ['fruit  TEA', 'Apple'] } },
    );
    expect(found).toMatchObject({
      items: input.items.map(({ name }) => ({ name })),
    });
    expect(none).toBeNull();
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

  it('keeps the diet when a profile PUT has none', async () => {
    const { profile } = await sync(0);
    const diet = { type: 'vegan', avoid: ['halal'], custom: 'no nuts' };
    await demoApi('/api/profile', any, {
      method: 'PUT',
      body: { profile: profile!.profile, manual: null, diet },
    });
    const saved = await demoApi('/api/profile', any, {
      method: 'PUT',
      body: { profile: profile!.profile, manual: null },
    });
    expect(saved).toMatchObject({ diet });
  });

  it('keeps the body fat goal when a profile PUT has none', async () => {
    const { profile } = await sync(0);
    const old = { ...profile!.profile, targetFatPct: undefined };
    const put = (p: object) =>
      demoApi('/api/profile', any, {
        method: 'PUT',
        body: { profile: p, manual: null },
      });
    await put({ ...old, targetFatPct: 15 });
    expect(await put(old)).toMatchObject({ profile: { targetFatPct: 15 } });
    expect(await put({ ...old, targetFatPct: null })).toMatchObject({
      profile: { targetFatPct: null },
    });
  });

  it('refuses a bad body like the server', async () => {
    await expect(
      demoApi('/api/meals', meal, {
        method: 'POST',
        body: { ...input, items: [] },
      }),
    ).rejects.toMatchObject({ status: 400, code: 'validation_failed' });
  });

  it('takes turns on supplement photos: found, then not read', async () => {
    expect(
      await demoApi(
        `/api/supplements/photo?requestId=${crypto.randomUUID()}`,
        supplementPhotoSchema,
        { method: 'POST', body: new Blob(['jpeg']) },
      ),
    ).toMatchObject({ source: 'base', barcode: { status: 'found' } });
    expect(
      await demoApi(
        `/api/supplements/photo?requestId=${crypto.randomUUID()}`,
        supplementPhotoSchema,
        { method: 'POST', body: new Blob(['jpeg']) },
      ),
    ).toMatchObject({ source: 'none', label: 'not_found' });
  });

  it('check-in explanation: ready at once, idempotent per week, in the next sync (OCT-1128)', async () => {
    const today = localToday();
    const body = {
      week: weekOf(addDays(today, -7)).from,
      today,
      useProfile: true,
      locale: 'en',
    };
    const { rev } = await sync(0);
    const post = () =>
      demoApi('/api/checkin/explanation', any, {
        method: 'POST',
        body,
      }) as Promise<CheckinExplanation>;
    const first = await post();
    expect(first).toMatchObject({ week: body.week, status: 'ready', calls: 1 });
    expect(first.text?.happened).toBeTruthy();
    expect(await post()).toEqual(first);
    expect((await sync(rev)).checkinExplanation).toEqual(first);
    expect(await demoApi('/api/checkin/explanation', any, {})).toEqual(first);
  });

  it('answers an unknown route with demo_unavailable', async () => {
    const err = await demoApi('/api/tokens', any, {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: 'demo_unavailable' });
    for (const path of ['/api/drinks', '/api/people/invites', '/api/splits'])
      await expect(
        demoApi(path, any, { method: 'POST', body: {} }),
      ).rejects.toMatchObject({ code: 'demo_unavailable' });
    for (const [method, path] of [
      ['GET', '/api/people/1/shared?recipes=0'],
      ['POST', '/api/people/1/decline'],
      ['PUT', '/api/recipes/1/hidden'],
      ['POST', '/api/people/1/recipes/1/copy'],
    ] as const)
      await expect(
        demoApi(path, any, {
          method,
          body: method === 'GET' ? undefined : {},
        }),
      ).rejects.toMatchObject({ code: 'demo_unavailable' });
  });
});

describe('demoApi: the queue routes (OCT-626)', () => {
  it('photo retention: the setting, in the next sync', async () => {
    const { rev } = await sync(0);
    expect(await put('/api/account/photo-retention', { days: 7 })).toEqual({
      days: 7,
    });
    expect((await sync(rev)).settings?.photoRetentionDays).toBe(7);
    await expect(
      put('/api/account/photo-retention', { days: 3 }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('energy: today’s total as a phone would send it (ADR-0048 §7)', async () => {
    expect((await sync(0)).energyDays).toEqual([
      {
        date: expect.any(String),
        activeKcal: 420,
        final: false,
        updatedAt: expect.any(String),
      },
    ]);
  });

  it('weighings: the latest by date is the profile weight; a deleted one is null', async () => {
    const { rev } = await sync(0);
    const saved = (await put(`/api/weighings/${today}`, {
      weightKg: 71.5,
    })) as { profile: { profile: { weightKg: number } } };
    expect(saved.profile.profile.weightKg).toBe(71.5);
    await put('/api/weighings/2020-01-01', { weightKg: 90 });
    const page = await sync(rev);
    expect(page.profile?.profile.weightKg).toBe(71.5);
    expect(page.weighings).toEqual([
      {
        date: today,
        weightKg: 71.5,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
      },
      {
        date: '2020-01-01',
        weightKg: 90,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
      },
    ]);
    await demoApi(`/api/weighings/${today}`, any, { method: 'DELETE' });
    const after = await sync(page.rev);
    expect(after.weighings).toEqual([
      {
        date: today,
        weightKg: null,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
      },
    ]);
    expect(after.profile?.profile.weightKg).toBe(90);
    await expect(
      put('/api/weighings/2999-01-01', { weightKg: 70 }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('weighings from Health: typed wins, a deleted sample stays deleted, bulk delete (ADR-0066 §1)', async () => {
    const day = (n: number) => addDays(today, -n);
    await put(`/api/weighings/${day(1)}`, { weightKg: 80 });
    expect(
      await put(`/api/weighings/${day(1)}`, { weightKg: 70, healthId: 'hk:a' }),
    ).toMatchObject({ weighing: { weightKg: 80, healthId: null } });
    await put(`/api/weighings/${day(2)}`, { weightKg: 71, healthId: 'hk:b' });
    await demoApi(`/api/weighings/${day(2)}`, any, { method: 'DELETE' });
    expect(
      await put(`/api/weighings/${day(2)}`, { weightKg: 71, healthId: 'hk:b' }),
    ).toMatchObject({ weighing: null });
    // Typed over that deletion: the user's own, not an edit of the sample (OCT-1161).
    expect(
      await put(`/api/weighings/${day(2)}`, { weightKg: 75 }),
    ).toMatchObject({ weighing: { healthId: null, healthEdited: false } });
    expect(
      await put(`/api/weighings/${day(2)}`, { weightKg: 71, healthId: 'hk:b' }),
    ).toMatchObject({ weighing: { weightKg: 75, healthId: null } });
    await demoApi(`/api/weighings/${day(2)}`, any, { method: 'DELETE' });
    await put(`/api/weighings/${day(3)}`, { weightKg: 72, healthId: 'hk:c' });
    await put(`/api/weighings/${day(4)}`, { weightKg: 73, healthId: 'hk:d' });
    expect(
      await put(`/api/weighings/${day(4)}`, { weightKg: 74 }),
    ).toMatchObject({ weighing: { healthId: 'hk:d', healthEdited: true } });
    // Deleted in Health: a late repeat stays out, another sample is taken (OCT-1172).
    await put(`/api/weighings/${day(5)}`, { weightKg: 76, healthId: 'hk:e' });
    await demoApi(`/api/weighings/${day(5)}?healthId=hk:e`, any, {
      method: 'DELETE',
    });
    expect(
      await put(`/api/weighings/${day(5)}`, { weightKg: 76, healthId: 'hk:e' }),
    ).toMatchObject({ weighing: null });
    expect(
      await put(`/api/weighings/${day(5)}`, { weightKg: 77, healthId: 'hk:f' }),
    ).toMatchObject({ weighing: { weightKg: 77, healthId: 'hk:f' } });
    await demoApi('/api/weighings?source=health', any, { method: 'DELETE' });
    // Turned off: the sync forgets the samples, so turning it on brings them back.
    expect(
      await put(`/api/weighings/${day(5)}`, { weightKg: 77, healthId: 'hk:f' }),
    ).toMatchObject({ weighing: { weightKg: 77 } });
    const { weighings } = await sync(0);
    const kg = Object.fromEntries(weighings!.map((w) => [w.date, w.weightKg]));
    expect([kg[day(1)], kg[day(2)], kg[day(3)], kg[day(4)]]).toEqual([
      80,
      null,
      null,
      74,
    ]);
  });

  it('weighings: body fat is kept without the key, cleared by null and synced', async () => {
    const { rev } = await sync(0);
    const saved = (await put(`/api/weighings/${today}`, {
      weightKg: 70,
      bodyFatPct: 25.4,
    })) as { weighing: unknown };
    expect(saved.weighing).toEqual({
      date: today,
      weightKg: 70,
      bodyFatPct: 25.4,
      healthId: null,
      healthEdited: false,
    });
    const kept = (await put(`/api/weighings/${today}`, {
      weightKg: 69.5,
    })) as { weighing: unknown };
    expect(kept.weighing).toMatchObject({ weightKg: 69.5, bodyFatPct: 25.4 });
    const page = await sync(rev);
    expect(page.weighings).toEqual([
      {
        date: today,
        weightKg: 69.5,
        bodyFatPct: 25.4,
        healthId: null,
        healthEdited: false,
      },
    ]);
    await put(`/api/weighings/${today}`, { weightKg: 69.5, bodyFatPct: null });
    expect((await sync(page.rev)).weighings).toEqual([
      {
        date: today,
        weightKg: 69.5,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
      },
    ]);
  });

  it('awards: the earlier day and seen win, a replay keeps the rev', async () => {
    const { rev } = await sync(0);
    const award = {
      key: 'secret_backfill',
      earnedOn: '2026-11-20',
      seen: false,
    };
    await put('/api/awards', { awards: [award] });
    const merged = await put('/api/awards', {
      awards: [{ ...award, earnedOn: '2026-11-25', seen: true }],
    });
    expect(merged).toEqual({
      awards: [{ key: 'secret_backfill', earnedOn: '2026-11-20', seen: true }],
    });
    const page = await sync(rev);
    expect(page.awards).toEqual([
      { key: 'secret_backfill', earnedOn: '2026-11-20', seen: true },
    ]);
    await put('/api/awards', { awards: [award] });
    expect((await sync(page.rev)).awards).toBeUndefined();
  });

  it('challenges: the first keys win, done by the earlier day, closed stays', async () => {
    const { rev } = await sync(0);
    await put('/api/challenges/2026-11', {
      keys: ['days_20'],
      done: { days_20: '2026-11-20' },
      closed: true,
    });
    const next = await put('/api/challenges/2026-11', {
      keys: ['full_week'],
      done: { days_20: '2026-11-10', full_week: '2026-11-10' },
      closed: false,
    });
    expect(next).toEqual({
      month: '2026-11',
      keys: ['days_20'],
      done: { days_20: '2026-11-10' },
      closed: true,
    });
    expect((await sync(rev)).challengeMonths).toEqual([next]);
    await expect(put('/api/challenges/2026-13', next)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('drink entries: idempotent create, delete, 404 for an unknown one', async () => {
    const { rev } = await sync(0);
    const entry = await demoApi('/api/drink-entries', any, {
      method: 'POST',
      body: drink,
    });
    expect(entry).toMatchObject({ ml: 250, kcal: 130, drinkKey: 'milk' });
    expect(
      await demoApi('/api/drink-entries', any, { method: 'POST', body: drink }),
    ).toEqual(entry);
    const page = await sync(rev);
    expect(page.drinkEntries).toEqual([entry]);
    await demoApi(`/api/drink-entries/${drink.clientId}`, any, {
      method: 'DELETE',
    });
    expect((await sync(page.rev)).drinkEntries).toEqual([
      { ...(entry as object), deleted: true },
    ]);
    await expect(
      demoApi('/api/drink-entries/33333333-3333-4333-8333-333333333333', any, {
        method: 'DELETE',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('drink entries from Health: no revival, a Health delete skips an edited one', async () => {
    const post = (clientId: string) =>
      demoApi('/api/drink-entries', any, {
        method: 'POST',
        body: { ...drink, clientId, healthId: clientId },
      });
    const del = (clientId: string, healthId: string) =>
      demoApi(`/api/drink-entries/${clientId}?healthId=${healthId}`, any, {
        method: 'DELETE',
      });
    expect(await post('hk:a')).toMatchObject({
      healthId: 'hk:a',
      healthEdited: false,
    });
    await post('hk:b');
    await del('hk:a', 'hk:b');
    await del('hk:nope', 'hk:nope');
    await demoApi('/api/drink-entries/hk:a', any, {
      method: 'PATCH',
      body: { ml: 300 },
    });
    await del('hk:a', 'hk:a');
    await del('hk:b', 'hk:b');
    expect(await post('hk:b')).toMatchObject({ deleted: true });
    const { drinkEntries } = await sync(0);
    expect(
      drinkEntries!.map((e) => [e.clientId, e.healthEdited, e.deleted]),
    ).toEqual([
      ['hk:a', true, false],
      ['hk:b', false, true],
    ]);
  });

  it('drink entries: PATCH edits in place, 404 for a deleted one', async () => {
    const entry = await demoApi('/api/drink-entries', any, {
      method: 'POST',
      body: { ...drink, countsWater: false },
    });
    expect(entry).toMatchObject({ countsWater: false });
    const { rev } = await sync(0);
    const url = `/api/drink-entries/${drink.clientId}`;
    const edited = await demoApi(url, any, {
      method: 'PATCH',
      body: { ml: 500, countsWater: true },
    });
    expect(edited).toEqual({
      ...(entry as object),
      ml: 500,
      kcal: 260,
      proteinG: 14,
      fatG: 12.6,
      carbsG: 23.6,
      countsWater: true,
    });
    expect((await sync(rev)).drinkEntries).toEqual([edited]);
    await demoApi(url, any, { method: 'DELETE' });
    await expect(
      demoApi(url, any, { method: 'PATCH', body: { ml: 300 } }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('supplements: create, edit, order, doses and delete reach the sync (OCT-1084)', async () => {
    const seen: string[] = [];
    const listen = (e: Event) => seen.push((e as CustomEvent<string>).detail);
    window.addEventListener(UNAVAILABLE_EVENT, listen);
    const supplement = octExportSupplementSchema.extend({ rev: z.number() });
    const { rev } = await sync(0);
    const add = (name: string) =>
      demoApi('/api/supplements', supplement, {
        method: 'POST',
        body: {
          name,
          doseAmount: 2,
          doseUnit: 'tablet',
          timesPerDay: 1,
          note: null,
          composition: [{ key: 'vitDMcg', amount: 25, unit: 'mcg' }],
          date: today,
        },
      });
    const d3 = await add('Vitamin D3');
    const mg = await add('Magnesium');
    expect([d3.position, mg.position, d3.stoppedOn]).toEqual([0, 1, null]);
    const edited = await demoApi(`/api/supplements/${d3.id}`, supplement, {
      method: 'PATCH',
      body: { name: 'Vitamin D3 2000 IU', date: today },
    });
    expect(edited).toMatchObject({ name: 'Vitamin D3 2000 IU', doseAmount: 2 });
    await put('/api/supplements/order', { ids: [mg.id, d3.id] });
    await expect(
      put('/api/supplements/order', { ids: [mg.id] }),
    ).rejects.toMatchObject({ status: 400 });
    const dose = {
      clientId: '44444444-4444-4444-8444-444444444444',
      supplementId: d3.id,
      date: today,
      takenAt: new Date().toISOString(),
    };
    const taken = await demoApi('/api/supplement-doses', any, {
      method: 'POST',
      body: { ...dose, doseAmount: 1, doseUnit: 'tablet' },
    });
    octExportSupplementDoseSchema.parse(taken);
    // Half the serving: half the composition, as the server snapshots it.
    expect(taken).toMatchObject({
      doseAmount: 1,
      composition: [{ key: 'vitDMcg', amount: 12.5, unit: 'mcg' }],
      deleted: false,
    });
    let page = await sync(rev);
    expect(
      page.supplements?.map((s) => [supplement.parse(s).name, s.position]),
    ).toEqual([
      ['Vitamin D3 2000 IU', 1],
      ['Magnesium', 0],
    ]);
    expect(page.supplementDoses).toEqual([taken]);
    await demoApi(`/api/supplement-doses/${dose.clientId}`, any, {
      method: 'DELETE',
    });
    page = await sync(page.rev);
    expect(page.supplementDoses).toEqual([
      { ...(taken as object), deleted: true },
    ]);
    await demoApi(`/api/supplements/${mg.id}`, any, { method: 'DELETE' });
    page = await reopen();
    expect(page.supplements?.map((s) => s.id)).toEqual([d3.id]);
    expect(page.deletedSupplementIds).toEqual([mg.id]);
    expect(seen).toEqual([]);
    window.removeEventListener(UNAVAILABLE_EVENT, listen);
  });

  it('water goal: one row per day, the last change wins', async () => {
    const { rev } = await sync(0);
    await put('/api/water/goal', { date: today, goalMl: 2500 });
    await put('/api/water/goal', { date: today, goalMl: null });
    expect((await sync(rev)).waterGoals).toEqual([
      { fromDate: today, goalMl: null },
    ]);
  });

  it('everything written is there after a reload', async () => {
    await sync(0);
    await put(`/api/weighings/${today}`, { weightKg: 70 });
    await put('/api/water/goal', { date: today, goalMl: 2500 });
    await demoApi('/api/drink-entries', any, { method: 'POST', body: drink });
    const page = await reopen();
    expect(page.weighings).toHaveLength(1);
    expect(page.waterGoals).toHaveLength(1);
    expect(page.drinkEntries).toHaveLength(1);
    expect(page.settings?.streaksEnabled).toBe(true);
  });

  it('a photo: stored, an object URL now and after a reload; samples are build files', async () => {
    let n = 0;
    // jsdom has no object URLs.
    URL.createObjectURL = () => `blob:demo/${++n}`;
    const { photoId } = (await demoApi('/api/photos', any, {
      method: 'POST',
      body: new Blob(['jpeg']),
    })) as { photoId: string };
    expect(demoPhotoUrl(photoId)).toBe('blob:demo/1');
    await reopen();
    expect(demoPhotoUrl(photoId)).toBe('blob:demo/1');
    expect(demoPhotoUrl('sample:oatmeal.jpg')).toBe('/demo/oatmeal.jpg');
  });
});

describe('demoApi: sample photos and the unavailable sheet (OCT-608)', () => {
  const upload = async (body: Blob) =>
    (
      (await demoApi('/api/photos', any, { method: 'POST', body })) as {
        photoId: string;
      }
    ).photoId;
  const post = (path: string) => demoApi(path, any, { method: 'POST' });

  it('a sample is recognized from its prepared answer, in the user language', async () => {
    URL.createObjectURL = () => 'blob:demo/1';
    const id = await upload(new File(['jpeg'], sampleFileName('breakfast')));
    const started = Date.now();
    const answer = (await post(`/api/photos/${id}/recognize`)) as {
      dishes: { name: string }[];
    };
    expect(Date.now() - started).toBeGreaterThanOrEqual(1400);
    expect(answer.dishes.map((d) => d.name)).toEqual([
      'Fried eggs',
      'Toast with peanut butter',
    ]);
    expect(await post(`/api/photos/${id}/barcodes`)).toEqual({ codes: [] });
  });

  it('a label answers the prepared juice with printed micros (ADR-0064 §1)', async () => {
    URL.createObjectURL = () => 'blob:demo/1';
    const id = await upload(new File(['jpeg'], 'IMG_0001.jpg'));
    const answer = (await post(`/api/photos/${id}/recognize?mode=label`)) as {
      dishes: { label: boolean; micros: object }[];
    };
    expect(answer.dishes[0]).toMatchObject({
      label: true,
      micros: {
        vitCMg: 132,
        potassiumMg: 660,
        label: ['potassiumMg', 'vitCMg'],
      },
    });
  });

  it('the user own photo is not recognized; ingredients are not in the demo', async () => {
    URL.createObjectURL = () => 'blob:demo/1';
    const id = await upload(new File(['jpeg'], 'IMG_0001.jpg'));
    await expect(post(`/api/photos/${id}/recognize`)).rejects.toMatchObject({
      code: 'ai_not_configured',
    });
    await expect(
      post(`/api/photos/${id}/recognize?mode=ingredients`),
    ).rejects.toMatchObject({ code: 'demo_unavailable' });
  });

  it('tells the sheet about an action the user took, not a background read', async () => {
    const seen: string[] = [];
    const listen = (e: Event) => seen.push((e as CustomEvent<string>).detail);
    window.addEventListener(UNAVAILABLE_EVENT, listen);
    await post('/api/ai/refine').catch(() => {});
    await demoApi('/api/norm-agent', any, {}).catch(() => {});
    await demoApi('/api/tokens', any, {}).catch(() => {});
    window.removeEventListener(UNAVAILABLE_EVENT, listen);
    expect(seen).toEqual(['/api/ai/refine', '/api/norm-agent']);
  });
});

describe('demo reset and data version (OCT-626)', () => {
  const kv = async (key: string, value?: unknown) => {
    await closeServer();
    const db = await openDB(SERVER_DB);
    if (value === undefined) await db.delete('kv', key);
    else await db.put('kv', value, key);
    db.close();
  };

  it('resetDemo deletes both bases and reloads; the next start seeds 14 days afresh', async () => {
    await sync(0);
    await put(`/api/weighings/${today}`, { weightKg: 70 });
    await openDB(dbName(1), 1, {
      upgrade: (db) => db.createObjectStore('kv'),
    }).then((db) => db.close());
    const reload = vi.fn();
    vi.stubGlobal('location', { ...location, reload });
    await resetDemo();
    expect(reload).toHaveBeenCalled();
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(
      dbName(1),
    );
    const page = await sync(0);
    expect(page.weighings).toBeUndefined();
    expect(new Set(page.meals.map((m) => m.localDate)).size).toBe(13);
  });

  it('another DEMO_DATA_VERSION, or a seed cut short, gives a fresh seed silently', async () => {
    for (const version of [DEMO_DATA_VERSION + 1, undefined]) {
      await sync(0);
      await put(`/api/weighings/${today}`, { weightKg: 70 });
      await kv('version', version);
      const page = await sync(0);
      expect(page.weighings).toBeUndefined();
      expect(page.meals.length).toBeGreaterThan(0);
      await closeServer();
    }
  });

  it('a demo of the previous version, without leftovers, is seeded afresh (OCT-884)', async () => {
    await sync(0);
    await kv('readyDishes');
    await kv('version', DEMO_DATA_VERSION - 1);
    const page = await sync(0);
    expect(page.meals.length).toBeGreaterThan(0);
    expect(page.readyDishes).toBeUndefined();
    const db = await openDB(SERVER_DB);
    expect(await db.get('kv', 'readyDishes')).toEqual({});
    db.close();
  });

  it('a weighing stored before body fat syncs without the field and keeps no fat on PUT', async () => {
    await sync(0);
    await kv('weighings', { [today]: { date: today, weightKg: 70, rev: 1 } });
    expect((await sync(0)).weighings).toEqual([{ date: today, weightKg: 70 }]);
    const saved = (await put(`/api/weighings/${today}`, {
      weightKg: 71,
    })) as { weighing: unknown };
    expect(saved.weighing).toEqual({
      date: today,
      weightKg: 71,
      bodyFatPct: null,
      healthId: null,
      healthEdited: false,
    });
  });

  it('another tab deleting the base makes this one let go and reload (OCT-650)', async () => {
    await sync(0);
    const reload = vi.fn();
    vi.stubGlobal('location', { ...location, reload });
    await deleteDB(SERVER_DB);
    expect(reload).toHaveBeenCalled();
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(
      SERVER_DB,
    );
  });

  it('resetDemo after a failed start still wipes and reloads (OCT-650)', async () => {
    const put = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
    await expect(sync(0)).rejects.toThrow();
    put.mockRestore();
    const reload = vi.fn();
    vi.stubGlobal('location', { ...location, reload });
    await resetDemo();
    expect(reload).toHaveBeenCalled();
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(
      SERVER_DB,
    );
  });

  it('no IndexedDB: the demo still works in memory', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await sync(0);
    await put(`/api/weighings/${today}`, { weightKg: 70 });
    expect((await sync(0)).weighings).toEqual([
      {
        date: today,
        weightKg: 70,
        bodyFatPct: null,
        healthId: null,
        healthEdited: false,
      },
    ]);
    expect(noStore).toBe(true);
  });
});

describe('demoApi: the fridge and cooking (OCT-835)', () => {
  const post = (path: string, body?: unknown) =>
    demoApi(path, any, { method: 'POST', body });
  const patch = (path: string, body: unknown) =>
    demoApi(path, any, { method: 'PATCH', body });
  const item = (name: string, qty: number) => ({
    name,
    qty,
    unit: 'g',
    source: 'manual',
  });

  it('seeds a recipe and fridge items; adds, edits and deletes an item', async () => {
    const page = await sync(0);
    expect(page.recipes).toHaveLength(1);
    expect(page.recipes![0]!.ingredients.length).toBeGreaterThan(0);
    expect(page.fridgeItems!.length).toBeGreaterThan(0);

    const [added] = (await post('/api/fridge/items', {
      items: [item('Milk', 1000)],
    })) as FridgeItem[];
    expect(added).toMatchObject({ name: 'Milk', qty: 1000, deletedAt: null });
    expect((await sync(page.rev)).fridgeItems).toEqual([added]);

    await put(`/api/fridge/items/${added!.id}`, item('Milk', 300));
    expect(
      await post(`/api/fridge/items/${added!.id}/add`, { qty: 200 }),
    ).toMatchObject({ id: added!.id, qty: 500 });
    await demoApi(`/api/fridge/items/${added!.id}`, any, { method: 'DELETE' });
    // Idempotent; an unknown item is 404, as is editing a deleted one.
    await demoApi(`/api/fridge/items/${added!.id}`, any, { method: 'DELETE' });
    const [gone] = (await sync(page.rev)).fridgeItems!;
    expect(gone).toMatchObject({ qty: 500, deletedAt: expect.any(String) });
    await expect(
      put(`/api/fridge/items/${added!.id}`, item('Milk', 1)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      post(`/api/fridge/items/${added!.id}/add`, { qty: 1 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      demoApi('/api/fridge/items/999', any, { method: 'DELETE' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('cooks a recipe: writes off to 0 at most, links the item, undo gives it back', async () => {
    const page = await sync(0);
    const recipe = page.recipes![0]!;
    const [a, b] = (await post('/api/fridge/items', {
      items: [item('Flour', 100), item('Sugar', 50)],
    })) as FridgeItem[];
    const cooked = (await post('/api/cooks', {
      recipeId: recipe.id,
      times: 1,
      writeoffs: [
        { fridgeItemId: a!.id, qty: 60, ingredientIndex: 0 },
        { fridgeItemId: a!.id, qty: 60 },
        { fridgeItemId: b!.id, qty: 20 },
      ],
    })) as Cook;
    expect(cooked).toMatchObject({
      recipeId: recipe.id,
      name: recipe.name,
      undoneAt: null,
      writeoffs: 3,
      by: 'me',
      products: [
        { name: a!.name, qty: 60, unit: 'g' },
        { name: a!.name, qty: 40, unit: 'g' },
        { name: b!.name, qty: 20, unit: 'g' },
      ],
    });
    const after = await sync(page.rev);
    const qty = (p: SyncResponse, id: number) =>
      p.fridgeItems!.find((i) => i.id === id)?.qty;
    expect([qty(after, a!.id), qty(after, b!.id)]).toEqual([0, 30]);
    expect(after.recipes![0]!.ingredients[0]!.fridgeItemId).toBe(a!.id);

    const undone = (await post(`/api/cooks/${cooked.id}/undo`)) as Cook;
    expect(undone.undoneAt).not.toBeNull();
    // A repeat changes nothing.
    await post(`/api/cooks/${cooked.id}/undo`);
    const back = await sync(page.rev);
    expect([qty(back, a!.id), qty(back, b!.id)]).toEqual([100, 50]);
    expect(await demoApi('/api/cooks?days=7', any, {})).toEqual([undone]);
  });

  it('undo skips an item whose unit changed since', async () => {
    const page = await sync(0);
    const [a] = (await post('/api/fridge/items', {
      items: [item('Chicken', 300)],
    })) as FridgeItem[];
    const cooked = (await post('/api/cooks', {
      recipeId: page.recipes![0]!.id,
      times: 1,
      writeoffs: [{ fridgeItemId: a!.id, qty: 200 }],
    })) as Cook;
    await put(`/api/fridge/items/${a!.id}`, {
      ...item('Chicken', 2),
      unit: 'pcs',
    });
    await post(`/api/cooks/${cooked.id}/undo`);
    const back = await sync(page.rev);
    expect(back.fridgeItems!.find((i) => i.id === a!.id)?.qty).toBe(2);
  });

  it('refuses an unknown item, and an undo after 7 days', async () => {
    const recipe = (await sync(0)).recipes![0]!;
    const [a] = (await post('/api/fridge/items', {
      items: [item('Flour', 100)],
    })) as FridgeItem[];
    await expect(
      post('/api/cooks', {
        recipeId: recipe.id,
        times: 1,
        writeoffs: [
          { fridgeItemId: a!.id, qty: 10 },
          { fridgeItemId: 999, qty: 10 },
        ],
      }),
    ).rejects.toMatchObject({ status: 404 });
    // Nothing written off.
    expect((await sync(0)).fridgeItems!.find((i) => i.id === a!.id)!.qty).toBe(
      100,
    );
    const cooked = (await post('/api/cooks', {
      recipeId: recipe.id,
      times: 1,
      writeoffs: [{ fridgeItemId: a!.id, qty: 10 }],
    })) as Cook;
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
    try {
      await expect(post(`/api/cooks/${cooked.id}/undo`)).rejects.toMatchObject({
        status: 409,
        code: 'cook_undo_expired',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('«Done!» saves the cooked weight, keeps leftovers and edits them (OCT-884)', async () => {
    const page = await sync(0);
    const recipe = page.recipes![0]!;
    // The body «Done!» sends: the saved recipe through the input schema.
    const saved = (await put(`/api/recipes/${recipe.id}`, {
      ...recipeInputSchema.parse({ ...recipe, cookedG: 800 }),
      updatedAt: recipe.updatedAt,
    })) as Recipe;
    expect(saved.cookedG).toBe(800);
    // Saved from the old version again: someone edited it since.
    await expect(
      put(`/api/recipes/${recipe.id}`, { ...recipe, cookedG: 900 }),
    ).rejects.toMatchObject({ status: 409, code: 'recipe_changed' });

    const dish = (await post('/api/ready-dishes', {
      recipeId: recipe.id,
      cookedG: 800,
    })) as ReadyDish;
    expect(dish).toMatchObject({
      poolG: 800,
      discardedAt: null,
    });
    const portion = { ...input.items[0]!, grams: 300, source: 'recipe' };
    await post('/api/meals', {
      ...input,
      items: [{ ...portion, recipeId: recipe.id, readyDishId: dish.id }],
    });
    const after = await sync(page.rev);
    expect(after.recipes![0]!.cookedG).toBe(800);
    expect(after.readyDishes).toEqual([dish]);

    // 200 g left after the 300 g portion: the adjustment counts the logged grams back.
    await patch(`/api/ready-dishes/${dish.id}`, { leftG: 200 });
    const discarded = (await patch(`/api/ready-dishes/${dish.id}`, {
      discarded: true,
    })) as ReadyDish;
    expect(discarded.poolG).toBe(500);
    expect(discarded.discardedAt).not.toBeNull();
    expect((await sync(after.rev)).readyDishes).toEqual([discarded]);

    // Split: 200 g of the portion given away still count as taken (ADR-0073 §2).
    const logged = after.meals.find(
      (m) => m.items[0]!.readyDishId === dish.id,
    )!;
    const half = (await patch(`/api/meals/${logged.id}`, {
      split: true,
      items: [
        {
          ...portion,
          grams: 100,
          recipeId: recipe.id,
          readyDishId: dish.id,
          givenG: 200,
        },
      ],
    })) as Meal;
    expect(half).toMatchObject({ split: true, items: [{ givenG: 200 }] });
    expect(
      await patch(`/api/ready-dishes/${dish.id}`, { leftG: 200 }),
    ).toMatchObject({ poolG: 500 });
  });

  it('the fridge refuses old edits, repeats nothing and restores (ADR-0075 §4)', async () => {
    const input = { name: 'Rye', qty: 1000, unit: 'g', source: 'manual' };
    const make = { items: [input], clientId: crypto.randomUUID() };
    const [rye] = (await post('/api/fridge/items', make)) as [FridgeItem];
    expect(await post('/api/fridge/items', make)).toEqual([rye]);
    const path = `/api/fridge/items/${rye.id}`;
    const add = { qty: 100, clientId: crypto.randomUUID() };
    expect(await post(`${path}/add`, add)).toMatchObject({ qty: 1100 });
    expect(await post(`${path}/add`, add)).toMatchObject({ qty: 1100 });
    await expect(
      put(path, { ...input, qty: 5, baseRev: rye.fridgeRev }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'fridge_conflict',
      details: { id: rye.id, qty: 1100 },
    });
    // The same result is not a conflict.
    await put(path, { ...input, qty: 1100, baseRev: rye.fridgeRev });

    const { recipes } = await sync(0);
    const cook = {
      recipeId: recipes![0]!.id,
      times: 1,
      clientId: crypto.randomUUID(),
      writeoffs: [
        { fridgeItemId: rye.id, qty: 200, unit: 'g' },
        { fridgeItemId: rye.id, qty: 1, unit: 'pcs' },
        { fridgeItemId: 999999, qty: 1, unit: 'g' },
      ],
    };
    const done = (await post('/api/cooks', cook)) as Cook;
    expect(done.items!.map((i) => [i.status, i.qty])).toEqual([
      ['done', 200],
      ['unit_changed', 0],
      ['gone', 0],
    ]);
    expect(await post('/api/cooks', cook)).toEqual(done);
    await demoApi(path, any, { method: 'DELETE' });
    expect(await post(`${path}/restore`, undefined)).toMatchObject({
      qty: 900,
      deletedAt: null,
    });

    const keep = {
      recipeId: recipes![0]!.id,
      cookedG: 800,
      clientId: crypto.randomUUID(),
    };
    const dish = (await post('/api/ready-dishes', keep)) as ReadyDish;
    expect(await post('/api/ready-dishes', keep)).toEqual(dish);
    await patch(`/api/ready-dishes/${dish.id}`, { leftG: 500 });
    await expect(
      patch(`/api/ready-dishes/${dish.id}`, { leftG: 300, basePoolG: 800 }),
    ).rejects.toMatchObject({
      code: 'fridge_conflict',
      details: { poolG: 500 },
    });
  });

  it('meal ideas are not in the demo', async () => {
    await expect(post('/api/ai/meal-ideas', {})).rejects.toMatchObject({
      status: 503,
      code: 'demo_unavailable',
    });
  });
});
