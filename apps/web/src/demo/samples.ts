import type { AiQuestion, Locale, PackageRecognition } from '@oct/shared';

type Name = Record<Locale, string>;
type Dish = Omit<PackageRecognition['dishes'][number], 'name' | 'partOf'> & {
  name: Name;
};
/** «How much?» about the dish at index `dish`; `guess` is the index of the dish's own weight. */
type Question = {
  dish: number;
  text: Name;
  grams: readonly number[];
  guess: number;
};

/**
 * The demo's sample photos (ADR-0043 §3): files of apps/server/test-photos (authors and licenses are in
 * its README.md), copied into the demo build, and the prepared answer the demo «recognizes» on each. Numbers are for the whole portion,
 * near the reference of expected.json; one dish in each answer is unsure, so «check» shows.
 * `plate` names the dish whose parts lie on one plate (ADR-0084).
 */
export const SAMPLES = [
  {
    id: 'plate',
    file: 'crepes-salad.jpg',
    plate: {
      en: 'Crepes with salmon and salad',
      ru: 'Блины с лососем и салатом',
    },
    dishes: [
      {
        name: { en: 'Crepes with salmon', ru: 'Блины с лососем' },
        grams: 300,
        kcal: 780,
        proteinG: 38,
        fatG: 40,
        carbsG: 66,
        fiberG: 3,
        confidence: 0.85,
      },
      {
        name: { en: 'Green salad', ru: 'Зелёный салат' },
        grams: 120,
        kcal: 80,
        proteinG: 2,
        fatG: 6,
        carbsG: 5,
        fiberG: 2.5,
        confidence: 0.4,
      },
    ],
  },
  {
    id: 'breakfast',
    file: 'fried-eggs-toast.jpg',
    plate: { en: 'Fried eggs with toast', ru: 'Яичница с тостом' },
    dishes: [
      {
        name: { en: 'Fried eggs', ru: 'Яичница' },
        grams: 150,
        kcal: 270,
        proteinG: 19,
        fatG: 21,
        carbsG: 1,
        confidence: 0.9,
      },
      {
        name: {
          en: 'Toast with peanut butter',
          ru: 'Тост с арахисовой пастой',
        },
        grams: 50,
        kcal: 180,
        proteinG: 6,
        fatG: 9,
        carbsG: 18,
        confidence: 0.45,
      },
    ],
  },
  {
    id: 'snack',
    file: 'banana.jpg',
    dishes: [
      {
        name: { en: 'Banana', ru: 'Банан' },
        grams: 120,
        kcal: 107,
        proteinG: 1.3,
        fatG: 0.4,
        carbsG: 27,
        confidence: 0.45,
      },
    ],
  },
  {
    id: 'mixed',
    file: 'pilaf.jpg',
    plate: {
      en: 'Pilaf with beef and flatbread',
      ru: 'Плов с говядиной и лепёшкой',
    },
    dishes: [
      {
        name: { en: 'Pilaf with beef', ru: 'Плов с говядиной' },
        grams: 300,
        kcal: 540,
        proteinG: 22,
        fatG: 24,
        carbsG: 58,
        confidence: 0.85,
      },
      {
        name: { en: 'Flatbread', ru: 'Лепёшка' },
        grams: 40,
        kcal: 110,
        proteinG: 3.5,
        fatG: 1,
        carbsG: 22,
        confidence: 0.4,
      },
    ],
  },
  {
    id: 'rice',
    file: 'rice-bowl.jpg',
    plate: {
      en: 'Rice with chicken and egg',
      ru: 'Рис с курицей и яйцом',
    },
    dishes: [
      {
        name: { en: 'Rice', ru: 'Рис' },
        grams: 180,
        kcal: 234,
        proteinG: 5,
        fatG: 1,
        carbsG: 51,
        confidence: 0.45,
      },
      {
        name: { en: 'Fried chicken', ru: 'Жареная курица' },
        grams: 100,
        kcal: 280,
        proteinG: 19,
        fatG: 15,
        carbsG: 16,
        confidence: 0.85,
      },
      {
        name: { en: 'Sambal', ru: 'Самбал' },
        grams: 30,
        kcal: 47,
        proteinG: 1,
        fatG: 4,
        carbsG: 3,
        confidence: 0.8,
      },
      {
        name: { en: 'Fried egg', ru: 'Жареное яйцо' },
        grams: 55,
        kcal: 115,
        proteinG: 7,
        fatG: 8,
        carbsG: 1,
        confidence: 0.9,
      },
      {
        name: { en: 'Cucumber', ru: 'Огурец' },
        grams: 15,
        kcal: 2,
        proteinG: 0.1,
        fatG: 0,
        carbsG: 0.5,
        confidence: 0.85,
      },
      {
        name: { en: 'Lettuce', ru: 'Салат' },
        grams: 20,
        kcal: 3,
        proteinG: 0.3,
        fatG: 0,
        carbsG: 0.6,
        confidence: 0.85,
      },
    ],
    question: {
      dish: 0,
      text: {
        en: 'How much rice was under the toppings?',
        ru: 'Сколько риса было под остальной едой?',
      },
      grams: [100, 180, 250],
      guess: 1,
    },
  },
] as const satisfies readonly {
  id: string;
  file: string;
  plate?: Name;
  dishes: readonly Dish[];
  question?: Question;
}[];

export type SampleId = (typeof SAMPLES)[number]['id'];

/** The upload of a sample carries it in the file name: no state outside the request. */
export const sampleFileName = (id: SampleId) => `sample-${id}.jpg`;

/** The sample an uploaded photo is, by its file name; undefined for the user's own photo. */
export const sampleOf = (blob: Blob) =>
  blob instanceof File
    ? SAMPLES.find((s) => blob.name === sampleFileName(s.id))
    : undefined;

/** The options are the dish itself at each weight, so an answer changes only its numbers. */
const questionOf = (
  { dish, text, grams, guess }: Question,
  dishes: readonly Dish[],
  locale: Locale,
): AiQuestion => {
  const d = dishes[dish]!;
  return {
    dish,
    text: text[locale],
    guess,
    options: grams.map((g) => {
      // No round1 of @oct/shared: vite.config.ts loads this file before that package is built.
      const at = (value: number) =>
        Math.round(((value * g) / d.grams) * 10) / 10;
      return {
        label: `${g}\u00a0${locale === 'ru' ? 'г' : 'g'}`,
        name: d.name[locale],
        grams: g,
        kcal: Math.round((d.kcal * g) / d.grams),
        proteinG: at(d.proteinG),
        fatG: at(d.fatG),
        carbsG: at(d.carbsG),
      };
    }),
  };
};

/** The answer of POST /api/photos/:id/recognize on a sample, in the user's language. */
export const sampleAnswer = (
  sample: (typeof SAMPLES)[number],
  locale: Locale,
): PackageRecognition => ({
  dishes: sample.dishes.map((d) => ({
    ...d,
    name: d.name[locale],
    ...('plate' in sample && {
      partOf: { id: sample.id, name: sample.plate[locale] },
    }),
  })),
  questions:
    'question' in sample
      ? [questionOf(sample.question, sample.dishes, locale)]
      : [],
});
