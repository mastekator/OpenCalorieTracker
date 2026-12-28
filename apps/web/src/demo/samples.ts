import type { Locale, PackageRecognition } from '@oct/shared';

type Name = Record<Locale, string>;
type Dish = Omit<PackageRecognition['dishes'][number], 'name' | 'partOf'> & {
  name: Name;
};

/**
 * The demo's sample photos (ADR-0043 §3): CC0 files of apps/server/test-photos, copied into the demo
 * build, and the prepared answer the demo «recognizes» on each. Numbers are for the whole portion,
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
] as const satisfies readonly {
  id: string;
  file: string;
  plate?: Name;
  dishes: readonly Dish[];
}[];

export type SampleId = (typeof SAMPLES)[number]['id'];

/** The upload of a sample carries it in the file name: no state outside the request. */
export const sampleFileName = (id: SampleId) => `sample-${id}.jpg`;

/** The sample an uploaded photo is, by its file name; undefined for the user's own photo. */
export const sampleOf = (blob: Blob) =>
  blob instanceof File
    ? SAMPLES.find((s) => blob.name === sampleFileName(s.id))
    : undefined;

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
  questions: [],
});
