import { MockLanguageModelV4 } from 'ai/test';
import { randomUUID } from 'node:crypto';
import { generateText } from 'ai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  type Meal,
  type ReportListItem,
  type ReportResponse,
  type ReviewAnswerV2,
  type ReviewText,
} from '@oct/shared';
import { callModel, type AiCall } from '../ai/common.js';
import { primaryPause } from '../ai/status.js';
import { createApp } from '../app.js';
import { ApiError } from '../http/errors.js';
import { serverToday } from '../profile/routes.js';
import { aiSetup, apiError, mockModel } from '../test/ai.js';
import { failPendingReports, reportInput } from './routes.js';

const review = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../ai/report.js', () => ({
  periodReview: (...args: unknown[]) => review.fn(...args),
}));

const TODAY = serverToday();
const FROM = addDays(TODAY, -6);
const TEXT: ReviewText = {
  happened: ['a', 'b', 'c'],
  weight: null,
  toTry: ['d', 'e'],
};

/** A promise the test settles by hand, for a call still at the provider. */
const deferred = () => {
  let resolve!: (v: ReviewText) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<ReviewText>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

let cleanup: (() => Promise<void>) | undefined;
beforeEach(() => {
  review.fn.mockReset().mockResolvedValue(TEXT);
});
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

async function setup(model = mockModel()) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const call = (method: string, path: string, body?: unknown, as = t.cookie) =>
    t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const item = (kcal: number) => ({
    name: 'Soup',
    grams: 300,
    kcal,
    proteinG: 20,
    fatG: 10,
    carbsG: 50,
    source: 'ai',
    confidence: 0.8,
  });
  const addMeal = async (localDate: string, as = t.cookie, kcal = 500) =>
    (await (
      await call(
        'POST',
        '/meals',
        {
          clientId: randomUUID(),
          // A meal of today is eaten now: a later hour would be refused.
          eatenAt:
            localDate === TODAY
              ? new Date().toISOString()
              : `${localDate}T08:00:00.000Z`,
          tzOffsetMin:
            localDate === TODAY ? -new Date().getTimezoneOffset() : 0,
          localDate,
          mealType: 'lunch',
          items: [item(kcal)],
        },
        as,
      )
    ).json()) as Meal;
  const create = (body: Record<string, unknown> = {}, as = t.cookie) =>
    call(
      'POST',
      '/reports',
      {
        from: FROM,
        to: TODAY,
        today: TODAY,
        useProfile: false,
        locale: 'en',
        ...body,
      },
      as,
    );
  const read = async (id: number, as = t.cookie) =>
    (await (
      await call('GET', `/reports/${id}`, undefined, as)
    ).json()) as ReportResponse;
  const list = async (as = t.cookie) =>
    (
      (await (await call('GET', '/reports', undefined, as)).json()) as {
        reports: ReportListItem[];
      }
    ).reports;
  // Lets the background call settle.
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const meals = [];
  for (const d of [-6, -4, -2]) meals.push(await addMeal(addDays(TODAY, d)));
  return { ...t, call, item, addMeal, create, read, list, flush, meals };
}

describe('reports (ADR-0030 §2–3)', () => {
  it('stores a pending snapshot, answers 202 and fills the text in the background', async () => {
    const t = await setup();
    const res = await t.create();
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: number };
    await t.flush();
    const report = await t.read(id);
    expect(report).toMatchObject({
      from: FROM,
      to: TODAY,
      status: 'ready',
      error: null,
      text: TEXT,
      stale: false,
      // "Data in the report" is on by default; the request's useProfile is ignored (ADR-0059 §2).
      useProfile: true,
    });
    expect(report.data.v).toBe(2);
    expect(report.data.summary.daysWithMeals).toBe(3);
    // 500 kcal a day, no sex in the profile: the 1500 floor (AC-3.5).
    expect(report.data.lowIntake).toBe(true);
    expect(review.fn).toHaveBeenCalledWith(expect.anything(), report.data, {
      locale: 'en',
      useProfile: true,
      useWeight: true,
      useBody: true,
      profile: expect.objectContaining({ sex: null }),
      // The dishes' macros reach the review only (ADR-0059 §3).
      meals: expect.arrayContaining([
        expect.objectContaining({
          items: [expect.objectContaining({ proteinG: expect.any(Number) })],
        }),
      ]),
      weighings: expect.any(Array),
      activity: null,
      signal: expect.any(AbortSignal),
    });
    // The report names who wrote the text (OCT-153 2.2).
    expect(report).toMatchObject({
      provider: expect.any(String),
      model: expect.any(String),
    });
    expect(await t.list()).toEqual([
      expect.objectContaining({
        id,
        averageKcal: 500,
        status: 'ready',
        stale: false,
      }),
    ]);
  });

  it('checks the period, days, AI, running call and limit in that order', async () => {
    const t = await setup();
    const code = async (res: Response) => [
      res.status,
      ((await res.json()) as { error: { code: string } }).error.code,
    ];
    expect(await code(await t.create({ from: addDays(TODAY, -1) }))).toEqual([
      422,
      'invalid_period',
    ]);
    expect(await code(await t.create({ from: addDays(TODAY, -92) }))).toEqual([
      422,
      'invalid_period',
    ]);
    expect(
      await code(await t.create({ to: addDays(TODAY, 1), today: TODAY })),
    ).toEqual([422, 'invalid_period']);
    expect(
      await code(
        await t.create({ today: addDays(TODAY, 3), to: addDays(TODAY, 3) }),
      ),
    ).toEqual([422, 'invalid_period']);
    expect(await code(await t.create({ from: addDays(TODAY, -3) }))).toEqual([
      422,
      'report_too_few_days',
    ]);

    const pending = deferred();
    review.fn.mockReturnValueOnce(pending.promise);
    expect((await t.create()).status).toBe(202);
    expect(await code(await t.create())).toEqual([429, 'too_many_attempts']);
    pending.resolve(TEXT);
    await t.flush();

    t.db
      .prepare(
        "INSERT OR REPLACE INTO report_usage SELECT id, ?, 10 FROM users WHERE email = 'admin@example.com'",
      )
      .run(TODAY);
    expect(await code(await t.create())).toEqual([429, 'report_limit_reached']);
    // The counter lives in the database, so a restarted app keeps it.
    const restarted = createApp({
      config: t.config,
      db: t.db,
      ai: t.ai,
      secrets: t.secrets,
    });
    const again = await restarted.request('/api/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: t.cookie },
      body: JSON.stringify({
        from: FROM,
        to: TODAY,
        today: TODAY,
        useProfile: false,
        locale: 'en',
      }),
    });
    expect(await code(again)).toEqual([429, 'report_limit_reached']);
  });

  it('answers 409 without AI', async () => {
    const t = await setup(null as never);
    const res = await t.create();
    expect(res.status).toBe(409);
    expect(t.db.prepare('SELECT COUNT(*) FROM reports').pluck().get()).toBe(0);
  });

  it('lets only one of two concurrent requests through', async () => {
    const t = await setup();
    review.fn.mockReturnValue(new Promise(() => {}));
    const statuses = (await Promise.all([t.create(), t.create()])).map(
      (r) => r.status,
    );
    expect(statuses.sort()).toEqual([202, 429]);
  });

  it('counts a call when the provider is asked, not when refused', async () => {
    const t = await setup();
    const count = () =>
      t.db.prepare('SELECT SUM(count) FROM report_usage').pluck().get();
    await t.create({ from: addDays(TODAY, -1) });
    expect(count()).toBe(null);
    review.fn.mockRejectedValueOnce(new Error('boom'));
    await t.create();
    await t.flush();
    await t.create();
    await t.flush();
    expect(count()).toBe(2);
  });

  it('marks a failed call, hides it from the list and drops it on the next POST', async () => {
    const t = await setup();
    review.fn.mockRejectedValueOnce(new Error('network down'));
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    expect(await t.read(id)).toMatchObject({
      status: 'failed',
      error: 'ai_unavailable',
      text: null,
    });
    expect(await t.list()).toEqual([]);
    expect((await t.create()).status).toBe(202);
    expect((await t.call('GET', `/reports/${id}`)).status).toBe(404);
  });

  it('keeps the old text when a regeneration fails, and a new POST keeps the report', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    await t.call('PATCH', `/meals/${t.meals[0]!.id}`, { items: [t.item(900)] });
    review.fn.mockRejectedValueOnce(new Error('network down'));
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    expect(await t.read(id)).toMatchObject({
      status: 'ready',
      error: 'ai_unavailable',
      text: TEXT,
      stale: true,
    });
    expect((await t.list()).map((r) => r.id)).toEqual([id]);
    expect((await t.create()).status).toBe(202);
    await t.flush();
    expect((await t.read(id)).text).toEqual(TEXT);
  });

  it('keeps the old text when the server restarts during a regeneration', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const pending = deferred();
    review.fn.mockReturnValueOnce(pending.promise);
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    expect(await t.read(id)).toMatchObject({ status: 'pending', text: TEXT });
    failPendingReports(t.db);
    // The late answer of the old process does not overwrite the restored report.
    pending.resolve({ ...TEXT, toTry: ['late'] });
    await t.flush();
    expect(await t.read(id)).toMatchObject({
      status: 'ready',
      error: 'ai_unavailable',
      text: TEXT,
    });
  });

  it('turns stale when a meal of the period changes, not one outside it', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    await t.addMeal(addDays(TODAY, -10));
    expect((await t.read(id)).stale).toBe(false);
    const patched = await t.call('PATCH', `/meals/${t.meals[0]!.id}`, {
      items: [t.item(900)],
    });
    expect(patched.status).toBe(200);
    expect((await t.read(id)).stale).toBe(true);
    expect((await t.list())[0]!.stale).toBe(true);

    // Regenerating takes a new snapshot in the same row.
    const res = await t.call('POST', `/reports/${id}/regenerate`, {
      today: TODAY,
    });
    expect(res.status).toBe(202);
    await t.flush();
    expect(await t.read(id)).toMatchObject({ status: 'ready', stale: false });
    expect(t.db.prepare('SELECT COUNT(*) FROM reports').pluck().get()).toBe(1);
  });

  it('counts drinks with the water module off and on; only drinks with kcal turn the report stale (ADR-0086)', async () => {
    const t = await setup();
    const log = async (kcal: number, ml: number, date = TODAY) => {
      const { id } = (await (
        await t.call('POST', '/drinks', {
          name: `Drink ${kcal} ${ml}`,
          illustration: 'coffee',
          kcal,
          proteinG: 0,
          fatG: 0,
          carbsG: kcal / 4,
          countsWater: false,
        })
      ).json()) as { id: number };
      const clientId = randomUUID();
      const res = await t.call('POST', '/drink-entries', {
        clientId,
        date,
        takenAt: `${date}T09:00:00.000Z`,
        drinkKey: `custom:${id}`,
        ml,
      });
      expect(res.status).toBe(201);
      return clientId;
    };
    const eaten = addDays(TODAY, -4);
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const { drinks: none } = reportInput(t.db, 1, FROM, TODAY, TODAY).input;
    expect(none).toEqual([]);

    // Water and a drink outside the period change nothing.
    await log(0, 300);
    await log(50, 200, addDays(TODAY, -10));
    expect((await t.read(id)).stale).toBe(false);

    const entry = await log(60, 250, eaten);
    expect((await t.read(id)).stale).toBe(true);
    const regenerate = async () => {
      const path = `/reports/${id}/regenerate`;
      expect((await t.call('POST', path, { today: TODAY })).status).toBe(202);
      await t.flush();
      const report = await t.read(id);
      expect(report.stale).toBe(false);
      return report.data;
    };
    const day = (data: ReportResponse['data']) =>
      data.days.find((d) => d.date === eaten)!.kcal;
    let data = await regenerate();
    expect(day(data)).toBe(650);
    expect(data.mealTimes.drinks).toBe(50);
    expect(data.summary.average!.kcal).toBe(550);

    const path = `/drink-entries/${entry}`;
    expect((await t.call('PATCH', path, { ml: 500 })).status).toBe(200);
    expect((await t.read(id)).stale).toBe(true);
    data = await regenerate();
    expect(day(data)).toBe(800);

    // The module was off so far; on, nothing changes.
    t.db.prepare('UPDATE users SET water_enabled = 1').run();
    expect((await t.read(id)).stale).toBe(false);
    expect(day(await regenerate())).toBe(800);

    expect((await t.call('DELETE', path)).status).toBe(204);
    expect((await t.read(id)).stale).toBe(true);
    expect(day(await regenerate())).toBe(500);
  });

  it('counts a dish with parts once, for the AI too; taking it apart turns the report stale (ADR-0084 §9)', async () => {
    const t = await setup();
    const part = (name: string, kcal: number) => ({
      ...t.item(kcal),
      name,
      partOf: { id: 'x', name: 'Siomay' },
    });
    const items = [part('Tofu', 400), part('Egg', 200)];
    const patch = (body: unknown[]) =>
      t.call('PATCH', `/meals/${t.meals[0]!.id}`, { items: body });
    expect((await patch(items)).status).toBe(200);
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const report = await t.read(id);
    expect(report.stale).toBe(false);
    const siomay = report.data.dishes.frequent.find((d) => d.name === 'Siomay');
    expect(siomay).toMatchObject({ times: 1, totalKcal: 600 });
    const sent = JSON.stringify([report.data, review.fn.mock.lastCall]);
    expect(sent).toContain('Siomay');
    expect(sent).not.toMatch(/Tofu|Egg/);

    const apart = items.map((i) => ({ ...i, partOf: null }));
    expect((await patch(apart)).status).toBe(200);
    expect((await t.read(id)).stale).toBe(true);
  });

  it('takes "Data in the report" from the account, whatever the request says (ADR-0059 §2)', async () => {
    const t = await setup();
    expect(
      (await t.call('PUT', `/weighings/${FROM}`, { weightKg: 70 })).status,
    ).toBe(200);
    const on = (await (await t.create({ useProfile: false })).json()) as {
      id: number;
    };
    await t.flush();
    expect((await t.read(on.id)).data.weight).not.toBeNull();

    expect(
      (
        await t.call('PATCH', '/account/settings', {
          reportWeight: false,
          reportProfile: false,
        })
      ).status,
    ).toBe(200);
    // A flag change alone does not turn a report stale.
    expect((await t.read(on.id)).stale).toBe(false);
    // An old client still sends useProfile: true.
    const res = await t.create({ useProfile: true });
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: number };
    await t.flush();
    const report = await t.read(id);
    expect(report).toMatchObject({ status: 'ready', useProfile: false });
    expect(report.data.weight).toBeNull();
    expect(review.fn).toHaveBeenLastCalledWith(
      expect.anything(),
      report.data,
      expect.objectContaining({ useProfile: false, useWeight: false }),
    );
    // Without "Weight" a new weighing is not a diary change.
    expect(
      (await t.call('PUT', `/weighings/${TODAY}`, { weightKg: 69 })).status,
    ).toBe(200);
    expect((await t.read(id)).stale).toBe(false);

    // Regenerating applies the flags as they are now.
    await t.call('PATCH', '/account/settings', { reportProfile: true });
    await t.call('POST', `/reports/${on.id}/regenerate`, { today: TODAY });
    await t.flush();
    const again = await t.read(on.id);
    expect(again).toMatchObject({ useProfile: true });
    expect(again.data.weight).toBeNull();
  });

  it('reads "Body composition" on POST and regenerate; only with "Weight" (ADR-0065 §5)', async () => {
    const t = await setup();
    await t.call('PUT', `/weighings/${FROM}`, { weightKg: 70, bodyFatPct: 25 });
    await t.call('PUT', `/weighings/${TODAY}`, { weightKg: 69 });
    const sent = () => review.fn.mock.lastCall![2];
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    expect(sent()).toMatchObject({
      useBody: true,
      weighings: [
        { date: FROM, weightKg: 70, bodyFatPct: 25 },
        { date: TODAY, weightKg: 69 },
      ],
    });

    await t.call('PATCH', '/account/settings', { reportBody: false });
    // The switch alone does not turn a report stale; a fat change does.
    expect((await t.read(id)).stale).toBe(false);
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    expect(sent()).toMatchObject({ useBody: false });
    expect(JSON.stringify(sent().weighings)).not.toMatch(/bodyFatPct/);
    await t.call('PUT', `/weighings/${FROM}`, { weightKg: 70, bodyFatPct: 24 });
    expect((await t.read(id)).stale).toBe(true);

    // E-3.1: "Weight" off, "Body composition" on: no fat at all.
    await t.call('PATCH', '/account/settings', {
      reportWeight: false,
      reportBody: true,
    });
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    expect(sent()).toMatchObject({ useBody: false, weighings: [] });
    expect((await t.read(id)).data.weightBlock).toEqual({
      verdict: 'none',
      why: 'off',
    });
  });

  it('an unfinished today does not make the intake low (OCT-1494)', async () => {
    const t = await setup();
    // With the three days of 500 kcal: 1525 a day, 1260 together with today.
    await t.addMeal(addDays(TODAY, -5), t.cookie, 4600);
    await t.addMeal(TODAY, t.cookie, 200);
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const { data } = await t.read(id);
    expect(data.summary.average!.kcal).toBe(1260);
    expect(data.lowIntake).toBe(false);
    expect(review.fn.mock.lastCall![1]).toMatchObject({ lowIntake: false });
  });

  it('keeps activity in the snapshot, out of the hash, and drops it with the switch (ADR-0079 §3)', async () => {
    const t = await setup();
    const put = (days: unknown[]) => t.call('PUT', '/energy', { days });
    const run = (start: number, n: number, activeKcal: number) =>
      Array.from({ length: n }, (_, i) => ({
        date: addDays(TODAY, start + i),
        activeKcal,
        final: true,
      }));
    await put(run(-34, 28, 400));
    await put([
      ...run(-6, 5, 300),
      // Unfinished: not counted.
      { date: addDays(TODAY, -1), activeKcal: 9000 },
    ]);
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const read = await t.read(id);
    // The meals are far below the safe floor, so there are numbers and nothing else.
    expect(read.data).toMatchObject({
      lowIntake: true,
      activity: {
        level: 'dropped',
        days: 5,
        of: 6,
        averageKcal: 300,
        usualKcal: 400,
        step: null,
      },
    });
    expect(JSON.stringify(read.data)).not.toContain('activity.dropped');

    // E-10: later days never turn the report stale.
    await put(run(-1, 1, 310));
    expect((await t.read(id)).stale).toBe(false);

    // Deleted days are not counted.
    await t.call('DELETE', '/energy');
    const { input } = reportInput(t.db, 1, FROM, TODAY, TODAY);
    expect(input.activity?.energy).toEqual([]);

    await put(run(-6, 5, 300));
    await t.call('PATCH', '/account/settings', { reportActivity: false });
    expect((await t.read(id)).stale).toBe(false);
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    expect((await t.read(id)).data).toMatchObject({ activity: null });
  });

  it('"Weight" off: the weighings only reach the activity rules, not the hash (E-12)', async () => {
    const t = await setup();
    await t.call('PATCH', '/account/settings', { reportWeight: false });
    const before = reportInput(t.db, 1, FROM, TODAY, TODAY).hash;
    await t.call('PUT', `/weighings/${FROM}`, { weightKg: 71.37 });
    const after = reportInput(t.db, 1, FROM, TODAY, TODAY);
    expect(after.hash).toBe(before);
    expect(after.weighings).toEqual([]);
    expect(after.input.activity?.weighings).toHaveLength(1);
  });

  it('no weight verdict when the plan cannot be calculated; an old snapshot is cleaned on reading (OCT-971)', async () => {
    const t = await setup();
    t.db
      .prepare(
        "INSERT INTO profiles (user_id, goal, updated_at) VALUES (1, 'lose', 1)",
      )
      .run();
    for (const [d, weightKg] of [
      [-13, 81.1],
      [-6, 80.5],
      [-3, 80.2],
      [0, 80],
    ] as const)
      await t.call('PUT', `/weighings/${addDays(TODAY, d)}`, { weightKg });
    // A week of weighings needs the period from the base weighing on.
    const { id } = (await (
      await t.create({ from: addDays(TODAY, -13) })
    ).json()) as { id: number };
    await t.flush();
    const report = await t.read(id);
    expect(report.data.weight).toMatchObject({
      few: false,
      verdict: null,
      planKgPerWeek: null,
    });
    expect(report.data).toMatchObject({
      weightBlock: { verdict: 'none', why: 'no_pace' },
    });

    const old = structuredClone(report.data);
    Object.assign(old.weight!, {
      planKgPerWeek: 0,
      verdict: 'faster',
      fastWarn: true,
    });
    Object.assign(old, {
      weightBlock: { verdict: 'faster' },
      takeaway: 'weight',
    });
    t.db
      .prepare('UPDATE reports SET data = ? WHERE id = ?')
      .run(JSON.stringify(old), id);
    expect((await t.read(id)).data).toEqual(report.data);
  });

  it('turns stale when a meal of the period or a weighing is deleted', async () => {
    const t = await setup();
    expect(
      (await t.call('PUT', `/weighings/${FROM}`, { weightKg: 70 })).status,
    ).toBe(200);
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    expect((await t.list())[0]!.stale).toBe(false);
    expect((await t.call('DELETE', `/weighings/${FROM}`)).status).toBe(200);
    expect((await t.read(id)).stale).toBe(true);

    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    expect((await t.read(id)).stale).toBe(false);
    expect((await t.call('DELETE', `/meals/${t.meals[1]!.id}`)).status).toBe(
      204,
    );
    expect((await t.list())[0]!.stale).toBe(true);
  });

  it('stays fresh after a write that leaves the hashed diary as it was', async () => {
    const t = await setup();
    await t.create();
    await t.flush();
    // Same dishes: the rev moves, the hash does not.
    const patched = await t.call('PATCH', `/meals/${t.meals[0]!.id}`, {
      items: [t.item(500)],
    });
    expect(patched.status).toBe(200);
    expect((await t.list())[0]!.stale).toBe(false);
  });

  it('answers from the stored check while the fingerprint holds (OCT-774)', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    // A stored answer the hash would contradict shows the hash is not recomputed.
    t.db.prepare('UPDATE reports SET stale = 1 WHERE id = ?').run(id);
    expect((await t.list())[0]!.stale).toBe(true);
    expect((await t.read(id)).stale).toBe(true);
    // A write outside the period leaves it; one inside moves it and the hash is checked again.
    await t.addMeal(addDays(TODAY, -10));
    expect((await t.read(id)).stale).toBe(true);
    await t.call('PATCH', `/meals/${t.meals[0]!.id}`, { items: [t.item(500)] });
    expect((await t.read(id)).stale).toBe(false);
  });

  it('stays fresh when only the norm changes, not the diary', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const put = await t.call('PUT', '/profile', {
      profile: {
        // No weight: saving one would log a weighing inside the period, a real diary change.
        sex: 'female',
        birthDate: '1991-01-01',
        heightCm: 165,
        weightKg: null,
        activity: 'light',
        goal: 'lose',
        targetWeightKg: 60,
        deadline: addDays(TODAY, 90),
      },
      manual: { kcal: 1800, proteinPct: 20, fatPct: 30, carbsPct: 50 },
    });
    expect(put.status).toBe(200);
    expect((await t.read(id)).stale).toBe(false);
  });

  it("dates the profile change in the user's zone (AC-2.9)", async () => {
    const t = await setup();
    // 2026-11-30 22:30 UTC is 1 December in Moscow and still 30 November in New York.
    t.db
      .prepare('INSERT INTO profiles (user_id, updated_at) VALUES (1, ?)')
      .run(Date.parse('2026-11-30T22:30:00Z'));
    const changed = (zone: string, from: string) => {
      t.db.prepare('UPDATE users SET time_zone = ? WHERE id = 1').run(zone);
      return reportInput(t.db, 1, from, '2026-12-07', '2026-12-07').input
        .profileUpdatedOn;
    };
    expect(changed('Europe/Moscow', '2026-12-01')).toBe('2026-12-01');
    expect(changed('America/New_York', '2026-12-01')).toBe('2026-11-30');
  });

  it('dates the text by its last generation', async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const first = await t.read(id);
    expect(first.updatedAt).toBeGreaterThanOrEqual(first.createdAt);
    t.db
      .prepare('UPDATE reports SET created_at = 0, updated_at = 0 WHERE id = ?')
      .run(id);
    await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    await t.flush();
    const again = await t.read(id);
    expect(again.createdAt).toBe(0);
    expect(again.updatedAt).toBeGreaterThan(0);
    expect((await t.list())[0]!.updatedAt).toBe(again.updatedAt);
  });

  it('regenerates a failed report, 429 on a pending one', async () => {
    const t = await setup();
    review.fn.mockRejectedValueOnce(new Error('down'));
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const pending = deferred();
    review.fn.mockReturnValueOnce(pending.promise);
    const retry = () =>
      t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
    expect((await retry()).status).toBe(202);
    expect((await t.read(id)).status).toBe('pending');
    expect((await retry()).status).toBe(429);
    pending.resolve(TEXT);
    await t.flush();
    expect(await t.read(id)).toMatchObject({ status: 'ready', text: TEXT });
  });

  it('deletes and cancels: the call is aborted, the lock is freed at once; idempotent', async () => {
    const t = await setup();
    const pending = deferred();
    review.fn.mockReturnValueOnce(pending.promise);
    const { id } = (await (await t.create()).json()) as { id: number };
    const { signal } = review.fn.mock.calls[0]![2] as { signal: AbortSignal };
    expect(signal.aborted).toBe(false);
    expect((await t.call('DELETE', `/reports/${id}`)).status).toBe(204);
    expect(signal.aborted).toBe(true);
    expect(t.db.prepare('SELECT COUNT(*) FROM reports').pluck().get()).toBe(0);
    expect((await t.call('DELETE', `/reports/${id}`)).status).toBe(204);
    // The call has not ended, yet the next report starts.
    const next = deferred();
    review.fn.mockReturnValueOnce(next.promise);
    expect((await t.create()).status).toBe(202);
    // The abandoned call ends late: it writes nothing and keeps the new run's lock.
    pending.reject(new Error('aborted'));
    await t.flush();
    expect((await t.create()).status).toBe(429);
    next.resolve(TEXT);
    await t.flush();
    expect(t.db.prepare('SELECT status FROM reports').pluck().all()).toEqual([
      'ready',
    ]);
  });

  it("deleting another user's report does not stop the call", async () => {
    const t = await setup();
    const pending = deferred();
    review.fn.mockReturnValueOnce(pending.promise);
    const { id } = (await (await t.create()).json()) as { id: number };
    const other = await t.signIn('b@example.com');
    await t.call('DELETE', `/reports/${id}`, undefined, other);
    const { signal } = review.fn.mock.calls[0]![2] as { signal: AbortSignal };
    expect(signal.aborted).toBe(false);
    expect((await t.create()).status).toBe(429);
    pending.resolve(TEXT);
    await t.flush();
    expect((await t.read(id)).status).toBe('ready');
  });

  it("hides another user's reports", async () => {
    const t = await setup();
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    const other = await t.signIn('b@example.com');
    expect(
      (await t.call('GET', `/reports/${id}`, undefined, other)).status,
    ).toBe(404);
    expect(
      (
        await t.call(
          'POST',
          `/reports/${id}/regenerate`,
          { today: TODAY },
          other,
        )
      ).status,
    ).toBe(404);
    expect(await t.list(other)).toEqual([]);
    await t.call('DELETE', `/reports/${id}`, undefined, other);
    expect((await t.read(id)).status).toBe('ready');
  });

  it('fails pending reports at startup', async () => {
    const t = await setup();
    review.fn.mockReturnValueOnce(new Promise(() => {}));
    const { id } = (await (await t.create()).json()) as { id: number };
    failPendingReports(t.db);
    expect(await t.read(id)).toMatchObject({
      status: 'failed',
      error: 'ai_unavailable',
    });
  });

  it('goes with the account', async () => {
    const t = await setup();
    await t.create();
    await t.flush();
    expect(t.db.pragma('foreign_keys', { simple: true })).toBe(1);
    t.db.prepare("DELETE FROM users WHERE email = 'admin@example.com'").run();
    expect(t.db.prepare('SELECT COUNT(*) FROM reports').pluck().get()).toBe(0);
    expect(
      t.db.prepare('SELECT COUNT(*) FROM report_usage').pluck().get(),
    ).toBe(0);
  });
});

describe('report model (ADR-0059 §5)', () => {
  const ready = async (t: Awaited<ReturnType<typeof setup>>) => {
    const { id } = (await (await t.create()).json()) as { id: number };
    await t.flush();
    return t.read(id);
  };
  const withReportModel = async (t: Awaited<ReturnType<typeof setup>>) => {
    const active = t.ai.current()!;
    await t.ai.apply(
      { ...active.settings, reportModel: 'report-1' },
      active.model,
    );
    return active.model;
  };

  it('writes with the photo model without a report model', async () => {
    const t = await setup();
    const report = await ready(t);
    expect((review.fn.mock.calls[0][0] as AiCall).model).toBe(
      t.ai.current()!.model,
    );
    expect(report.model).toBe('vision-1');
  });

  it('writes with the report model; photos stay on the photo model', async () => {
    const t = await setup();
    const primary = await withReportModel(t);
    const report = await ready(t);
    const used = (review.fn.mock.calls[0][0] as AiCall).model;
    expect(used).not.toBe(primary);
    expect(used.modelId).toBe('report-1');
    expect(report.model).toBe('report-1');
    const user = t.db
      .prepare("SELECT id, role FROM users WHERE role = 'admin'")
      .get() as { id: number; role: 'admin' };
    expect(await t.ai.forUser(user)!.build()).toBe(primary);
  });

  it('a failing report model goes to the fallback, which is written; the photo model is not paused', async () => {
    const t = await setup();
    const primary = await withReportModel(t);
    const spare = new MockLanguageModelV4({ modelId: 'spare-1' });
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'spare-1',
        apiKey: undefined,
        baseUrl: undefined,
        source: 'env',
      },
      spare,
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    review.fn.mockImplementation((call: AiCall) =>
      callModel(
        call,
        {
          op: 'period_review',
          promptVersion: 1,
          timeoutMs: 1000,
          logExtra: () => '',
        },
        async (_, model) => {
          if (model.modelId !== spare.modelId) throw apiError(503);
          return TEXT;
        },
      ),
    );
    const report = await ready(t);
    expect(report).toMatchObject({ status: 'ready', model: 'spare-1' });
    expect(primaryPause(primary)).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("the provider's limit gives the call back (ADR-0077)", () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    // The real call path over the model of the test: retries, fallback and error codes.
    review.fn.mockImplementation((call: AiCall) =>
      callModel(
        call,
        {
          op: 'period_review',
          promptVersion: 1,
          timeoutMs: 1000,
          logExtra: () => '',
        },
        async (abortSignal, model) => {
          const { text } = await generateText({
            model,
            prompt: 'x',
            maxRetries: 0,
            abortSignal,
          });
          return JSON.parse(text) as ReviewText;
        },
      ),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const start = async (model: ReturnType<typeof mockModel>) => {
    const t = await setup(model);
    const count = (date = TODAY) =>
      t.db
        .prepare('SELECT count FROM report_usage WHERE date = ?')
        .pluck()
        .get(date);
    const settled = async (id: number) => {
      await vi.waitFor(async () =>
        expect((await t.read(id)).status).not.toBe('pending'),
      );
      return t.read(id);
    };
    const create = async () =>
      ((await (await t.create()).json()) as { id: number }).id;
    const regenerate = async (id: number) => {
      const res = await t.call('POST', `/reports/${id}/regenerate`, {
        today: TODAY,
      });
      expect(res.status).toBe(202);
      return settled(id);
    };
    return { ...t, count, settled, create, regenerate };
  };

  it('429: failed with the code, one model call, not counted; the next try writes the text', async () => {
    const model = mockModel(apiError(429), TEXT);
    const t = await start(model);
    const id = await t.create();
    expect(await t.settled(id)).toMatchObject({
      status: 'failed',
      error: 'ai_quota_exceeded',
    });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(t.count()).toBe(0);
    expect(await t.regenerate(id)).toMatchObject({
      status: 'ready',
      error: null,
      text: TEXT,
    });
    expect(t.count()).toBe(1);
  });

  it('503: counted', async () => {
    const t = await start(mockModel(apiError(503), apiError(503)));
    expect(await t.settled(await t.create())).toMatchObject({
      status: 'failed',
      error: 'ai_unavailable',
    });
    expect(t.count()).toBe(1);
  });

  it('both models at the limit: the same code, one call each', async () => {
    const model = mockModel(apiError(429));
    const spare = mockModel(apiError(429));
    const t = await start(model);
    await t.ai.applyFallback(
      {
        provider: 'openai-compatible',
        model: 'spare-1',
        apiKey: undefined,
        baseUrl: undefined,
        source: 'env',
      },
      spare,
    );
    expect(await t.settled(await t.create())).toMatchObject({
      status: 'failed',
      error: 'ai_quota_exceeded',
    });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(spare.doGenerateCalls).toHaveLength(1);
    expect(t.count()).toBe(0);
  });

  it('429 on a regeneration keeps the old text next to the code', async () => {
    const t = await start(mockModel(TEXT, apiError(429)));
    const id = await t.create();
    await t.settled(id);
    expect(await t.regenerate(id)).toMatchObject({
      status: 'ready',
      error: 'ai_quota_exceeded',
      text: TEXT,
    });
    expect(t.count()).toBe(1);
  });

  it('gives the call back to the day it was counted on, even for a deleted report', async () => {
    const pending = deferred();
    const t = await start(mockModel());
    review.fn.mockReturnValueOnce(pending.promise);
    const id = await t.create();
    expect(t.count()).toBe(1);
    t.db.prepare('DELETE FROM reports WHERE id = ?').run(id);
    const tomorrow = addDays(TODAY, 1);
    t.db
      .prepare(
        'INSERT INTO report_usage SELECT user_id, ?, 4 FROM report_usage',
      )
      .run(tomorrow);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    pending.reject(new ApiError(429, 'ai_quota_exceeded'));
    await t.flush();
    expect(t.count()).toBe(0);
    expect(t.count(tomorrow)).toBe(4);
  });
});

describe('activity in the request (ADR-0079 §5)', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const real =
      await vi.importActual<typeof import('../ai/report.js')>(
        '../ai/report.js',
      );
    review.fn.mockImplementation(real.periodReview);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const ANSWER: ReviewAnswerV2 = {
    v: 2,
    takeaway: 'Logged.',
    weight: null,
    good: [
      { ref: { days: [addDays(TODAY, -2)] }, text: 'Logged.', step: null },
    ],
    improve: [],
    gaps: [],
  };
  const energy = (start: number, n: number, activeKcal: number) =>
    Array.from({ length: n }, (_, i) => ({
      date: addDays(TODAY, start + i),
      activeKcal,
      final: true,
    }));

  const start = async (
    model: ReturnType<typeof mockModel>,
    { days = energy(-6, 5, 347), extraMeals = 3 } = {},
  ) => {
    const t = await setup(model);
    // Above the safe floor: 2000 kcal on each day with meals.
    for (let i = 0; i < extraMeals; i++)
      for (const d of [-6, -4, -2]) await t.addMeal(addDays(TODAY, d));
    // At most 31 days a request.
    for (const part of [energy(-34, 28, 477), days])
      await t.call('PUT', '/energy', { days: part });
    const allow = (activity: 0 | 1 | null) =>
      t.db.prepare('UPDATE ai_consents SET activity = ?').run(activity);
    const settled = async (id: number) => {
      await vi.waitFor(async () =>
        expect((await t.read(id)).status).not.toBe('pending'),
      );
      return t.read(id);
    };
    const make = async () => {
      const { id } = (await (await t.create()).json()) as { id: number };
      await settled(id);
      return id;
    };
    const again = async (id: number) => {
      await t.call('POST', `/reports/${id}/regenerate`, { today: TODAY });
      return settled(id);
    };
    const mark = (id: number) =>
      t.db
        .prepare('SELECT use_activity FROM reports WHERE id = ?')
        .pluck()
        .get(id);
    return { ...t, allow, make, again, mark };
  };
  /** Everything of the last call that goes to the provider: system, message and answer schema. */
  const request = (model: ReturnType<typeof mockModel>) => {
    const { prompt, responseFormat } = model.doGenerateCalls.at(-1)!;
    return JSON.stringify({ prompt, responseFormat });
  };
  /** The same report of a user without any activity data. */
  const plainRequest = async (extraMeals = 3) => {
    const model = mockModel(ANSWER);
    const t = await start(model, { extraMeals });
    t.db.exec('DELETE FROM energy_days');
    await t.make();
    await t.cleanup();
    return request(model);
  };

  it('goes only when allowed; the mark follows the text that was written', async () => {
    const model = mockModel(ANSWER, apiError(429), ANSWER, ANSWER);
    const t = await start(model);
    t.allow(1);
    const id = await t.make();
    expect(request(model)).toMatch(/347/);
    expect(request(model)).toMatch(/477/);
    expect(t.mark(id)).toBe(1);

    // A failed regeneration keeps the old text and its mark.
    t.allow(0);
    expect(await t.again(id)).toMatchObject({ error: 'ai_quota_exceeded' });
    expect(t.mark(id)).toBe(1);

    expect(await t.again(id)).toMatchObject({ status: 'ready', error: null });
    expect(request(model)).not.toMatch(/347|477|activ/i);
    expect(t.mark(id)).toBe(0);

    t.allow(1);
    await t.again(id);
    expect(t.mark(id)).toBe(1);
  });

  it.each([
    ['no answer', null, {}],
    ['a refusal', 0, {}],
    ['few days', 1, { days: energy(-6, 2, 347) }],
    ['a gap', 1, { days: energy(-6, 5, 47) }],
    ['a low intake', 1, { extraMeals: 0 }],
  ] as const)(
    '%s: the request is the one without activity',
    async (_, allowed, options) => {
      const model = mockModel(ANSWER);
      const t = await start(model, options as Parameters<typeof start>[1]);
      t.allow(allowed);
      const id = await t.make();
      // The report itself has it.
      expect((await t.read(id)).data).toMatchObject({
        activity: { days: expect.any(Number) },
      });
      expect(t.mark(id)).toBe(0);
      await t.cleanup();
      cleanup = undefined;
      const got = request(model);
      expect(got).not.toMatch(/activ/i);
      expect(got).toBe(
        await plainRequest('extraMeals' in options ? options.extraMeals : 3),
      );
      cleanup = undefined;
    },
  );

  it('the switch of the report and a fallback without permission keep it back', async () => {
    const model = mockModel(ANSWER, ANSWER, ANSWER);
    const t = await start(model);
    t.allow(1);
    await t.call('PATCH', '/account/settings', { reportActivity: false });
    const id = await t.make();
    expect(request(model)).not.toMatch(/347|activ/i);
    expect(t.mark(id)).toBe(0);

    await t.call('PATCH', '/account/settings', { reportActivity: true });
    await t.ai.applyFallback(
      {
        provider: 'openai',
        model: 'spare-1',
        apiKey: 'k',
        baseUrl: undefined,
        source: 'env',
      },
      mockModel(),
    );
    // The spare model may be asked, but activity was not allowed for it.
    t.db.exec(
      "INSERT INTO ai_consents (user_id, provider_key, granted_at) SELECT id, 'openai', 0 FROM users",
    );
    await t.again(id);
    expect(model.doGenerateCalls).toHaveLength(2);
    expect(request(model)).not.toMatch(/347|activ/i);
    expect(t.mark(id)).toBe(0);

    t.allow(1);
    await t.again(id);
    expect(request(model)).toMatch(/347/);
    expect(t.mark(id)).toBe(1);
  });
});
