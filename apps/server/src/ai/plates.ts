import { randomUUID } from 'node:crypto';
import {
  nameKey,
  normalizeParts,
  type AiQuestion,
  type PackageModelRecognition,
  type RecognizedDish,
  type WholeQuestion,
} from '@oct/shared';
import {
  MAX_QUESTIONS,
  newQuestionStats,
  sanitizeQuestions,
  type OwnDrink,
  type QuestionStats,
  type RecipeName,
} from './questions.js';

type PlateDish = PackageModelRecognition['dishes'][number];
/** The parts of a photo or a refine answer the grouping reads; refine has no package fields. */
type PlatesOutput = Pick<PackageModelRecognition, 'plates' | 'questions'> & {
  dishes: (Pick<PlateDish, 'plate'> &
    Partial<
      Pick<PlateDish, 'barcode' | 'printedBarcode' | 'label' | 'packG'>
    >)[];
};

/** What makes foods one dish with parts (ADR-0084 §3): signs to look for, not a list of names. */
export const PLATES_RULE = `First fill "plates": every plate that is one dish made of several foods.
- Two or more different foods that can be told apart on one plate, in one bowl or on one tray with sections are one plate, mixed or side by side, whether or not the dish has a name of its own.
- A sauce, a dressing or a side in its own small dish belongs to the plate it is served with. One dish served in several small bowls under one name is one plate.
- Never part of a plate: food on another plate, a drink, a packaged product, food lying without a plate, a dish shared by several people, an assortment in a box, such as a box of pastries. When you cannot see that foods share one plate, keep them apart.
- A drink always has "plate" -1, also with sugar, a biscuit or a snack beside it on the same tray or saucer.
- Two equal dishes on two plates are two entries in "plates".
- No entry for a plate with only one food: several pieces of the same food, or a dish whose parts cannot be weighed apart (a puree soup, an omelette, lasagna, pizza, a burger). With another food next to it on the plate, it is a part.
- "name": the common name of the whole dish when it has one, otherwise its one to three main parts, such as "cutlet with mashed potatoes and salad"; never just "plate" or "assortment". In the language of the dish names.
Then list the foods in "dishes". Every food of a plate is its own entry with its own name, weight and nutrients: never return one entry for the whole plate or for a set, and never add the whole plate as one more entry. Several pieces of one food stay as many entries as they would be without the plate. At most 10 entries per plate: join the smallest ones above that.
For every entry set "plate" to the index of its plate in "plates", or to -1 when it is a dish of its own.`;

/** After QUESTIONS_PROMPT (ADR-0084 §4). */
export const PLATE_QUESTIONS_PROMPT = `
For an entry of "plates" the similar dish goes to its own "confusedWith" in "plates": the rule above about a mixed plate or a national dish is about the whole plate there, never about its parts. For the parts the other rules stay as they are.
"What is it?" is required for every plate with a non-empty "confusedWith", and comes before the other questions; the limit of 3 questions is for all of them together:
- "plate" is the index of the plate, "dish" is the index of its first part, "what" is true;
- each option is a whole dish with the values of everything on the plate; "guess" is the option with the name of the plate;
- do not ask the same about a part of that plate.
In every other question, also one about a part of a plate or about a drink, "plate" is -1.`;

/** After RECIPES_PROMPT, only when the user has recipes. */
export const PLATE_RECIPES_PROMPT = `
- a recipe that looks like a whole plate is an option of the "What is it?" question about that plate, asked then even with an empty "confusedWith", never of a question about its part.`;

/** After DIET_PROMPT, which refine and ideas share: a dish split into parts must not lose the mark. */
export const PLATE_DIET_PROMPT = `
Judge every part of a plate on its own by its usual ingredients: being next to other foods never removes what it contains. Plain spaghetti beside its sauce still contains gluten.`;

/**
 * Puts the rows of one plate into a dish (ADR-0084 §3). An index out of the list, a plate without a name,
 * a drink or a package leaves the row on its own: bad grouping never fails the answer (AC-I.5).
 * `dishes` are the sanitized rows of `output.dishes`; `ids` are the dishes' ids by plate. `wasIn` is
 * the id of the dish a row came from: its first part keeps it, for one plate only (ADR-0084 §6).
 */
export function groupPlates<D extends RecognizedDish>(
  output: PlatesOutput,
  dishes: D[],
  wasIn: (dish: D) => string | undefined = () => undefined,
) {
  const names = output.plates.map((p) => p.name.trim().slice(0, 80).trim());
  const plateOf = dishes.map((dish, i) => {
    // The model's own fields: a code dropped as unreadable still means a package.
    const raw = output.dishes[i]!;
    const pack =
      raw.barcode || raw.printedBarcode || raw.label === true || raw.packG;
    // Milk already in a dish (put there by an assistant) stays: only the note takes a part out.
    const drink = dish.drink && !wasIn(dish);
    return names[raw.plate] && !drink && !pack ? raw.plate : -1;
  });
  const used = new Set<string>();
  const ids = names.map((_, plate) => {
    const parts = dishes.filter((_, i) => plateOf[i] === plate);
    // A single row is no dish: it must not take the id from the one it left.
    const old = parts.length > 1 && parts.map(wasIn).find(Boolean);
    if (!old || used.has(old)) return randomUUID();
    used.add(old);
    return old;
  });
  const rows = dishes.map((dish, i): D => {
    const plate = plateOf[i]!;
    return plate < 0
      ? dish
      : { ...dish, partOf: { id: ids[plate]!, name: names[plate]! } };
  });
  return { dishes: normalizeParts(rows), ids };
}

/**
 * Splits the model's questions into those about whole dishes and about rows, at most 3 together, whole
 * dishes first (ADR-0084 §4). One about a plate never becomes a row's: its numbers are the whole
 * plate's. The exceptions are a plate the model gave a single row, where they are that row's, and a
 * drink, never a part, when the guess has its name: «latte with a croissant» would bring the croissant.
 */
export function splitQuestions(
  output: PlatesOutput,
  dishes: RecognizedDish[],
  ids: string[],
  recipes: RecipeName[],
  drinks: OwnDrink[],
  locale: string,
  stats: QuestionStats,
  /** Rows, and dishes by id, the user already answered for: not asked about. */
  isFixed?: (dish: RecognizedDish) => boolean,
  isNamed: (id: string) => boolean = () => false,
): { questions: AiQuestion[]; wholeQuestions?: WholeQuestion[] } {
  const whole: AiQuestion[] = [];
  const single: AiQuestion[] = [];
  const wholeStats = newQuestionStats();
  const drop = (code: string) => {
    wholeStats.drop[code] = (wholeStats.drop[code] ?? 0) + 1;
  };
  for (const { plate, ...q } of output.questions) {
    const drink = dishes[q.dish]?.drink && dishes[q.dish]!.name;
    const guess = q.options[q.guess]?.name;
    if (plate < 0 || (drink && guess && nameKey(guess) === nameKey(drink))) {
      single.push(q);
      continue;
    }
    const rows = output.dishes.flatMap((d, i) =>
      d.plate === plate ? [i] : [],
    );
    if (rows.length === 1) single.push({ ...q, dish: rows[0]! });
    else if (!rows.length || !ids[plate]) drop('plate_range');
    else if (!dishes.some((d) => d.partOf?.id === ids[plate]))
      drop('plate_split');
    else if (!q.what) drop('plate_not_what');
    else if (isNamed(ids[plate])) drop('plate_named');
    else whole.push({ ...q, dish: plate });
  }
  // The checks of a row's «What is it?» fit a plate too; its kcal are unused, so zeros.
  const zero = { grams: 0, kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
  const plateStats = newQuestionStats();
  const wholeQuestions = sanitizeQuestions(
    whole,
    output.plates.map(({ name }, i) => ({
      name,
      ...zero,
      // What a cooked dish must have left for the whole plate.
      grams: dishes.reduce(
        (sum, d) => sum + (d.partOf?.id === ids[i] ? d.grams : 0),
        0,
      ),
      confidence: 1,
    })),
    undefined,
    recipes,
    [],
    locale,
    plateStats,
  ).map(({ dish, guess, options }) => ({
    partOfId: ids[dish]!,
    guess,
    options: options.map(({ label, name, recipeId, readyDishId }) => ({
      label,
      name,
      ...(recipeId !== undefined && { recipeId }),
      ...(readyDishId !== undefined && { readyDishId }),
    })),
  }));
  const questions = sanitizeQuestions(
    single,
    dishes,
    isFixed,
    recipes,
    drinks,
    locale,
    stats,
    MAX_QUESTIONS - wholeQuestions.length,
  );
  stats.raw = output.questions.length;
  for (const { drop } of [wholeStats, plateStats])
    for (const [code, n] of Object.entries(drop))
      stats.drop[code] = (stats.drop[code] ?? 0) + n;
  return { questions, ...(wholeQuestions.length && { wholeQuestions }) };
}
