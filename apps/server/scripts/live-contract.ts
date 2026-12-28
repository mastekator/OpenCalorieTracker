// One real call per AI operation through the production code (OCT-438): the provider accepts our
// schemas and the answer passes our zod schemas. CI: .github/workflows/live-contract.yml.
import { readFile } from 'node:fs/promises';
import { APICallError } from 'ai';
import { NO_DIET, type Recipe } from '@oct/shared';
import { failureNote } from '../src/ai/common.js';
import { estimateDayMicros } from '../src/ai/dayMicros.js';
import { normInterview } from '../src/ai/interview.js';
import { lighterRecipe } from '../src/ai/lighter.js';
import { checkRecipe } from '../src/ai/recipe-check.js';
import { TEST_PHOTOS_DIR } from '../src/ai/model-test/compare.js';
import { parseRecipe } from '../src/ai/parse.js';
import { readLabel, recognizeMeal } from '../src/ai/recognize.js';
import { refineMeal } from '../src/ai/refine.js';
import { fail, modelFromEnv } from './model-from-env.js';

const { model, settings } = await modelFromEnv('live-contract');
console.log(`live-contract ${settings.provider} ${model.modelId}`);
const jpeg = await readFile(new URL('banana.jpg', TEST_PHOTOS_DIR));
const n = { proteinG: 1, fatG: 0, carbsG: 20 };
const recipe: Recipe = {
  id: 1,
  name: 'Pancakes',
  cookedG: null,
  servings: 4,
  note: null,
  photoId: null,
  ingredients: [
    { name: 'Flour', grams: 200, kcal: 728, ...n, unit: 'g', source: 'manual' },
    { name: 'Butter', grams: 50, kcal: 359, ...n, unit: 'g', source: 'manual' },
  ],
  steps: [],
  per100: null,
  servingG: null,
  lastLoggedAt: null,
  updatedAt: '2026-11-22T00:00:00.000Z',
};
// The pasted text that gave all-zero kcal (OCT-670).
const soup = `Homemade Pork & Chicken Soup

Ingredients

* Pork neck – 290 g
* Chicken upper thighs – 480 g
* Celery – 38 g
* Onion – 170 g
* Carrot – 82 g
* Potatoes – 332 g
* Frozen green peas – 84 g
* Fresh cauliflower – 228 g
* Bay leaves – 2 pcs
* Black peppercorns – 5–7 pcs
* Sunflower oil – as needed
* Water – as needed
* Salt – to taste

Cooking Instructions

1. Place the pork neck and chicken thighs in a pot and cover with water. Bring to a boil, skimming off the foam.
2. Fry the celery, onion and carrot in sunflower oil until softened.
3. Add the diced potatoes to the broth and cook until they begin to soften.
4. Add the vegetables, peas, cauliflower, bay leaves and peppercorns. Season with salt.
5. Simmer until tender, remove the bay leaves and serve hot.`;
// Bones only give flavour, the ribs and the beef are eaten (OCT-1390).
const broth = `Broth with ribs and beef

* Pork bones for the broth – 560 g
* Pork ribs, bone-in – 500 g
* Beef chuck – 400 g
* Water – 3 l

1. Simmer the bones, the ribs and the beef in the water for 3 hours.
2. Take the bones out and throw them away.
3. Serve the broth with the ribs and the sliced beef.`;
const profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
};

// Every dish must come with fiber, 0 included (OCT-1225).
const withFiber = async (
  op: string,
  answer: Promise<{ dishes: { fiberG?: number | null }[] }>,
) => {
  const { dishes } = await answer;
  const known = dishes.filter((d) => typeof d.fiberG === 'number').length;
  console.log(`live-contract ${op} fiber=${known}/${dishes.length}`);
  if (!dishes.length || known < dishes.length)
    throw new Error(`${op}: fiber for ${known} of ${dishes.length} dishes`);
};

const calls: [string, () => Promise<unknown>][] = [
  [
    'recognize',
    () => withFiber('recognize', recognizeMeal({ model }, jpeg, 'en')),
  ],
  [
    'recognize diet',
    async () => {
      const { dishes } = await recognizeMeal(
        { model },
        await readFile(new URL('spaghetti-gluten-free.jpg', TEST_PHOTOS_DIR)),
        'en',
        undefined,
        undefined,
        [],
        [],
        { ...NO_DIET, avoid: ['gluten_free'] },
        [],
        undefined,
        true,
      );
      console.log(
        `live-contract recognize diet ingredients=${dishes.map((d) => d.ingredients?.length ?? 0)}`,
      );
      // Prompt 26 lost this mark before the diet rule was fixed (OCT-1236). Since ADR-0088 the server adds
      // it to pasta itself, so this checks the final mark and no longer shows that the model missed it.
      if (!dishes.some((d) => d.mayContain?.items.includes('gluten')))
        throw new Error('recognize diet: pasta came without the gluten mark');
    },
  ],
  ['label', () => readLabel({ model }, jpeg, 'en', '4601234567893')],
  [
    'refine',
    () =>
      withFiber(
        'refine',
        refineMeal(
          { model },
          {
            mode: 'refine',
            jpeg,
            dishes: [
              {
                id: 'd1',
                name: 'Banana',
                grams: 120,
                kcal: 107,
                ...n,
                unit: 'g',
                fixed: [],
              },
            ],
            text: 'it is two bananas',
            locale: 'en',
            withIngredients: true,
          },
        ),
      ),
  ],
  [
    'parse',
    async () => {
      const r = await parseRecipe({ model }, soup, 'en');
      // Meat with grams must come with kcal, not zeros (OCT-670).
      if (!r.draft.ingredients.slice(0, 2).every((i) => i.kcal > 0))
        throw new Error('parse: weighed meat came with 0 kcal');
    },
  ],
  [
    'parse broth',
    async () => {
      const { draft } = await parseRecipe({ model }, broth, 'en');
      const rows = draft.ingredients.slice(0, 3);
      const [bones, ribs, beef] = rows.map((i) => (i.kcal * 100) / i.grams);
      console.log(
        `live-contract parse broth grams=${rows.map((i) => i.grams)} kcal100=${[bones, ribs, beef].map((k) => Math.round(k ?? NaN))}`,
      );
      // 150 is what the bones got before the rule.
      if (rows[0]?.grams !== 560 || !(bones! < 75))
        throw new Error('parse broth: the bones count as eaten');
      if (!(ribs! > 100 && beef! > 100))
        throw new Error('parse broth: eaten meat came with too few kcal');
    },
  ],
  ['lighter', () => lighterRecipe({ model }, recipe, 'en')],
  [
    'recipe check',
    async () => {
      const [flour, , sauce] = await checkRecipe(
        { model },
        ['Wheat flour', 'Rice', 'Sauce'],
        { ...NO_DIET, avoid: ['gluten_free'] },
      );
      if (!flour?.mark?.items.includes('gluten') || !sauce?.unclear)
        throw new Error('recipe check: flour unmarked or sauce not unclear');
    },
  ],
  [
    'day micros',
    async () => {
      const dish = { mealId: 1, editRev: 1, unit: null, micros: null };
      const filled = await estimateDayMicros({ model }, [
        { ...dish, id: 1, name: 'Гречка', grams: 200, kcal: 220 },
        { ...dish, id: 2, name: 'Cheeseburger', grams: 220, kcal: 560 },
      ]);
      console.log(`live-contract day micros filled=${[...filled.keys()]}`);
      if (!filled.size) throw new Error('day micros: nothing was estimated');
    },
  ],
  [
    'interview',
    () =>
      normInterview(
        { model },
        {
          history: [
            { role: 'assistant', kind: 'opening', known: profile },
            { role: 'user', kind: 'text', text: 'male, 34, 180 cm, 85 kg' },
          ],
          draft: { profile, unknown: [], paceWarned: null },
          today: '2026-11-22',
          units: 'metric',
          body: null,
        },
        'en',
      ),
  ],
];

// One retry on 429/5xx: a busy provider is not a contract break.
const retryable = (err: unknown) => {
  const cause = (err as { cause?: unknown }).cause;
  return (
    APICallError.isInstance(cause) &&
    (cause.statusCode === 429 || (cause.statusCode ?? 0) >= 500)
  );
};

const rows = [];
for (const [op, call] of calls) {
  const started = Date.now();
  let result = 'ok';
  for (let attempt = 1; ; attempt++) {
    try {
      await call();
      break;
    } catch (err) {
      if (attempt === 1 && retryable(err)) continue;
      const e = err as { code?: string; cause?: unknown };
      result = `fail ${e.code ?? ''}${failureNote(e.cause ?? err)}`;
      break;
    }
  }
  rows.push({ op, result });
  console.log(`live-contract ${op} ms=${Date.now() - started} ${result}`);
}

const failed = rows.filter((r) => r.result !== 'ok');
if (failed.length)
  fail(
    'live-contract',
    `${failed.length}/${rows.length} calls failed: ${failed.map((r) => r.op).join(', ')}`,
  );
