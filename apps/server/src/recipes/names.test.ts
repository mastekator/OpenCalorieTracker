import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recognition } from '@oct/shared';
import { aiSetup, mockModel } from '../test/ai.js';
import { questionNames } from './names.js';

const DAY = 86_400_000;
const dish = {
  name: 'Soup',
  grams: 200,
  kcal: 150,
  proteinG: 5,
  fatG: 5,
  carbsG: 20,
  confidence: 0.8,
};
const option = (name: string, recipe: string | null = null) => ({
  ...dish,
  confidence: undefined,
  label: name,
  name,
  fiberG: 4,
  recipe,
});
/** The model offers every one of `recipes` next to its own guess. */
const answer = (recipes: string[], over: object = {}) => ({
  dishes: [{ ...dish, ref: 'd1' }],
  questions: [
    {
      ...{ dish: 0, plate: -1, text: 'What is it?', guess: 0, what: true },
      options: [option('Soup'), ...recipes.map((r) => option(r, r))],
      ...over,
    },
  ],
});

let cleanup: (() => Promise<void>) | undefined;
let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

/** «Me» takes the photo and is linked to Ann, then to Bob; Carl is a stranger. */
async function setup(...answers: object[]) {
  const model = mockModel(...answers);
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const { db } = t;
  const me = db
    .prepare("SELECT id FROM users WHERE email = 'admin@example.com'")
    .pluck()
    .get() as number;
  const user = (name: string) =>
    db
      .prepare(
        "INSERT INTO users (email, name, role, webauthn_user_id, created_at) VALUES (?, ?, 'user', randomblob(16), 0) RETURNING id",
      )
      .pluck()
      .get(`${name}@example.com`, name) as number;
  const [ann, bob, carl] = [user('Annabel'), user('Bobby'), user('Carlos')];
  const link = (a: number, b: number) => {
    const add = db.prepare(
      'INSERT INTO people (user_id, person_id, created_at) VALUES (?, ?, 0)',
    );
    add.run(a, b);
    add.run(b, a);
  };
  link(me, ann);
  link(me, bob);
  link(ann, carl);
  const share = (
    from: number,
    to: number,
    kind: 'recipes' | 'fridge',
    on = true,
  ) =>
    db
      .prepare(
        `UPDATE people SET share_${kind} = ? WHERE user_id = ? AND person_id = ?`,
      )
      .run(+on, from, to);
  const recipe = (owner: number, name: string, hidden = 0) =>
    db
      .prepare(
        `INSERT INTO recipes (user_id, name, name_key, hidden, rev, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 0, 0) RETURNING id`,
      )
      .pluck()
      .get(owner, name, name, hidden) as number;
  const pot = (
    owner: number,
    name: string,
    recipeId: number | null = null,
    over: { days?: number; grams?: number; discarded?: boolean } = {},
  ) =>
    db
      .prepare(
        `INSERT INTO ready_dishes (user_id, added_by, recipe_id, name, kcal_100, protein_100, fat_100,
           carbs_100, initial_g, cooked_at, discarded_at, rev)
         VALUES (?, ?, ?, ?, 120, 10, 4, 12, ?, ?, ?, 1) RETURNING id`,
      )
      .pluck()
      .get(
        owner,
        owner,
        recipeId,
        name,
        over.grams ?? 1000,
        Date.now() - (over.days ?? 0) * DAY - 1000,
        over.discarded ? 1 : null,
      ) as number;
  const eat = (userId: number, readyId: number, grams: number) => {
    const meal = db
      .prepare(
        `INSERT INTO meals (user_id, client_id, eaten_at, tz_offset_min, local_date, meal_type, rev, created_at, updated_at)
         VALUES (?, ?, 0, 0, '2026-01-10', 'lunch', 1, 0, 0) RETURNING id`,
      )
      .pluck()
      .get(userId, randomUUID()) as number;
    db.prepare(
      `INSERT INTO meal_items (meal_id, position, name, name_key, grams, kcal, protein_g, fat_g, carbs_g, source, ready_dish_id)
       VALUES (?, 0, 'x', 'x', ?, 1, 1, 1, 1, 'recipe', ?)`,
    ).run(meal, grams, readyId);
  };
  const names = () => questionNames(db, me).map((r) => r.name);
  const sent = (call = 0) =>
    JSON.stringify(model.doGenerateCalls[call]!.prompt);
  const refine = (body: object) =>
    t.app.request('/api/ai/refine', {
      method: 'POST',
      headers: {
        cookie: t.cookie,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        requestId: randomUUID(),
        sessionId: randomUUID(),
        dishes: [{ ...dish, id: 'd1', confidence: undefined, fixed: [] }],
        ...body,
      }),
    });
  const options = async () => {
    const res = await t.recognize(await t.upload());
    expect(res.status).toBe(200);
    const { questions } = (await res.json()) as Recognition;
    return questions!.flatMap((q) => q.options).slice(1);
  };
  return {
    ...{ ...t, me, ann, bob, carl, share, recipe, pot, eat },
    ...{ names, sent, refine, options },
  };
}

it('recognizing, again and refining offer an open recipe and a cooked dish; nothing closed is sent', async () => {
  const offer = answer(['Ann pie', 'Ann stew']);
  const t = await setup(offer, offer, offer, offer);
  t.share(t.ann, t.me, 'recipes');
  t.share(t.ann, t.me, 'fridge');
  const pie = t.recipe(t.ann, 'Ann pie');
  const stew = t.pot(t.ann, 'Ann stew', t.recipe(t.ann, 'Ann stew'));
  const hidden = t.recipe(t.ann, 'Secret cake', 1);
  t.pot(t.ann, 'Secret cake leftovers', hidden);
  t.pot(t.ann, 'Stranger dish', t.recipe(t.carl, 'Stranger recipe'));
  t.recipe(t.bob, 'Closed recipe');
  t.pot(t.bob, 'Closed dish');

  const photoId = await t.upload();
  const answers = [
    await t.recognize(photoId),
    await t.refine({ mode: 'again', text: '', photoId }),
    await t.refine({ mode: 'refine', text: 'with meat' }),
  ];
  for (const [i, res] of answers.entries()) {
    expect(res.status).toBe(200);
    const { questions } = (await res.json()) as Recognition;
    const [, first, second] = questions![0]!.options;
    expect(first).toMatchObject({ name: 'Ann pie', recipeId: pie });
    // 200 g of the dish at 120 kcal per 100 g, without the model's fiber.
    expect(second).toEqual({
      ...{ label: 'Ann stew', name: 'Ann stew', readyDishId: stew },
      ...{ grams: 200, kcal: 240, proteinG: 20, fatG: 8, carbsG: 24 },
    });
    expect(t.sent(i)).toContain('Ann pie');
    expect(t.sent(i)).toContain('Ann stew');
    expect(t.sent(i)).not.toMatch(
      /Secret|Stranger|Closed|Annabel|Bobby|Carlos/,
    );
  }
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ann pie|Ann stew/);

  t.share(t.ann, t.me, 'recipes', false);
  t.share(t.ann, t.me, 'fridge', false);
  await t.recognize(await t.upload());
  expect(t.sent(3)).not.toMatch(/Ann (pie|stew)|<recipes>/);
});

it('one access does not open the other', async () => {
  const t = await setup();
  t.pot(t.ann, 'Dish', t.recipe(t.ann, 'Recipe'));
  t.share(t.ann, t.me, 'fridge');
  expect(t.names()).toEqual(['Dish']);
  t.share(t.ann, t.me, 'fridge', false);
  t.share(t.ann, t.me, 'recipes');
  expect(t.names()).toEqual(['Recipe']);
});

it('only cooked dishes with something left, of the last 30 days, in one’s own fridge too', async () => {
  const t = await setup();
  t.share(t.ann, t.me, 'fridge');
  for (const owner of [t.me, t.ann]) {
    const by = owner === t.me ? 'my' : 'her';
    t.pot(owner, `${by} fresh`, null, { days: 29 });
    t.pot(owner, `${by} old`, null, { days: 31 });
    t.pot(owner, `${by} thrown`, null, { discarded: true });
    // Eaten by two people together: each one's own portion counts.
    const eaten = t.pot(owner, `${by} eaten`, null, { grams: 300 });
    t.eat(t.me, eaten, 200);
    t.eat(t.ann, eaten, 100);
  }
  expect(t.names()).toEqual(['my fresh', 'her fresh']);
});

it('own recipes first, then dishes, then open recipes, 100 at most', async () => {
  const t = await setup();
  t.share(t.ann, t.me, 'recipes');
  t.recipe(t.ann, 'Theirs');
  t.pot(t.me, 'Dish');
  for (let i = 0; i < 98; i++) t.recipe(t.me, `Mine ${i}`);
  expect(t.names().slice(-2)).toEqual(['Dish', 'Theirs']);
  t.recipe(t.me, 'Mine 98');
  expect(t.names()).toHaveLength(100);
  expect(t.names()).not.toContain('Theirs');
  t.recipe(t.me, 'Mine 99');
  expect(t.names().filter((n) => !n.startsWith('Mine'))).toEqual([]);
});

it('the request of a person without links and cooked dishes is as before, repeats included', async () => {
  const t = await setup({ dishes: [dish] }, { dishes: [dish] });
  await t.recognize(await t.upload());
  expect(t.sent()).not.toContain('<recipes>');
  t.recipe(t.me, 'Plov');
  t.recipe(t.me, 'Plov');
  await t.recognize(await t.upload());
  expect(t.sent(1)).toContain(
    JSON.stringify('<recipes>["Plov","Plov"]</recipes>').slice(1, -1),
  );
});

describe('a dish by a recipe of a third person (ADR-0096 §3)', () => {
  type T = Awaited<ReturnType<typeof setup>>;
  it.each<[string, boolean, (t: T) => void]>([
    [
      'the author owns the fridge',
      true,
      (t) => t.pot(t.ann, 'Dish', t.recipe(t.ann, 'R')),
    ],
    [
      'the recipe is open to me',
      true,
      (t) => {
        t.share(t.bob, t.me, 'recipes');
        t.pot(t.ann, 'Dish', t.recipe(t.bob, 'R'));
      },
    ],
    [
      'the author runs my fridge with me',
      true,
      (t) => {
        t.share(t.me, t.bob, 'fridge');
        t.pot(t.me, 'Dish', t.recipe(t.bob, 'R'));
      },
    ],
    [
      'the author runs my fridge, the dish is in another one',
      false,
      (t) => {
        t.share(t.me, t.bob, 'fridge');
        t.pot(t.ann, 'Dish', t.recipe(t.bob, 'R'));
      },
    ],
    ['none of these', false, (t) => t.pot(t.me, 'Dish', t.recipe(t.bob, 'R'))],
    [
      'hidden, whatever else is true',
      false,
      (t) => {
        t.share(t.bob, t.me, 'recipes');
        t.share(t.me, t.bob, 'fridge');
        t.pot(t.me, 'Dish', t.recipe(t.bob, 'R', 1));
      },
    ],
    [
      'the recipe is mine',
      true,
      (t) => t.pot(t.ann, 'Dish', t.recipe(t.me, 'R')),
    ],
    ['the recipe is deleted', true, (t) => t.pot(t.ann, 'Dish')],
  ])('%s: %s', async (_, goes, given) => {
    const t = await setup();
    t.share(t.ann, t.me, 'fridge');
    given(t);
    expect(t.names().includes('Dish')).toBe(goes);
  });
});

describe('one name of several things (ADR-0096 §6)', () => {
  type T = Awaited<ReturnType<typeof setup>>;
  type Ids = { recipeId?: number; readyDishId?: number }[];
  it.each<[string, (t: T) => Ids]>([
    [
      'my recipe and another person’s: mine',
      (t) => {
        t.recipe(t.ann, 'Plov');
        return [{ recipeId: t.recipe(t.me, 'plov') }];
      },
    ],
    [
      'my recipe and its dish: the recipe',
      (t) => {
        const recipeId = t.recipe(t.me, 'Plov');
        t.pot(t.me, 'Plov', recipeId);
        return [{ recipeId }];
      },
    ],
    [
      'my recipe and a dish by another one: both',
      (t) => {
        const recipeId = t.recipe(t.me, 'Plov');
        const theirs = t.recipe(t.ann, 'Plov');
        return [{ recipeId }, { readyDishId: t.pot(t.ann, 'Plov', theirs) }];
      },
    ],
    [
      'a dish and another person’s recipe: the dish',
      (t) => [{ readyDishId: t.pot(t.ann, 'Plov', t.recipe(t.ann, 'Plov')) }],
    ],
    [
      'several dishes, one of a deleted recipe: the oldest with enough',
      (t) => {
        t.pot(t.ann, 'Plov', null, { days: 3, grams: 150 });
        t.pot(t.ann, 'Plov', t.recipe(t.ann, 'Plov'), { days: 1 });
        return [{ readyDishId: t.pot(t.ann, 'Plov', null, { days: 2 }) }];
      },
    ],
    [
      'several dishes: my fridge first',
      (t) => {
        t.pot(t.ann, 'Plov', null, { days: 3 });
        return [{ readyDishId: t.pot(t.me, 'Plov') }];
      },
    ],
    [
      'recipes of two people: of the one linked first',
      (t) => {
        t.recipe(t.bob, 'Plov');
        return [{ recipeId: t.recipe(t.ann, 'Plov') }];
      },
    ],
  ])('%s', async (_, given) => {
    const t = await setup(answer(['Plov']), answer(['Plov'], { what: false }));
    for (const p of [t.ann, t.bob]) t.share(p, t.me, 'recipes');
    t.share(t.ann, t.me, 'fridge');
    const ids = given(t);
    const pick = (o: Ids[number]) => ({
      ...(o.recipeId !== undefined && { recipeId: o.recipeId }),
      ...(o.readyDishId !== undefined && { readyDishId: o.readyDishId }),
    });
    expect((await t.options()).map(pick)).toEqual(ids);
    expect((await t.options()).map(pick)).toEqual(ids);
    expect(t.sent().match(/plov/gi)).toHaveLength(1);
  });

  it('named like the guess: a dish and another person’s recipe stay, my recipe goes as before', async () => {
    const same = answer(['Soup']);
    const t = await setup(same, same, same);
    t.share(t.ann, t.me, 'recipes');
    const theirs = t.recipe(t.ann, 'Soup');
    expect(await t.options()).toMatchObject([{ recipeId: theirs }]);
    const pot = t.pot(t.me, 'Soup');
    expect(await t.options()).toMatchObject([{ readyDishId: pot }]);
    t.db.prepare('DELETE FROM ready_dishes').run();
    t.recipe(t.me, 'Soup');
    expect(await t.options()).toEqual([]);
  });

  it('a cooked dish is never the guess, and the guess survives the limit of four', async () => {
    const t = await setup(
      answer(['Dish'], { guess: 1 }),
      answer(['Plov', 'A', 'B'], {
        options: [
          ...['Plov', 'A', 'B'].map((r) => option(r, r)),
          option('Soup'),
        ],
        guess: 3,
      }),
    );
    t.pot(t.me, 'Dish');
    expect(await t.options()).toEqual([]);
    for (const name of ['Plov', 'A', 'B']) t.recipe(t.me, name);
    t.pot(t.me, 'Plov');
    const res = await t.recognize(await t.upload());
    const [q] = ((await res.json()) as Recognition).questions!;
    expect(q!.options.map((o) => o.name)).toEqual([
      'Plov',
      'Plov',
      'A',
      'Soup',
    ]);
    expect(q!.guess).toBe(3);
  });
});
