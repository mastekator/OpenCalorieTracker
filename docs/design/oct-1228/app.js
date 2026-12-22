/* Prototype for OCT-1228: every number below is computed from FOODS (the built-in food database), nothing is typed in by hand. */
const NB = '\u00a0', KEY = 'oct-preview-lang';
let lang = new URLSearchParams(location.search).get('lang');
try { lang = lang || localStorage.getItem(KEY); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru';
const L = (ru, en) => lang === 'en' ? en : ru;
const loc = () => lang === 'en' ? 'en-US' : 'ru-RU';
const nf = (v, d = 0) => v.toLocaleString(loc(), { maximumFractionDigits: d }).replace(/\s/g, NB);
const n = v => nf(Math.round(v)), mn = v => nf(v, v < 100 ? 1 : 0);
const pct = r => L(`${n(r * 100)}${NB}%`, `${n(r * 100)}%`);
const gr = (v, ml) => `${n(v)}${NB}${ml ? L('мл', 'ml') : L('г', 'g')}`, kc = v => `${n(v)}${NB}${L('ккал', 'kcal')}`;
const plural = (c, f, en) => lang === 'en' ? `${c}${NB}${en[c === 1 ? 0 : 1]}` : `${c}${NB}${c % 10 === 1 && c % 100 !== 11 ? f[0] : c % 10 > 1 && c % 10 < 5 && !(c % 100 > 11 && c % 100 < 15) ? f[1] : f[2]}`;
const photoDishes = c => plural(c, ['блюдо с фото', 'блюда с фото', 'блюд с фото'], ['photo dish', 'photo dishes']);
const sv = d => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  chev: sv('<path d="m9 18 6-6-6-6"/>'), back: sv('<path d="m15 18-6-6 6-6"/>'), x: sv('<path d="M18 6 6 18M6 6l12 12"/>'), minus: sv('<path d="M5 12h14"/>'), plus: sv('<path d="M5 12h14M12 5v14"/>'),
  info: sv('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'), alert: sv('<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>'), check: sv('<path d="m5 12 5 5L20 7"/>'),
  find: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'), undo: sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>'), off: sv('<path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M12 20h.01M2 9a15 15 0 0 1 4-2.6M11 5a15 15 0 0 1 11 4"/>'),
};

/* ---- data ---- */
const KEYS = [['Клетчатка', 'Fiber', 'g', 25], ['Натрий', 'Sodium', 'mg', 2000], ['Калий', 'Potassium', 'mg', 3500], ['Кальций', 'Calcium', 'mg', 950], ['Железо', 'Iron', 'mg', 11], ['Магний', 'Magnesium', 'mg', 350], ['Витамин C', 'Vitamin C', 'mg', 110], ['Витамин D', 'Vitamin D', 'mcg', 15]];
const NA = 1, UNIT = () => ({ g: L('г', 'g'), mg: L('мг', 'mg'), mcg: L('мкг', 'µg') });
/* An estimate from 10 up is a whole number: tenths would claim precision it doesn't have. */
const en = (v, est) => est && v >= 10 ? n(v) : mn(v);
const amt = (k, v, est) => `${en(v, est)}${NB}${UNIT()[KEYS[k][2]]}`, kname = k => L(KEYS[k][0], KEYS[k][1]);
/* Ingredient: [food key or null, RU, EN, grams, kcal when it is not in the database]. */
const ing = (f, ru, en, g, k) => ({ f, ru, en, g, k: f ? FOODS[f][0] * g / 100 : k });
const LONG80 = () => L('Бургер с говядиной, сыром чеддер, маринованными огурцами и фирменным соусом шефа', 'Beef burger with cheddar cheese, pickled cucumbers and the signature sauce, spicy');
const WORD40 = () => L('Сверхдлинноеназваниеблюдабезпробеловвооо', 'Superlongdishnamewithoutanyspacesatall40');
const BURGER = () => ({ t: L('Чизбургер', 'Cheeseburger'), m: L('Ужин', 'Dinner'), src: 'photo', mac: [30, 40, 38], ing: [ing('patty', 'Котлета говяжья', 'Beef patty', 110), ing('bun', 'Булочка', 'Bun', 70), ing('cheddar', 'Сыр чеддер', 'Cheddar', 20), ing('tomato', 'Помидор', 'Tomato', 20), ing('lettuce', 'Салат', 'Lettuce', 15), ing('mayo', 'Майонез', 'Mayonnaise', 15)] });
const LAGMAN = () => ({ t: L('Лагман', 'Lagman'), m: L('Обед', 'Lunch'), src: 'photo', mac: [26, 27, 55], ing: [ing('noodles', 'Лапша', 'Noodles', 160), ing('lamb', 'Баранина', 'Lamb', 50), ing('pepper', 'Перец болгарский', 'Bell pepper', 30), ing('carrot', 'Морковь', 'Carrots', 30), ing(null, 'Бульон', 'Broth', 110, 90), ing(null, 'Соус лазджан', 'Lazjan sauce', 20, 85)] });
const BORSCHT = () => ({ t: L('Борщ со сметаной', 'Borscht with sour cream'), m: L('Обед', 'Lunch'), src: 'photo', mac: [5, 6, 29], ing: [ing(null, 'Бульон', 'Broth', 95, 14), ing('potato', 'Картофель', 'Potatoes', 80), ing('beet', 'Свёкла', 'Beets', 60), ing('cabbage', 'Капуста', 'Cabbage', 50), ing('carrot', 'Морковь', 'Carrots', 25), ing('sour', 'Сметана', 'Sour cream', 25), ing('onion', 'Лук', 'Onion', 15)] });
const simple = (f, ru, en, g, mru, men, mac, src = 'photo') => ({ t: L(ru, en), m: L(mru, men), src, simple: true, mac, ing: [ing(f, ru, en, g)] });
const OATMEAL = () => simple('oatmeal', 'Овсянка на воде', 'Oatmeal', 250, 'Завтрак', 'Breakfast', [6, 4, 30]);
const BANANA = () => simple('banana', 'Банан', 'Banana', 120, 'Завтрак', 'Breakfast', [1, 0, 27]);
const YOGURT = () => simple('yogurt', 'Йогурт греческий', 'Greek yogurt', 150, 'Перекус', 'Snack', [13, 8, 6], 'barcode');
const CHAK = () => ({ t: L('Чак-чак', 'Chak-chak'), m: L('Перекус', 'Snack'), src: 'photo', none: true, mac: [5, 16, 54], ing: [ing(null, 'Чак-чак', 'Chak-chak', 90, 380)] });
const DAY = () => [OATMEAL(), BANANA(), BORSCHT(), LAGMAN(), YOGURT(), CHAK(), BURGER()];
const kcalOf = d => d.ing.reduce((a, i) => a + i.k, 0), gramsOf = d => d.ing.reduce((a, i) => a + i.g, 0);
const covOf = d => d.ing.reduce((a, i) => a + (i.f ? i.k : 0), 0) / kcalOf(d);
/* A dish's nutrients: the sum over ingredients found in the database; under 50% of kcal: no data (AC-B.3). */
const microsOf = d => d.none || covOf(d) < .5 ? KEYS.map(() => null) : KEYS.map((_, k) => d.ing.reduce((a, i) => i.f && FOODS[i.f][k + 1] !== null ? (a ?? 0) + FOODS[i.f][k + 1] * i.g / 100 : a, null));
function dayOf(ds) {
  const all = ds.reduce((a, d) => a + kcalOf(d), 0) || 1;
  return KEYS.map((_, k) => ds.reduce((a, d) => { const v = microsOf(d)[k]; if (v === null) return a; return { v: (a.v ?? 0) + v, cov: a.cov + kcalOf(d) * covOf(d) / all, est: a.est || d.src === 'photo' }; }, { v: null, cov: 0, est: false }));
}
/* One sign per value: sodium with a photo estimate «≥», any other estimate «≈», an incomplete exact sum «≥». */
const signOf = (k, est, partial) => est ? (k === NA ? '≥' : '≈') : partial ? '≥' : '';
const say = (s, txt) => s ? `<span aria-hidden="true">${s}${NB}${txt}</span><span class="sr">${s === '≈' ? L('примерно', 'about') : L('не меньше', 'at least')} ${txt}</span>` : txt;
console.assert(signOf(NA, true, true) === '≥' && signOf(2, true, true) === '≈' && signOf(2, false, true) === '≥' && signOf(2, false, false) === '', 'one sign per value');
console.assert(covOf(BURGER()) === 1 && covOf(LAGMAN()) > .5 && covOf(LAGMAN()) < 1, 'demo dishes keep their roles');

/* ---- frames ---- */
const phone = (inner, cap, cls = '', id = '') => `<figure><div class="phone ${cls}"${id ? ` id="${id}"` : ''}>${inner}</div><figcaption>${cap}</figcaption></figure>`;
const cap = (t, s) => `<b>${t}.</b> ${s}`;
const btn = (t, c = 'btn--primary', a = '') => `<button type="button" class="btn ${c}" ${a}>${t}</button>`;
const sheet = (t, body, o = {}) => `<div class="sheet ${o.c || ''}" role="dialog" aria-modal="true" aria-label="${t}"><span class="grab"></span><div class="sheet__h"${o.back ? ' style="grid-template-columns:var(--tap-min) minmax(0,1fr) var(--tap-min)"' : ''}>${o.back ? `<button class="ibtn" data-a="back" style="grid-column:1;margin:0 0 0 calc(-1 * var(--space-3));color:var(--color-accent)" aria-label="${L('Назад', 'Back')}">${I.back}</button>` : ''}<h2>${t}</h2><button class="ibtn" data-a="close"${o.back ? ' style="grid-column:3"' : ''} aria-label="${L('Закрыть', 'Close')}">${I.x}</button></div>${body}</div>`;
const list = (t, rows, f) => `<section class="list">${t ? `<p class="list__title">${t}</p>` : ''}<div class="list__rows">${rows}</div>${f ? `<p class="list__footer">${f}</p>` : ''}</section>`;
const over = (u, s) => `<div class="under" aria-hidden="true" inert>${u}</div><div class="dim"></div>${s}`;

/* ---- «Dish» sheet: DishMicros ---- */
function dishMicros(d, o = {}) {
  const m = microsOf(d), est = d.src === 'photo', none = m.every(v => v === null), g = gr(gramsOf(d), o.ml);
  const src = !est ? L('Как посчитано: база продуктов (USDA)', 'How it was counted: food database (USDA)') : none ? L('Как посчитано: распознано по фото', 'How it was counted: recognized from photo')
    : d.simple ? L('Как посчитано: оценка по фото. Продукт определил ИИ, витамины и минералы — из базы продуктов (USDA).', 'How it was counted: estimated from the photo. AI identified the food; vitamins and minerals come from the food database (USDA).')
    : L('Как посчитано: оценка по фото. Состав определил ИИ, витамины и минералы — из базы продуктов (USDA).', 'How it was counted: estimated from the photo. AI identified the ingredients; vitamins and minerals come from the food database (USDA).');
  const cov = covOf(d), ings = [...d.ing].sort((a, b) => (b.f ? 1 : 0) - (a.f ? 1 : 0) || b.g - a.g);
  return `<section class="dm"><p>${src}</p><h3>${L('Клетчатка и микроэлементы на', 'Fiber and micronutrients for')} ${g}</h3>
  <dl class="dm__kv">${KEYS.map((_, k) => `<div><dt>${kname(k)}${est && k === NA && m[k] !== null ? `<small>${L('без добавленной соли', 'added salt not included')}</small>` : ''}</dt><dd>${m[k] === null ? `<span class="nodata">${L('нет данных', 'no data')}</span>` : say(signOf(k, est), amt(k, m[k], est))}</dd></div>`).join('')}</dl>
  ${none ? `<p>${L('Оценки по фото нет. Найдите продукт в базе — витамины и минералы подставятся сами.', 'There’s no estimate from the photo. Find the food in the database and vitamins and minerals fill in.')}</p>` : ''}
  ${est && !none && !d.simple ? `<div class="dm__from"><h4>${L('Посчитано по составу', 'Counted from ingredients')}</h4><ul>${ings.map(i => `<li${i.f ? '' : ' class="out"'}><span>${L(i.ru, i.en)}</span><span>${gr(i.g)}${i.f ? '' : ` · <i>${L('не учтено', 'not counted')}</i>`}</span></li>`).join('')}</ul>${cov < .995 ? `<p>${L(`Учтено ${pct(cov)} блюда: остального нет в базе продуктов.`, `${pct(cov)} of the dish is counted: the rest isn’t in the food database.`)}</p>` : ''}</div>` : ''}</section>`;
}
const macros = d => `${L('Б', 'P')}${NB}${n(d.mac[0])} · ${L('Ж', 'F')}${NB}${n(d.mac[1])} · ${L('У', 'C')}${NB}${n(d.mac[2])}`;
const dishSheet = (d, o = {}) => sheet(o.title || L('Блюдо', 'Dish'), `
  <div class="nm">${L('Название', 'Name')}<div class="nm__r"><div class="field__b"><span>${d.t}</span></div>${o.ml || o.swap ? '' : btn(I.find + L('Найти в базе', 'Find in database'), 'btn--tonal btn--sm')}</div></div>
  <div class="step"><button type="button" data-a="g-" aria-label="${L('Меньше', 'Less')}">${I.minus}</button><output aria-live="polite">${gr(gramsOf(d), o.ml)}</output><button type="button" data-a="g+" aria-label="${L('Больше', 'More')}">${I.plus}</button></div>
  <p class="kcal"><b>${kc(kcalOf(d))}</b> ${macros(d)}</p>
  ${o.swap ? `<div class="banner" style="background:var(--color-accent-soft)"><div><span>${L(`Заменили по базе: ${n(o.swap)} → ${n(kcalOf(d))}${NB}ккал, вес тот же — ${gr(gramsOf(d))}.`, `Replaced from the database: ${n(o.swap)} → ${n(kcalOf(d))}${NB}kcal, same weight — ${gr(gramsOf(d))}.`)}</span>${btn(I.undo + L('Вернуть как было', 'Undo'), 'btn--sm btn--plain')}</div></div>` : ''}
  ${dishMicros(d, o)}
  <div class="foot">${btn(L('Готово', 'Done'), 'btn--primary', 'data-a="close"')}${btn(L('Удалить блюдо', 'Delete dish'), 'btn--danger btn--sm')}</div>`, { c: 'sheet--dish' });
const scale = (d, f) => ({ ...d, mac: d.mac.map(v => v * f), ing: d.ing.map(i => ({ ...i, g: i.g * f, k: i.k * f })) });

/* ---- day sheet ---- */
const estBtn = (o = {}) => `<button type="button" class="btn btn--tonal" data-a="est"${o.busy ? ' aria-busy="true"' : ''}${o.off ? ' disabled' : ''}>${o.busy ? '<span class="spin" aria-hidden="true"></span>' : ''}${o.busy || L('Оценить витамины и минералы', 'Estimate vitamins and minerals')}</button>`;
/* est: '' | 'idle' | 'busy' | 'off'; result: 'all' | 'some' | 'none' | 'err'; c — dishes without data */
function estCard(s, c, cov, o = {}) {
  const low = cov < .5, head = low ? `<b>${L('Мало данных — итог неполный', 'Too little data — the total is incomplete')}</b>` : '';
  if (s === 'some' || s === 'all') { const names = o.names || [`«${CHAK().t}»`]; return `<div class="banner" role="status" style="background:var(--color-accent-soft)"><span style="color:var(--color-accent);display:flex">${I.check}</span><div><b>${L(`Оценено ${o.ok ?? 5} из ${plural(o.of ?? 6, ['блюда', 'блюд', 'блюд'], ['dish', 'dishes'])}`, `${o.ok ?? 5} of ${plural(o.of ?? 6, [], ['dish', 'dishes'])} estimated`)}</b>${s === 'some' ? `<span>${L(`Без данных: ${names.join(', ')}. Откройте блюдо и найдите похожее в базе.`, `No data: ${names.join(', ').replace(/«/g, '“').replace(/»/g, '”')}. Open the dish and find a similar one in the database.`)}</span>` : ''}</div></div>`; }
  if (s === 'none') return `<div class="banner" role="status">${I.info}<div><b>${L('Не удалось оценить эти блюда', 'Couldn’t estimate these dishes')}</b><span>${L('В базе не нашлось подходящих продуктов. Откройте блюдо и найдите похожее сами.', 'No matching foods in the database. Open a dish and find a similar one yourself.')}</span></div></div>`;
  if (s === 'err') return `<div class="banner banner--err" role="alert">${I.alert}<div><b>${L('ИИ не ответил', 'AI didn’t respond')}</b><span>${L('Записи не изменились.', 'Your entries haven’t changed.')}</span>${btn(L('Повторить', 'Try again'), 'btn--sm btn--plain" style="padding:0', 'data-a="est"')}</div></div>`;
  return `<section class="est"><div class="est__t">${head}<span>${low ? L(`Микроэлементы известны для ${pct(cov)} съеденного. `, `Micronutrients are known for ${pct(cov)} of what you ate. `) : ''}${L(`Без данных ${photoDishes(c)}.`, `${photoDishes(c)} without data.`)}</span></div>${estBtn({ off: s === 'off', busy: s === 'busy' && L(`Оцениваем ${plural(c, ['блюдо', 'блюда', 'блюд'], ['dish', 'dishes'])}…`, `Estimating ${plural(c, [], ['dish', 'dishes'])}…`) })}<p class="note">${s === 'off' ? L('Нужна сеть, чтобы спросить ИИ.', 'You need to be online to ask AI.') : s === 'busy' ? L('Экран можно закрыть — оценка сохранится сама.', 'You can close this. The estimate saves by itself.') : L('Один запрос к ИИ: названия, граммы и ккал, без фото. Калории и БЖУ не изменятся.', 'One AI request: names, grams and calories, no photos. Calories and macros won’t change.')}</p></section>`;
}
function daySheet(ds, o = {}) {
  const day = dayOf(ds), known = day.filter((x, k) => k && x.v !== null), cov = known.length ? Math.min(...known.map(x => x.cov)) : 0;
  const signs = new Set(day.map((x, k) => x.v === null ? '' : signOf(k, x.est, x.cov < .995)));
  const hint = [signs.has('≈') && L('«≈» — с оценкой по фото', '“≈” includes photo estimates'), signs.has('≥') && L('«≥» — на деле может быть больше', '“≥” means the real value may be higher')].filter(Boolean).join(L('; ', '; '));
  const title = o.title || L('Микронутриенты за день', 'Micronutrients today');
  if (!ds.length) return sheet(title, `<div class="micros"><div class="mempty"><b>${L('Пока нечего считать', 'Nothing to count yet')}</b><p>${L('Клетчатка и микроэлементы появятся, когда вы добавите еду: по фото — примерно, из базы, по штрихкоду или рецептом — точнее.', 'Fiber and micronutrients show up once you add food: estimated from photos, more precise from the food database, a barcode or a recipe.')}</p></div></div>`);
  const showCard = o.s, low = cov < .5, cardLow = low && ['idle', 'busy', 'off'].includes(o.s);
  const lowBanner = low && !cardLow ? `<div class="banner banner--warn" role="status">${I.info}<div><b>${L('Мало данных — итог неполный', 'Too little data — the total is incomplete')}</b><span>${L(`Микроэлементы известны для ${pct(cov)} съеденного.`, `Micronutrients are known for ${pct(cov)} of what you ate.`)}</span></div></div>` : '';
  return sheet(title, `<div class="micros">${lowBanner}${low ? '' : `<p class="note">${L(`Данные есть для ${pct(cov)} съеденного.`, `Data covers ${pct(cov)} of what you ate.`)}${hint ? ` ${hint}.` : ''}</p>`}
  ${showCard ? estCard(o.s, o.c ?? 1, cov, o) : ''}
  ${list('', day.map((x, k) => {
    if (x.v === null || x.cov < .5 && x.v < .05) return `<div class="mrow"><div><span class="mhead"><span>${kname(k)}</span><i class="nodata note">${L('нет данных', 'no data')}</i></span></div></div>`;
    const s = signOf(k, x.est, x.cov < .995), ref = KEYS[k][3], r = x.v / ref;
    return `<button type="button" class="mrow" data-a="key" data-k="${k}"><div><span class="mhead"><span>${kname(k)}</span><span class="mamt">${say(s, `<b>${en(x.v, x.est)}</b>`)} / ${amt(k, ref)}</span></span>${x.est && k === NA ? `<span class="note">${L('без соли, добавленной в блюда с фото', 'salt added to photo dishes not included')}</span>` : ''}${x.cov < .5 ? `<span class="note">${L('мало данных — % не считаем', 'too little data for a %')}</span>` : `<span class="meter"><i aria-hidden="true"><i style="width:${Math.min(100, r * 100)}%"></i></i><span>${pct(r)}</span></span>`}</div>${I.chev}</button>`;
  }).join(''))}
  <div class="note" style="display:grid;gap:var(--space-2)"><p>${L('Без учёта витаминов и добавок.', 'Vitamins and supplements not included.')}</p><p>${L('Ориентиры EFSA для вашего пола и возраста. Не медицинский совет; при беременности, болезнях и диетах по назначению — с врачом.', 'EFSA references for your sex and age. Not medical advice; if pregnant, ill or on a prescribed diet, ask your doctor.')}</p></div></div>`);
}
function topSheet(ds, k) {
  const x = dayOf(ds)[k], ref = KEYS[k][3], s = signOf(k, x.est, x.cov < .995);
  const top = ds.map(d => ({ d, v: microsOf(d)[k] })).filter(c => c.v).sort((a, b) => b.v - a.v).slice(0, 3), miss = ds.filter(d => microsOf(d)[k] === null).length;
  return sheet(kname(k), `<div class="micros"><p class="mbig">${say(s, `<b>${amt(k, x.v, x.est)}</b>`)} <small>${L('из', 'of')} ${amt(k, ref)}${x.cov < .5 ? '' : ` · ${pct(x.v / ref)}`}</small></p>${k === NA && x.est ? `<p class="note">${L('В блюдах с фото — без добавленной соли: на снимке её не видно.', 'For photo dishes, added salt isn’t included: a photo can’t show it.')}</p>` : ''}
  ${list(L('Больше всего дали', 'Top sources'), top.map(c => `<button type="button" class="mrow"><div><span class="mhead"><span>${c.d.t}</span><span class="mamt">${say(signOf(k, c.d.src === 'photo'), `<b>${amt(k, c.v, c.d.src === 'photo')}</b>`)}</span></span><span class="mhead note"><span>${c.d.m} · ${gr(gramsOf(c.d))}</span><span class="mamt">${pct(c.v / x.v)}</span></span></div>${I.chev}</button>`).join(''), miss ? L(`Ещё ${plural(miss, ['блюдо', 'блюда', 'блюд'], [])} без данных.`, `${miss} more ${miss === 1 ? 'dish has' : 'dishes have'} no data.`) : '')}</div>`, { back: true });
}
const todayUnder = (ds, empty) => {
  const f = dayOf(ds)[0], eaten = ds.reduce((a, d) => a + kcalOf(d), 0);
  const sub = empty ? L('Появятся с первой записью', 'Shows up after your first entry') : f.v === null ? L('Клетчатка — нет данных', 'Fiber — no data') : `${L('Клетчатка', 'Fiber')} ${say(signOf(0, f.est, f.cov < .995), en(f.v, f.est))} ${L('из', 'of')} ${KEYS[0][3]}${NB}${L('г', 'g')}${f.cov < .5 ? '' : ` · ${pct(f.v / 25)}`}`;
  return `<div class="scroll"><h1 class="bg-h">${L('Сегодня', 'Today')}</h1><div class="card"><p class="big"><b>${n(2400 - eaten)}</b> ${L('ккал осталось', 'kcal left')}</p><p class="muted">${L('Съедено', 'Eaten')} ${n(eaten)} ${L('из', 'of')} ${n(2400)}</p><button type="button" class="mline" data-a="open"><span>${L('Клетчатка и микроэлементы', 'Fiber and micronutrients')}<small>${sub}</small></span>${I.chev}</button></div></div>`;
};

/* ---- live demo ---- */
const demo = { s: 'idle', open: true, key: null, g: 1, next: 'some', t: 0 };
const blank = ds => ds.map(d => d.src === 'photo' ? { ...d, none: true } : d);
function drawDemo() {
  const a = document.getElementById('demo-day'), b = document.getElementById('demo-dish'); if (!a) return;
  const done = demo.s === 'some', ds = done ? DAY() : blank(DAY());
  a.innerHTML = demo.open ? over(todayUnder(ds), demo.key !== null ? topSheet(ds, demo.key) : daySheet(ds, { s: demo.s, c: 6 })) : todayUnder(ds);
  b.innerHTML = over('', dishSheet(scale(LAGMAN(), demo.g)));
  document.querySelectorAll('.demo-ctl [data-n]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.n === demo.next)));
}
function act(e) {
  const x = e.target.closest('[data-a],[data-n]'); if (!x) return;
  if (x.dataset.n) { clearTimeout(demo.t); Object.assign(demo, { next: x.dataset.n, s: x.dataset.n === 'off' ? 'off' : 'idle', open: true, key: null }); return drawDemo(); }
  const c = x.dataset.a, dish = x.closest('#demo-dish');
  if (!dish && !x.closest('#demo-day')) return;
  if (c === 'g+' || c === 'g-') demo.g = Math.max(.1, Math.min(3, demo.g + (c === 'g+' ? .1 : -.1)));
  else if (dish) return;
  else if (c === 'est' && demo.s !== 'busy') { demo.s = 'busy'; demo.t = setTimeout(() => { demo.s = demo.next; drawDemo(); }, 2200); }
  else if (c === 'key') demo.key = Number(x.dataset.k);
  else if (c === 'back') demo.key = null;
  else if (c === 'close') { demo.open = false; demo.key = null; }
  else if (c === 'open') demo.open = true;
  const sc = document.querySelector(dish ? '#demo-dish .sheet' : '#demo-day .sheet')?.scrollTop;
  drawDemo();
  const s2 = document.querySelector(dish ? '#demo-dish .sheet' : '#demo-day .sheet'); if (s2 && sc && (dish || c === 'est')) s2.scrollTop = sc;
}
document.addEventListener('click', act);

/* ---- page ---- */
const sec = (id, h, p, frames) => `<section id="${id}"><h2 class="doc-h2">${h}</h2><p class="doc-lead">${p}</p><div class="frames">${frames.join('')}</div></section>`;
const tall = (s, c, cls = '') => phone(s, c, 'tall ' + cls);
const desk = (under, over, c) => `<figure><div class="desk"><div class="side" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), L('Вес', 'Weight'), L('Кухня', 'Kitchen'), L('Отчёты', 'Reports'), L('Профиль', 'Profile')].map((t, i) => `<span class="${i ? '' : 'on'}">${t}</span>`).join('')}</div><div class="desk__main" inert>${under}</div><div class="dim"></div>${over}</div><figcaption>${c}</figcaption></figure>`;
function render() {
  document.documentElement.lang = lang;
  const D = DAY(), MILK = simple('milk', 'Молоко 3,2 %', 'Whole milk', 250, 'Завтрак', 'Breakfast', [8, 8, 12]);
  const BIG = { ...BURGER(), t: LONG80() }; BIG.ing = [...BIG.ing, ing('potato', LONG80(), LONG80(), 60), ing('onion', WORD40(), WORD40(), 25), ing('carrot', 'Морковь', 'Carrots', 10), ing('pepper', 'Перец', 'Pepper', 10), ing(null, 'Фирменный соус', 'Signature sauce', 12, 40), ing(null, WORD40() + 'о', WORD40() + 'o', 5, 15)];
  const HUGE = [scale(BIG, 14), { ...scale(BORSCHT(), 9), t: WORD40() }, YOGURT()];
  document.getElementById('doc').innerHTML = `
<h1 class="doc-h1">${L('Витамины и минералы для блюд с фото', 'Vitamins and minerals for photo dishes')}</h1>
<p class="doc-lead">${L('Одно правило на всё: перед числом стоит один знак. «≈» — есть оценка по фото. «≥» — на деле может быть больше: натрий без добавленной соли или неполные точные данные. Без знака — точные данные. Все числа посчитаны по встроенной базе продуктов.', 'One rule everywhere: a single sign before the number. “≈” includes a photo estimate. “≥” means the real value may be higher: sodium without added salt, or incomplete exact data. No sign means exact data. All numbers are computed from the built-in food database.')}</p>
<section id="demo"><h2 class="doc-h2">${L('1 · Попробуйте', '1 · Try it')}</h2><p class="doc-lead">${L('Слева — прошлый день, записанный по фото: нажмите «Оценить витамины и минералы», потом любой нутриент. Справа — блюдо: меняйте граммы, оценка пересчитывается сразу.', 'Left: a past day logged by photo. Tap Estimate vitamins and minerals, then any nutrient. Right: a dish. Change the grams and the estimate follows at once.')}</p>
<div class="demo-ctl" role="group" aria-label="${L('Чем закончится запрос', 'How the request ends')}">${[['some', L('Ответ: 5 из 6', 'Result: 5 of 6')], ['none', L('Ничего не нашлось', 'Nothing found')], ['err', L('ИИ не ответил', 'AI didn’t respond')], ['off', L('Нет сети', 'Offline')]].map(([k, t]) => `<button type="button" class="btn btn--sm" data-n="${k}">${t}</button>`).join('')}</div>
<div class="frames">${phone('', cap(L('День', 'Day'), L('один лист: покрытие, карточка с кнопкой, восемь строк', 'one sheet: coverage, the card with the button, eight rows')), '', 'demo-day')}${phone('', cap(L('Блюдо', 'Dish'), L('прокрутите к составу', 'scroll down to the ingredients')), '', 'demo-dish')}</div></section>
${sec('dish', L('2 · Блюдо: «Как посчитано»', '2 · Dish: How it was counted'), L('Меняется только нижний серый блок листа блюда. Состав — только для чтения.', 'Only the grey block at the bottom of the dish sheet changes. Ingredients are read-only.'), [
  tall(dishSheet(OATMEAL()), cap(L('Простой продукт', 'Simple food'), L('найден в базе целиком, состава нет', 'found in the database as a whole, no ingredient list'))),
  tall(dishSheet(BURGER()), cap(L('Сложное блюдо', 'Complex dish'), L('весь состав нашёлся в базе; строки про долю нет', 'every ingredient is in the database, so no share line'))),
  tall(dishSheet(LAGMAN()), cap(L('Неполный состав', 'Incomplete'), L('неучтённое — внизу списка, под ним доля', 'uncounted items come last, with the share below'))),
  tall(dishSheet(CHAK()), cap(L('Нет данных', 'No data'), L('один текст и для «не вышло», и для «ещё не оценивали»', 'one text for both “couldn’t” and “not estimated yet”'))),
  tall(dishSheet({ ...OATMEAL(), src: 'food' }, { swap: 210 }), cap(L('После «Найти в базе»', 'After Find in database'), L('точные данные без знаков; «Вернуть как было» возвращает оценку', 'exact data, no signs; Undo brings the estimate back'))),
  tall(dishSheet(MILK, { ml: true, title: L('Напиток', 'Drink') }), cap(L('Напиток с фото', 'Photo drink'), L('тот же блок в листе напитка, на миллилитры', 'the same block in the drink sheet, per milliliters'))),
])}
${sec('day', L('3 · Микронутриенты за день', '3 · Micronutrients today'), L('Оценка появляется сама вместе с распознаванием, поэтому в обычный день карточки с кнопкой нет.', 'Estimates arrive with recognition, so on a regular day there is no card with a button.'), [
  tall(daySheet(D.filter(d => !d.none)), cap(L('Обычный день', 'Regular day'), L('всё оценено; у натрия «≥» и пояснение', 'everything is estimated; sodium has “≥” and a note'))),
  tall(daySheet(D, { s: 'idle', c: 1 }), cap(L('Часть без данных', 'Some without data'), L('процент виден, карточка предлагает дозаполнить', 'percentages show, the card offers to fill the gap'))),
  tall(daySheet(blank(D), { s: 'idle', c: 6, title: L('Микронутриенты за 14 дек.', 'Micronutrients on Dec 14') }), cap(L('Старый день', 'Old day'), L('карточка заменяет предупреждение «Мало данных»', 'the card replaces the “too little data” warning'))),
  tall(topSheet(D, 3), cap(L('Кальций: кто дал больше', 'Calcium: top sources'), L('у оценённых блюд «≈», у йогурта по штрихкоду знака нет', 'estimated dishes have “≈”; the scanned yogurt has none'))),
  tall(topSheet(D, 1), cap(L('Натрий', 'Sodium'), L('«≥» и причина словами', '“≥” and the reason in words'))),
])}
${sec('states', L('4 · Состояния кнопки', '4 · Button states'), L('Меняется только карточка. Результат остаётся, пока лист открыт.', 'Only the card changes. The result stays while the sheet is open.'), [
  ...[['busy', L('Идёт оценка', 'Estimating'), L('лист можно закрыть', 'the sheet can be closed'), 1], ['off', L('Нет сети', 'Offline'), L('кнопка недоступна, причина под ней', 'the button is disabled with the reason below'), 1], ['all', L('Готово, все', 'Done, all'), L('исчезает при следующем открытии', 'gone the next time it opens'), 0, { ok: 6 }], ['some', L('Готово, не все', 'Done, not all'), L('до трёх названий, дальше «и ещё N»', 'up to three names, then “and N more”'), 0], ['none', L('Ничего не вышло', 'Nothing worked'), L('нейтрально, без красного', 'neutral, no red'), 1], ['err', L('Ошибка', 'Error'), L('повтор на месте', 'retry in place'), 1]].map(([s, t, c, lo, x]) => `<figure><div class="phone tall" style="padding:var(--space-4) var(--screen-gutter);background:var(--color-bg);border-radius:var(--radius-lg)">${estCard(s, 6, lo ? .07 : .8, x)}</div><figcaption>${cap(t, c)}</figcaption></figure>`),
])}
${sec('entry', L('5 · Вход и пустой день', '5 · Entry and empty day'), L('Строка на «Сегодня» следует тому же правилу знака.', 'The Today row follows the same sign rule.'), [
  phone(todayUnder(D), cap(L('Строка на «Сегодня»', 'Today row'), L('«≈» перед граммами клетчатки', '“≈” before grams of fiber'))),
  phone(over(todayUnder([], 1), daySheet([])), cap(L('Пустой день', 'Empty day'), L('новый текст, кнопки нет', 'new copy, no button'))),
])}
${sec('edge', L('6 · Крайние данные', '6 · Edge data'), L('320 px, крупный шрифт, 80 символов, слово из 40 букв, 12 ингредиентов, пятизначные ккал.', '320 px, large text, 80 characters, a 40-letter word, 12 ingredients, five-digit kcal.'), [
  tall(dishSheet(BIG), cap(L('320 px, 12 ингредиентов', '320 px, 12 ingredients'), L('список не сворачивается: он в самом низу листа', 'the list never collapses: it is the last thing in the sheet')), 'w320'),
  tall(dishSheet(scale(BIG, 14)), cap(L('Большие числа', 'Large numbers'), ''), 'w320'),
  tall(daySheet(HUGE, { s: 'some', ok: 9, of: 14, names: [`«${LONG80()}»`, `«${WORD40()}»`, `«${CHAK().t}»`, L('и ещё 2', 'and 2 more')] }), cap(L('320 px, длинные названия', '320 px, long names'), ''), 'w320'),
  tall(topSheet(HUGE, 2), cap(L('320 px, вклад блюд', '320 px, top sources'), ''), 'w320'),
  tall(dishSheet(BIG), cap(L('Крупный шрифт', 'Large text'), ''), 'xl'),
  tall(daySheet(D, { s: 'idle', c: 1 }), cap(L('Крупный шрифт, день', 'Large text, day'), L('сумма переносится под название', 'the sum wraps below the name')), 'xl w320'),
])}
${sec('desktop', L('7 · Компьютер', '7 · Desktop'), L('Те же листы — окна по центру, прокрутка внутри.', 'The same sheets as centered dialogs that scroll inside.'), [
  desk(todayUnder(D), daySheet(D, { s: 'idle', c: 1 }), cap(L('День', 'Day'), '')),
  desk(todayUnder(D), dishSheet(LAGMAN()), cap(L('Блюдо', 'Dish'), L('Enter — «Готово», Esc закрывает', 'Enter is Done, Esc closes'))),
])}
<section id="spec"><h2 class="doc-h2">${L('8 · Поведение для разработки', '8 · Behavior for development')}</h2><ul class="doc-list">${[
  L('Знак ставится один раз, перед суммой. Сейчас «≥» стоит у процента — он переезжает к сумме в листе дня, в «Больше всего дали» и в строке на «Сегодня». Порядок: натрий с оценкой → «≥»; другая оценка → «≈»; неполные точные данные → «≥»; иначе без знака. Натрий только с этикетки, штрихкода или из базы — по общему правилу, без пояснения про соль.', 'The sign appears once, before the sum. Today “≥” sits next to the percentage; it moves to the sum in the day sheet, in Top sources and in the Today row. Order: sodium with an estimate → “≥”; any other estimate → “≈”; incomplete exact data → “≥”; otherwise no sign. Sodium that comes only from a label, barcode or the database follows the general rule, with no salt note.'),
  L('Оценка от 10 показывается целым числом, меньше 10 — с одним знаком: десятые обещали бы лишнюю точность. Точные данные — как сейчас. Если за день набралось 0, а данных меньше половины, в строке «нет данных», а не «≥ 0».', 'An estimate from 10 up is a whole number, below 10 it has one decimal: tenths would promise precision it lacks. Exact data stays as it is. If the day adds up to 0 with less than half the data, the row says “no data”, not “≥ 0”.'),
  L('Диктор читает «≈» как «примерно», «≥» как «не меньше»; сам знак скрыт (компонент Spoken).', 'Screen readers say “about” for “≈” and “at least” for “≥”; the sign itself is hidden (the Spoken component).'),
  L('Строка покрытия объясняет только те знаки, что есть на экране. Ниже 50 % её нет: вместо неё карточка с кнопкой или, если оценивать нечего, прежнее предупреждение.', 'The coverage line explains only the signs on screen. Under 50% it is absent: the card with the button takes its place or, with nothing to estimate, the existing warning.'),
  L('Карточка видна, когда модуль включён, ИИ подключён и в этом дне есть блюда с фото (или их повторы) без данных. Стоит под строкой покрытия, над списком. Без ИИ карточки нет.', 'The card shows when the module is on, AI is connected and the day has photo dishes (or their copies) without data. It sits below the coverage line, above the list. Without AI there is no card.'),
  L('Одно касание — один запрос. Пока он идёт, кнопка aria-busy и не нажимается; лист можно закрыть, при возврате — то же состояние. Результат объявляется через role=status, ошибка — role=alert.', 'One tap is one request. While it runs the button is aria-busy and inert; the sheet can be closed and reopens in the same state. The result is announced with role=status, an error with role=alert.'),
  L('После ответа карточка с кнопкой заменяется результатом, чтобы второй запрос не ушёл случайно. При следующем открытии листа кнопка снова доступна, если блюда без данных остались.', 'After a response the result replaces the button card, so a second request isn’t sent by accident. The next time the sheet opens the button is back if dishes without data remain.'),
  L('Нет согласия на ИИ — по касанию открывается обычный запрос согласия, затем оценка продолжается сама. Лимит, неверный ключ и другие ошибки ИИ — в той же карточке с их обычными текстами.', 'Without AI consent, a tap opens the usual consent request and the estimate then continues. Limits, a wrong key and other AI errors use the same card with their usual texts.'),
  L('Блюдо изменили во время запроса — его не трогаем и считаем неоценённым; текст ниже.', 'A dish edited during the request is left alone and counts as not estimated; see the copy below.'),
  L('«Посчитано по составу» есть только у сложных блюд. Учтённые — по убыванию граммов, неучтённые — в конце. Граммы меняются вместе с весом блюда. Строка «Учтено N %» — только если меньше 100 %.', 'Counted from ingredients appears only for complex dishes. Counted items go by grams, largest first; uncounted ones come last. Grams follow the dish weight. The share line appears only below 100%.'),
  L('У простого продукта и напитка списка нет. После «Найти в базе», штрихкода, рецепта или «С упаковки» знаки и состав исчезают, «Вернуть как было» возвращает их.', 'Simple foods and drinks have no list. After Find in database, a barcode, a recipe or From the package, the signs and ingredients go away; Undo brings them back.'),
  L('Части: Sheet, List/ListRow, Banner, Button и DishMicros уже есть. Новые: карточка оценки дня и список состава внутри DishMicros. Новых токенов нет.', 'Parts: Sheet, List/ListRow, Banner, Button and DishMicros exist. New: the day estimate card and the ingredient list inside DishMicros. No new tokens.'),
].map(s => `<li>${s}</li>`).join('')}</ul></section>
<section id="copy"><h2 class="doc-h2">${L('9 · Остальные тексты', '9 · Remaining copy')}</h2><p class="doc-lead">${L('Тексты с экранов выше берутся с них на обоих языках.', 'Copy on the screens above is taken from them in both languages.')}</p><table class="copy"><tr><th>${L('Когда', 'When')}</th><th>RU</th><th>EN</th></tr>${[
  [L('Диктор, «≈»', 'Screen reader, “≈”'), 'примерно {значение}', 'about {value}'],
  [L('Диктор, «≥»', 'Screen reader, “≥”'), 'не меньше {значение}', 'at least {value}'],
  [L('Больше трёх без данных', 'More than three without data'), 'Без данных: «A», «B», «C» и ещё {n}. Откройте блюдо и найдите похожее в базе.', 'No data: “A”, “B”, “C” and {n} more. Open the dish and find a similar one in the database.'],
  [L('Блюдо изменили во время запроса', 'A dish was edited during the request'), '«{блюдо}» вы изменили во время оценки, поэтому мы его не трогали.', 'You edited “{dish}” during the estimate, so we left it as is.'],
  [L('Все изменили во время запроса', 'All were edited during the request'), 'Блюда изменились во время оценки. Записи остались вашими.', 'The dishes changed during the estimate. Your edits are kept.'],
  [L('Мало данных, оценивать нечего', 'Too little data, nothing to estimate'), 'Мало данных — итог неполный. Микроэлементы известны для {pct} съеденного.', 'Too little data — the total is incomplete. Micronutrients are known for {pct} of what you ate.'],
].map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></section>`;
  drawDemo();
  const bar = document.querySelector('.pv-bar');
  if (bar && !bar.querySelector('.lang-bar')) {
    const seg = document.createElement('div'); seg.className = 'pv-seg lang-bar'; seg.innerHTML = '<button data-l="ru">RU</button><button data-l="en">EN</button>';
    seg.addEventListener('click', e => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem(KEY, l); } catch (er) {} render(); }); bar.appendChild(seg);
  }
  document.querySelectorAll('.lang-bar button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
