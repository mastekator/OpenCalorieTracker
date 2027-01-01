/* A phone: { scr: today|diary, day, norm, open: macro|null }. `sources` is the whole calculation; markup uses shipped class names. */
const Q = new URLSearchParams(location.search), FRAME = Q.get('frame');
let lang = Q.get('lang'); try { lang = lang || localStorage.getItem('oct-preview-lang'); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru'; document.documentElement.lang = lang;
const EN = lang === 'en', L = (r, e) => (EN ? e : r), NB = '\u00a0', R = Math.round;
const esc = s => String(s).replace(/[&<"]/g, m => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[m]));
const plural = n => EN ? +(n !== 1) : { one: 0, few: 1, many: 2, other: 3 }[new Intl.PluralRules('ru').select(n)];
const T = (k, v = {}) => { const s = COPY.find(x => x[0] === k)[EN ? 2 : 1].split('|'); return (s[1] ? s[plural(v.count)] : s[0]).replace(/\{(\w+)\}/g, (_, x) => v[x]); };
const num = n => new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(n), G = L('г', 'g');
const few = (v, s) => `${v > 0 && R(v) === 0 ? T('sources.less_than_one') : s(v)}`;
const grams = v => `${few(v, num)}${NB}${G}`, pct = x => R(x * 100) === 0 && x > 0 ? `${T('sources.less_than_one')}${L(NB, '')}%` : new Intl.NumberFormat(lang, { style: 'percent' }).format(x);
const P = { right: '<path d="m9 18 6-6-6-6"/>', left: '<path d="m15 18-6-6 6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>' };
const I = (k, c = '') => `<svg class="lucide ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const KEYS = [['protein', 'p'], ['fat', 'f'], ['carbs', 'c']], NAME = { protein: L('Белки', 'Protein'), fat: L('Жиры', 'Fat'), carbs: L('Углеводы', 'Carbs') };
const MEAL = { b: L('Завтрак', 'Breakfast'), l: L('Обед', 'Lunch'), d: L('Ужин', 'Dinner'), s: L('Перекус', 'Snack'), w: L('Напитки', 'Drinks') }, TIME = { b: '8:40', l: '13:15', d: '19:30', s: '16:20', w: '9:10' };
const PAST = L(`31${NB}дек.`, 'Dec 31');

/* name, meal, grams, kcal, p, f, c, whole dish, quick */
const e = (name, m, g, k, p, f, c, of, quick) => ({ name, m, g, k, p, f, c, of, quick });
const N80 = L('Запечённая куриная грудка с розмарином, чесноком, лимоном и соусом из печёных перцев', 'Roast chicken breast with rosemary, garlic, lemon and a sauce of baked red peppers').slice(0, 80);
const W40 = L('Преображенсковоскресенскорождественскоеы', 'Featherstonehaughcholmondeleywolfeschleg').slice(0, 40);
const BURGER = L('Бургер с говядиной', 'Beef burger'), QUICK = L('Быстрая запись', 'Quick entry');
const quick = (m, k, name = QUICK) => e(name, m, null, k, 0, 0, 0, null, true);
const DAY = [
  e(L('Овсянка на молоке', 'Oatmeal with milk'), 'b', 300, 317, 11, 9, 48), e(L('Омлет с сыром', 'Cheese omelette'), 'b', 180, 275, 22, 19, 4), e(L('Латте', 'Latte'), 'w', 300, 177, 10, 9, 14),
  e(L('Котлета', 'Beef patty'), 'l', 120, 301, 26, 21, 2, BURGER), e(L('Сыр', 'Cheese'), 'l', 30, 111, 7, 9, .5, BURGER), e(L('Соус', 'Sauce'), 'l', 25, 126, .3, 13, 2, BURGER), e(L('Булочка', 'Bun'), 'l', 80, 215, 7, 3, 40, BURGER), e(L('Картофель фри', 'French fries'), 'l', 120, 311, 4, 15, 40),
  e(L('Куриная грудка', 'Chicken breast'), 'd', 180, 213, 42, 5, 0), e(L('Гречка', 'Buckwheat'), 'd', 200, 210, 8, 2, 40), quick('s', 250),
];
const SIX = [DAY[1], DAY[2], DAY[7], DAY[8], DAY[9], e(L('Чёрный чай с лимоном', 'Black tea with lemon'), 'w', 300, 6, .1, .1, 1)];
const ZERO = [e(L('Яблоко', 'Apple'), 'b', 180, 94, .5, 0, 21), e(L('Чай с сахаром', 'Tea with sugar'), 'w', 300, 40, 0, 0, 10), quick('s', 250)];
const EDGE = [e(N80, 'l', 1450, 12480, 1250, 1040, 320), e(W40, 'd', 2300, 9850, 640, 530, 980, N80), e(W40, 'w', 1500, 900, 30, 410, 120), DAY[3], DAY[7], DAY[1], DAY[2], DAY[8], e(W40, 's', 5, 2, 0, .2, 0), quick('s', 10000, W40), quick('s', 500, N80), quick('b', 90)];
const DAYS = { over: DAY, six: SIX, zero: ZERO, quick: [quick('b', 420), quick('l', 780, L('Обед в кафе', 'Lunch out'))], empty: [], edge: EDGE };
const NORM = { k: 2230, p: 156, f: 69, c: 246 };

/* NEW: the calculation. Shares are of the unrounded total; rows plus the rest give it exactly. */
function sources(day, k) {
  const all = day.filter(x => x[k] > 0).sort((a, b) => b[k] - a[k]), total = all.reduce((s, x) => s + x[k], 0);
  const top = all.slice(0, all.length > 6 ? 5 : 6), rest = all.slice(top.length);
  return { total, top, rest: rest.length && { n: rest.length, v: rest.reduce((s, x) => s + x[k], 0) }, missing: day.filter(x => x.quick && !x.p && !x.f && !x.c).length };
}
console.assert(['p', 'f', 'c'].every(k => { const s = sources(DAY, k); return Math.abs(s.top.reduce((a, x) => a + x[k], s.rest ? s.rest.v : 0) - DAY.reduce((a, x) => a + x[k], 0)) < 1e-9; }) && sources(SIX, 'f').top.length === 6 && !sources(SIX, 'f').rest, 'sources');

const sum = (day, k) => day.reduce((s, x) => s + x[k], 0);
const bar = (v, n, tone) => { const over = R(v) > R(n), w = over ? n / v * 100 : Math.min(v, n) / (n || 1) * 100; return `<div class="progress progress--${tone}" aria-hidden="true"><span class="progress__fill" style="width:${w}%"></span>${over ? `<span class="progress__over" style="width:${100 - w}%"></span>` : ''}</div>`; };
const rest = left => left < 0 ? `<span class="macro__rest macro__rest--over">${I('alert')}${L(`сверх ${num(-left)} г`, `${num(-left)} g over`)}</span>` : `<span class="macro__rest">${L(`ещё ${num(left)} г`, `${num(left)} g left`)}</span>`;
/* NEW: MacroStat with onClick */
function macro([m, k], S) {
  const v = sum(S.day, k), n = S.norm && S.norm[k], left = n && R(n - v), a = { macro: NAME[m], value: num(v), norm: n && num(n), n: n && num(Math.abs(left)) };
  const val = `<span class="macro__value">${num(v)} <small>${n ? `/ ${num(n)} ${G}` : G}</small></span>`, go = x => `<span class="macro__go">${x}${I('right')}</span>`;
  return `<button type="button" class="macro macro--column${S.hover === m ? ' is-hover' : ''}" aria-haspopup="dialog" aria-label="${T(!n ? 'sources.a11y' : left < 0 ? 'sources.a11y_over' : 'sources.a11y_left', a)}" data-a="open:${m}"><span class="macro__name"><i class="macro__dot macro__dot--${m}"></i>${NAME[m]}</span>${n ? val + go(bar(v, n, m)) + rest(left) : go(val)}</button>`;
}
const macros = (S, c) => `<div class="${c}">${KEYS.map(k => macro(k, S)).join('')}</div>`;
function card(S) {
  const k = sum(S.day, 'k'), left = S.norm && R(S.norm.k - k), n = num(S.norm ? Math.abs(left) : k), of = S.norm && L(`${num(k)} из ${num(S.norm.k)} ккал`, `${num(k)} of ${num(S.norm.k)} kcal`), over = left < 0;
  return `<section class="remaining"><span class="remaining__label${over ? ' remaining__label--over' : ''}">${over ? I('alert') : ''}${!S.norm ? L('Съедено сегодня', 'Eaten today') : over ? L('Перебор', 'Over') : L('Осталось', 'Left')}</span><div class="remaining__top"><span class="remaining__big"><span class="remaining__number" style="--chars:${n.length}">${n}</span><span class="remaining__unit">${L('ккал', 'kcal')}</span></span></div>${S.norm ? bar(k, S.norm.k, 'accent') + `<span class="remaining__of">${of}</span>` : ''}${macros(S, 'remaining__macros')}${S.norm ? `<a class="remaining__week"><span>${L(`На неделю осталось ${num(4180)} ккал`, `${num(4180)} kcal left this week`)}</span>${I('right')}</a>` : ''}</section>`;
}
function total(S) {
  const k = sum(S.day, 'k'), left = S.norm && R(S.norm.k - k), over = left < 0;
  return `<section class="day-total"><div class="day-total__head"><span class="day-total__eaten">${S.norm ? L(`${num(k)} из ${num(S.norm.k)} ккал`, `${num(k)} of ${num(S.norm.k)} kcal`) : `${num(k)}${NB}${L('ккал', 'kcal')}`}</span>${S.norm ? `<span class="day-total__rest${over ? ' day-total__rest--over' : ''}">${over ? I('alert') : ''}${over ? L(`перебор ${num(-left)}`, `${num(-left)} over`) : L(`осталось ${num(left)}`, `${num(left)} left`)}</span>` : ''}</div>${S.norm ? bar(k, S.norm.k, 'accent') : ''}${macros(S, 'day-total__macros')}</section>`;
}
const meals = S => { const ms = ['b', 'w', 'l', 's', 'd'].filter(m => S.day.some(x => x.m === m)); return !ms.length ? '' : `<section class="list"><h2 class="list__title">${L('Приёмы пищи', 'Meals')}</h2><ul class="list__rows">${ms.map(m => { const d = S.day.filter(x => x.m === m); return `<li class="list__item"><div class="list-row"><span class="list-row__label">${MEAL[m]} <small style="color:var(--color-text-secondary)">${TIME[m]}</small><span class="list-row__description list-row__description--nowrap">${esc([...new Set(d.map(x => x.of || x.name))].join(', '))}</span></span><span class="list-row__value">${num(sum(d, 'k'))}${NB}${L('ккал', 'kcal')}</span></div></li>`; }).join('')}</ul></section>`; };
const pager = `<div class="day-pager"><button type="button" class="day-pager__arrow" aria-label="${L('Предыдущий день', 'Previous day')}">${I('left')}</button><span class="day-pager__date"><span class="day-pager__label">${L('Вчера', 'Yesterday')}${I('down')}</span><span class="day-pager__sub">${L('чт, 31 декабря', 'Thu, December 31')}</span></span><button type="button" class="day-pager__arrow" aria-label="${L('Следующий день', 'Next day')}">${I('right')}</button></div>`;

/* One source row, shared with the micronutrient sheet (MicrosSheet.tsx «Top sources»). */
const srcRow = (x, v, share) => `<li class="list__item"><button type="button" class="list-row list-row--interactive" data-a="go:${x.m}"><span class="list-row__label">${esc(x.name)}<span class="list-row__description">${x.of ? `<span class="sources__part">${T('sources.part_of', { dish: esc(x.of) })}</span>` : ''}${MEAL[x.m]}${x.g ? ` · ${num(x.g)}${NB}${x.m === 'w' ? L('мл', 'ml') : G}` : ''}</span></span><span class="list-row__value"><span class="micros__src"><span>${v}</span><span>${share}</span></span>${I('right', 'list-row__chevron')}</span></button></li>`;
const panel = (title, body, back) => `<div class="over"><div class="sheet" role="dialog" aria-label="${title}"><div class="sheet__panel"><div class="sheet__grab"><div class="sheet__handle"></div><div class="sheet__header${back ? ' sheet__header--back' : ''}">${back ? `<button type="button" class="sheet__close" aria-label="${L('Назад', 'Back')}">${I('left')}</button>` : ''}<h2 class="sheet__title" tabindex="-1">${title}</h2><button type="button" class="sheet__close" aria-label="${L('Закрыть', 'Close')}" data-a="close">${I('x')}</button></div></div><div class="sheet__body">${body}</div></div></div></div>`;
const blank = (title, text) => `<div class="micros__empty"><p class="micros__empty-title">${title}</p>${text ? `<p>${text}</p>` : ''}</div>`;
/* NEW: the sheet */
function sheet(S) {
  const m = S.open, k = KEYS.find(x => x[0] === m)[1], s = sources(S.day, k), n = S.norm && S.norm[k], foot = s.missing && s.missing < S.day.length ? T('sources.missing', { count: s.missing }) : '';
  const top = `<div class="sources__top"><p class="micros__big"><b class="micros__v">${num(s.total)}${NB}${G}</b>${n ? ` <small>${L('из', 'of')} ${num(n)}${NB}${G}</small>` : ''}</p>${n ? rest(R(n - s.total)) : ''}</div>`;
  const body = !S.day.length ? blank(T('sources.empty.title'), T('sources.empty.text')) : s.missing === S.day.length ? blank(T('sources.no_macros.title'), T('sources.no_macros.text')) : !s.total ? blank(T(`sources.zero.${m}`), foot)
    : `<section class="list"><h2 class="list__title">${L('Больше всего дали', 'Top sources')}</h2><ul class="list__rows">${s.top.map(x => srcRow(x, grams(x[k]), pct(x[k] / s.total))).join('')}${s.rest ? `<li class="list__item"><div class="list-row"><span class="list-row__label">${T('sources.rest')}<span class="list-row__description">${T('sources.rest_sub', { count: s.rest.n })}</span></span><span class="list-row__value"><span class="micros__src micros__src--rest"><span>${grams(s.rest.v)}</span><span>${pct(s.rest.v / s.total)}</span></span></span></div></li>` : ''}</ul>${foot ? `<p class="list__footer">${foot}</p>` : ''}</section>`;
  return panel(S.scr === 'diary' ? T(`sources.title_day.${m}`, { date: PAST }) : NAME[m], top + body);
}
const micro = () => panel(L('Натрий', 'Sodium'), `<p class="micros__big"><b class="micros__v">≈${NB}${num(2410)}${NB}${L('мг', 'mg')}</b> <small>${L('из', 'of')} ${num(2000)}${NB}${L('мг', 'mg')} · ${pct(1.2)}</small></p><section class="list"><h2 class="list__title">${L('Больше всего дали', 'Top sources')}</h2><ul class="list__rows">${[[DAY[4], 620, .26], [DAY[3], 540, .22], [DAY[1], 480, .2]].map(([x, v, p]) => srcRow(x, `≈${NB}${num(v)}${NB}${L('мг', 'mg')}`, pct(p))).join('')}</ul></section>`, true);

const phones = {};
const phone = (id, cap, S, cls = '') => {
  phones[id] = { scr: 'today', day: DAY, norm: NORM, open: null, cls, ...S };
  const big = cls.includes('x2') && !FRAME, w = cls.includes('w320') ? 'w320' : cls.includes('desk') ? 'wdesk' : '';
  return `<figure class="${w}">${cap ? `<figcaption>${cap}</figcaption>` : ''}${big ? `<iframe data-f="${id}" height="844" title="${id}" src="prototype.html?frame=${id}&lang=${lang}"></iframe>` : `<div class="phone ${cls.replace('w320', '')}" id="${id}"></div>`}</figure>`;
};
function draw(id) {
  const S = phones[id], el = document.getElementById(id); if (!el) return;
  const top = S.scr === 'diary' ? total(S) : card(S), ov = S.micro ? micro() : S.open ? sheet(S) : '';
  const base = S.only ? '' : `<div class="scr" ${ov ? 'inert' : ''}>${S.scr === 'diary' ? pager : `<h3>${L('Сегодня', 'Today')}</h3>`}<div class="two">${S.scr === 'diary' && S.cls.includes('desk') ? meals(S) + top : top + meals(S)}</div></div>`;
  el.innerHTML = base + ov + (S.toast ? `<div class="toast" role="status">${S.toast}</div>` : '');
}
function act(id, a) {
  const S = phones[id], [k, v] = a.split(':'), from = S.open; S.toast = '';
  if (k === 'open') S.open = v;
  if (k === 'close') S.open = null;
  if (k === 'go') { S.open = null; S.toast = L(`Откроется: ${MEAL[v]}`, `Opens: ${MEAL[v]}`); }
  draw(id); const el = document.getElementById(id);
  (S.open ? el.querySelector('.sheet__title') : el.querySelector(`[data-a="open:${from}"]`))?.focus();
}
const b = (t, x = '') => `<b>${t}</b>${x ? ' ' + x : ''}`;
const section = (id, h, p, body) => `<section id="${id}"><h2 class="ph">${h}</h2>${p ? `<p class="pp">${p}</p>` : ''}<div class="frames">${body}</div></section>`;
const CTL = { day: [['over', L('Перебор жиров', 'Fat over')], ['six', L('Ровно 6 источников', 'Exactly 6 sources')], ['zero', L('Жиров 0 г', '0 g of fat')], ['quick', L('Только быстрые записи', 'Quick entries only')], ['empty', L('Пустой день', 'Empty day')], ['edge', L('Длинные названия', 'Long names')]], scr: [['today', L('«Сегодня»', 'Today')], ['diary', L('Дневник, вчера', 'Diary, yesterday')]], norm: [['on', L('Есть норма', 'With a goal')], ['off', L('Без нормы', 'No goal')]] };
const pick = { day: 'over', scr: 'today', norm: 'on' };
const controls = () => Object.entries(CTL).map(([k, o]) => `<div class="ctl" role="group">${o.map(([v, t]) => `<button type="button" data-c="${k}:${v}" aria-pressed="${pick[k] === v}">${t}</button>`).join('')}</div>`).join('');
const sh = o => ({ open: 'fat', ...o });

const body = `<h1 class="pt">${L('Откуда белки, жиры и углеводы', 'Where protein, fat and carbs came from')}</h1>
<section id="live"><p class="pp">${L('Нажмите на «Жиры» в карточке. Переключатели справа меняют день.', 'Tap “Fat” in the card. The switches change the day.')}</p><div class="live">${phone('p-live', '', {})}<div id="ctl">${controls()}</div></div></section>
${section('cards', L('1. Показатели нажимаются', '1. The stats can be tapped'), L('Стрелка стоит в строке полоски, поэтому карточка не выросла. Нажимается весь столбец.', 'The chevron shares the bar’s line, so the card has not grown. The whole column is the button.'),
  phone('c-today', b(L('«Сегодня».', 'Today.'), L('Норма превышена.', 'Over the goal.')), {}) + phone('c-diary', b(L('Дневник.', 'Diary.'), L('Итог дня.', 'The day total.')), { scr: 'diary', day: SIX }) + phone('c-nonorm', b(L('Без нормы.', 'No goal.'), L('Полоски нет, стрелка в строке числа.', 'No bar, the chevron is on the number’s line.')), { norm: null }) + phone('c-320', b('320 px.'), {}, 'w320') + phone('c-x2', b(L('320 px, шрифт 200 %.', '320 px, 200% text.'), L('Друг под другом.', 'One under another.')), {}, 'w320 x2'))}
${section('sheets', L('2. Лист', '2. The sheet'), '',
  phone('s-over', b(L('Перебор.', 'Over.'), L('Пять строк и «Остальное».', 'Five rows and “Everything else”.')), sh()) + phone('s-left', b(L('Норма не набрана.', 'Under the goal.')), sh({ open: 'protein' })) + phone('s-six', b(L('Ровно шесть источников.', 'Exactly six sources.'), L('Показаны все.', 'All are shown.')), sh({ day: SIX, scr: 'diary' })) + phone('s-nonorm', b(L('Без нормы.', 'No goal.'), L('Только сколько набрано.', 'Only what was eaten.')), sh({ norm: null, open: 'carbs' })))}
${section('empty', L('3. Когда показать нечего', '3. Nothing to show'), '',
  phone('e-none', b(L('Записей нет.', 'No entries.')), sh({ day: [], only: 1 }), 'short') + phone('e-zero', b(L('Записи есть, жиров 0 г.', 'Entries, but 0 g of fat.'), L('Одна запись без БЖУ.', 'One entry has no macros.')), sh({ day: ZERO, only: 1 }), 'short') + phone('e-quick', b(L('Только быстрые записи.', 'Quick entries only.')), sh({ day: DAYS.quick, only: 1 }), 'short'))}
${section('micros', L('4. То же в микронутриентах', '4. The same in micronutrients'), L('Меняется одно: у части блюда видно, из какого она блюда.', 'One change: a part of a dish says which dish it belongs to.'), phone('m-1', '', { micro: 1, only: 1 }, 'short'))}
${section('edge', L('5. Крайние данные', '5. Edge data'), L('Название из 80 символов, слово из 40 без пробелов, большие числа.', 'An 80-character name, a 40-letter word, big numbers.'),
  phone('x-390', '390 px', sh({ day: EDGE })) + phone('x-card', L('320 px, карточка', '320 px, the card'), { day: EDGE }, 'w320') + phone('x-320', L('320 px, лист', '320 px, the sheet'), sh({ day: EDGE, only: 1 }), 'w320 short') + phone('x-x2', L('320 px, шрифт 200 %', '320 px, 200% text'), sh({ only: 1 }), 'w320 short x2') + phone('x-x2l', L('320 px, 200 %, длинные', '320 px, 200%, long names'), sh({ day: EDGE, only: 1 }), 'w320 short x2') + phone('x-x2c', L('320 px, 200 %, карточка с большими числами', '320 px, 200%, a card with big numbers'), { day: EDGE, scr: 'diary' }, 'w320 x2'))}
<section id="desk"><h2 class="ph">${L('6. Компьютер', '6. Desktop')}</h2><div class="scrollx">${phone('d-card', b(L('«Сегодня».', 'Today.'), L('Курсор на «Жиры».', 'The pointer is on “Fat”.')), { hover: 'fat' }, 'desk')}</div><div class="scrollx">${phone('d-sheet', b(L('Дневник, лист открыт.', 'Diary, the sheet is open.')), sh({ scr: 'diary' }), 'desk')}</div></section>
<section id="copy" class="spec"><h2 class="ph">${L('Тексты', 'Copy')}</h2><table><thead><tr><th>key</th><th>RU</th><th>EN</th><th>${L('Где', 'Where')}</th></tr></thead><tbody>${COPY.map(c => `<tr><td>${c[0]}</td><td>${esc(c[1]).replace(/\|/g, '<br>')}</td><td>${esc(c[2]).replace(/\|/g, '<br>')}</td><td>${esc(c[3][EN ? 1 : 0])}</td></tr>`).join('')}</tbody></table></section>`;
if (FRAME) { document.documentElement.classList.add('framed'); document.documentElement.style.fontSize = '200%'; }
document.getElementById('doc').innerHTML = body;
if (FRAME) document.getElementById('doc').outerHTML = `<div class="phone ${phones[FRAME].cls.replace('w320', '')}" id="${FRAME}"></div>`;
Object.keys(phones).forEach(draw);
/* A 200% frame is a page of its own: real root font size, real container queries. It follows the theme here. */
const fit = f => { const d = f.contentDocument, r = d?.documentElement; if (!r) return; const t = document.documentElement.dataset.theme; if (t) r.dataset.theme = t; else delete r.dataset.theme; const el = d.querySelector('.phone.short'); if (el) f.height = el.offsetHeight + 2; };
const fitAll = () => document.querySelectorAll('iframe').forEach(fit);
document.querySelectorAll('iframe').forEach(f => f.addEventListener('load', () => { fit(f); setTimeout(() => fit(f), 300); }));
new MutationObserver(fitAll).observe(document.documentElement, { attributeFilter: ['data-theme'] });
document.body.dataset.ready = 1;
document.addEventListener('click', ev => {
  const c = ev.target.closest('[data-c]');
  if (c) { const [k, v] = c.dataset.c.split(':'); pick[k] = v; Object.assign(phones['p-live'], { day: DAYS[pick.day], scr: pick.scr, norm: pick.norm === 'on' ? NORM : null, toast: '' }); document.getElementById('ctl').innerHTML = controls(); document.querySelector(`[data-c="${k}:${v}"]`).focus(); return draw('p-live'); }
  const p = ev.target.closest('.phone'), t = ev.target.closest('[data-a]'); if (p && t) act(p.id, t.dataset.a); else if (ev.target.classList.contains('over') && p) act(p.id, 'close');
});
document.addEventListener('keydown', ev => { const p = ev.key === 'Escape' && ev.target.closest('.phone'); if (p && phones[p.id].open) act(p.id, 'close'); });
addEventListener('DOMContentLoaded', () => { const bar = document.querySelector('.pv-bar'); if (!bar) return;
  bar.insertAdjacentHTML('beforeend', `<span>${L('Язык', 'Language')}</span><div class="pv-seg">${['ru', 'en'].map(l => `<button type="button" data-l="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('')}</div>`);
  bar.addEventListener('click', ev => { const l = ev.target.dataset?.l; if (!l) return; try { localStorage.setItem('oct-preview-lang', l); } catch (x) {} const u = new URL(location); u.searchParams.delete('lang'); location.href = u; }); });
