import { BUILTIN_DRINKS, type DrinkEntry } from '@oct/shared';
import { useT } from '../../i18n';
import type { DrinkTileInfo } from './WaterCard';

const ORDER = [
  'water',
  'coffee_milk',
  'tea',
  'coffee',
  'juice',
  'milk',
  'soda',
  'kefir',
] as const;

/** Story fixtures: the drinks row in the story's locale, and a day of kcal drinks. */
export function useRow(): DrinkTileInfo[] {
  const { t } = useT();
  return ORDER.map((key) => {
    const d = BUILTIN_DRINKS.find((b) => b.key === key)!;
    return {
      key,
      name: t(`drinks.${key}`),
      illustration: d.illustration,
      countsWater: true,
      per100: d.per100,
    };
  });
}

export const entry = (over: Partial<DrinkEntry>): DrinkEntry => ({
  clientId: 'd1',
  date: '2026-11-14',
  takenAt: '2026-11-14T13:20:00Z',
  drinkKey: 'juice',
  illustration: 'drinks',
  ml: 250,
  countsWater: true,
  kcal: 113,
  proteinG: 1,
  fatG: 0,
  carbsG: 26,
  deleted: false,
  ...over,
});

export const DRINKS = [
  entry({}),
  entry({
    clientId: 'd2',
    takenAt: '2026-11-14T05:15:00Z',
    drinkKey: 'coffee_milk',
    illustration: 'coffee',
    kcal: 75,
  }),
];

/** OCT-1409: two drinks of one shot, an 80-character name and a 40-character word among them, and one without. */
export const SHOTS = [
  ['s1', '15:10', 'Latte', 120, 'coffee-milk.jpg'],
  [
    's2',
    '15:10',
    'Freshly squeezed orange juice with pulp and ice from the coffee shop, big glass',
    12345,
    'coffee-milk.jpg',
  ],
  ['s3', '12:00', 'Erdbeermilchshakegeschmacksverstärkerpul', 340, 'gone'],
  ['s4', '08:15', 'Cappuccino', 75, null],
].map(([clientId, at, name, kcal, photo]) =>
  entry({
    clientId: clientId as string,
    takenAt: `2026-11-14T${at}:00`,
    drinkKey: null,
    name: name as string,
    illustration: 'coffee',
    kcal: kcal as number,
    photo: photo === null ? null : { id: photo as string, full: true },
  }),
);
