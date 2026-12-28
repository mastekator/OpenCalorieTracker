import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diet, RecipeCheck, SyncResponse } from '@oct/shared';
import { aiSetup, mockModel, reply } from '../test/ai.js';

const DIET: Diet = { type: 'none', avoid: ['gluten_free'], custom: null };
const AUTHOR_DIET: Diet = { type: 'vegan', avoid: [], custom: 'no zebranuts' };
const recipe = {
  name: 'Secret pie',
  cookedG: null,
  servings: 2,
  note: 'Secret note',
  photoId: null,
  ingredients: ['Flour', 'Milk'].map((name) => ({
    name,
    grams: 100,
    kcal: 100,
    proteinG: 1,
    fatG: 1,
    carbsG: 1,
    source: 'manual',
  })),
  steps: [{ text: 'Secret step', photoId: null }],
  per100: null,
  servingG: null,
};
const answer = {
  items: [
    { index: 0, keys: ['gluten'], custom: [], unclear: false },
    { index: 1, keys: [], custom: [], unclear: false },
  ],
};
const ITEMS = [
  { name: 'Flour', mark: { items: ['gluten'], allergy: true } },
  { name: 'Milk' },
];
const NOT_FOUND = [404, { error: { code: 'not_found' } }];

let cleanup: (() => Promise<void>) | undefined;
/** Ann owns the recipes; Bob, with his own diet, is linked to her; Eve is linked to Bob only. */
async function setup(
  model: Parameters<typeof aiSetup>[0] = mockModel(answer, answer, answer),
) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  t.db.exec(
    `INSERT INTO users (email, role, webauthn_user_id, created_at) VALUES ('eve@example.com', 'user', randomblob(16), 0);
     INSERT INTO passwords (user_id, hash, updated_at)
       SELECT (SELECT id FROM users WHERE email = 'eve@example.com'), hash, 0 FROM passwords
       WHERE user_id = (SELECT id FROM users WHERE email = 'b@example.com')`,
  );
  t.consentAll();
  const user = async (email: string) => {
    const cookie = await t.signIn(email);
    const id = t.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .pluck()
      .get(email) as number;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await t.app.request(`/api${path}`, {
        method,
        headers: {
          cookie,
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    };
    const sync = async (since = 0) =>
      (await call('GET', `/sync?since=${since}`)).body as SyncResponse;
    const setDiet = async (diet: Diet) =>
      expect(
        (
          await call('PUT', '/profile', {
            profile: {
              sex: null,
              birthDate: null,
              heightCm: null,
              weightKg: null,
              activity: null,
              goal: null,
              targetWeightKg: null,
              deadline: null,
            },
            manual: null,
            diet,
          })
        ).status,
      ).toBe(200);
    const create = async () =>
      (await call('POST', '/recipes', recipe)).body.id as number;
    return { id, call, sync, setDiet, create };
  };
  const ann = await user('admin@example.com');
  const bob = await user('b@example.com');
  const eve = await user('eve@example.com');
  await ann.setDiet(AUTHOR_DIET);
  await bob.setDiet(DIET);
  await eve.setDiet(DIET);
  const link = (a: number, b: number) =>
    t.db
      .prepare(
        'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, 0) RETURNING id',
      )
      .pluck()
      .get(a, b) as number;
  // Eve's first, so a link id is not a user id.
  const eveBob = link(eve.id, bob.id);
  const bobEve = link(bob.id, eve.id);
  const annId = link(bob.id, ann.id);
  const bobId = link(ann.id, bob.id);
  const share = async (body: object) =>
    expect((await ann.call('PATCH', `/people/${bobId}`, body)).status).toBe(
      200,
    );
  const allow = () => share({ shareRecipes: true, recipeChecks: true });
  const ask = (
    id: number | string,
    person: number | string = annId,
    as = bob,
  ) => as.call('POST', `/ai/people/${person}/recipes/${id}/check`);
  const check = async (id: number, person = annId, as = bob) => {
    const res = await ask(id, person, as);
    expect(res.status).toBe(200);
    return res.body as RecipeCheck;
  };
  /** Who has a check of what. */
  const rows = () =>
    t.db
      .prepare('SELECT user_id, recipe_id FROM recipe_checks ORDER BY user_id')
      .raw()
      .all();
  return {
    ...t,
    ann,
    bob,
    eve,
    annId,
    bobId,
    bobEve,
    eveBob,
    share,
    allow,
    ask,
    check,
    rows,
  };
}
type T = Awaited<ReturnType<typeof setup>>;

/** A model that answers only after `release`. */
function gated() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      await gate;
      return reply(answer);
    },
  });
  const asked = () =>
    vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
  return { model, release, asked };
}

const ENDS: [string, (t: T, id: number) => Promise<unknown>][] = [
  ['closing the recipes', (t) => t.share({ shareRecipes: false })],
  [
    'declining them',
    (t) =>
      t.bob.call('POST', `/people/${t.annId}/decline`, { kind: 'recipes' }),
  ],
  ['removing the link', (t) => t.ann.call('DELETE', `/people/${t.bobId}`)],
  [
    'hiding the recipe',
    (t, id) => t.ann.call('PUT', `/recipes/${id}/hidden`, { hidden: true }),
  ],
  ['deleting the recipe', (t, id) => t.ann.call('DELETE', `/recipes/${id}`)],
];

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

describe("a check of another person's recipe", () => {
  it("uses the viewer's diet and tells the model nothing of the author (AC-D.1, D.3)", async () => {
    const model = mockModel(answer);
    const t = await setup(model);
    await t.allow();
    const id = await t.ann.create();
    // The author's consent does not matter.
    t.db.prepare('DELETE FROM ai_consents WHERE user_id = ?').run(t.ann.id);
    expect(await t.check(id)).toEqual({
      recipeId: id,
      personId: t.annId,
      diet: DIET,
      items: ITEMS,
      checkedAt: expect.any(String),
    });
    expect(model.doGenerateCalls[0]!.prompt.slice(1)).toEqual([
      expect.objectContaining({
        role: 'user',
        content: [
          expect.objectContaining({
            text:
              'ingredients: [{"index":0,"name":"Flour"},{"index":1,"name":"Milk"}]\n' +
              '<user_diet>{"avoid":["no gluten: wheat, rye, barley"],"allowed":["gluten"]}</user_diet>',
          }),
        ],
      }),
    ]);
  });

  it("needs the viewer's consent and keeps to their one call at a time", async () => {
    const { model, release, asked } = gated();
    const t = await setup(model);
    await t.allow();
    const [a, b] = [await t.ann.create(), await t.ann.create()];
    const first = t.ask(a);
    await asked();
    expect((await t.ask(b)).status).toBe(429);
    // The author is not held up by it.
    const own = t.ann.call('POST', `/ai/recipes/${b}/check`);
    release();
    expect([(await first).status, (await own).status]).toEqual([200, 200]);
    t.db.prepare('DELETE FROM ai_consents WHERE user_id = ?').run(t.bob.id);
    expect((await t.ask(b)).status).toBe(403);
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('leaves no trace for the author (AC-D.2)', async () => {
    const t = await setup();
    await t.allow();
    const id = await t.ann.create();
    const state = async () => ({
      sync: await t.ann.sync(),
      user: t.db
        .prepare(
          'SELECT sync_rev, people_rev, recipes_rev FROM users WHERE id = ?',
        )
        .get(t.ann.id),
      recipe: t.db.prepare('SELECT * FROM recipes WHERE id = ?').get(id),
    });
    const before = await state();
    await t.check(id);
    expect(await state()).toEqual(before);
  });

  it('comes with sync under the link of the viewer, and fresh without the model', async () => {
    const model = mockModel(answer, answer);
    const t = await setup(model);
    await t.allow();
    const id = await t.ann.create();
    const own = await t.bob.create();
    const { rev } = await t.bob.sync();
    const theirs = await t.check(id);
    const mine = (await t.bob.call('POST', `/ai/recipes/${own}/check`)).body;
    expect(mine).not.toHaveProperty('personId');
    expect((await t.bob.sync(rev)).recipeChecks).toEqual([theirs, mine]);
    expect(await t.check(id)).toEqual(theirs);
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('is the same 404 without the right, and the model is not asked (AC-D.5)', async () => {
    const model = mockModel(answer);
    const t = await setup(model);
    const id = await t.ann.create();
    const own = await t.bob.create();
    const refused = async (...args: Parameters<T['ask']>) => {
      const res = await t.ask(...args);
      expect([res.status, res.body]).toEqual(NOT_FOUND);
    };
    await refused(id);
    // As an older app opens them, then "not now".
    await t.share({ shareRecipes: true });
    await refused(id);
    await t.share({ recipeChecks: false });
    await refused(id);
    await t.share({ recipeChecks: true });
    const hidden = await t.ann.create();
    await t.ann.call('PUT', `/recipes/${hidden}/hidden`, { hidden: true });
    for (const x of [hidden, own, 999, 'abc']) await refused(x);
    for (const x of [t.bobEve, t.bobId, 999, 'x']) await refused(id, x);
    for (const x of [t.eveBob, t.annId, t.bobId, t.bobEve])
      await refused(id, x, t.eve);
    // Not by the route of one's own recipes either.
    const res = await t.bob.call('POST', `/ai/recipes/${id}/check`);
    expect([res.status, res.body]).toEqual(NOT_FOUND);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it('does not come along with a copy of the recipe (AC-C.5)', async () => {
    const t = await setup();
    await t.allow();
    const id = await t.ann.create();
    await t.check(id);
    const copy = await t.bob.call(
      'POST',
      `/people/${t.annId}/recipes/${id}/copy`,
      { clientId: '7b0e2a52-6a0c-4c39-9d0f-2f6a3c1b8d11' },
    );
    expect(copy.status).toBeLessThan(300);
    expect(t.rows()).toEqual([[t.bob.id, id]]);
  });
});

describe('the end of the access (AC-D.6)', () => {
  it.each(ENDS)('%s deletes the check', async (name, end) => {
    const t = await setup();
    await t.allow();
    const id = await t.ann.create();
    await t.check(id);
    await t.ann.call('POST', `/ai/recipes/${id}/check`);
    expect(t.rows()).toHaveLength(2);
    await end(t, id);
    // The author's own check stays while the recipe does.
    expect(t.rows()).toEqual(
      name === 'deleting the recipe' ? [] : [[t.ann.id, id]],
    );
    const res = await t.ask(id);
    expect([res.status, res.body]).toEqual(NOT_FOUND);
  });

  it.each(ENDS)('%s during a check saves nothing', async (_, end) => {
    const { model, release, asked } = gated();
    const t = await setup(model);
    await t.allow();
    const id = await t.ann.create();
    const first = t.ask(id);
    await asked();
    await end(t, id);
    // A second tap does not join the call without the right.
    expect((await t.ask(id)).status).toBe(404);
    release();
    expect((await first).status).toBe(404);
    expect(t.rows()).toEqual([]);
  });

  it('removing the link deletes the checks of both, not those of others', async () => {
    const t = await setup();
    await t.allow();
    await t.bob.call('PATCH', `/people/${t.annId}`, {
      shareRecipes: true,
      recipeChecks: true,
    });
    await t.bob.call('PATCH', `/people/${t.bobEve}`, {
      shareRecipes: true,
      recipeChecks: true,
    });
    const [anns, bobs] = [await t.ann.create(), await t.bob.create()];
    await t.check(anns);
    await t.check(bobs, t.bobId, t.ann);
    await t.check(bobs, t.eveBob, t.eve);
    await t.bob.call('DELETE', `/people/${t.annId}`);
    expect(t.rows()).toEqual([[t.eve.id, bobs]]);
  });

  it("goes with the author's account", async () => {
    const t = await setup();
    await t.bob.call('PATCH', `/people/${t.annId}`, {
      shareRecipes: true,
      recipeChecks: true,
    });
    await t.check(await t.bob.create(), t.bobId, t.ann);
    expect(
      (await t.ann.call('DELETE', `/admin/users/${t.bob.id}`)).status,
    ).toBe(204);
    expect(t.rows()).toEqual([]);
  });
});
