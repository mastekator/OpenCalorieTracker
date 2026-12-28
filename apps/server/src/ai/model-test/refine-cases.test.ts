import { describe, expect, it } from 'vitest';
import {
  checkCase,
  parseCases,
  readCases,
  type RefineCase,
} from './refine-cases.js';

const rice = {
  id: 'd1',
  name: 'Rice',
  grams: 150,
  kcal: 195,
  proteinG: 4,
  fatG: 0.5,
  carbsG: 42,
  fixed: ['grams'],
};
const raw = {
  name: 'rice',
  mode: 'refine',
  text: 'also noodles',
  dishes: [rice],
  expect: {
    dishes: [{ name: 'noodle', kcal: [200, 600] }],
    absent: ['soup'],
    kept: ['d1'],
    question: 'noodle',
  },
};
const [c] = parseCases([raw], ['salad.jpg']) as [RefineCase];
const dish = (name: string, grams: number, kcal: number, ref?: string) => ({
  name,
  grams,
  kcal,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  confidence: 0.8,
  ref,
});
const good = {
  dishes: [dish('Rice', 150, 195, 'd1'), dish('Chicken noodles', 300, 450)],
  questions: [{ dish: 1, text: '?', guess: 0, options: [] }],
};

describe('parseCases', () => {
  it('accepts the real cases.json', async () => {
    expect((await readCases()).length).toBeGreaterThanOrEqual(8);
  });

  it('names the case on a bad mode, a missing text or an unknown photo', () => {
    expect(() => parseCases([{ ...raw, mode: 'x' }], [])).toThrow(/case rice/);
    expect(() => parseCases([{ ...raw, text: ' ' }], [])).toThrow(
      /refine needs a text/,
    );
    expect(() => parseCases([{ ...raw, photo: 'cat.jpg' }], [])).toThrow(
      /case rice: photo cat.jpg/,
    );
    expect(() =>
      parseCases([{ ...raw, expect: { absent: ['('] } }], []),
    ).toThrow(/regular expression/);
  });
});

describe('checkCase', () => {
  it('passes a matching answer', () => {
    expect(checkCase(c, good)).toBeNull();
  });

  it('names each kind of miss', () => {
    const miss = (
      dishes: ReturnType<typeof dish>[],
      questions = good.questions,
    ) => checkCase(c, { dishes, questions });
    expect(miss([dish('Rice', 150, 195, 'd1')])).toBe('no dish /noodle/');
    expect(miss([good.dishes[0]!, dish('Noodles', 300, 900)])).toBe(
      '/noodle/ out of range',
    );
    expect(miss([...good.dishes, dish('Soup', 300, 100)])).toBe(
      'unexpected /soup/',
    );
    expect(miss([dish('Rice', 200, 260, 'd1'), good.dishes[1]!])).toBe(
      'd1 not kept',
    );
    expect(miss(good.dishes, [])).toBe('question');
    const noWhat = { ...c, expect: { noWhat: true as const } };
    const asked = [{ ...good.questions[0]!, what: true }];
    expect(checkCase(noWhat, { ...good, questions: asked })).toBe('what');
    expect(checkCase(noWhat, good)).toBeNull();
  });

  it('counts a question about a whole dish', () => {
    const salad = { ...c, expect: { question: 'salad' } };
    const partOf = { id: 'x', name: 'Tuna salad' };
    const got = {
      dishes: [{ ...dish('Tuna', 90, 100), partOf }],
      questions: [],
    };
    expect(checkCase(salad, got)).toBe('question');
    const wholeQuestions = [{ partOfId: 'x', guess: 0, options: [] }];
    expect(checkCase(salad, { ...got, wholeQuestions })).toBeNull();
  });

  it('checks dishes with parts: the rows, the name, the total and who stays apart', () => {
    const plates = {
      ...c,
      expect: {
        plates: [
          {
            name: 'bowl',
            refs: ['d1', 'd2'],
            grams: [470, 470] as [number, number],
          },
        ],
        alone: ['d3'],
      },
    };
    const partOf = { id: 'x', name: 'Bowl' };
    const parts = [
      { ...dish('Rice', 300.3, 1, 'd1'), partOf },
      { ...dish('Egg', 169.7, 1, 'd2'), partOf },
    ];
    const tea = dish('Tea', 200, 2, 'd3');
    const check = (dishes: object[]) =>
      checkCase(plates, { dishes: dishes as typeof parts, questions: [] });
    expect(check([...parts, tea])).toBeNull();
    expect(check([...parts, { ...tea, partOf }])).toBe('not one dish: /bowl/');
    expect(check([parts[0]!, { ...parts[1]!, partOf: null }, tea])).toBe(
      'not one dish: /bowl/',
    );
    expect(check([...parts, dish('Sauce', 5, 1), tea])).toBeNull();
    expect(check([...parts, { ...dish('Sauce', 5, 1), partOf }, tea])).toBe(
      '/bowl/ total out of range',
    );
    expect(check(parts)).toBe('d3 not on its own');
  });
});
