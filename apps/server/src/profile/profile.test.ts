import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_DIET, type Profile } from '@oct/shared';
import { ensureAdmin } from '../auth/admin.js';
import { hashPassword } from '../auth/password.js';
import { setCookie, testApp } from '../test/app.js';
import { getDailyNorm } from './norm.js';

const PASSWORD = 'Correct-horse-battery-9';
const TODAY = new Date().toLocaleDateString('sv');
const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const EMPTY: Profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
  targetFatPct: null,
};
const FULL: Profile = {
  sex: 'female',
  birthDate: '1991-01-01',
  heightCm: 165,
  weightKg: 70,
  activity: 'light',
  goal: 'lose',
  targetWeightKg: 60,
  deadline: null,
};
const MANUAL = { kcal: 2000, proteinPct: 20, fatPct: 30, carbsPct: 50 };

async function setup() {
  const t = testApp();
  await ensureAdmin(t.config, t.db);
  const call = (method: string, cookie: string, body?: unknown) =>
    t.app.request('/api/profile', {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const signIn = async (email = 'admin@example.com') => {
    const res = await t.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    return setCookie(res, 'oct_session')!.split(';')[0]!;
  };
  const addUser = async (email: string) => {
    const { lastInsertRowid } = t.db
      .prepare(
        "INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES (?, 'user', randomblob(16), 0)",
      )
      .run(email);
    t.db
      .prepare(
        'INSERT INTO passwords (user_id, hash, updated_at) VALUES (?, ?, 0)',
      )
      .run(lastInsertRowid, await hashPassword(PASSWORD));
  };
  const cookie = await signIn();
  const put = (profile: Partial<Profile>, manual: unknown = null) =>
    call('PUT', cookie, { profile: { ...EMPTY, ...profile }, manual });
  const syncRev = () =>
    t.db
      .prepare("SELECT sync_rev FROM users WHERE email = 'admin@example.com'")
      .pluck()
      .get();
  return { ...t, call, signIn, addUser, cookie, put, syncRev };
}

afterEach(() => vi.restoreAllMocks());

describe('GET/PUT /api/profile', () => {
  it('returns an empty profile before the first save', async () => {
    const { call, cookie } = await setup();
    const res = await call('GET', cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      profile: EMPTY,
      manual: null,
      diet: NO_DIET,
      rev: 0,
    });
  });

  it('is 401 without a session', async () => {
    const { call } = await setup();
    expect((await call('GET', '')).status).toBe(401);
    expect(
      (await call('PUT', '', { profile: EMPTY, manual: null })).status,
    ).toBe(401);
  });

  it('saves a partial profile and returns weight without rounding (AC-1.3, AC-0.4a)', async () => {
    const { put, call, cookie, syncRev } = await setup();
    const weightKg = 180 * 0.45359237; // 81.6466266 kg from 180 lb
    const res = await put({ sex: 'male', weightKg });
    expect(res.status).toBe(200);
    const body = {
      profile: { ...EMPTY, sex: 'male', weightKg },
      manual: null,
      diet: NO_DIET,
      rev: syncRev(),
    };
    expect(await res.json()).toEqual(body);
    expect(await (await call('GET', cookie)).json()).toEqual(body);
  });

  it('replaces the whole profile and clears the manual norm with null', async () => {
    const { put, call, cookie, db, syncRev } = await setup();
    await put(FULL, MANUAL);
    expect((await (await call('GET', cookie)).json()).manual).toEqual({
      ...MANUAL,
      adaptiveAt: null,
    });
    await put({ weightKg: 71 });
    expect(await (await call('GET', cookie)).json()).toEqual({
      profile: { ...EMPTY, weightKg: 71 },
      manual: null,
      diet: NO_DIET,
      rev: syncRev(),
    });
    expect(db.prepare('SELECT COUNT(*) FROM profiles').pluck().get()).toBe(1);
  });

  it('keeps adaptiveAt with the manual norm, drops it on a hand edit and with manual: null (ADR-0045 §2)', async () => {
    const { put, call, cookie } = await setup();
    const adaptive = { ...MANUAL, adaptiveAt: TODAY };
    expect((await (await put(FULL, adaptive)).json()).manual).toEqual(adaptive);
    expect((await (await call('GET', cookie)).json()).manual).toEqual(adaptive);
    expect((await (await put(FULL, MANUAL)).json()).manual).toEqual({
      ...MANUAL,
      adaptiveAt: null,
    });
    await put(FULL, adaptive);
    expect((await (await put(FULL, null)).json()).manual).toBeNull();
    expect(
      (await (await put(FULL, MANUAL)).json()).manual.adaptiveAt,
    ).toBeNull();
    expect((await put(FULL, { ...MANUAL, adaptiveAt: 'soon' })).status).toBe(
      400,
    );
  });

  it('bumps rev and users.sync_rev on every save, not on a rejected one', async () => {
    const { put, syncRev } = await setup();
    const first = (await (await put(FULL)).json()).rev;
    expect(first).toBe(syncRev());
    expect(first).toBeGreaterThan(0);
    const second = (await (await put({ ...FULL, weightKg: 69 })).json()).rev;
    // + 2: the new weight is also today's weighing, which takes a rev first (AC-9.10).
    expect(second).toBe(first + 2);
    expect(second).toBe(syncRev());
    expect((await put({ ...FULL, birthDate: addDays(TODAY, 1) })).status).toBe(
      400,
    );
    expect(syncRev()).toBe(second);
  });

  it('drops the check-in goal mark on a new goal or target, keeps it otherwise (OCT-1043)', async () => {
    const { put, db } = await setup();
    const user = () =>
      db
        .prepare(
          "SELECT goal_kept_at_kg AS kept, settings_rev AS rev FROM users WHERE email = 'admin@example.com'",
        )
        .get() as { kept: number | null; rev: number };
    expect((await put(FULL)).status).toBe(200);
    // «Keep going» at the 60 kg target.
    db.prepare(
      "UPDATE users SET goal_kept_at_kg = 60 WHERE email = 'admin@example.com'",
    ).run();
    const { rev } = user();
    expect((await put({ ...FULL, weightKg: 69 })).status).toBe(200);
    expect(user()).toEqual({ kept: 60, rev });
    expect(
      (await put({ ...FULL, goal: 'maintain', targetWeightKg: null })).status,
    ).toBe(200);
    expect(user().kept).toBeNull();
    expect(user().rev).toBeGreaterThan(rev);
    expect((await put(FULL)).status).toBe(200);
    expect(user().kept).toBeNull();
  });

  it('rejects an out-of-range field with its path (AC-1.4)', async () => {
    const { put } = await setup();
    const res = await put({ heightCm: 300 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: 'validation_failed',
        details: [{ path: ['profile', 'heightCm'], code: 'too_big' }],
      },
    });
  });

  it('saves a manual norm without a profile (AC-3.7)', async () => {
    const { put } = await setup();
    const res = await put({}, MANUAL);
    expect(res.status).toBe(200);
    expect((await res.json()).manual).toEqual({ ...MANUAL, adaptiveAt: null });
  });

  it('rejects macro shares that do not sum to 100', async () => {
    const { put } = await setup();
    const res = await put({}, { ...MANUAL, carbsPct: 49 });
    expect(res.status).toBe(400);
    expect((await res.json()).error.details[0].path).toEqual(['manual']);
  });

  it('checks a new deadline, also on the first save', async () => {
    const { put } = await setup();
    const res = await put({ ...FULL, deadline: addDays(TODAY, 7) });
    expect(res.status).toBe(400);
    expect((await res.json()).error.details).toEqual([
      { path: ['profile', 'deadline'], code: 'deadline_too_soon' },
    ]);
    expect((await put({ ...FULL, deadline: addDays(TODAY, 60) })).status).toBe(
      200,
    );
  });

  it('a stored overdue deadline does not block saving a new weight (E-1.8)', async () => {
    const { put, db } = await setup();
    await put({ ...FULL, deadline: addDays(TODAY, 60) });
    db.prepare('UPDATE profiles SET deadline = ?').run(addDays(TODAY, -1));
    const res = await put({
      ...FULL,
      weightKg: 69,
      deadline: addDays(TODAY, -1),
    });
    expect(res.status).toBe(200);
  });

  it('a reached goal does not block saving a new weight (E-1.7)', async () => {
    const { put } = await setup();
    expect((await put(FULL)).status).toBe(200);
    expect((await put({ ...FULL, weightKg: 59 })).status).toBe(200);
    const res = await put({ ...FULL, weightKg: 59, targetWeightKg: 58.5 });
    expect(res.status).toBe(200);
    const bad = await put({ ...FULL, weightKg: 59, targetWeightKg: 65 });
    expect((await bad.json()).error.details).toEqual([
      { path: ['profile', 'targetWeightKg'], code: 'target_not_below_weight' },
    ]);
  });

  it('keeps the body fat goal without the key, clears it with null (ADR-0070 §1)', async () => {
    const { put, call, cookie } = await setup();
    // An older client sends no key.
    const old = { ...EMPTY, targetFatPct: undefined };
    const save = async (p: Partial<Profile>) => {
      const res = await call('PUT', cookie, {
        profile: { ...old, ...p },
        manual: null,
      });
      expect(res.status).toBe(200);
      return (await res.json()).profile.targetFatPct;
    };
    expect(await save({})).toBeNull();
    // Any goal, no target weight.
    expect(await save({ targetFatPct: 15.5 })).toBe(15.5);
    for (const goal of ['maintain', 'gain', 'lose'] as const)
      expect(await save({ goal })).toBe(15.5);
    expect((await (await call('GET', cookie)).json()).profile).toMatchObject({
      targetFatPct: 15.5,
    });
    expect(await save({ targetFatPct: null })).toBeNull();
    for (const targetFatPct of [2.9, 60.1, 15.55])
      expect((await put({ targetFatPct })).status).toBe(400);
  });

  it('to lose, the body fat goal is below the current one, checked only on a change (A3)', async () => {
    const { put, call, cookie, db } = await setup();
    const noKey = { ...FULL, targetFatPct: undefined };
    const refused = async (res: Response) => {
      expect(res.status).toBe(400);
      expect((await res.json()).error.details).toEqual([
        {
          path: ['profile', 'targetFatPct'],
          code: 'target_fat_not_below_current',
        },
      ]);
    };
    // No reading: nothing to compare with.
    expect((await put({ ...FULL, targetFatPct: 30 })).status).toBe(200);
    db.prepare('UPDATE weighings SET body_fat_pct = 25').run();
    await refused(await put({ ...FULL, targetFatPct: 25 }));
    expect((await put({ ...FULL, targetFatPct: 20 })).status).toBe(200);

    // Reached: the weight and the target weight can still be saved.
    db.prepare('UPDATE weighings SET body_fat_pct = 19').run();
    const reached = { ...FULL, weightKg: 65, targetFatPct: 20 };
    expect((await put(reached)).status).toBe(200);
    expect((await put({ ...reached, targetWeightKg: 58 })).status).toBe(200);

    // Back to "lose" without the key: the stored goal is checked.
    expect(
      (await put({ ...reached, goal: 'gain', targetWeightKg: 70 })).status,
    ).toBe(200);
    await refused(await call('PUT', cookie, { profile: noKey, manual: null }));
  });

  it('under 18 the hidden body fat goal is kept and not checked (A6)', async () => {
    const { put, db } = await setup();
    const teen = {
      ...FULL,
      birthDate: addDays(TODAY, -16 * 366),
      targetFatPct: 30,
    };
    const keep = {
      goal: 'maintain',
      targetWeightKg: null,
      deadline: null,
    } as const;
    expect((await put({ ...teen, ...keep })).status).toBe(200);
    db.prepare('UPDATE weighings SET body_fat_pct = 25').run();
    const res = await put(teen);
    expect(res.status).toBe(200);
    expect((await res.json()).profile.targetFatPct).toBe(30);
  });

  it('checks a changed birth date', async () => {
    const { put } = await setup();
    const res = await put({ birthDate: addDays(TODAY, 1) });
    expect((await res.json()).error.details).toEqual([
      { path: ['profile', 'birthDate'], code: 'birth_date_in_future' },
    ]);
  });

  it("never exposes another user's profile (AC-0.1)", async () => {
    const { put, call, signIn, addUser } = await setup();
    await put(FULL, MANUAL);
    await addUser('bob@example.com');
    const bob = await signIn('bob@example.com');
    expect(await (await call('GET', bob)).json()).toEqual({
      profile: EMPTY,
      manual: null,
      diet: NO_DIET,
      rev: 0,
    });
  });
});

describe('diet in /api/profile (ADR-0029 §1)', () => {
  const VEGAN = { type: 'vegan', avoid: ['gluten_free'], custom: 'No nuts' };

  it('a client without diet keeps the stored one (old client)', async () => {
    const { call, cookie, put } = await setup();
    await call('PUT', cookie, { profile: FULL, manual: null, diet: VEGAN });
    const res = await put(FULL);
    expect((await res.json()).diet).toEqual(VEGAN);
    expect((await (await call('GET', cookie)).json()).diet).toEqual(VEGAN);
  });

  it('defaults to no diet when the first save has none', async () => {
    const { put } = await setup();
    expect((await (await put(FULL)).json()).diet).toEqual(NO_DIET);
  });

  it('a diet-only change bumps rev and keeps the norm', async () => {
    const { call, cookie, put, db } = await setup();
    const before = await (await put(FULL, MANUAL)).json();
    const after = await (
      await call('PUT', cookie, { profile: FULL, manual: MANUAL, diet: VEGAN })
    ).json();
    expect(after.rev).toBeGreaterThan(before.rev);
    expect(after.manual).toEqual(before.manual);
    expect(after.profile).toEqual(before.profile);
    expect(after.diet).toEqual(VEGAN);
    expect(db.prepare('SELECT kcal_override FROM profiles').pluck().get()).toBe(
      MANUAL.kcal,
    );
  });

  it('normalizes avoid and custom', async () => {
    const { call, cookie } = await setup();
    const diet = await (
      await call('PUT', cookie, {
        profile: EMPTY,
        manual: null,
        diet: {
          type: 'vegetarian',
          avoid: ['kosher', 'lactose_free', 'kosher'],
          custom: '   ',
        },
      })
    ).json();
    expect(diet.diet).toEqual({
      type: 'vegetarian',
      avoid: ['lactose_free', 'kosher'],
      custom: null,
    });
  });

  it.each([
    { ...NO_DIET, type: 'keto' },
    { ...NO_DIET, avoid: ['sugar_free'] },
    { ...NO_DIET, custom: 'x'.repeat(101) },
  ])('rejects an invalid diet %#', async (diet) => {
    const { call, cookie, syncRev } = await setup();
    const rev = syncRev();
    const res = await call('PUT', cookie, {
      profile: EMPTY,
      manual: null,
      diet,
    });
    expect(res.status).toBe(400);
    expect(syncRev()).toBe(rev);
  });

  it('deleting the user deletes the diet with the profile', async () => {
    const { call, cookie, db } = await setup();
    await call('PUT', cookie, { profile: FULL, manual: null, diet: VEGAN });
    db.prepare("DELETE FROM users WHERE email = 'admin@example.com'").run();
    expect(db.prepare('SELECT count(*) FROM profiles').pluck().get()).toBe(0);
  });
});

describe('getDailyNorm', () => {
  it('is null without a profile, calculated when complete, manual when set', async () => {
    const { put, db } = await setup();
    expect(getDailyNorm(db, 1, TODAY)).toBeNull();
    await put({ sex: 'female', weightKg: 70 });
    expect(getDailyNorm(db, 1, TODAY)).toBeNull();
    await put(FULL);
    expect(getDailyNorm(db, 1, TODAY)).toMatchObject({ source: 'calculated' });
    await put(FULL, MANUAL);
    expect(getDailyNorm(db, 1, TODAY)).toEqual({
      source: 'manual',
      kcal: 2000,
      proteinG: 100,
      fatG: 67,
      carbsG: 250,
    });
  });

  it('is null for a minor', async () => {
    const { put, db } = await setup();
    await put({ ...FULL, birthDate: '2015-01-01' });
    expect(getDailyNorm(db, 1, '2026-11-13')).toBeNull();
  });

  it('uses the given today', async () => {
    const { put, db } = await setup();
    await put({
      ...FULL,
      birthDate: '1990-06-15',
      goal: 'maintain',
      targetWeightKg: null,
    });
    const before = getDailyNorm(db, 1, '2030-06-14')!.kcal;
    const after = getDailyNorm(db, 1, '2030-06-15')!.kcal;
    expect(before).toBeGreaterThan(after); // one year older on the birthday (E-1.2)
  });
});
