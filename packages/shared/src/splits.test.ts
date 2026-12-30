import { expect, it } from 'vitest';
import { relatedSplits, type Split, type SplitInput } from './splits.js';

const NOW = Date.parse('2026-05-10T12:00:00Z');
const split = (over: Partial<Split> = {}): Split => ({
  id: 1,
  mealClientId: 'm',
  toName: 'Bob',
  dishName: null,
  status: 'declined',
  parts: 4,
  mine: 1,
  expiresAt: '2026-05-11T12:00:00Z',
  restored: false,
  seen: false,
  given: [{ name: 'Soup', kcal: 216 }],
  hidden: false,
  ...over,
});
const given = (name: string, partOfId?: string): Partial<Split> => ({
  given: [{ name, kcal: 1, ...(partOfId && { partOfId }) }],
});
const partOf = { id: 'plate' };
const meal = {
  clientId: 'm',
  items: [
    { name: ' soup ' },
    { name: 'Tea', partOf: null },
    { name: 'Rice', partOf },
    { name: 'Chicken', partOf },
  ],
};
const plate = { partOfId: 'plate' };

it.each<[string, Partial<Split>, SplitInput['dish'], boolean]>([
  ['the same dish', {}, 0, true],
  ['another dish', {}, 1, false],
  ['a renamed dish', given('Broth'), 0, false],
  ['a renamed dish, the whole meal', given('Broth'), undefined, true],
  ['the same part', given('Rice', 'plate'), 2, true],
  ['the part next to it', given('Chicken', 'plate'), 2, false],
  ['a part of another dish', given('Rice', 'other'), 2, false],
  ['a part that was a dish of its own', given('Rice'), 2, true],
  ['a dish that was a part', given('Soup', 'plate'), 0, true],
  ['a dish with parts, by its id', given('Sauce', 'plate'), plate, true],
  ['a dish with parts, by a row', given('Rice'), plate, true],
  ['a dish with parts, another dish', given('Rice', 'other'), plate, false],
  ['a dish with parts, a row beside it', given('Soup'), plate, false],
  ['a row that is not in the meal', {}, 9, false],
  ['another meal', { mealClientId: 'x' }, undefined, false],
  ['expired', { status: 'expired' }, 0, true],
  ['recalled', { status: 'recalled' }, 0, true],
  ['canceled', { status: 'canceled' }, 0, true],
  ['accepted', { status: 'accepted' }, undefined, false],
  ['from before a new recognition', { whole: true }, undefined, false],
  ['waiting', { status: 'pending' }, undefined, false],
  [
    'overdue, not closed yet',
    { status: 'pending', expiresAt: '2026-05-10T12:00:00Z' },
    0,
    true,
  ],
  ['restored', { restored: true }, undefined, false],
  ['removed', { hidden: true }, undefined, false],
  ['an older server', { given: undefined }, undefined, false],
  ['nothing listed, the whole meal', { given: [] }, undefined, true],
  ['nothing listed, one dish', { given: [] }, 0, false],
])('%s', (_, over, dish, related) => {
  const s = split(over);
  expect(relatedSplits([s], meal, dish, NOW)).toEqual(related ? [s] : []);
});
