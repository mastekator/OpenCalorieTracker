import { expect, it } from 'vitest';
import { ideasPrompt, MEAL_IDEAS_PROMPT_VERSION } from './ideas.js';

it('treats fat and carbs as limits, protein as a minimum, balanced meals always (ADR-0054 §2a)', () => {
  const p = ideasPrompt('en', 475, false);
  expect(p).toContain('fat and carbohydrates are upper limits');
  expect(p).toContain('at least the remaining protein');
  expect(ideasPrompt('en', undefined, false)).toContain(
    'balanced meals with a protein source and vegetables',
  );
});

it('asks to get close to the cap only for goal gain', () => {
  const gain = ideasPrompt('en', 475, false, false, true);
  expect(gain).not.toBe(ideasPrompt('en', 475, false));
  expect(gain).toContain('as close to that as fits');
});

it('v4: the named dish is first, without the cap, history or fridge swaps', () => {
  const p = ideasPrompt('en', 475, false, true);
  expect(p).toContain('the first idea is that dish with "named": true');
  expect(p).toContain('give "named": null for all ideas');
  expect(MEAL_IDEAS_PROMPT_VERSION).toBe(4);
});
