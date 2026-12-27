import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SYNC_PAGE_SIZE,
  type NewPeopleInvite,
  type Person,
  type SyncResponse,
} from '@oct/shared';
import { createSession } from '../auth/session.js';
import { testApp } from '../test/app.js';
import { bumpRev } from '../sync/rev.js';
import { sharesWith } from './links.js';

const HOUR = 60 * 60 * 1000;
const dirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true })));
});

/** Ann, Bob and Eve; Ann is the admin. */
async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'oct-people-'));
  dirs.push(dataDir);
  const t = testApp({ DATA_DIR: dataDir });
  const addUser = (name: string | null, role = 'user') => {
    const id = t.db
      .prepare(
        'INSERT INTO users (email, name, role, webauthn_user_id, created_at) VALUES (?, ?, ?, randomblob(16), 0) RETURNING id',
      )
      .pluck()
      .get(
        `${name?.toLowerCase() ?? 'nameless'}@example.com`,
        name,
        role,
      ) as number;
    const token = createSession(
      { req: { header: () => undefined } } as unknown as Parameters<
        typeof createSession
      >[0],
      t.db,
      id,
    );
    const cookie = `oct_session=${token}`;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await t.app.request(`/api${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
          cookie,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return {
        status: res.status,
        headers: res.headers,
        text,
        body: text ? JSON.parse(text) : null,
      };
    };
    const sync = async (since: number) =>
      (await call('GET', `/sync?since=${since}`)).body as SyncResponse;
    const invite = async () =>
      (await call('POST', '/people/invites')).body as NewPeopleInvite;
    const check = (code: string) =>
      call('POST', '/people/invites/check', { code });
    const accept = (code: string) =>
      call('POST', '/people/invites/accept', { code });
    return { id, call, sync, invite, check, accept };
  };
  const ann = addUser('Ann', 'admin');
  const bob = addUser('Bob');
  const eve = addUser('Eve');
  /** Links Bob to Ann; returns both views of the link. */
  const link = async () => {
    const res = await bob.accept((await ann.invite()).code);
    expect(res.status).toBe(201);
    return {
      bobs: res.body as Person,
      anns: (await ann.sync(0)).people![0]!,
    };
  };
  const links = () =>
    t.db.prepare('SELECT COUNT(*) FROM people').pluck().get() as number;
  return { ...t, addUser, ann, bob, eve, link, links };
}

const error = (code: string) => ({ error: { code } });

describe('invitations', () => {
  it('gives a one-time code for 24 hours and stores only its hash', async () => {
    const t = await setup();
    const before = Date.now();
    const invite = await t.ann.invite();
    expect(invite.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const ttl = Date.parse(invite.expiresAt) - before;
    expect(ttl).toBeGreaterThanOrEqual(24 * HOUR);
    expect(ttl).toBeLessThan(24 * HOUR + 60_000);
    const row = t.db.prepare('SELECT * FROM people_invites').get() as {
      code_hash: Buffer;
    };
    expect(row.code_hash).toHaveLength(32);
    expect(JSON.stringify(row)).not.toContain(invite.code.slice(0, 4));

    // The list has no code; another user does not see or revoke the invitation.
    const { id, expiresAt } = invite;
    expect((await t.ann.call('GET', '/people/invites')).body).toEqual([
      { id, expiresAt },
    ]);
    expect((await t.eve.call('GET', '/people/invites')).body).toEqual([]);
    expect((await t.eve.call('DELETE', `/people/invites/${id}`)).status).toBe(
      404,
    );

    // Lower case and no dash is the same code.
    const typed = ` ${invite.code.replace('-', '').toLowerCase()} `;
    const check = await t.bob.check(typed);
    expect([check.status, check.body]).toEqual([200, { name: 'Ann' }]);
    expect((await t.bob.accept(typed)).status).toBe(201);
    expect((await t.ann.call('GET', '/people/invites')).body).toEqual([]);
  });

  it('answers wrong, used, revoked and expired codes alike (AC-A.5)', async () => {
    const t = await setup();
    const used = await t.ann.invite();
    await t.bob.accept(used.code);
    const revoked = await t.ann.invite();
    expect(
      (await t.ann.call('DELETE', `/people/invites/${revoked.id}`)).status,
    ).toBe(204);
    const expired = await t.ann.invite();
    t.db
      .prepare('UPDATE people_invites SET expires_at = ? WHERE id = ?')
      .run(Date.now(), expired.id);
    const codes = [used.code, revoked.code, expired.code, 'AAAA-AAAA', ''];
    const answers = [];
    for (const code of codes) {
      answers.push(await t.eve.check(code), await t.eve.accept(code));
    }
    for (const a of answers)
      expect([a.status, a.body]).toEqual([404, error('invite_invalid')]);
    // Even the inviter and the linked person learn nothing from a used code.
    expect((await t.ann.check(used.code)).status).toBe(404);
    expect((await t.bob.check(used.code)).status).toBe(404);
    expect(t.links()).toBe(2);
  });

  it('stops guessing after 10 wrong codes an hour, per user (AC-A.5)', async () => {
    const t = await setup();
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const own = await t.eve.invite();
    const { code } = await t.ann.invite();
    // 409 is not a guess.
    for (let i = 0; i < 12; i++)
      expect((await t.eve.check(own.code)).status).toBe(409);
    for (let i = 0; i < 5; i++) {
      expect((await t.eve.check('AAAA-AAAA')).status).toBe(404);
      expect((await t.eve.accept('AAAA-AAAA')).status).toBe(404);
    }
    for (const res of [await t.eve.check(code), await t.eve.accept(code)]) {
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('too_many_attempts');
      expect(res.headers.get('Retry-After')).toBe('3600');
    }
    expect((await t.bob.check(code)).status).toBe(200);
    now += HOUR;
    expect((await t.eve.accept(code)).status).toBe(201);
  });

  it('allows 10 open invitations', async () => {
    const t = await setup();
    const invites = [];
    for (let i = 0; i < 10; i++) invites.push(await t.ann.invite());
    const more = await t.ann.call('POST', '/people/invites');
    expect([more.status, more.body]).toEqual([409, error('invite_limit')]);
    // A new one does not cancel the earlier ones; a revoked one frees its place.
    expect((await t.bob.check(invites[0]!.code)).status).toBe(200);
    await t.ann.call('DELETE', `/people/invites/${invites[1]!.id}`);
    expect((await t.ann.call('POST', '/people/invites')).status).toBe(201);
  });

  it('makes one link of simultaneous accepts (E-6)', async () => {
    const t = await setup();
    const { code } = await t.ann.invite();
    const all = await Promise.all([
      t.bob.accept(code),
      t.bob.accept(code),
      t.eve.accept(code),
    ]);
    expect(all.map((r) => r.status).sort()).toEqual([201, 404, 404]);
    expect(t.links()).toBe(2);
  });

  it('refuses an own code and an existing link without burning the code (E-6)', async () => {
    const t = await setup();
    await t.link();
    const { code } = await t.ann.invite();
    for (const [user, wanted] of [
      [t.ann, 'invite_own'],
      [t.bob, 'already_linked'],
    ] as const)
      for (const res of [await user.check(code), await user.accept(code)])
        expect([res.status, res.body]).toEqual([409, error(wanted)]);
    expect((await t.eve.accept(code)).status).toBe(201);
  });

  it('needs a name on both sides and never shows the email (AC-A.4)', async () => {
    const t = await setup();
    const nameless = t.addUser(null);
    const { code } = await t.ann.invite();
    const create = await nameless.call('POST', '/people/invites');
    expect([create.status, create.body]).toEqual([409, error('name_required')]);
    expect((await nameless.check(code)).body).toEqual({ name: 'Ann' });
    const accept = await nameless.accept(code);
    expect([accept.status, accept.body]).toEqual([409, error('name_required')]);
    expect(t.links()).toBe(0);

    for (const name of ['', '   ', 'x'.repeat(101)])
      expect(
        (await nameless.call('PUT', '/account/name', { name })).status,
      ).toBe(400);
    const named = await nameless.call('PUT', '/account/name', {
      name: '  Dan ',
    });
    expect([named.status, named.body]).toEqual([200, { name: 'Dan' }]);
    expect((await nameless.accept(code)).status).toBe(201);
    expect((await t.ann.sync(0)).people![0]!.name).toBe('Dan');
  });
});

describe('links', () => {
  it('shows each side only a link id, a name and the shares (AC-H.5)', async () => {
    const t = await setup();
    const { anns, bobs } = await t.link();
    expect(anns).toEqual({
      id: expect.any(Number),
      name: 'Bob',
      shares: {
        dishes: true,
        recipes: false,
        fridge: false,
        recipeChecks: null,
      },
      sharesWithMe: {
        dishes: true,
        recipes: false,
        fridge: false,
        recipeChecks: false,
      },
      lastSharedAt: null,
    });
    expect(bobs).toEqual({ ...anns, id: expect.any(Number), name: 'Ann' });
    expect(bobs.id).not.toBe(anns.id);
  });

  it('answers 404 to a third user trying every id (AC-H.5)', async () => {
    const t = await setup();
    await t.link();
    const { id: inviteId } = await t.ann.invite();
    for (let id = 0; id <= 5; id++) {
      for (const res of [
        await t.eve.call('PATCH', `/people/${id}`, { shareDishes: false }),
        await t.eve.call('DELETE', `/people/${id}`),
        await t.eve.call('DELETE', `/people/invites/${id + inviteId - 2}`),
      ])
        expect([res.status, res.body]).toEqual([404, error('not_found')]);
    }
    expect((await t.eve.call('DELETE', '/people/x')).status).toBe(404);
    expect((await t.eve.sync(0)).people).toEqual([]);
    expect(t.links()).toBe(2);
    expect(
      t.db.prepare('SELECT MIN(share_dishes) FROM people').pluck().get(),
    ).toBe(1);
  });

  it('changes only the own side, and refuses the other side’s id', async () => {
    const t = await setup();
    const { anns, bobs } = await t.link();
    const { rev } = await t.bob.sync(0);
    expect(
      (await t.bob.call('PATCH', `/people/${anns.id}`, { shareDishes: false }))
        .status,
    ).toBe(404);
    const res = await t.ann.call('PATCH', `/people/${anns.id}`, {
      shareDishes: false,
    });
    expect(res.body).toEqual({
      ...anns,
      shares: {
        dishes: false,
        recipes: false,
        fridge: false,
        recipeChecks: null,
      },
    });
    expect((await t.bob.sync(rev)).people).toEqual([
      {
        ...bobs,
        sharesWithMe: {
          dishes: false,
          recipes: false,
          fridge: false,
          recipeChecks: false,
        },
      },
    ]);
    const shares = (a: { id: number }, b: { id: number }) =>
      sharesWith(t.db, a.id, b.id, 'dishes');
    expect(shares(t.ann, t.bob)).toBe(false);
    expect(shares(t.bob, t.ann)).toBe(true);
    expect(shares(t.ann, t.eve)).toBe(false);
  });

  it('lets the owner allow recipe checks once the recipes are open (ADR-0078 §6)', async () => {
    const t = await setup();
    const { anns, bobs } = await t.link();
    const patch = async (body: object) => {
      const res = await t.ann.call('PATCH', `/people/${anns.id}`, body);
      const { recipes, recipeChecks } = (await t.ann.sync(0)).people![0]!
        .shares;
      const theirs = (await t.bob.sync(0)).people!.find(
        (p) => p.id === bobs.id,
      )!.sharesWithMe;
      expect(theirs).toMatchObject({
        recipes,
        recipeChecks: recipeChecks === true,
      });
      return [res.status, recipes, recipeChecks];
    };
    // Not without the recipes, nor in the request that closes them; nothing of it is applied.
    for (const recipeChecks of [true, false]) {
      expect(await patch({ recipeChecks })).toEqual([400, false, null]);
      expect(
        await patch({ shareRecipes: false, shareDishes: false, recipeChecks }),
      ).toEqual([400, false, null]);
    }
    expect((await t.ann.sync(0)).people![0]!.shares.dishes).toBe(true);

    // An older app opens the recipes only.
    expect(await patch({ shareRecipes: true })).toEqual([200, true, null]);
    const [annRev, bobRev] = [
      (await t.ann.sync(0)).rev,
      (await t.bob.sync(0)).rev,
    ];
    expect(await patch({ recipeChecks: false })).toEqual([200, true, false]);
    expect((await t.ann.sync(annRev)).people).toHaveLength(1);
    // "Not now" is not told to the other side.
    expect((await t.bob.sync(bobRev)).people).toBeUndefined();
    expect(await patch({ recipeChecks: true })).toEqual([200, true, true]);
    const seen = await t.bob.sync(bobRev);
    expect(seen.people).toHaveLength(1);

    // A repeat tells nothing; an older app's request keeps the answer.
    expect(await patch({ shareRecipes: true })).toEqual([200, true, true]);
    expect(await patch({ recipeChecks: true })).toEqual([200, true, true]);
    expect((await t.bob.sync(seen.rev)).people).toBeUndefined();

    // Allowed ends only with the recipes.
    expect(await patch({ recipeChecks: false })).toEqual([400, true, true]);
    expect(
      await patch({
        shareRecipes: false,
        shareDishes: false,
        recipeChecks: true,
      }),
    ).toEqual([400, true, true]);
    expect((await t.ann.sync(0)).people![0]!.shares.dishes).toBe(true);
    expect(await patch({ shareRecipes: false })).toEqual([200, false, null]);
    expect(await patch({ shareRecipes: true, recipeChecks: true })).toEqual([
      200,
      true,
      true,
    ]);
    const declined = await t.bob.call('POST', `/people/${bobs.id}/decline`, {
      kind: 'recipes',
    });
    expect(declined.body.sharesWithMe).toMatchObject({
      recipes: false,
      recipeChecks: false,
    });
    expect(await patch({ shareRecipes: true })).toEqual([200, true, null]);
  });

  it('removes a link for both; a new one gets a new id (AC-A.6)', async () => {
    const t = await setup();
    const { anns, bobs } = await t.link();
    const [annRev, bobRev] = [
      (await t.ann.sync(0)).rev,
      (await t.bob.sync(0)).rev,
    ];
    expect((await t.bob.call('DELETE', `/people/${bobs.id}`)).status).toBe(204);
    expect((await t.ann.sync(annRev)).people).toEqual([]);
    expect((await t.bob.sync(bobRev)).people).toEqual([]);
    expect(t.links()).toBe(0);
    expect(sharesWith(t.db, t.ann.id, t.bob.id, 'dishes')).toBe(false);
    expect((await t.link()).anns.id).toBeGreaterThan(anns.id);
  });

  it('removes a deleted account from the others at the next sync (H.7)', async () => {
    const t = await setup();
    await t.link();
    expect((await t.eve.accept((await t.bob.invite()).code)).status).toBe(201);
    await t.bob.invite();
    const [annRev, eveRev] = [
      (await t.ann.sync(0)).rev,
      (await t.eve.sync(0)).rev,
    ];
    expect(
      (await t.ann.call('DELETE', `/admin/users/${t.bob.id}`)).status,
    ).toBe(204);
    expect((await t.ann.sync(annRev)).people).toEqual([]);
    expect((await t.eve.sync(eveRev)).people).toEqual([]);
    expect(t.links()).toBe(0);
    expect(
      t.db
        .prepare('SELECT COUNT(*) FROM people_invites WHERE user_id = ?')
        .pluck()
        .get(t.bob.id),
    ).toBe(0);
  });
});

describe('sync', () => {
  it('sends the whole list on the first load and after a change only', async () => {
    const t = await setup();
    // since = 0 always asks for everything, so the first change moves rev away from it.
    await t.ann.call('PUT', '/account/name', { name: 'Anna' });
    const first = await t.ann.sync(0);
    expect(first.people).toEqual([]);
    expect((await t.ann.sync(first.rev)).people).toBeUndefined();
    await t.link();
    const linked = await t.ann.sync(first.rev);
    expect(linked.people).toHaveLength(1);
    expect((await t.ann.sync(linked.rev)).people).toBeUndefined();

    await t.bob.call('PUT', '/account/name', { name: 'Robert' });
    expect((await t.ann.sync(linked.rev)).people![0]!.name).toBe('Robert');
  });

  it('sends the list on a later page when the changes take several', async () => {
    const t = await setup();
    t.db.transaction(() => {
      const add = t.db.prepare(
        'INSERT INTO meal_tombstones (user_id, client_id, rev) VALUES (?, ?, ?)',
      );
      for (let i = 0; i <= SYNC_PAGE_SIZE; i++)
        add.run(t.ann.id, `c${i}`, bumpRev(t.db, t.ann.id));
    })();
    await t.bob.accept((await t.ann.invite()).code);
    const one = await t.ann.sync(1);
    expect([one.more, one.people]).toEqual([true, undefined]);
    const two = await t.ann.sync(one.rev);
    expect([two.more, two.people?.length]).toEqual([false, 1]);
  });
});

describe('privacy', () => {
  it('leaves codes and names out of the logs, links out of the export', async () => {
    const t = await setup();
    const logged: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const)
      vi.spyOn(console, level).mockImplementation((...a) => logged.push(...a));
    await t.link();
    const { code } = await t.ann.invite();
    // An unexpected failure is the one case that logs a request.
    t.db.exec(
      "CREATE TRIGGER boom BEFORE INSERT ON people BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    expect((await t.eve.accept(code)).status).toBe(500);
    expect(logged.length).toBeGreaterThan(0);
    const text = logged
      .map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a)))
      .join(' ');
    expect(text).not.toContain(code);
    expect(text).not.toMatch(/\b(Ann|Bob|Eve)\b/);
    // The failed accept did not burn the code.
    t.db.exec('DROP TRIGGER boom');
    expect((await t.eve.check(code)).status).toBe(200);

    const file = await t.ann.call('GET', '/export?format=json');
    expect(file.status).toBe(200);
    expect(file.text).not.toMatch(/Bob|people/);
  });

  it('needs a session: anonymous and API tokens are refused', async () => {
    const t = await setup();
    const token = (
      await t.ann.call('POST', '/tokens', {
        name: 'x',
        scope: 'write',
        expiresInDays: null,
      })
    ).body.token as string;
    expect(token).toMatch(/^oct_/);
    const authorization = `Bearer ${token}`;
    const get = (path: string, headers: Record<string, string>) =>
      t.app.request(path, { headers }).then((r) => r.status);
    expect(await get('/api/people/invites', {})).toBe(401);
    expect(await get('/api/people/invites', { authorization })).toBe(401);
    expect(await get('/api/v1/people/invites', { authorization })).toBe(404);
  });
});
