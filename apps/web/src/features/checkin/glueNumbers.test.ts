import { describe, expect, it } from 'vitest';
import { glueNumbers } from './glueNumbers';

const nb = (s: string) => s.replaceAll('_', '\u00A0');

describe('glueNumbers', () => {
  it('joins digit groups', () => {
    expect(glueNumbers('ели 1 920 и 1 920 000')).toBe(
      nb('ели 1_920 и 1_920_000'),
    );
  });
  it('joins a number with its unit, ru and en', () => {
    expect(glueNumbers('в среднем 1 920 ккал, вес −0,3 кг, 50 г')).toBe(
      nb('в среднем 1_920_ккал, вес −0,3_кг, 50_г'),
    );
    expect(glueNumbers('about 1 920 kcal, −0.3 kg, 50 g, 2 lb.')).toBe(
      nb('about 1_920_kcal, −0.3_kg, 50_g, 2_lb.'),
    );
  });
  it('leaves words that only start like a unit', () => {
    expect(glueNumbers('2 года, 5 глаз, 3 groups')).toBe(
      '2 года, 5 глаз, 3 groups',
    );
  });
  it('leaves text without numbers', () => {
    const s = 'Ate a bit more on weekends, try a lighter dinner.';
    expect(glueNumbers(s)).toBe(s);
  });
});
