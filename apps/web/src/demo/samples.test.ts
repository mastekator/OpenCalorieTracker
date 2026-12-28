import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { confidenceLevel, packageRecognitionSchema } from '@oct/shared';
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
    ]);
  });

  it('knows a sample by its file name only', () => {
    expect(sampleOf(new File([''], sampleFileName('snack')))?.file).toBe(
      'banana.jpg',
    );
    expect(sampleOf(new File([''], 'banana.jpg'))).toBeUndefined();
    expect(sampleOf(new Blob(['']))).toBeUndefined();
  });
});
