import { expect, it } from 'vitest';
import { viaKeyboard } from './keyboard';

it('knows whether the last input was a key', () => {
  const marked = () => document.documentElement.hasAttribute('data-keyboard');
  expect([viaKeyboard(), marked()]).toEqual([false, false]);
  document.dispatchEvent(new Event('keydown'));
  expect([viaKeyboard(), marked()]).toEqual([true, true]);
  document.dispatchEvent(new Event('pointerdown'));
  expect([viaKeyboard(), marked()]).toEqual([false, false]);
});
