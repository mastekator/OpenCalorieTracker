import { describe, expect, it } from 'vitest';
import { ILLUSTRATION_IDS } from '../illustrations/dictionary.js';
import { OCT_EXPORT_VERSION, octExportSchema } from './schema.js';

const valid = {
  format: 'oct-export',
  version: OCT_EXPORT_VERSION,
  exportedAt: '2026-11-21T10:00:00.000Z',
  app: '0.4.0',
  period: { from: '2026-11-01', to: '2026-11-21' },
  profile: {
    sex: 'female',
    birthDate: '1990-05-01',
    heightCm: 168,
    weightKg: 62.5,
    activity: 'light',
    goal: 'maintain',
    targetWeightKg: null,
    deadline: null,
  },
  norm: { kcal: 2000, proteinPct: 20, fatPct: 30, carbsPct: 50 },
  settings: {
    locale: 'en',
    theme: 'system',
    units: 'metric',
    offEnabled: false,
  },
  meals: [
    {
      clientId: '0b9e5a52-2f7e-4c1e-9d55-4a8a3b0f6a10',
      localDate: '2026-11-20',
      eatenAt: '2026-11-20T08:15:00.000Z',
      tzOffsetMin: 180,
      mealType: 'breakfast',
      photo: 'photos/42.jpg',
      dishes: [
        {
          name: 'Oatmeal',
          grams: 183.4,
          unit: 'g',
          kcal: 250.37,
          proteinG: 8.1,
          fatG: 4.4,
          carbsG: 44.12,
          source: 'ai',
          illustration: ILLUSTRATION_IDS[0],
        },
        {
          name: 'Milk',
          grams: 200,
          unit: 'ml',
          kcal: 104,
          proteinG: 6,
          fatG: 5,
          carbsG: 9.4,
          source: 'barcode',
        },
      ],
    },
    {
      clientId: 'import:3:1',
      localDate: '2026-11-19',
      eatenAt: '2026-11-19T12:00:00.000Z',
      tzOffsetMin: 0,
      mealType: 'snack',
      dishes: [
        {
          name: 'Snack total',
          grams: 0,
          unit: 'g',
          kcal: 310,
          proteinG: 0,
          fatG: 0,
          carbsG: 0,
          source: 'import',
        },
      ],
    },
  ],
  weighings: [{ date: '2026-11-20', weightKg: 62.4 }],
  energyDays: [{ date: '2026-11-20', activeKcal: 412 }],
};

describe('octExportSchema', () => {
  it('accepts a valid file', () => {
    expect(octExportSchema.safeParse(valid).success).toBe(true);
  });

  it('keeps adaptiveAt of the norm; a file without it reads as set by hand', () => {
    const norm = { ...valid.norm!, adaptiveAt: '2026-11-20' };
    expect(octExportSchema.parse({ ...valid, norm }).norm).toEqual(norm);
    expect(octExportSchema.parse(valid).norm?.adaptiveAt ?? null).toBeNull();
  });

  it('keeps foodId of a food dish, drops a bad or misplaced one (ADR-0042 §5)', () => {
    const dishes = (patch: object[]) => {
      const file = structuredClone(valid);
      file.meals[0]!.dishes = patch.map((p) => ({
        ...valid.meals[0]!.dishes[0]!,
        ...p,
      })) as never;
      return octExportSchema.parse(file).meals[0]!.dishes.map((d) => d.foodId);
    };
    expect(
      dishes([
        { source: 'food', foodId: 'usda:1' },
        { source: 'import', foodId: 'usda:2' },
        { source: 'ai', foodId: 'usda:3' },
        { source: 'food', foodId: 'off:1' },
      ]),
    ).toEqual(['usda:1', 'usda:2', undefined, undefined]);
  });

  it('drops micros above what the dish amount can hold, keeps the dish (OCT-856)', () => {
    const file = structuredClone(valid);
    const dish = valid.meals[0]!.dishes[0]!;
    file.meals[0]!.dishes = [
      { ...dish, grams: 10, micros: { fiberG: 10 } },
      { ...dish, grams: 10, micros: { fiberG: 5000 } },
    ] as never;
    expect(
      octExportSchema.parse(file).meals[0]!.dishes.map((d) => d.micros),
    ).toEqual([{ fiberG: 10 }, undefined]);
  });

  it('takes null grams and unit, and an empty name, only on a quick dish (ADR-0044 §1)', () => {
    const ok = (patch: object) => {
      const file = structuredClone(valid);
      file.meals[0]!.dishes = [
        { ...valid.meals[0]!.dishes[0]!, ...patch },
      ] as never;
      return octExportSchema.safeParse(file).success;
    };
    const quick = { source: 'quick', name: '', grams: null, unit: null };
    expect(ok(quick)).toBe(true);
    expect(ok({ ...quick, grams: 100 })).toBe(false);
    expect(ok({ ...quick, source: 'manual', name: 'X' })).toBe(false);
    expect(ok({ name: '' })).toBe(false);
  });

  it('rejects a newer version and another format', () => {
    expect(
      octExportSchema.safeParse({ ...valid, version: OCT_EXPORT_VERSION + 1 })
        .success,
    ).toBe(false);
    expect(
      octExportSchema.safeParse({ ...valid, format: 'other' }).success,
    ).toBe(false);
  });

  it('accepts drinks and water goals, and a file without them', () => {
    const r = octExportSchema.parse({
      ...valid,
      settings: {
        ...valid.settings,
        waterEnabled: true,
        hiddenDrinks: ['soda'],
      },
      drinkEntries: [
        {
          clientId: '3c1f2d9e-8a4b-4f6e-9b1a-2d7c5e8f0a12',
          date: '2026-11-20',
          takenAt: '2026-11-20T09:30:00.000Z',
          drinkKey: null,
          name: 'Smoothie',
          illustration: 'drinks',
          ml: 300,
          countsWater: false,
          kcal: 180,
          proteinG: 3,
          fatG: 1,
          carbsG: 40,
        },
      ],
      drinks: [
        {
          key: 'custom:7',
          name: 'Latte',
          illustration: 'coffee',
          kcal: 50,
          proteinG: 3,
          fatG: 2,
          carbsG: 5,
          countsWater: false,
        },
      ],
      waterGoals: [{ fromDate: '2026-10-01', goalMl: null }],
    });
    expect(r.drinkEntries).toHaveLength(1);
    expect(r.drinks![0]!.key).toBe('custom:7');
    expect(octExportSchema.parse(valid)).not.toHaveProperty('drinkEntries');
  });

  it('reads supplement composition: old files without it, mark snapshots above the per-serving limit (ADR-0060)', () => {
    const supplement = {
      id: 1,
      name: 'D3',
      doseAmount: 1,
      doseUnit: 'tablet',
      timesPerDay: 1,
      note: null,
      position: 0,
      activeFrom: '2026-11-01',
      stoppedOn: null,
    };
    const dose = {
      supplementId: 1,
      date: '2026-11-20',
      takenAt: '2026-11-20T08:05:00.000Z',
      doseAmount: 10,
      doseUnit: 'tablet',
    };
    const old = octExportSchema.parse({
      ...valid,
      supplements: [supplement],
      supplementDoses: [dose],
    });
    expect(old.supplements![0]!.composition).toBeUndefined();
    expect(old.supplementDoses![0]!.composition).toBeUndefined();
    const D = { key: 'vitDMcg', amount: 2000, unit: 'mcg' } as const;
    const r = octExportSchema.parse({
      ...valid,
      supplements: [{ ...supplement, composition: [D] }],
      supplementDoses: [{ ...dose, composition: [{ ...D, amount: 20000 }] }],
    });
    expect(r.supplementDoses![0]!.composition).toEqual([
      { ...D, amount: 20000 },
    ]);
    // The supplement itself still keeps the per-serving limit.
    expect(
      octExportSchema.safeParse({
        ...valid,
        supplements: [
          { ...supplement, composition: [{ ...D, amount: 20000 }] },
        ],
      }).success,
    ).toBe(false);
  });

  it('drops unknown keys of future modules instead of failing', () => {
    const r = octExportSchema.parse({
      ...valid,
      water: [{ date: '2026-11-20', ml: 1500 }],
      meals: [{ ...valid.meals[0], supplements: ['d3'] }],
    });
    expect(r).not.toHaveProperty('water');
    expect(r.meals[0]).not.toHaveProperty('supplements');
  });

  it('keeps no email in the profile', () => {
    const r = octExportSchema.parse({
      ...valid,
      profile: { ...valid.profile, email: 'a@b.c' },
    });
    expect(r.profile).not.toHaveProperty('email');
  });

  it('accepts a WebP preview as the photo', () => {
    const meal = { ...valid.meals[0], photo: 'photos/42.webp' };
    expect(octExportSchema.safeParse({ ...valid, meals: [meal] }).success).toBe(
      true,
    );
  });

  it('rejects a photo path outside photos/', () => {
    const meal = { ...valid.meals[0], photo: '../etc/passwd' };
    expect(octExportSchema.safeParse({ ...valid, meals: [meal] }).success).toBe(
      false,
    );
  });
});
