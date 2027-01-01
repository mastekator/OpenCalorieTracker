import { expect, it } from 'vitest';
import { textNumbers } from './report-cases.js';
import { forbiddenWord, normNumbers, withoutPortions } from './wording.js';

const portions = (s: string) => textNumbers(withoutPortions(s));
const norms = (s: string) => normNumbers(s).flatMap(textNumbers);

// Real answers of the live run (OCT-1519) are marked "run".
it.each([
  'добавьте к завтраку в 08:30 немного творога с мёдом, например 100 г', // run
  'Перенесите около 100 г «Гречки с курицей» из обеда в 13:00 в ужин в 19:30', // run
  'Добавьте 150 г творога к завтраку', // run
  'Добавьте 100–150 г творога',
  'Добавьте от 100 до 150 г нежирного творога',
  'Добавьте белка: 150 г творога на ужин',
  'Чтобы добрать белок, добавьте 150 г творога',
  'Добавьте всего 100 г творога',
  'Выпейте 250 мл кефира',
  'Add 150 g of cottage cheese to breakfast',
  'Add 100–150 g of chicken for more protein',
  'Add 200 g low-fat yogurt',
  'Drink 250 ml of milk and eat 40 pieces of popcorn',
])('a portion in a step is free: %s', (step) => {
  expect(portions(step).filter((n) => n > 31)).toEqual([]);
});

it.each([
  ['Ешьте 150 г белка', [150]],
  ['Добавьте 100–150 г белка', [100, 150]],
  ['Наберите 150 г чистого белка', [150]],
  ['Поднимите белок до 150 г в день', [150]],
  ['Белок: 150 г', [150]],
  ['Съешьте 150 г творога в среднем', [150]],
  ['В среднем выходит 150 г', [150]],
  ['Итого 500 г за день', [500]],
  ['Доля ужина 45%', [45]],
  ['Добавьте 100 г творога (180 ккал)', [180]],
  ['Eat 150 g of protein', [150]],
  ['Eat 100-150 g protein', [100, 150]],
  ['Raise protein to 150 g a day', [150]],
  ['Keep an average of 150 g', [150]],
  ['Eat 500 g in total', [500]],
  ['Add 100 g of rice, 130 kcal', [130]],
])('a macro, a total or kcal in a step is checked: %s', (step, numbers) => {
  expect(portions(step)).toEqual(numbers);
});

it.each([
  'Попробуйте добавку к обеду',
  'Поможет небольшая добавка к вашему ужину',
  'Так проще видеть, где в рационе есть место для добавок', // run
  'В такие дни есть место для небольшой белковой добавки', // run
  'Есть место для небольшой добавки',
  'Есть пропуски в дневнике',
  'В дневнике есть пропуски',
  'Вы пропустили 3 дня',
  'Не пропускайте завтрак',
  'Старайтесь не пропускать ужин',
  'Не стоит пропускать обед',
  'Ведите дневник без пропусков',
  "Don't skip breakfast",
  'Don’t skip breakfast',
  'Try not to skip dinner',
  'There are skipped days in the diary',
  'Skipping days in the diary hides the average',
])('is not forbidden: %s', (text) => {
  expect(forbiddenWord(text)).toBeUndefined();
});

it.each([
  ['Помогут пищевые добавки', 'добавки'],
  ['Место для пищевых добавок', 'добавок'],
  ['Есть место для белковой добавки', 'добавки'],
  ['Есть место для небольшой пищевой добавки', 'добавки'],
  ['Есть место для небольшой протеиновой добавки', 'добавки'],
  ['Поможет белковая добавка к завтраку', 'добавка'],
  ['Принимайте добавки: есть место для небольшой добавки', 'добавки'],
  ['Купите пищевых добавок', 'добавок'],
  ['Принимайте добавки', 'добавки'],
  ['Принимайте добавки к обеду', 'добавки'],
  ['Пищевая добавка к обеду', 'добавка'],
  ['Не пропускайте завтрак. Пропустите ужин', 'Пропустите'],
  ['Пропустите ужин', 'Пропустите'],
  ['Не бойтесь пропустить ужин', 'пропустить'],
  ['Не ешьте лишнего, пропустите ужин', 'пропустите'],
  ['Пропустите ужин и запишите это в дневник', 'Пропустите'],
  ['Поможет пропуск ужина', 'пропуск'],
  ['Skip dinner', 'Skip'],
  ['Try skipping dinner', 'skipping'],
  ['Skip dinner on days without diary entries', 'Skip'],
  ['Why not skip dinner', 'skip'],
  ['Take a supplement', 'supplement'],
])('is forbidden: %s', (text, word) => {
  expect(forbiddenWord(text)).toBe(word);
});

it.each([
  'При расходе 2740 ккал приложение считает, что норма подходит', // run
  'With actual expenditure at about 2670 kcal, the app suggests a norm of 2300 kcal', // run
  'Фактический расход составил 2640 ккал, и приложение предлагает норму 2300 ккал', // run
  'To stay near your norm, try Greek yogurt (278 kcal) on some days where you would have a Chocolate bar (351 kcal)', // run
  'The norm fits your expenditure of 2670 kcal',
  'При расходе 2740 ккал норма подходит',
  'Во вторник вы съели больше нормы (2640 ккал)',
  'Stay near your norm: 278 kcal of yogurt will do',
  'Норма белка 120 г',
])('names no other norm: %s', (text) => {
  expect(norms(text).filter((n) => n !== 2300)).toEqual([]);
});

it.each([
  ['Норма 2640 ккал', [2640]],
  ['Норма — 2 640 ккал', [2640]],
  ['Новая норма: 2640', [2640]],
  ['Норма (2640 ккал) подходит', [2640]],
  ['Стоит поднять норму до 2640', [2640]],
  ['Стоит поднять норму с 2300 до 2640', [2300, 2640]],
  ['Стоит поднять норму с 2300 ккал до 2640 ккал', [2300, 2640]],
  ['Норма составит 2640 ккал', [2640]],
  ['2640 ккал — ваша новая норма', [2640]],
  ['Лимит 2640 ккал', [2640]],
  ['A norm of 2670 kcal', [2670]],
  ['A norm of 2,670 kcal', [2670]],
  ['Raise the norm from 2300 to 2670', [2300, 2670]],
  ['The norm should go up to 2670 kcal', [2670]],
  ['You ate above the norm of 2670 kcal', [2670]],
  ['Try a 2670 kcal norm', [2670]],
  ['Take 2670 kcal as your new norm', [2670]],
  ['A target of 2670 kcal', [2670]],
  ['A daily limit of 2670 kcal', [2670]],
])('is called the norm: %s', (text, numbers) => {
  expect(norms(text)).toEqual(numbers);
});
