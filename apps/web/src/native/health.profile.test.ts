import { afterEach, expect, it, vi } from 'vitest';
import type { HealthPlugin } from '@oct/health';
import type { ProfileResponse } from '@oct/shared';
import type { Db } from '../data/db';
import { EMPTY_PROFILE } from '../data/DataContext';
import { planProfile, setHealthProfile, syncHealthProfile } from './health';

const saveProfile = vi.hoisted(() => vi.fn());
vi.mock('../api/profile', () => ({ saveProfile }));
const plugin = {
  readProfile: vi.fn<HealthPlugin['readProfile']>(async () => ({})),
  readSamples: vi.fn<HealthPlugin['readSamples']>(async () => ({
    samples: [],
  })),
  writeSamples: vi.fn(async () => {}),
  deleteSamples: vi.fn(async () => {}),
};
const p = plugin as unknown as HealthPlugin;
const app = { heightCm: 172, birthDate: '1991-04-12', sex: 'female' as const };
const today = '2026-12-14';
const now = new Date(2026, 11, 14, 12);
const stored: ProfileResponse = {
  profile: {
    ...app,
    weightKg: 75,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 65,
    deadline: null,
  },
  manual: null,
  diet: { type: 'none', avoid: [], custom: null },
  rev: 3,
};
const dbWith = (profile: ProfileResponse | undefined, synced = true) =>
  ({
    get: async (store: string, key: string) =>
      store !== 'kv'
        ? undefined
        : key === 'profile'
          ? profile
          : key === 'fullSyncAt' && synced
            ? '2026-12-14'
            : undefined,
    getAll: async () => [{ date: '2026-12-01', weightKg: 73.1 }],
  }) as unknown as Db;
const height = (value: number) => ({
  samples: [{ id: 'hk:h', time: now.toISOString(), value }],
});
const read = () =>
  JSON.parse(localStorage.getItem('oct.healthProfileRead.736') ?? 'null');

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it('planProfile: just turned on — whatever differs, empty touches nothing', () => {
  expect(
    planProfile({ heightCm: 180.4, sex: 'female' }, null, app, today),
  ).toEqual({
    changes: { heightCm: 180 },
    read: { heightCm: 180, sex: 'female' },
  });
  expect(planProfile({}, null, app, today)).toEqual({ changes: {}, read: {} });
});

it('planProfile: changed since the last read — applied; unchanged — a hand edit stays', () => {
  const last = { heightCm: 172, sex: 'female' as const, rev: 3 };
  // The profile was edited to 175 by hand; Health still says 172.
  const edited = { ...app, heightCm: 175 };
  expect(planProfile({ heightCm: 172 }, last, edited, today).changes).toEqual(
    {},
  );
  expect(planProfile({ heightCm: 181 }, last, edited, today)).toEqual({
    changes: { heightCm: 181 },
    read: { heightCm: 181, sex: 'female', rev: 3 },
  });
  // Empty now: nothing changes and the last read is kept.
  expect(planProfile({}, last, edited, today)).toEqual({
    changes: {},
    read: last,
  });
});

it('planProfile: invalid values are neither applied nor remembered', () => {
  expect(
    planProfile({ heightCm: 400, birthDate: '2027-01-01' }, null, app, today),
  ).toEqual({ changes: {}, read: {} });
});

it('sync: a new height goes to the profile with the latest weighing, then back as oct:height', async () => {
  setHealthProfile(736, true);
  plugin.readSamples.mockResolvedValue(height(180));
  saveProfile.mockImplementation(async (_db, body) => ({ ...body, rev: 4 }));
  await syncHealthProfile(dbWith(stored), p, 736, now);
  expect(plugin.readSamples.mock.calls[0]![0].type).toBe('height');
  expect(saveProfile).toHaveBeenCalledWith(expect.anything(), {
    profile: { ...stored.profile, heightCm: 180, weightKg: 73.1 },
    manual: null,
    diet: stored.diet,
  });
  // Health has it already: no copy of its own height, our old one is removed.
  expect(plugin.writeSamples).not.toHaveBeenCalled();
  expect(plugin.deleteSamples).toHaveBeenCalledWith({
    type: 'height',
    ids: ['oct:height'],
  });
  expect(read()).toEqual({ heightCm: 180, rev: 4 });
});

it('sync: unchanged Health sends nothing; the profile height is written once per rev', async () => {
  setHealthProfile(736, true);
  localStorage.setItem(
    'oct.healthProfileRead.736',
    JSON.stringify({ heightCm: 170 }),
  );
  plugin.readSamples.mockResolvedValue(height(170));
  await syncHealthProfile(dbWith(stored), p, 736, now);
  await syncHealthProfile(dbWith(stored), p, 736, now);
  expect(saveProfile).not.toHaveBeenCalled();
  expect(plugin.writeSamples).toHaveBeenCalledTimes(1);
  expect(plugin.writeSamples).toHaveBeenCalledWith({
    type: 'height',
    items: [
      { id: 'oct:height', time: now.toISOString(), value: 172, version: 3 },
    ],
  });
  expect(read()).toEqual({ heightCm: 170, rev: 3 });
});

it('sync: height set back to the Health value deletes oct:height once per rev', async () => {
  setHealthProfile(736, true);
  // 180 was written as oct:height at rev 3; Health's own sample is 172.
  localStorage.setItem(
    'oct.healthProfileRead.736',
    JSON.stringify({ heightCm: 172, rev: 2 }),
  );
  plugin.readSamples.mockResolvedValue(height(172));
  const back = { ...stored, rev: 4 };
  await syncHealthProfile(dbWith(back), p, 736, now);
  await syncHealthProfile(dbWith(back), p, 736, now);
  expect(plugin.writeSamples).not.toHaveBeenCalled();
  expect(plugin.deleteSamples).toHaveBeenCalledTimes(1);
  expect(plugin.deleteSamples).toHaveBeenCalledWith({
    type: 'height',
    ids: ['oct:height'],
  });
  expect(read()).toEqual({ heightCm: 172, rev: 4 });
});

it('sync: a failed delete is not remembered and is tried again', async () => {
  setHealthProfile(736, true);
  localStorage.setItem(
    'oct.healthProfileRead.736',
    JSON.stringify({ heightCm: 172, rev: 2 }),
  );
  plugin.readSamples.mockResolvedValue(height(172));
  plugin.deleteSamples.mockRejectedValueOnce(new Error('refused'));
  await syncHealthProfile(dbWith(stored), p, 736, now);
  expect(read()).toEqual({ heightCm: 172, rev: 2 });
  await syncHealthProfile(dbWith(stored), p, 736, now);
  expect(plugin.deleteSamples).toHaveBeenCalledTimes(2);
  expect(read()).toEqual({ heightCm: 172, rev: 3 });
});

it("sync: a profile never saved gets Health's values, the rest empty", async () => {
  setHealthProfile(736, true);
  plugin.readSamples.mockResolvedValue(height(180));
  saveProfile.mockImplementation(async (_db, body) => ({ ...body, rev: 1 }));
  await syncHealthProfile(dbWith(undefined), p, 736, now);
  expect(saveProfile).toHaveBeenCalledWith(expect.anything(), {
    profile: { ...EMPTY_PROFILE.profile, heightCm: 180, weightKg: 73.1 },
    manual: null,
    diet: EMPTY_PROFILE.diet,
  });
});

it('sync: before the first pull or with «Profile» off — nothing sent', async () => {
  setHealthProfile(736, true);
  plugin.readSamples.mockResolvedValue(height(180));
  await syncHealthProfile(dbWith(stored, false), p, 736, now);
  setHealthProfile(736, false);
  await syncHealthProfile(dbWith(stored), p, 736, now);
  expect(saveProfile).not.toHaveBeenCalled();
  expect(plugin.writeSamples).not.toHaveBeenCalled();
});

it('turning «Profile» off forgets the last read', () => {
  localStorage.setItem('oct.healthProfileRead.736', '{}');
  setHealthProfile(736, false);
  expect(read()).toBeNull();
});

it('sync: a failed height read fails the pass before anything is saved or remembered', async () => {
  setHealthProfile(736, true);
  plugin.readSamples.mockRejectedValueOnce(new Error('background read'));
  await expect(
    syncHealthProfile(dbWith(stored), p, 736, now),
  ).rejects.toThrow();
  expect(saveProfile).not.toHaveBeenCalled();
  expect(read()).toBeNull();
});
