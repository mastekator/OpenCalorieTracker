/* Sample meals. Numbers are per the stated grams. q.o: [label, grams | null] ; q.dish: the answer renames. */
const LX = (r, e) => ({ ru: r, en: e });
const part = (n, illo, g, k, p, f, c, x = {}) => ({ n, illo, g, k, p, f, c, g0: g, ...x });
const bowl = () => ({ dish: 1, n: LX('Рис с курицей и яичницей', 'Rice with chicken and fried egg'), illo: 'poultry', parts: [
  part(LX('Рис', 'Steamed rice'), 'grains', 180, 234, 5, 1, 51, { conf: 'mid', q: { t: LX('Сколько риса под начинкой?', 'How much rice is under the toppings?'), o: [[LX('Мало, около 100 г', 'Small, about 100 g'), 100], [LX('Средне, около 180 г', 'Medium, about 180 g'), 180], [LX('Много, около 250 г', 'Large, about 250 g'), 250]], guess: 1 } }),
  part(LX('Жареная курица в панировке', 'Crispy fried chicken pieces'), 'poultry', 100, 280, 19, 15, 16),
  part(LX('Самбал с луком и чесноком', 'Chili sambal with shallot and garlic'), 'sauces', 30, 47, 1, 4, 3, { q: { t: LX('Насколько жирный самбал?', 'How oily was the sambal?'), o: [[LX('Мало масла', 'Little oil'), 25], [LX('Средне', 'Moderately oily'), 30], [LX('Очень жирный', 'Very oily'), 40]], guess: 1 } }),
  part(LX('Яичница', 'Fried egg'), 'eggs', 55, 115, 7, 9, 1, { conf: 'ok' }),
  part(LX('Огурец', 'Cucumber slices'), 'vegetables', 15, 2, 0, 0, 1),
  part(LX('Салат', 'Lettuce'), 'salad', 20, 3, 0, 0, 1),
], last: { d: LX('20 дек.', 'Dec 20'), w: 430, k: 742 } });
const campur = () => ({ dish: 1, n: LX('Наси чампур', 'Nasi campur'), illo: 'grains', q: { dish: 1, t: LX('Что это?', 'What is it?'), o: [[LX('Наси чампур', 'Nasi campur')], [LX('Наси кунинг', 'Nasi kuning')], [LX('Мой наси чампур', 'My nasi campur'), 'recipe']], guess: 0 }, may: LX('арахис, молочное', 'peanuts, dairy'), parts: [
  part(LX('Рис', 'Steamed rice'), 'grains', 170, 221, 5, 0, 48, { conf: 'mid', q: { t: LX('Сколько риса?', 'How much rice?'), o: [[LX('Около 120 г', 'About 120 g'), 120], [LX('Около 170 г', 'About 170 g'), 170], [LX('Около 250 г', 'About 250 g'), 250]], guess: 1 } }),
  part(LX('Курица в соусе', 'Chicken in sauce'), 'poultry', 90, 190, 18, 11, 4, { may: LX('молочное', 'dairy') }),
  part(LX('Темпе с арахисом', 'Tempeh with peanuts'), 'nuts', 40, 110, 8, 6, 7, { may: LX('арахис', 'peanuts') }),
  part(LX('Овощи с кокосом', 'Vegetables with coconut'), 'vegetables', 60, 55, 2, 3, 5, { q: { t: LX('Много масла?', 'Much oil?'), o: [[LX('Мало', 'Little'), 55], [LX('Средне', 'Medium'), 60], [LX('Много', 'A lot'), 70]], guess: 1 } }),
  part(LX('Яйцо', 'Boiled egg'), 'eggs-boiled', 50, 78, 6, 5, 1, { conf: 'ok' }),
], last: { d: LX('14 дек.', 'Dec 14'), w: 430, k: 690 } });
const siomay = () => ({ dish: 1, n: LX('Сиомай', 'Siomay'), illo: 'pasta-dumplings', parts: [
  part(LX('Рыбные пельмени', 'Fish dumplings'), 'pasta-dumplings', 120, 190, 13, 7, 19), part(LX('Тофу', 'Tofu'), 'cheese', 70, 95, 9, 6, 2), part(LX('Картошка', 'Potato'), 'grains-potato', 90, 78, 2, 0, 18),
  part(LX('Яйцо', 'Boiled egg'), 'eggs-boiled', 50, 78, 6, 5, 1, { conf: 'ok' }), part(LX('Капуста', 'Cabbage'), 'vegetables', 60, 14, 1, 0, 3), part(LX('Арахисовый соус', 'Peanut sauce'), 'sauces', 80, 175, 6, 12, 11, { conf: 'mid', may: LX('арахис', 'peanuts') }),
], may: LX('арахис', 'peanuts') });
const cutlet = () => ({ dish: 1, n: LX('Котлета с пюре и салатом', 'Cutlet with mash and salad'), illo: 'meat', parts: [
  part(LX('Котлета', 'Cutlet'), 'meat', 110, 250, 18, 17, 7, { q: { ren: 1, t: LX('Что это?', 'What is it?'), o: [[LX('Котлета из говядины', 'Beef cutlet')], [LX('Куриная котлета', 'Chicken cutlet')], [LX('Рыбная котлета', 'Fish cutlet')]], guess: 0 } }),
  part(LX('Пюре', 'Mashed potato'), 'grains-potato', 160, 170, 3, 7, 23, { conf: 'mid', may: LX('молочное', 'dairy') }), part(LX('Салат из помидоров', 'Tomato salad'), 'salad-tomato', 90, 60, 1, 5, 4),
], may: LX('молочное', 'dairy') });
const latte = () => part(LX('Латте', 'Latte'), 'coffee', 250, 135, 8, 5, 13, { conf: 'mid', ml: 1 });
const banana = () => part(LX('Банан', 'Banana'), 'fruit-banana', 120, 107, 1, 0, 27, { conf: 'ok' });
const L80 = LX('Рис басмати с курицей в сливочном соусе, грибами, яйцом и овощами по-домашнему!!', 'Basmati rice with chicken in creamy sauce, mushrooms, egg and home style greens!');
const W40 = LX('Рыбокартофельнояичносметаннозапеканочная', 'Fishpotatoeggsourcreamcasserolewithsauce');
const ten = () => ({ dish: 1, n: L80, illo: 'grains', may: LX('молочное, глютен, арахис, яйца', 'dairy, gluten, peanuts, eggs'), last: { d: LX('20 дек.', 'Dec 20'), w: 4300, k: 12690 }, parts: [part(W40, 'fish', 1180, 11234, 105, 91, 151, { conf: 'mid', q: { t: LX('Сколько риса лежало под всеми остальными продуктами в этой миске?', 'How much rice was there under all the other foods in this bowl?'), o: [[LX('Около 1 кг', 'About 1 kg'), 1000], [LX('Около 1180 г', 'About 1180 g'), 1180]], guess: 1 } }), part(L80, 'poultry', 1000, 1280, 119, 95, 36),
  ...['Огурец/Cucumber', 'Салат/Lettuce', 'Морковь/Carrot', 'Лук/Onion', 'Кинза/Coriander', 'Кунжут/Sesame', 'Имбирь/Ginger', 'Соус/Sauce'].map(s => { const [r, e] = s.split('/'); return part(LX(r, e), 'vegetables', 15, 3, 0, 0, 1); })] });
