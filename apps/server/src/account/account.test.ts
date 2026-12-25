import { describe, expect, it } from 'vitest';
import { ensureAdmin } from '../auth/admin.js';
import { setCookie, testApp } from '../test/app.js';

async function setup() {
  const t = testApp();
  await ensureAdmin(t.config, t.db);
  const res = await t.app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@example.com',
      password: 'Correct-horse-battery-9',
    }),
  });
  const cookie = setCookie(res, 'oct_session')!.split(';')[0]!;
  const patch = (body: unknown, c = cookie) =>
    t.app.request('/api/account/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: c },
      body: JSON.stringify(body),
    });
  const syncRev = () =>
    (t.db.prepare('SELECT sync_rev FROM users').get() as { sync_rev: number })
      .sync_rev;
  return { ...t, cookie, patch, syncRev };
}

describe('PATCH /api/account/settings', () => {
  it('changes each field, bumping the revision every time', async () => {
    const { patch, syncRev } = await setup();
    expect(await (await patch({ locale: 'ru' })).json()).toEqual({
      locale: 'ru',
      theme: 'system',
      units: 'metric',
      settingsRev: 1,
      photoRetentionDays: 30,
      normDisclaimerHidden: false,
      offEnabled: false,
      offHintAt: null,
      mcpEnabled: false,
      mcpDiet: false,
      mcpWrite: false,
      timeZone: null,
      waterEnabled: false,
      supplementsEnabled: false,
      microsEnabled: false,
      reportWeight: true,
      reportBody: true,
      reportActivity: true,
      reportProfile: true,
      hiddenDrinks: [],
      favoriteDrinks: [],
      streaksEnabled: null,
      normSuggestEnabled: null,
      checkinExplainEnabled: null,
      normSnoozedUntil: null,
      checkinSeenWeek: null,
      goalKeptAtKg: null,
      burnedChartStyle: null,
      fridgeEnded: null,
    });
    expect(await (await patch({ theme: 'dark' })).json()).toMatchObject({
      theme: 'dark',
      settingsRev: 2,
    });
    expect(await (await patch({ units: 'us' })).json()).toEqual({
      locale: 'ru',
      theme: 'dark',
      units: 'us',
      settingsRev: 3,
      photoRetentionDays: 30,
      normDisclaimerHidden: false,
      offEnabled: false,
      offHintAt: null,
      mcpEnabled: false,
      mcpDiet: false,
      mcpWrite: false,
      timeZone: null,
      waterEnabled: false,
      supplementsEnabled: false,
      microsEnabled: false,
      reportWeight: true,
      reportBody: true,
      reportActivity: true,
      reportProfile: true,
      hiddenDrinks: [],
      favoriteDrinks: [],
      streaksEnabled: null,
      normSuggestEnabled: null,
      checkinExplainEnabled: null,
      normSnoozedUntil: null,
      checkinSeenWeek: null,
      goalKeptAtKg: null,
      burnedChartStyle: null,
      fridgeEnded: null,
    });
    expect(syncRev()).toBe(3);
  });

  it('saves the water module switch and hidden built-in drinks, never water', async () => {
    const { patch } = await setup();
    expect(
      await (
        await patch({
          waterEnabled: true,
          supplementsEnabled: true,
          microsEnabled: true,
          hiddenDrinks: ['soda', 'kefir', 'soda'],
        })
      ).json(),
    ).toMatchObject({
      waterEnabled: true,
      supplementsEnabled: true,
      microsEnabled: true,
      hiddenDrinks: ['soda', 'kefir'],
    });
    expect((await patch({ hiddenDrinks: ['water'] })).status).toBe(400);
    expect((await patch({ hiddenDrinks: ['custom:1'] })).status).toBe(400);
  });

  it('saves drink row favourites in order: up to 20 valid keys, no water, no repeats (ADR-0046 §3)', async () => {
    const { patch } = await setup();
    const favoriteDrinks = ['recipe:3', 'kefir', 'custom:12'];
    expect(await (await patch({ favoriteDrinks })).json()).toMatchObject({
      favoriteDrinks,
    });
    for (const bad of [
      ['water'],
      ['tea', 'tea'],
      ['custom:x'],
      ['dish:1'],
      Array.from({ length: 21 }, (_, i) => `custom:${i + 1}`),
    ])
      expect((await patch({ favoriteDrinks: bad })).status).toBe(400);
    expect(await (await patch({ favoriteDrinks: [] })).json()).toMatchObject({
      favoriteDrinks: [],
    });
  });

  it('saves the norm suggestion switch and "Not now" with a new settingsRev', async () => {
    const { patch, syncRev } = await setup();
    const before = syncRev();
    expect(
      await (
        await patch({
          normSuggestEnabled: false,
          normSnoozedUntil: '2026-12-14',
        })
      ).json(),
    ).toMatchObject({
      normSuggestEnabled: false,
      normSnoozedUntil: '2026-12-14',
    });
    expect(syncRev()).toBe(before + 1);
    expect(
      await (
        await patch({ normSuggestEnabled: null, normSnoozedUntil: null })
      ).json(),
    ).toMatchObject({ normSuggestEnabled: null, normSnoozedUntil: null });
    expect((await patch({ normSnoozedUntil: '14.12.2026' })).status).toBe(400);
  });

  it('saves the check-in explanation switch with a new settingsRev (ADR-0058 §7)', async () => {
    const { patch, syncRev } = await setup();
    const before = syncRev();
    expect(
      await (await patch({ checkinExplainEnabled: false })).json(),
    ).toMatchObject({ checkinExplainEnabled: false });
    expect(syncRev()).toBe(before + 1);
    expect(
      await (await patch({ checkinExplainEnabled: null })).json(),
    ).toMatchObject({ checkinExplainEnabled: null });
    expect((await patch({ checkinExplainEnabled: 'no' })).status).toBe(400);
  });

  it('saves the weekly check-in answers and clears them (ADR-0057 §6)', async () => {
    const { patch, syncRev } = await setup();
    const before = syncRev();
    const set = { checkinSeenWeek: '2026-12-14', goalKeptAtKg: 72.5 };
    expect(await (await patch(set)).json()).toMatchObject(set);
    expect(syncRev()).toBe(before + 1);
    const cleared = { checkinSeenWeek: null, goalKeptAtKg: null };
    expect(await (await patch(cleared)).json()).toMatchObject(cleared);
    for (const bad of [
      { checkinSeenWeek: '14.12.2026' },
      { goalKeptAtKg: -1 },
      { goalKeptAtKg: 0 },
    ])
      expect((await patch(bad)).status).toBe(400);
  });

  it('saves the burned chart style and clears it, refuses an unknown one', async () => {
    const { patch } = await setup();
    for (const burnedChartStyle of ['inBar', 'mirror', 'bands', 'lines', null])
      expect(await (await patch({ burnedChartStyle })).json()).toMatchObject({
        burnedChartStyle,
      });
    expect((await patch({ burnedChartStyle: 'pie' })).status).toBe(400);
  });

  it('ignores an edit older than the stored one and answers with current values', async () => {
    const { patch, syncRev } = await setup();
    await patch({ theme: 'dark', editedAt: 2000 });
    const res = await patch({ theme: 'light', editedAt: 1000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ theme: 'dark', settingsRev: 1 });
    expect(syncRev()).toBe(1);
    // An equal editedAt still applies.
    expect(
      await (await patch({ theme: 'light', editedAt: 2000 })).json(),
    ).toMatchObject({ theme: 'light', settingsRev: 2 });
  });

  it('clamps a future editedAt to server time so later edits still apply', async () => {
    const { patch, db } = await setup();
    const year = 365 * 24 * 3600 * 1000;
    const before = Date.now();
    await patch({ theme: 'dark', editedAt: before + year });
    const { settings_edited_at: stored } = db
      .prepare('SELECT settings_edited_at FROM users')
      .get() as { settings_edited_at: number };
    expect(stored).toBeLessThanOrEqual(Date.now());
    expect(
      await (await patch({ theme: 'light', editedAt: Date.now() })).json(),
    ).toMatchObject({ theme: 'light' });
    // A future date already stored before the fix does not block edits either.
    db.prepare('UPDATE users SET settings_edited_at = ?').run(before + year);
    expect(
      await (await patch({ theme: 'dark', editedAt: Date.now() })).json(),
    ).toMatchObject({ theme: 'dark' });
  });

  it('writes nothing for an empty change', async () => {
    const { patch, syncRev } = await setup();
    expect(await (await patch({ editedAt: 5 })).json()).toMatchObject({
      settingsRev: 0,
    });
    await patch({});
    expect(syncRev()).toBe(0);
  });

  it('rejects values outside the lists with 400', async () => {
    const { patch } = await setup();
    for (const body of [
      { locale: 'de' },
      { theme: 'blue' },
      { units: 'imperial' },
      { editedAt: -1 },
    ]) {
      expect((await patch(body)).status).toBe(400);
    }
  });

  it('saves the barcode switch and hint by editedAt and sends them on sync', async () => {
    const { app, cookie, patch } = await setup();
    const at = '2026-11-20T10:00:00.000Z';
    expect(
      await (
        await patch({ offEnabled: true, offHintAt: at, editedAt: 2000 })
      ).json(),
    ).toMatchObject({ offEnabled: true, offHintAt: at, settingsRev: 1 });
    // An older edit loses, like any other setting.
    expect(
      await (
        await patch({ offEnabled: false, offHintAt: null, editedAt: 1000 })
      ).json(),
    ).toMatchObject({ offEnabled: true, offHintAt: at });
    const res = await app.request('/api/sync?since=0', { headers: { cookie } });
    expect(
      ((await res.json()) as { settings: unknown }).settings,
    ).toMatchObject({
      offEnabled: true,
      offHintAt: at,
    });
    for (const body of [{ offEnabled: 1 }, { offHintAt: 'yesterday' }])
      expect((await patch(body)).status).toBe(400);
  });

  it('saves "Data in the report" with a new settingsRev and sends it on sync (ADR-0059 §2)', async () => {
    const { app, cookie, patch } = await setup();
    expect(
      await (
        await patch({
          reportWeight: false,
          reportBody: false,
          reportActivity: false,
          reportProfile: false,
        })
      ).json(),
    ).toMatchObject({
      reportWeight: false,
      reportBody: false,
      reportActivity: false,
      reportProfile: false,
      settingsRev: 1,
    });
    const res = await app.request('/api/sync?since=0', { headers: { cookie } });
    expect(
      ((await res.json()) as { settings: unknown }).settings,
    ).toMatchObject({
      reportWeight: false,
      reportBody: false,
      reportActivity: false,
      reportProfile: false,
    });
    expect((await patch({ reportWeight: 0 })).status).toBe(400);
    expect((await patch({ reportBody: 1 })).status).toBe(400);
    expect((await patch({ reportActivity: 1 })).status).toBe(400);
  });

  it('is 401 without a session', async () => {
    const { patch } = await setup();
    expect((await patch({ theme: 'dark' }, '')).status).toBe(401);
  });

  it('hides the norm disclaimer for good, whatever editedAt says', async () => {
    const { app, cookie, patch } = await setup();
    expect(
      await (await patch({ theme: 'dark', editedAt: 2000 })).json(),
    ).toMatchObject({ normDisclaimerHidden: false });
    // The older theme loses, the flag still sets.
    const res = await patch({
      theme: 'light',
      normDisclaimerHidden: true,
      editedAt: 1000,
    });
    expect(await res.json()).toMatchObject({
      theme: 'dark',
      normDisclaimerHidden: true,
    });
    expect((await patch({ normDisclaimerHidden: false })).status).toBe(400);
    const me = await app.request('/api/auth/me', { headers: { cookie } });
    expect(await me.json()).toMatchObject({ normDisclaimerHidden: true });
    const get = await app.request('/api/account/settings', {
      headers: { cookie },
    });
    expect(await get.json()).toMatchObject({ normDisclaimerHidden: true });
  });

  it('shows units in /auth/me', async () => {
    const { app, cookie, patch } = await setup();
    await patch({ units: 'us' });
    const me = await app.request('/api/auth/me', { headers: { cookie } });
    expect(await me.json()).toMatchObject({ units: 'us' });
  });
});
