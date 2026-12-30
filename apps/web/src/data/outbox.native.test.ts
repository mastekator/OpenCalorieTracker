import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_VERSION, type Meal, type MealInput } from '@oct/shared';
import runnerSource from '../../../mobile/runner/outbox.js?raw';
import {
  forgetToken,
  sessionToken,
  setServerUrl,
  setToken,
} from '../native/server';
import { emitChange } from './changes';
import { openUserDb, type Db } from './db';
import {
  createDrinkEntries,
  createMeal,
  deleteDrinkEntry,
  deleteMeal,
  flush,
  patchMeal,
  patchSettings,
} from './outbox';
import { clearLocal } from './user';

// The background runner of the app (ADR-0048 §5): the real script on a fake of its engine,
// the real queue, and one fake server for both.
vi.hoisted(() => vi.stubEnv('MODE', 'native'));
// The app's own transport is nativeFetch, so both sides go to the same addresses.
vi.mock('../native/flag', () => ({ NATIVE: true }));

const engine = vi.hoisted(() => ({
  kv: new Map<string, string>(),
  dispatchEvent: vi.fn(),
}));
vi.mock('@capacitor/background-runner', () => ({
  BackgroundRunner: { dispatchEvent: engine.dispatchEvent },
}));
const { kv } = engine;
vi.mock('@oct/auth-session', () => ({
  AuthSession: { clearToken: async () => {} },
}));

type Listener = (
  resolve: (v?: unknown) => void,
  reject: (e: unknown) => void,
  args: unknown,
) => void;

/** As the plugin does: each event runs in a fresh context of the script. */
function runner(event: string, args: unknown = {}) {
  const listeners: Record<string, Listener> = {};
  new Function('addEventListener', 'CapacitorKV', 'fetch', runnerSource)(
    (name: string, l: Listener) => (listeners[name] = l),
    {
      // As the patched plugin: the session comes from the app's secure storage, never from its KV.
      get: (k: string) => {
        const value = k === 'oct.session.token' ? sessionToken() : kv.get(k);
        return value === undefined ? null : { value };
      },
      set: (k: string, v: string) => void kv.set(k, v),
      remove: (k: string) => void kv.delete(k),
    },
    (url: string, init: RequestInit) =>
      fetch(url, { ...init, from: 'runner' } as RequestInit),
  );
  return new Promise<unknown>((resolve, reject) =>
    listeners[event]!(resolve, reject, structuredClone(args)),
  );
}

const SERVER = 'https://oct.example.com';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

type Call = {
  from: 'app' | 'runner';
  key: string;
  body: unknown;
  headers: Headers;
};
let calls: Call[];
let online: boolean;
let answers: Record<string, () => Response>;
const meals = new Map<string, Meal>();

const writes = (from?: Call['from']) =>
  calls.filter((c) => !from || c.from === from).map((c) => c.key);

const input = (clientId: string): MealInput => ({
  clientId,
  eatenAt: '2026-11-14T12:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-14',
  mealType: 'lunch',
  items: [
    {
      name: 'Soup',
      grams: 100,
      kcal: 100,
      proteinG: 1,
      fatG: 2,
      carbsG: 3,
      source: 'manual',
    },
  ],
});

function answer(key: string, body: unknown): Response {
  if (key === 'POST /api/photos')
    return Response.json({ photoId: 'p1' }, { status: 201 });
  if (key === 'POST /api/meals') {
    // As the server: a repeat of clientId is answered with the saved meal.
    const { clientId } = body as MealInput;
    const saved = meals.get(clientId);
    const meal =
      saved ?? ({ id: 40 + meals.size, clientId, editRev: 1 } as Meal);
    meals.set(clientId, meal);
    return Response.json(meal, { status: saved ? 200 : 201 });
  }
  if (key.startsWith('PATCH /api/meals/')) {
    const meal = [...meals.values()].find(
      (m) => `PATCH /api/meals/${m.id}` === key,
    )!;
    const next = { ...meal, editRev: meal.editRev! + 1 };
    meals.set(meal.clientId, next);
    return Response.json(next);
  }
  if (key.startsWith('DELETE')) return new Response(null, { status: 204 });
  return Response.json({});
}

/** A meal with a photo; as bytes, the test's IndexedDB keeps no Blob (StoredPhoto). */
async function createWithPhoto(
  clientId: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  await createMeal(
    db,
    input(clientId),
    new Blob(['x'], { type: 'image/jpeg' }),
  );
  await db.put('photos', { data: bytes.buffer, type: 'image/jpeg' }, clientId);
  emitChange();
}

let db: Db;
/** The app is away: its queue is mirrored and the "open" mark is old. */
async function away() {
  await flush(db).catch(() => {});
  await vi.waitFor(async () => {
    const ops = (await db.getAll('outbox')).filter((o) => !o.error);
    expect(
      JSON.parse(kv.get('oct.outbox.queue') ?? '{}').ops?.map(
        (o: { seq: number }) => o.seq,
      ),
    ).toEqual(ops.map((o) => o.seq));
  });
  kv.set('oct.outbox.active', '0');
}

let stop: () => void;
beforeEach(async () => {
  calls = [];
  online = false;
  answers = {};
  meals.clear();
  kv.clear();
  engine.dispatchEvent.mockImplementation(({ event, details }) =>
    runner(event, details),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit & { from?: 'runner' }) => {
      if (!online) throw new TypeError('offline');
      const key = `${init.method ?? 'GET'} ${url.replace(SERVER, '')}`;
      if (key.startsWith('GET /api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
        });
      if (key.startsWith('GET')) return Response.json([]);
      const headers = new Headers(init.headers);
      const json = headers.get('content-type') === 'application/json';
      const body = json ? JSON.parse(init.body as string) : init.body;
      calls.push({ from: init.from ?? 'app', key, body, headers });
      return answers[key]?.() ?? answer(key, body);
    }),
  );
  setServerUrl(SERVER);
  setToken('secret');
  db = await openUserDb(7);
  const { startMirror } = await import('../native/outboxMirror');
  stop = startMirror(db);
});
afterEach(async () => {
  stop();
  await flush(db).catch(() => {});
  db.close();
  await clearLocal(7);
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('background runner', () => {
  it('sends the queue in order; the app does not send it again', async () => {
    await createMeal(db, input(A));
    await flush(db).catch(() => {});
    await patchMeal(db, A, { mealType: 'dinner' });
    await patchSettings(db, { theme: 'dark' });
    await away();
    online = true;
    await runner('send');
    expect(writes()).toEqual([
      'POST /api/meals',
      'PATCH /api/meals/40',
      'PATCH /api/account/settings',
    ]);
    // Built on the create that went out a moment before.
    expect(calls[1]!.body).toMatchObject({ mealType: 'dinner', baseRev: 1 });
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer secret');
    expect(calls[0]!.headers.get('x-api-version')).toBe(String(API_VERSION));

    await flush(db);
    expect(writes('app')).toEqual([]);
    expect(await db.count('outbox')).toBe(0);
    expect(await db.get('meals', A)).toMatchObject({ id: 40, editRev: 2 });
    // Nothing is left for the runner either.
    await away();
    await runner('send');
    expect(writes()).toHaveLength(3);
  });

  it('a later edit in the app builds on what the runner sent', async () => {
    await createMeal(db, input(A));
    await away();
    online = true;
    await runner('send');
    await flush(db);
    await patchMeal(db, A, { mealType: 'dinner' });
    await flush(db);
    expect(writes('app')).toEqual(['PATCH /api/meals/40']);
    expect(calls.at(-1)!.body).toMatchObject({ baseRev: 1 });
  });

  it('a repeated create is the same meal, and the queue moves on', async () => {
    await createMeal(db, input(A));
    await createMeal(db, input(B));
    await away();
    online = true;
    await runner('send');
    // The runner was killed before it noted the sends.
    kv.delete('oct.outbox.sent');
    await runner('send');
    kv.delete('oct.outbox.sent');
    await flush(db);
    expect(writes().filter((k) => k === 'POST /api/meals')).toHaveLength(6);
    expect(meals.size).toBe(2);
    expect(await db.count('outbox')).toBe(0);
  });

  it('puts the uploaded photo into its meal', async () => {
    await createWithPhoto(A, new TextEncoder().encode('jpeg'));
    await away();
    online = true;
    await runner('send');
    expect(writes()).toEqual(['POST /api/photos', 'POST /api/meals']);
    expect(calls[0]!.body).toBe(btoa('jpeg'));
    expect(calls[0]!.headers.get('content-transfer-encoding')).toBe('base64');
    expect(calls[1]!.body).toMatchObject({ photoId: 'p1' });
    await flush(db);
    expect(writes('app')).toEqual([]);
    expect(await db.count('photos')).toBe(0);
    expect([...kv.keys()].filter((k) => k.includes('photo'))).toEqual([]);
  });

  describe('drinks of one shot (ADR-0091 §4)', () => {
    const drink = (name: string) => ({
      date: '2026-11-14',
      takenAt: '2026-11-14T10:00:00.000Z',
      ml: 200,
      photo: {
        name,
        illustration: 'drinks' as const,
        kcal: 90,
        proteinG: 1,
        fatG: 2,
        carbsG: 3,
        countsWater: true,
      },
    });
    /** Two drinks saved offline; the shot as bytes, as in createWithPhoto. */
    async function two() {
      const { ids } = await createDrinkEntries(
        db,
        [drink('Latte'), drink('Tea')],
        new Blob(['x'], { type: 'image/jpeg' }),
      );
      const [key] = await db.getAllKeys('photos');
      const data = new TextEncoder().encode('jpeg').buffer;
      await db.put('photos', { data, type: 'image/jpeg' }, key);
      emitChange();
      await away();
      return ids;
    }
    const echo = () => {
      const { photoId, photo, ...body } = calls.at(-1)!.body as Record<
        string,
        unknown
      >;
      return Response.json({
        ...(photo as object),
        ...body,
        photo: photoId ? { id: photoId, full: true } : null,
        deleted: false,
      });
    };
    const POSTS = [
      'POST /api/photos',
      'POST /api/drink-entries',
      'POST /api/drink-entries',
    ];
    async function delivered() {
      expect(writes()).toEqual(POSTS);
      expect(calls.slice(1).map((c) => c.body)).toEqual([
        expect.objectContaining({ photoId: 'p1' }),
        expect.objectContaining({ photoId: 'p1' }),
      ]);
      expect(JSON.stringify(calls)).not.toContain('drinkPhoto');
      expect(await db.count('outbox')).toBe(0);
      expect(await db.count('photos')).toBe(0);
      expect((await db.getAll('drinkEntries')).map((e) => e.photo?.id)).toEqual(
        ['p1', 'p1'],
      );
    }

    it('the runner sends the photo once and puts it into each entry', async () => {
      await two();
      answers['POST /api/drink-entries'] = echo;
      online = true;
      await runner('send');
      expect(writes('runner')).toEqual(POSTS);
      await flush(db);
      await delivered();
    });

    it('the runner sent only the photo: the app sends the entries with it', async () => {
      await two();
      online = true;
      answers['POST /api/drink-entries'] = () => {
        calls.pop();
        throw new TypeError('offline');
      };
      await runner('send');
      expect(writes('runner')).toEqual(['POST /api/photos']);
      answers['POST /api/drink-entries'] = echo;
      await flush(db);
      expect(writes('app')).toEqual(POSTS.slice(1));
      await delivered();
    });

    it('all deleted before the send: the photo leaves the runner too', async () => {
      for (const id of await two()) await deleteDrinkEntry(db, id);
      await away();
      online = true;
      await runner('send');
      expect(writes()).not.toContain('POST /api/photos');
      expect(writes()).not.toContain('POST /api/drink-entries');
      expect([...kv.keys()].filter((k) => k.includes('photo'))).toEqual([]);
      expect(await db.count('photos')).toBe(0);
    });
  });

  it.each([401, 409, 500])(
    'stops at %d and leaves the op to the app',
    async (status) => {
      await createMeal(db, input(A));
      await createMeal(db, input(B));
      await away();
      online = true;
      answers['POST /api/meals'] = () =>
        Response.json({ error: { code: 'internal' } }, { status });
      await runner('send');
      expect(writes()).toEqual(['POST /api/meals']);
      expect(await db.count('outbox')).toBe(2);
      answers = {};
      await flush(db);
      expect(await db.count('outbox')).toBe(0);
    },
  );

  it('a refused op is not mirrored, as the app does not send it', async () => {
    await createMeal(db, input(A));
    await flush(db).catch(() => {});
    const [op] = await db.getAll('outbox');
    await db.put('outbox', { ...op!, error: 'validation_failed' });
    emitChange();
    await away();
    online = true;
    await runner('send');
    expect(writes()).toEqual([]);
  });

  it('sends nothing for 5 minutes after the app was open', async () => {
    await createMeal(db, input(A));
    await away();
    online = true;
    await runner('active');
    await runner('send');
    expect(writes()).toEqual([]);
    kv.set('oct.outbox.active', String(Date.now() - 5 * 60_000));
    await runner('send');
    expect(writes('runner')).toEqual(['POST /api/meals']);
  });

  it.each(['edit', 'delete'])(
    '%s the runner is sending is not sent again by the app',
    async (change) => {
      await createMeal(db, input(A));
      await away();
      online = true;
      await runner('send');
      await flush(db);
      online = false;
      if (change === 'edit') await patchMeal(db, A, { mealType: 'dinner' });
      else await deleteMeal(db, A);
      await away();
      online = true;
      const key = `${change === 'edit' ? 'PATCH' : 'DELETE'} /api/meals/40`;
      let release: (() => void) | undefined;
      answers[key] = (() =>
        new Promise<Response>(
          (r) => (release = () => r(answer(key, null))),
        )) as unknown as () => Response;
      const sending = runner('send');
      await vi.waitFor(() => expect(release).toBeDefined());
      // The app opens while the request is on its way.
      await flush(db);
      expect(writes('app')).toEqual([]);
      release!();
      await sending;
      await flush(db);
      expect(writes()).toEqual(['POST /api/meals', key]);
      expect(await db.count('outbox')).toBe(0);
      if (change === 'edit')
        expect(await db.get('meals', A)).toMatchObject({ editRev: 2 });
    },
  );

  it('the app opening between its mark and its check stops the runner', async () => {
    await createMeal(db, input(A));
    await away();
    online = true;
    let seen: unknown;
    const set = kv.set.bind(kv);
    const spy = vi.spyOn(kv, 'set').mockImplementation((k, v) => {
      set(k, v);
      if (k === 'oct.outbox.inflight' && !seen)
        void runner('collect', { user: db.name }).then((r) => (seen = r));
      return kv;
    });
    await runner('send');
    spy.mockRestore();
    expect(seen).toMatchObject({ inflight: true });
    expect(writes()).toEqual([]);
    expect(kv.has('oct.outbox.inflight')).toBe(false);
    await flush(db);
    expect(writes('app')).toEqual(['POST /api/meals']);
  });

  it('a mark left by a killed runner holds the app back for a minute only', async () => {
    await createMeal(db, input(A));
    await away();
    online = true;
    const [op] = await db.getAll('outbox');
    const mark = (ago: number) =>
      kv.set(
        'oct.outbox.inflight',
        JSON.stringify({ seq: op!.seq, at: Date.now() - ago }),
      );
    mark(0);
    await flush(db);
    expect(writes()).toEqual([]);
    mark(60_000);
    await flush(db);
    expect(writes('app')).toEqual(['POST /api/meals']);
  });

  it('leaving the app marks the time', async () => {
    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockRestore();
    await vi.waitFor(() =>
      expect(Date.now() - Number(kv.get('oct.outbox.active'))).toBeLessThan(
        5000,
      ),
    );
  });

  it('an open app keeps marking the time, a hidden one does not', async () => {
    stop();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let state: DocumentVisibilityState = 'visible';
    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockImplementation(() => state);
    const { startMirror, ACTIVE_EVERY_MS } =
      await import('../native/outboxMirror');
    stop = startMirror(db);
    const marks = () =>
      engine.dispatchEvent.mock.calls.filter(([c]) => c.event === 'active')
        .length;
    const turn = (to: DocumentVisibilityState) => {
      state = to;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    // The calls queue behind each other, so each lands a few ticks later.
    const marked = (n: number) =>
      vi.waitFor(async () => {
        await new Promise((r) => setTimeout(r, 10));
        expect(marks()).toBe(n);
      });
    try {
      await new Promise((r) => setTimeout(r, 50));
      engine.dispatchEvent.mockClear();
      vi.advanceTimersByTime(ACTIVE_EVERY_MS);
      await marked(1);
      turn('hidden');
      await marked(2);
      vi.advanceTimersByTime(5 * ACTIVE_EVERY_MS);
      await marked(2);
      // Coming back marks at once, then again while it stays open.
      turn('visible');
      await marked(3);
      vi.advanceTimersByTime(ACTIVE_EVERY_MS);
      await marked(4);
      stop();
      vi.advanceTimersByTime(5 * ACTIVE_EVERY_MS);
      await marked(4);
    } finally {
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });

  it('a delete of a meal the runner created gets its id', async () => {
    await createMeal(db, input(A));
    // Sent, the answer lost.
    await vi.waitFor(async () =>
      expect((await db.getAll('outbox'))[0]!.sent).toBe(true),
    );
    await flush(db).catch(() => {});
    await deleteMeal(db, A);
    await away();
    online = true;
    await runner('send');
    expect(writes()).toEqual(['POST /api/meals', 'DELETE /api/meals/40']);
  });

  it('an edit the runner never saw goes out from the app', async () => {
    await createMeal(db, input(A));
    await flush(db).catch(() => {});
    await patchMeal(db, A, { mealType: 'dinner' });
    await away();
    // The new mirror does not land.
    stop();
    await patchMeal(db, A, { mealType: 'breakfast' });
    await flush(db).catch(() => {});
    kv.set('oct.outbox.active', '0');
    online = true;
    await runner('send');
    await flush(db);
    expect(writes('app')).toEqual(['PATCH /api/meals/40']);
    // Built on the runner's edit: no conflict with the user's own.
    expect(calls.at(-1)!.body).toMatchObject({
      mealType: 'breakfast',
      baseRev: 2,
    });
    expect(await db.count('outbox')).toBe(0);
  });

  it.each(['edit', 'delete'])(
    '%s of a create the runner sent is kept when the app cannot learn of it',
    async (change) => {
      await createMeal(db, input(B));
      await createMeal(db, input(A));
      await away();
      online = true;
      await runner('send');
      online = false;
      engine.dispatchEvent.mockRejectedValue(new Error('no answer'));
      if (change === 'edit') await patchMeal(db, A, { mealType: 'dinner' });
      else await deleteMeal(db, A);
      await flush(db).catch(() => {});
      online = true;
      await flush(db);
      expect(writes('app')).toEqual([
        'POST /api/meals',
        'POST /api/meals',
        `${change === 'edit' ? 'PATCH' : 'DELETE'} /api/meals/41`,
      ]);
      expect(await db.count('outbox')).toBe(0);
    },
  );

  it('sign-out empties its storage', async () => {
    await createWithPhoto(A, new TextEncoder().encode('jpeg'));
    await away();
    expect(kv.get('oct.outbox.queue')).toContain(SERVER);
    await clearLocal(7);
    expect([...kv]).toEqual([]);
  });

  it('keeps the session token out of its storage', async () => {
    await createMeal(db, input(A));
    await away();
    expect([...kv].join()).not.toContain('secret');
  });

  it('sends nothing without a session', async () => {
    await createMeal(db, input(A));
    await away();
    setToken(undefined);
    online = true;
    await runner('send');
    expect(writes('runner')).toEqual([]);
  });

  it('a lost session takes the queue along: the next one never sends it', async () => {
    await createMeal(db, input(A));
    await away();
    await forgetToken();
    expect(kv.has('oct.outbox.queue')).toBe(false);
    // Another account signs in on this device.
    setToken('other');
    online = true;
    await runner('send');
    expect(writes('runner')).toEqual([]);
  });

  it('a silent plugin does not block the queue', async () => {
    await createMeal(db, input(A));
    await away();
    engine.dispatchEvent.mockRejectedValue(new Error('runner is not started'));
    online = true;
    await flush(db);
    expect(writes('app')).toEqual(['POST /api/meals']);
  });
});

it('photos over 8 MB wait for the app, with everything after them', async () => {
  stop();
  const { mirrorOf, MAX_PHOTOS_BASE64 } =
    await import('../native/outboxMirror');
  // 4 MB of base64 each.
  for (let i = 0; i < 3; i++)
    await createWithPhoto(`meal-${i}`, new Uint8Array(3 * 1024 * 1024));
  const { ops, photos } = await mirrorOf(db);
  expect(ops.map((o) => [o.kind, o.clientId])).toEqual([
    ['uploadPhoto', 'meal-0'],
    ['createMeal', 'meal-0'],
    ['uploadPhoto', 'meal-1'],
    ['createMeal', 'meal-1'],
  ]);
  const size = [...photos.values()].reduce(
    (s, b) => s + Math.ceil(b.size / 3) * 4,
    0,
  );
  expect(size).toBeLessThanOrEqual(MAX_PHOTOS_BASE64);
});
