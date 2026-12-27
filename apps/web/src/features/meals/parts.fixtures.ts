import type { AiQuestion } from '@oct/shared';
import type { Recognized } from './refine';

type Numbers = [grams: number, kcal: number, p: number, f: number, c: number];

const part = (
  partOf: { id: string; name: string },
  name: string,
  [grams, kcal, proteinG, fatG, carbsG]: Numbers,
  over: Partial<Recognized> = {},
): Recognized => ({
  name,
  grams,
  kcal,
  proteinG,
  fatG,
  carbsG,
  confidence: 0.85,
  partOf,
  ...over,
});

/** The same dish in other amounts: «How much?». */
const howMuch = (
  dishes: Recognized[],
  dish: number,
  text: string,
  options: [label: string, grams: number][],
): AiQuestion => {
  const d = dishes[dish]!;
  const at = (v: number, grams: number) => (v * grams) / d.grams;
  return {
    dish,
    text,
    guess: 1,
    options: options.map(([label, grams]) => ({
      label,
      name: d.name,
      grams,
      kcal: at(d.kcal, grams),
      proteinG: at(d.proteinG, grams),
      fatG: at(d.fatG, grams),
      carbsG: at(d.carbsG, grams),
    })),
  };
};

const BOWL = { id: 'bowl', name: 'Rice with chicken and fried egg' };
const bowl = [
  part(BOWL, 'Steamed rice', [180, 234, 5, 1, 51], { confidence: 0.6 }),
  part(BOWL, 'Crispy fried chicken pieces', [100, 280, 19, 15, 16]),
  part(BOWL, 'Chili sambal with shallot and garlic', [30, 47, 1, 4, 3]),
  part(BOWL, 'Fried egg', [55, 115, 7, 9, 1], { confidence: 0.97 }),
  part(BOWL, 'Cucumber slices', [15, 2, 0, 0, 1]),
  part(BOWL, 'Lettuce', [20, 3, 0, 0, 1]),
];
/** The bowl of OCT-1414: six parts, two questions; 400 g, 681 kcal. */
export const BOWL_MEAL = {
  dishes: bowl,
  questions: [
    howMuch(bowl, 0, 'How much rice is under the toppings?', [
      ['Small, about 100 g', 100],
      ['Medium, about 180 g', 180],
      ['Large, about 250 g', 250],
    ]),
    howMuch(bowl, 2, 'How oily was the sambal?', [
      ['Little oil', 25],
      ['Moderately oily', 30],
      ['Very oily', 40],
    ]),
  ],
};

const MISKA = { id: 'miska', name: 'Рис с курицей и яичницей' };
const miska = [
  part(MISKA, 'Рис', [180, 234, 5, 1, 51], { confidence: 0.6 }),
  part(MISKA, 'Жареная курица в панировке', [100, 280, 19, 15, 16]),
  part(MISKA, 'Самбал с луком и чесноком', [30, 47, 1, 4, 3]),
  part(MISKA, 'Яичница', [55, 115, 7, 9, 1], { confidence: 0.97 }),
  part(MISKA, 'Огурец', [15, 2, 0, 0, 1]),
  part(MISKA, 'Салат', [20, 3, 0, 0, 1]),
];
export const BOWL_MEAL_RU = {
  dishes: miska,
  questions: [
    howMuch(miska, 0, 'Сколько риса под начинкой?', [
      ['Мало, около 100 г', 100],
      ['Средне, около 180 г', 180],
      ['Много, около 250 г', 250],
    ]),
    howMuch(miska, 2, 'Насколько жирный самбал?', [
      ['Мало масла', 25],
      ['Средне', 30],
      ['Очень жирный', 40],
    ]),
  ],
};

/** 80 characters, and a word of 40 without a space. */
export const LONG_NAME =
  'Basmati rice with chicken in creamy sauce, mushrooms, egg and home style greens!';
export const LONG_WORD = 'Fishpotatoeggsourcreamcasserolewithsauce';
const LONG = { id: 'long', name: LONG_NAME };
const long = [
  part(LONG, LONG_WORD, [1180, 11234, 105, 91, 151], {
    confidence: 0.3,
    mayContain: { items: ['dairy', 'gluten'], allergy: true },
  }),
  part(LONG, LONG_NAME, [1000, 1280, 119, 95, 36], {
    mayContain: { items: ['dairy', 'eggs'], allergy: false },
  }),
  ...[
    'Cucumber',
    'Lettuce',
    'Carrot',
    'Onion',
    'Coriander',
    'Sesame',
    'Ginger',
    'Sauce',
  ].map((name) => part(LONG, name, [15, 3, 0, 0, 1])),
];
/** Ten parts, the longest texts and numbers. */
export const LONG_MEAL = {
  dishes: long,
  questions: [
    howMuch(
      long,
      0,
      'How much rice was there under all the other foods in this bowl?',
      [
        ['About 1 kg', 1000],
        ['About 1180 g', 1180],
      ],
    ),
  ],
};
