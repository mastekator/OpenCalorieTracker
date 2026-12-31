import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { confidenceLevel, packageRecognitionSchema } from '@oct/shared';
import { answer, toRows } from '../features/meals/refine';
import { SAMPLES, sampleAnswer, sampleFileName, sampleOf } from './samples';

describe('demo samples (OCT-608)', () => {
  it.each(SAMPLES)(
    '$id: a valid answer in both languages, one unsure dish, the file in test-photos',
    (sample) => {
      for (const locale of ['en', 'ru'] as const) {
        const answer = sampleAnswer(sample, locale);
        expect(packageRecognitionSchema.safeParse(answer).success).toBe(true);
        expect(
          answer.dishes.filter((d) => confidenceLevel(d.confidence) === 'low'),
        ).toHaveLength(1);
      }
      expect(
        existsSync(`${__dirname}/../../../server/test-photos/${sample.file}`),
      ).toBe(true);
    },
  );

  it('food on one plate is one dish with parts (OCT-1430)', () => {
    const plates = SAMPLES.map((s) => [
      ...new Set(sampleAnswer(s, 'en').dishes.map((d) => d.partOf?.name)),
    ]);
    expect(plates).toEqual([
      ['Crepes with salmon and salad'],
      ['Fried eggs with toast'],
      [undefined],
      ['Pilaf with beef and flatbread'],
      ['Rice with chicken and egg'],
    ]);
  });

  it.each(['en', 'ru'] as const)(
    'only the rice bowl asks, and an answer changes the rice alone (OCT-1547, %s)',
    (locale) => {
      const answers = SAMPLES.map((s) => sampleAnswer(s, locale));
      expect(answers.map((a) => a.questions?.length)).toEqual([0, 0, 0, 0, 1]);
      const { dishes, questions } = answers[4]!;
      const asked = toRows(dishes, questions);
      const totals = (rows: typeof asked) => {
        const { name, grams, kcal, proteinG, fatG, carbsG } = rows[0]!.original;
        return {
          rice: { name, grams, kcal, proteinG, fatG, carbsG },
          total: rows.reduce((sum, r) => sum + r.original.kcal, 0),
        };
      };
      const before = totals(asked);
      expect(before).toMatchObject({
        rice: { grams: 180, kcal: 234 },
        total: 681,
      });
      const tap = (rows: typeof asked, option: number) =>
        answer(rows, rows[0]!.id, option).rows;
      const less = tap(asked, 0);
      expect(totals(less)).toEqual({
        rice: {
          name: before.rice.name,
          grams: 100,
          kcal: 130,
          proteinG: 2.8,
          fatG: 0.6,
          carbsG: 28.3,
        },
        total: 577,
      });
      const more = tap(less, 2);
      expect(totals(more)).toEqual({
        rice: {
          name: before.rice.name,
          grams: 250,
          kcal: 325,
          proteinG: 6.9,
          fatG: 1.4,
          carbsG: 70.8,
        },
        total: 772,
      });
      // The guess is the dish as recognized.
      expect(totals(tap(more, 1))).toEqual(before);
    },
  );

  it('knows a sample by its file name only', () => {
    expect(sampleOf(new File([''], sampleFileName('snack')))?.file).toBe(
      'banana.jpg',
    );
    expect(sampleOf(new File([''], 'banana.jpg'))).toBeUndefined();
    expect(sampleOf(new Blob(['']))).toBeUndefined();
  });
});
