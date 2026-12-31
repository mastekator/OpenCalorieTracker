import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isStaple, searchKey, translit, type Food } from '@oct/shared';
import {
  indexFoods,
  isExactMatch,
  headWord,
  loadFoods,
  matchFood,
  matchIngredient,
  searchFoods,
  withinOneEdit,
  nameScore,
  SPOKEN_NAMES,
} from './search.js';

const index = loadFoods();
const names = (q: string, locale: 'en' | 'ru' = 'ru') =>
  searchFoods(index, searchKey(q), locale).map((m) => m.name);

describe('foods.json', () => {
  it('passes the schema: unique ids, kcal 0–900, both names, portions > 0', () => {
    expect(index.length).toBeGreaterThanOrEqual(1500);
    expect(index.length).toBeLessThanOrEqual(3000);
  });
  it('staples (OCT-992): exactly these names, EN and RU', () => {
    const found = index
      .flatMap(({ food }) => [food.names.en, food.names.ru])
      .filter(isStaple);
    expect(found.sort()).toEqual([
      'Allspice, ground',
      'Anise seed',
      'Basil, dried',
      'Bay leaf',
      'Bottled water',
      'Cardamom',
      'Chili powder',
      'Cinnamon, ground',
      'Cloves, ground',
      'Coriander leaf, dried',
      'Cumin seed',
      'Curry powder',
      'Garlic powder',
      'Ginger, ground',
      'Nutmeg, ground',
      'Onion powder',
      'Oregano, dried',
      'Paprika',
      'Parsley, dried',
      'Pepper, black',
      'Pepper, red or cayenne',
      'Pepper, white',
      'Rosemary, dried',
      'Saffron',
      'Salt, table',
      'Tap water',
      'Thyme, dried',
      'Turmeric, ground',
      'Анис, семена',
      'Базилик сушёный',
      'Вода бутилированная',
      'Вода водопроводная',
      'Гвоздика молотая',
      'Душистый перец молотый',
      'Зира (кумин), семена',
      'Имбирь молотый',
      'Кардамон',
      'Карри, порошок',
      'Кориандр сушёный, листья',
      'Кориандр, семена',
      'Корица молотая',
      'Куркума молотая',
      'Лавровый лист',
      'Лук сушёный (порошок)',
      'Лук сушёный, хлопья',
      'Мускатный орех молотый',
      'Орегано сушёный',
      'Паприка молотая',
      'Перец белый молотый',
      'Перец кайенский красный',
      'Перец чёрный молотый',
      'Петрушка сушёная',
      'Розмарин сушёный',
      'Соль поваренная',
      'Тимьян сушёный',
      'Укроп сушёный',
      'Чеснок сушёный (порошок)',
      'Чили, порошок',
      'Шафран',
    ]);
  });
});

describe('loadFoods', () => {
  it('stops on a missing or broken file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'foods-'));
    const file = (body: string, name = 'broken') => {
      const f = join(dir, `${name}.json`);
      writeFileSync(f, body);
      return pathToFileURL(f);
    };
    expect(() => loadFoods(pathToFileURL(join(dir, 'none.json')))).toThrow(
      /Cannot read/,
    );
    expect(() => loadFoods(file('{'))).toThrow(/Cannot read/);
    expect(() =>
      loadFoods(
        file(JSON.stringify([{ id: 'usda:1', names: { en: 'x' } }]), 'bad'),
      ),
    ).toThrow(/Invalid food database/);
  });
});

describe('withinOneEdit', () => {
  it('allows one insertion, deletion, substitution or swap', () => {
    expect(withinOneEdit('грчека', 'гречка')).toBe(true);
    expect(withinOneEdit('яблако', 'яблоко')).toBe(true);
    expect(withinOneEdit('banan', 'banana')).toBe(true);
    expect(withinOneEdit('bnana', 'banana')).toBe(true);
    expect(withinOneEdit('abc', 'xyz')).toBe(false);
    expect(withinOneEdit('гчрека', 'гречка')).toBe(false);
  });
});

describe('searchFoods', () => {
  // Examples of AC-4.2 and E-10.10 of the product document, on the full database.
  const top3 = (q: string, locale: 'en' | 'ru' = 'ru') =>
    names(q, locale).slice(0, 3);

  it('forgives one typo in words of 5+ letters', () => {
    expect(top3('грчека')).toContain('Гречка, варёная');
    expect(top3('яблако')[0]).toBe('Яблоко');
    expect(top3('banan', 'en')[0]).toBe('Banana');
  });

  it('finds Russian typed in Latin and English names in a Russian interface', () => {
    expect(top3('tvorog')[0]).toMatch(/^Творог/);
    expect(names('apple')).toContain('Яблоко');
  });

  it('puts the general food above narrower ones', () => {
    const apples = names('Яблоко');
    expect(apples[0]).toBe('Яблоко');
    expect(apples.indexOf('Яблоко, варёное')).toBeGreaterThan(0);
    expect(names('apple', 'en')[0]).toBe('Apple');
  });

  it.each([
    ['яйца', 'ru', 'Egg, whole, raw'],
    ['яйцо', 'ru', 'Egg, whole, raw'],
    ['eggs', 'en', 'Egg, whole, raw'],
    ['egg', 'en', 'Egg, whole, raw'],
    ['картошка', 'ru', 'Potatoes, raw'],
    ['картофель', 'ru', 'Potatoes, raw'],
    ['potato', 'en', 'Potatoes, raw'],
    // The whole name beats an earlier food.
    ['чеснок', 'ru', 'Garlic'],
    ['garlic', 'en', 'Garlic'],
    ['figs', 'en', 'Figs'],
    ['молоко 2%', 'ru', 'Milk, 2% fat'],
    // A row of SPOKEN_NAMES for one word leaves the narrower queries alone.
    ['almond flour', 'en', 'Flour, almond'],
    ['rice noodles', 'en', 'Rice noodles, dry'],
    ['bread flour', 'en', 'Bread flour'],
    ['rye bread', 'en', 'Rye bread'],
    ['brown rice', 'en', 'Brown long-grain rice, cooked'],
  ] as const)('usual food first (OCT-1558): "%s" (%s) → %s', (q, l, name) => {
    expect(searchFoods(index, searchKey(q), l)[0]?.food.names.en).toBe(name);
  });

  it('every full name gets the best score, so its food is first', () => {
    const missed = index
      .flatMap((f) => f.words)
      .filter((words) => nameScore(words, words) !== -1);
    expect(missed).toEqual([]);
  });

  it('ignores case, ё and punctuation', () => {
    expect(top3('ЁЖЕВИКА')[0]).toBe('Ежевика');
    expect(top3('свекла')).toContain('Свёкла, варёная');
    expect(names('ВАРЕНОЕ ЯБЛОКО')).toEqual(['Яблоко, варёное']);
  });

  it('ranks a food without the asked fat % lower instead of hiding it', () => {
    expect(top3('кефир 2,5%')[0]).toBe('Кефир нежирный');
    expect(names('молоко 2%')[0]).toBe('Молоко 2%');
    expect(names('2 5')).toEqual([]);
  });

  it('does not forgive typos in short words', () => {
    expect(names('сыт')).toEqual([]);
    expect(names('сыр').length).toBeGreaterThan(0);
  });

  it.each([
    ['домашний бульон', 'ru', 'Говяжий бульон, домашний'],
    ['домашний бульон', 'ru', 'Куриный бульон, домашний'],
    ['куриный бульон', 'ru', 'Куриный бульон, домашний'],
    ['chicken stock', 'en', 'Chicken stock, homemade'],
    ['beef stock', 'en', 'Beef stock, homemade'],
  ] as const)('homemade stock (OCT-1473): "%s" (%s) finds %s', (q, l, name) => {
    expect(names(q, l)).toContain(name);
  });

  it('searches 3 000 foods in under 50 ms', () => {
    const base = index.map((f) => f.food);
    const many: Food[] = Array.from({ length: 3000 }, (_, i) => {
      const f = base[i % base.length]!;
      return {
        ...f,
        id: `usda:${i}`,
        names: { en: `${f.names.en} ${i}`, ru: `${f.names.ru} ${i}` },
      };
    });
    const big = indexFoods(many);
    searchFoods(big, 'грчека', 'ru');
    const start = performance.now();
    const found = searchFoods(big, searchKey('яблако вареное'), 'ru');
    expect(performance.now() - start).toBeLessThan(50);
    expect(found.length).toBeGreaterThan(0);
  });
});

describe('isExactMatch (OCT-1391)', () => {
  const exact = (q: string) =>
    searchFoods(index, searchKey(q), 'ru').some((m) =>
      isExactMatch(m.food, searchKey(q)),
    );

  it.each([
    'apples',
    'pork loin',
    'бульон куриный',
    'куриный бульон',
    'tvorog',
    'яблако',
    'T-bone steak',
    'low fat',
    'свекла',
  ])('%s: exact', (q) => expect(exact(q)).toBe(true));

  it.each(['Pork bones', 'beef bones', 'свиные кости'])(
    '%s: only similar foods or none',
    (q) => expect(exact(q)).toBe(false),
  );
});

describe('spoken names (ADR-0090)', () => {
  // The first result per row of the table: a new row needs its example here.
  const FIRST: Record<string, RegExp> = {
    яйца: /^Egg, /,
    eggs: /^Egg, /,
    'boiled eggs': /^Egg, whole, hard-boiled$/,
    'fried eggs': /^Egg, whole, fried$/,
    'scrambled eggs': /^Egg, whole, scrambled$/,
    'raw eggs': /^Egg, whole, raw$/,
    картошка: /^Potatoes, raw/,
    морковка: /^Carrots?\b/,
    'куриное филе': /^Chicken breast/,
    'филе индейки': /^Turkey breast/,
    'говяжий фарш': /^Ground beef/,
    кабачки: /^(Zucchini|Summer squash|Squash)/,
    редиска: /^Radish/,
    сёмга: /salmon/,
    геркулес: /^(Rolled )?[Oo]ats/,
    prawns: /^Shrimp/,
    'beef mince': /^Ground beef/,
    'chicken fillet': /^Chicken breast/,
    flour: /^Wheat flour/,
    rice: /^White .*rice, cooked$/,
    bread: /^White bread/,
    corn: /^Sweet corn.*raw/,
  };
  const search = (q: string) => searchFoods(index, searchKey(q), 'ru');

  it.each(SPOKEN_NAMES.map(([said]) => said))(
    '"%s" finds the product as an exact match',
    (said) => {
      const [first] = search(said);
      expect(first?.food.names.en).toMatch(FIRST[said]!);
      expect(isExactMatch(first!.food, searchKey(said))).toBe(true);
    },
  );

  const wordsOf = (s: string) => searchKey(s).split(' ');
  const typedHits = (said: string) => {
    const typed = [said, translit(said)].map(wordsOf);
    return index
      .filter(({ words }) =>
        typed.some((q) => words.some((w) => nameScore(q, w) !== null)),
      )
      .map((f) => f.food.names.en);
  };
  const narrows = ([said, base]: [string, string]) =>
    wordsOf(said).every((w) => wordsOf(base).includes(w));

  it.each(SPOKEN_NAMES.filter(narrows))(
    '"%s" → "%s" changes only the order',
    (said) => {
      const found = search(said).map((m) => m.food.names.en);
      expect(found.sort()).toEqual(typedHits(said).sort());
    },
  );

  // Every query word is required, so a longer query with these words found nothing either.
  it.each(SPOKEN_NAMES.filter((r) => !narrows(r)).map(([said]) => said))(
    '"%s" finds nothing as typed, so no working query changes',
    (said) => {
      expect(typedHits(said)).toEqual([]);
    },
  );

  it('takes the words in any order and keeps the others', () => {
    expect(names('фарш говяжий')).toEqual(names('говяжий фарш'));
    expect(names('сырые яйца')).toContain('Яйцо куриное, сырое');
    expect(names('сырые яйца')).not.toContain('Яйцо куриное, пашот');
    expect(names('картошка фри')[0]).toMatch(/^Картофель фри/);
  });

  it('"eggs" is not eggplant or eggnog', () => {
    expect(names('eggs', 'en').join()).not.toMatch(/eggplant|eggnog/i);
  });
});

describe('matchFood (ADR-0056 §2)', () => {
  let n = 0;
  const food = (en: string, kcal = 100, per: 'g' | 'ml' = 'g'): Food => ({
    id: `usda:${++n}`,
    names: { en, ru: en },
    kcal,
    protein: 1,
    fat: 1,
    carbs: 1,
    per,
    portions: [],
  });
  const match = (names: (string | Food)[], q: string, unit: 'g' | 'ml' = 'g') =>
    matchFood(
      indexFoods(names.map((x) => (typeof x === 'string' ? food(x) : x))),
      q,
      unit,
    )?.names.en ?? null;

  it('matches whole words only: no prefixes, typos or transliteration', () => {
    const db = ['Buckwheat groats, cooked', 'Rice, white, cooked'];
    expect(match(db, 'buckwheat, boiled')).toBe('Buckwheat groats, cooked');
    expect(match(db, 'Buckwheat Groats, Boiled')).toBe(
      'Buckwheat groats, cooked',
    );
    expect(match(db, 'buck, boiled')).toBeNull();
    expect(match(db, 'buckweat, boiled')).toBeNull();
    expect(match(db, 'grechka, boiled')).toBeNull();
    expect(match(db, 'гречка, boiled')).toBeNull();
    expect(match(db, 'buckwheat porridge, boiled')).toBeNull();
  });

  it('ignores the English plural on both sides', () => {
    expect(match(['Potatoes, raw'], 'potato, raw')).toBe('Potatoes, raw');
    expect(match(['Potato, raw'], 'potatoes, raw')).toBe('Potato, raw');
    expect(match(['Blueberries, raw'], 'blueberry, raw')).toBe(
      'Blueberries, raw',
    );
    expect(match(['Peaches, raw'], 'peach, raw')).toBe('Peaches, raw');
    expect(match(['Asparagus, raw'], 'asparagus, raw')).toBe('Asparagus, raw');
  });

  it.each([
    ['boiled', 'Rice, cooked'],
    ['boiled', 'Rice, boiled'],
    ['boiled', 'Egg, hard-boiled'],
    ['fried', 'Egg, fried'],
    ['fried', 'Pork, pan-fried'],
    ['fried', 'Pork, pan-broiled'],
    ['grilled', 'Pork, grilled'],
    ['grilled', 'Pork, broiled'],
    ['baked', 'Potatoes, baked'],
    ['baked', 'Chicken, roasted'],
    ['baked', 'Chicken, cooked, roasted'],
    ['dried', 'Apples, dried'],
    ['dry', 'Rice, dry'],
    ['raw', 'Rice, raw'],
  ])('state %s matches "%s" and no other state does', (state, name) => {
    const word = name.split(',')[0]!;
    for (const s of [
      'raw',
      'boiled',
      'fried',
      'grilled',
      'baked',
      'dried',
      'dry',
    ])
      expect(match([name], `${word}, ${s}`)).toBe(s === state ? name : null);
  });

  it('takes a name without a state word as raw', () => {
    expect(match(['Banana'], 'banana, raw')).toBe('Banana');
    expect(match(['Banana'], 'banana, boiled')).toBeNull();
  });

  it('is no match without a state or with one outside the list (E-8.2)', () => {
    expect(match(['Banana'], 'banana')).toBeNull();
    expect(match(['Banana'], 'banana, fresh')).toBeNull();
    expect(match(['Banana'], 'banana, ')).toBeNull();
    expect(match(['Banana'], ', raw')).toBeNull();
    expect(match(['Rice, cooked'], 'rice, cooked')).toBeNull();
  });

  it('never matches a food processed in a way outside the table', () => {
    expect(match(['Tuna, canned in water'], 'tuna, raw')).toBeNull();
    expect(match(['Salmon, smoked'], 'salmon, raw')).toBeNull();
    expect(match(['Beef, stewed'], 'beef, boiled')).toBeNull();
    expect(match(['Peas, frozen'], 'pea, raw')).toBe('Peas, frozen');
    expect(match(['Beans, dried, cooked'], 'bean, dried')).toBeNull();
  });

  it('takes the food with the fewest other words (E-8.3)', () => {
    const db = ['Apple pie', 'Apple', 'Apple juice'];
    expect(match(db, 'apple, raw')).toBe('Apple');
    expect(
      match(
        ['Potatoes, boiled in skin', 'Potatoes, boiled, peeled'],
        'potato, boiled',
      ),
    ).toBe('Potatoes, boiled, peeled');
  });

  it('is no match for equal candidates with different kcal, the first for the same kcal (AC-3.2)', () => {
    expect(
      match(
        [food('Rice, white, cooked', 130), food('Rice, brown, cooked', 112)],
        'rice, boiled',
      ),
    ).toBeNull();
    expect(
      match(
        [
          food('Rice, white, cooked', 130),
          food('Rice, parboiled, cooked', 130),
        ],
        'rice, boiled',
      ),
    ).toBe('Rice, white, cooked');
  });

  it('keeps millilitres and grams apart (E-8.4)', () => {
    const db = [food('Milk, whole', 63, 'ml'), food('Milk, whole, dry', 496)];
    expect(match(db, 'whole milk, raw', 'ml')).toBe('Milk, whole');
    expect(match(db, 'whole milk, raw', 'g')).toBeNull();
    expect(match(db, 'whole milk, dry', 'ml')).toBeNull();
  });

  it('needs the head word of the name among the words', () => {
    const db = [
      'Beef liver, pan-fried',
      'Pork sausage, pan-fried',
      'Vinegar, red wine',
      'Chicken breast, skinless, grilled',
    ];
    expect(match(db, 'beef, fried')).toBeNull();
    expect(match(db, 'beef liver, fried')).toBe('Beef liver, pan-fried');
    expect(match(db, 'liver, fried')).toBe('Beef liver, pan-fried');
    expect(match(db, 'pork, fried')).toBeNull();
    expect(match(db, 'sausages, fried')).toBe('Pork sausage, pan-fried');
    expect(match(db, 'wine, raw')).toBeNull();
    expect(match(db, 'red wine vinegar, raw')).toBe('Vinegar, red wine');
    expect(match(db, 'chicken, grilled')).toBeNull();
    expect(match(db, 'chicken breast, grilled')).toBe(
      'Chicken breast, skinless, grilled',
    );
  });

  it.each([
    ['Beef liver, pan-fried', 'liver'],
    ['Vinegar, red wine', 'vinegar'],
    ['Potatoes, boiled in skin', 'potato'],
    ['Pork leg (ham)', 'leg'],
    ['Tangerine (mandarin)', 'tangerine'],
    ['Chicken thigh with skin', 'thigh'],
    ['Sweet corn on the cob, frozen', 'corn'],
    ['Imitation crab from surimi', 'crab'],
    ['Ground beef 80/20, loaf, baked', 'beef'],
    ['Margarine, 80% fat, tub', 'margarine'],
  ])('head word of "%s" is %s', (name, head) => {
    expect(headWord(name)).toBe(head);
  });

  it('does not ask for a form word that keeps the product', () => {
    expect(match(['Buckwheat groats, cooked'], 'buckwheat, boiled')).toBe(
      'Buckwheat groats, cooked',
    );
    expect(match(['Cashew nuts, raw'], 'cashew, raw')).toBe('Cashew nuts, raw');
    expect(match(['Cantaloupe melon'], 'cantaloupe, raw')).toBe(
      'Cantaloupe melon',
    );
    expect(match(['Pinto beans, boiled'], 'pinto, boiled')).toBe(
      'Pinto beans, boiled',
    );
    // Seeds, kernels, flour, juice and oil are other products.
    expect(match(['Pumpkin seeds, roasted'], 'pumpkin, baked')).toBeNull();
    expect(match(['Corn kernels'], 'corn, raw')).toBeNull();
    expect(match(['Buckwheat flour'], 'buckwheat, raw')).toBeNull();
    expect(match(['Apple juice'], 'apple, raw')).toBeNull();
    expect(match(['Oil, sunflower'], 'sunflower, raw')).toBeNull();
  });

  it('gives no match for a category word alone', () => {
    const db = ['Gefilte fish', 'Passion fruit', 'Tuna salad'];
    expect(match(db, 'fish, raw')).toBeNull();
    expect(match(db, 'fruits, raw')).toBeNull();
    expect(match(db, 'salad, raw')).toBeNull();
    expect(match(db, 'tuna salad, raw')).toBe('Tuna salad');
    expect(match(db, 'passion fruit, raw')).toBe('Passion fruit');
  });

  it('needs a qualifier before the comma to be named', () => {
    const db = [
      'Ground pork, cooked',
      'Sour cream',
      'Ice cream sandwich',
      food('Almond milk, chocolate', 50, 'ml'),
      'Cinnamon, ground',
    ];
    expect(match(db, 'pork, boiled')).toBeNull();
    expect(match(db, 'ground pork, boiled')).toBe('Ground pork, cooked');
    expect(match(db, 'cream, raw')).toBeNull();
    expect(match(db, 'sour cream, raw')).toBe('Sour cream');
    expect(match(db, 'sandwich, raw')).toBeNull();
    expect(match(db, 'milk chocolate, raw', 'ml')).toBeNull();
    // After the comma it keeps the product.
    expect(match(db, 'cinnamon, raw')).toBe('Cinnamon, ground');
  });

  it('needs a "with" tail to be named, "with skin" aside', () => {
    const db = ['Spaghetti with meat sauce', 'Chicken thigh with skin, fried'];
    expect(match(db, 'spaghetti, raw')).toBeNull();
    expect(match(db, 'spaghetti with meat sauce, raw')).toBe(
      'Spaghetti with meat sauce',
    );
    expect(match(db, 'chicken thigh, fried')).toBe(
      'Chicken thigh with skin, fried',
    );
  });

  it.each([
    ['cod, baked', 'Atlantic cod, baked'],
    ['cod, raw', 'Cod, Atlantic, raw'],
    ['sausage, fried', 'Pork sausage, pan-fried'],
    ['corn, boiled', 'Sweet corn on the cob, boiled'],
    ['oats, dry', 'Rolled oats, dry'],
    ['beans, boiled', 'Green beans, boiled'],
    ['crab, raw', 'Imitation crab from surimi'],
  ])('keeps "%s" → %s', (q, name) => {
    expect(match([name], q)).toBe(name);
  });

  it.each([
    ['beef, fried', 'g'],
    ['pork, fried', 'g'],
    ['pasta, raw', 'g'],
    ['buckwheat, raw', 'g'],
    ['wine, raw', 'g'],
    ['orange, raw', 'ml'],
    ['grape, raw', 'ml'],
    // OCT-919: a category word alone, an unnamed qualifier or "with …" tail.
    ['fish, raw', 'g'],
    ['fruit, raw', 'g'],
    ['sandwich, raw', 'g'],
    ['cream, raw', 'g'],
    ['wheat, raw', 'g'],
    ['soup, raw', 'g'],
    ['salad, raw', 'g'],
    ['vegetable, raw', 'g'],
    ['spaghetti, raw', 'g'],
    ['chili, raw', 'g'],
    ['pork, boiled', 'g'],
    ['turkey, raw', 'g'],
    ['turkey, boiled', 'g'],
    ['veal, fried', 'g'],
    ['veal, grilled', 'g'],
    ['lamb, grilled', 'g'],
    ['beef, baked', 'g'],
  ] as const)('real database: "%s" (%s) is no match', (q, unit) => {
    expect(matchFood(index, q, unit)).toBeNull();
  });

  it.each([
    // The two rows of the review table that now find the product itself.
    ['chicken, fried', 'Chicken, whole, skinless, fried'],
    ['oat, raw', 'Oats, whole grain'],
    // A qualifier or a tail no longer hides the product itself (OCT-919).
    ['chicken, raw', 'Chicken, whole, skinless, raw'],
    ['buckwheat, boiled', 'Buckwheat groats, cooked'],
    ['cod, baked', 'Atlantic cod, baked'],
    ['olive oil, raw', 'Oil, olive'],
    ['chicken breast, grilled', 'Chicken breast, skinless, grilled'],
    ['sausage, fried', 'Pork sausage, pan-fried'],
    ['potato, boiled', 'Potatoes, boiled, peeled'],
    ['apple, raw', 'Apple'],
    ['banana, raw', 'Banana'],
    ['egg, fried', 'Egg, whole, fried'],
  ])('real database: "%s" finds %s', (q, name) => {
    expect(matchFood(index, q, 'g')?.names.en).toBe(name);
  });

  it('finds plain foods in the real database', () => {
    const real = (q: string) => matchFood(index, q, 'g')?.names.en ?? null;
    expect(real('banana, raw')).toBe('Banana');
    expect(real('buckwheat, boiled')).toBe('Buckwheat groats, cooked');
    expect(real('tuna, raw') ?? '').not.toMatch(/canned/i);
  });

  it.each(['chicken stock', 'beef stock', 'chicken stock, boiled'])(
    'real database: "%s" does not pick a homemade stock (OCT-1473)',
    (q) => expect(matchFood(index, q, 'g')).toBeNull(),
  );
});

describe('matchIngredient (ADR-0074 §2)', () => {
  const real = loadFoods();
  it.each([
    // Plain milk is cow's, its fat is told by kcal.
    ['milk, raw', 61, 'ml', 'Milk, whole, 3.25% fat'],
    ['milk, raw', 35, 'ml', 'Milk, nonfat'],
    ['milk, raw', 61, 'g', 'Milk, whole, 3.25% fat'],
    ['goat milk, raw', 70, 'ml', 'Milk, goat'],
    // Synonyms.
    ['cow milk, raw', 61, 'ml', 'Milk, whole, 3.25% fat'],
    ["cow's milk, raw", 52, 'ml', 'Milk, 2% fat'],
    ['chicken egg, raw', 143, 'g', 'Egg, whole, raw'],
    ['beetroot, boiled', 44, 'g', 'Beets, boiled'],
    ['egg, boiled', 155, 'g', 'Egg, whole, hard-boiled'],
    ['rice, boiled', 130, 'g', 'White long-grain rice, cooked'],
    ['wild rice, boiled', 101, 'g', 'Wild rice, cooked'],
    ['orange juice, raw', 47, 'ml', 'Orange juice, fresh'],
    // Not cream cheese, though its kcal is the closest; the calcium differs 7 times.
    ['cheese, raw', 350, 'g', 'Cheese, provolone'],
    ['cream cheese, raw', 350, 'g', 'Cheese, cream'],
    // Another state when the asked one is not in the database.
    ['banana, baked', 95, 'g', 'Banana'],
    ['banana', 89, 'g', 'Banana'],
  ] as const)('"%s" at %s kcal (%s) finds %s', (q, kcal, unit, name) => {
    expect(matchIngredient(real, q, kcal, unit)?.names.en).toBe(name);
  });

  it.each([
    ['banana, raw', 130],
    // Only "Potatoes, baked, skin only" has such kcal.
    ['potato, fried', 190],
    ['banana, raw', NaN],
    ['fish, raw', 100],
    ['dragon tail, raw', 100],
    ['raw', 100],
    ['', 100],
  ])('"%s" at %s kcal is no match', (q, kcal) => {
    expect(matchIngredient(real, q, kcal, 'g')).toBeNull();
  });
});
