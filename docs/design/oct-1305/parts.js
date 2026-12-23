/* Frames, controls and screens copied from the approved ../oct-1233/app.js; OCT-1305 changes live in app.js. */
const NB = '\u00a0', KEY = 'oct-preview-lang';
let lang = new URLSearchParams(location.search).get('lang');
try { lang = lang || localStorage.getItem(KEY); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru';
const L = (ru, en) => lang === 'en' ? en : ru;
const n = v => Math.round(v).toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU').replace(/\s/g, NB);
const kc = v => `${n(v)}${NB}${L('ккал', 'kcal')}`, gr = v => `${n(v)}${NB}${L('г', 'g')}`;
const mac = d => `${L('Б', 'P')}${NB}${n(d.p)} · ${L('Ж', 'F')}${NB}${n(d.f)} · ${L('У', 'C')}${NB}${n(d.c)}`;
const tm = (h, m) => lang === 'en' ? `${h % 12 || 12}:${m}${NB}${h < 12 ? 'AM' : 'PM'}` : `${h}:${m}`;
const sv = d => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  chev: sv('<path d="m9 18 6-6-6-6"/>'), back: sv('<path d="m15 18-6-6 6-6"/>'), x: sv('<path d="M18 6 6 18M6 6l12 12"/>'), dots: sv('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  minus: sv('<path d="M5 12h14"/>'), plus: sv('<path d="M5 12h14M12 5v14"/>'), pie: sv('<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M16 3.9A9 9 0 0 1 20.1 8H16z"/>'),
  clock: sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), check: sv('<path d="m5 12 5 5L20 7"/>'), no: sv('<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>'),
  hour: sv('<path d="M6 3h12M6 21h12M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4"/>'), undo: sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>'),
  people: sv('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M19 15a7 7 0 0 1 3 6"/>'), add: sv('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>'),
  cal: sv('<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/>'), warn: sv('<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>'), off: sv('<path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M12 20h.01M2 9a15 15 0 0 1 4-2.6M11 5a15 15 0 0 1 11 4"/>'),
  dish: sv('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>'), send: sv('<path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8"/>'), link: sv('<path d="M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l1-1"/>'), key: sv('<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>'), drop: sv('<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>'),
};
/* ---- frames ---- */
const tabbar = (on = 0) => `<div class="tabbar" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), '', L('Вес', 'Weight'), L('Профиль', 'Profile')].map((t, i) => `<span class="${i === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
const phone = (inner, cap, cls = '', id = '') => `<figure><div class="phone ${cls}"${id ? ` id="${id}"` : ''}>${inner}</div><figcaption>${cap}</figcaption></figure>`;
const desk = (on, inner, over, cap) => `<figure><div class="desk"><div class="side" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), L('Вес', 'Weight'), L('Кухня', 'Kitchen'), L('Отчёты', 'Reports'), L('Профиль', 'Profile')].map((t, i) => `<span class="${i === on ? 'on' : ''}">${t}</span>`).join('')}</div><div class="desk__main">${inner}</div>${over || ''}</div><figcaption>${cap}</figcaption></figure>`;
const cap = (t, s) => `<b>${t}.</b> ${s}`;
const btn = (t, c = 'btn--primary', a = '') => `<button type="button" class="btn ${c}" ${a}>${t}</button>`;
const nav = (t = '', r = '', l = I.back, la = L('Назад', 'Back')) => `<div class="nav"><button class="ibtn" aria-label="${la}">${l}</button><span class="nav__t">${t}</span>${r || '<span></span>'}</div>`;
const sheet = (t, sub, body) => `<div class="sheet" role="dialog" aria-modal="true" aria-label="${t}"><span class="grab"></span><div class="sheet__h"><h2>${t}</h2><button class="ibtn" data-a="close" aria-label="${L('Закрыть', 'Close')}">${I.x}</button>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${body}</div>`;
const over = (under, top) => `<div class="under" aria-hidden="true" inert>${under}</div><div class="dim"></div>${top}`;
const alertBox = (h, p, bs) => `<div class="alert" role="alertdialog" aria-modal="true"><h2>${h}</h2><p>${p}</p>${bs.join('')}</div>`;
const toast = (t, a, act = '') => `<div class="toast" role="status">${I.check}<span>${t}</span>${a ? btn(a, 'btn--sm btn--plain', act) : ''}</div>`;
const banner = (k, i, t, b = '') => `<div class="banner ${k ? 'banner--' + k : ''}" role="status">${i}<div><span>${t}</span>${b}</div></div>`;
const list = (t, rows, f) => `<section class="list">${t ? `<p class="list__title">${t}</p>` : ''}<div class="list__rows">${rows}</div>${f ? `<p class="list__footer">${f}</p>` : ''}</section>`;
const sw = (on, l, a = '') => `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-label="${l}" ${a}></button>`;
const ava = (name, c = '') => `<span class="ava ${c}" aria-hidden="true">${name[0]}</span>`;
const offbar = () => `<div class="offbar">${I.off}${L('Офлайн · всё сохраняется на устройстве', 'Offline · everything is saved on this device')}</div>`;

/* ---- OCT-1233 ---- */
Object.assign(I, {
  book: sv('<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>'),
  fridge: sv('<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM5 10h14M15 6v1M15 13v3"/>'),
  eyeoff: sv('<path d="M10.7 5.1A10 10 0 0 1 22 12a11 11 0 0 1-1.7 2.7M6.6 6.6A11 11 0 0 0 2 12a10 10 0 0 0 15.4 5.4M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  eye: sv('<path d="M2 12a10.8 10.8 0 0 1 20 0 10.8 10.8 0 0 1-20 0"/><circle cx="12" cy="12" r="3"/>'),
  copy: sv('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>'),
  move: sv('<path d="M5 12h14M13 6l6 6-6 6"/>'), spark: sv('<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/>'),
  pot: sv('<path d="M2 12h20M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7M4 8l16-4M8.9 6.8l-.5-1.8a2 2 0 0 1 1.5-2.4l1.9-.5a2 2 0 0 1 2.4 1.4l.5 1.8"/>'),
  play: sv('<path d="M6 3l14 9-14 9z"/>'), info: sv('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'), trash: sv('<path d="M3 6h18M19 6v14H5V6M8 6V4h8v2M10 11v6M14 11v6"/>'), pen: sv('<path d="M4 20l1-4L17 4l3 3L8 19z"/>'),
});
/* Names are data: always nominative, never inflected, no gendered verbs next to them. */
const ANYA = () => L('Аня', 'Alex'), SASHA = () => L('Саша', 'Sam');
const LONGN = () => L('Александра-Виктория Константинопольская-Преображенская', 'Alexandria-Victoria Featherstonehaugh-Cholmondeley');
const LONG80 = () => L('Овощное рагу с баклажанами, кабачками, сладким перцем, томатами и базиликом (80)', 'Slow-cooked vegetable stew with aubergine, courgette, sweet pepper and basil, 80');
const WORD40 = () => L('Сверхдлинноеназваниеблюдабезпробеловвооо', 'Superlongdishnamewithoutanyspacesatall40');
const RU = new Intl.PluralRules('ru');
const pl = (v, one, few, many, e1, e2) => `${n(v)}${NB}${lang === 'en' ? (v === 1 ? e1 : e2) : { one, few, many }[RU.select(v)] || many}`;
const items = v => pl(v, 'продукт', 'продукта', 'продуктов', 'item', 'items');
const dishesN = v => pl(v, 'готовое блюдо', 'готовых блюда', 'готовых блюд', 'cooked dish', 'cooked dishes');
const T = {
  rec: () => L('Рецепты', 'Recipes'), fr: () => L('Холодильник', 'Fridge'), dish: () => L('Блюда', 'Dishes'),
  mineF: () => L('Мой', 'Mine'), mineR: () => L('Мои', 'Mine'), all: () => L('Все', 'All'), can: () => L('Можно приготовить', 'Can cook'),
  cancel: () => L('Отмена', 'Cancel'), undo: () => L('Отменить', 'Undo'), later: () => L('Не сейчас', 'Not now'), save: () => L('Сохранить', 'Save'), log: () => L('Записать порцию', 'Log a serving'),
};
const th = k => `<span class="thumb"><svg viewBox="0 0 48 48" aria-hidden="true"><use href="../oct-1233/sprite.svg#illo-${k}"/></svg></span>`;
const by = (name, text) => `<small class="by">${I.people}<span><em>${name}</em>${text ? ` · ${text}` : ''}</span></small>`;
const facts = a => `<ul class="facts">${a.map(([i, b, p, w]) => `<li><span class="fi ${w ? 'fi--warn' : ''}">${i}</span><div><b>${b}</b>${p ? `<p>${p}</p>` : ''}</div></li>`).join('')}</ul>`;
const foot = (...b) => `<div class="foot">${b.join('')}</div>`;
const chip = (on, t, c, icon = '', a = '') => `<button type="button" class="chip" role="radio" aria-checked="${!!on}" ${a}>${icon}<b>${t}</b>${c == null ? '' : `<i>· ${n(c)}</i>`}</button>`;
const chips = (l, a) => `<div class="chips" role="radiogroup" aria-label="${l}">${a.join('')}</div>`;
const segm = (l, a, on, act = []) => `<div class="seg seg--${a.length}" role="radiogroup" aria-label="${l}">${a.map((t, i) => `<button type="button" role="radio" aria-checked="${i === on}" ${act[i] || ''}>${t}</button>`).join('')}</div>`;
const act = (icon, t, s, r = I.chev, a = '') => `<button type="button" class="row row--act" ${a}>${icon}<span class="row__m">${t}${s ? `<small>${s}</small>` : ''}</span>${r}</button>`;
const link = (icon, t, s, v = '', a = '') => `<button type="button" class="row" ${a}>${icon}<span class="row__m">${t}${s ? `<small>${s}</small>` : ''}</span>${v ? `<span class="row__v">${v}</span>` : ''}${I.chev}</button>`;
const radio = (on, t, s, v = '') => `<button type="button" class="row" role="radio" aria-checked="${!!on}"><span class="radio"></span><span class="row__m">${t}${s ? `<small>${s}</small>` : ''}</span>${v ? `<span class="row__v">${v}</span>` : ''}</button>`;
const spec = a => `<ul class="doc-list">${a.map(x => `<li>${x}</li>`).join('')}</ul>`;

/* ---- access: person screen ---- */
const accRow = (k, on, o = {}) => { const [i, t, s0, s1] = {
  dish: [I.dish, T.dish(), L('Не предлагаете части блюд', 'You don’t offer parts of dishes'), L('Можно отправить часть блюда', 'You can send part of a dish')],
  rec: [I.book, T.rec(), L('Закрыты', 'Closed'), o.hidden ? L(`Открыты все, кроме скрытых: ${o.hidden}`, `All open except hidden: ${o.hidden}`) : L('Открыты все, и будущие тоже', 'All open, future ones too')],
  fr: [I.fridge, T.fr(), L('Закрыт', 'Closed'), L('Ведёте вместе, готовые блюда тоже', 'You run it together, cooked dishes too')] }[k];
  return `<div class="row">${i}<span class="row__m">${t}<small>${on ? s1 : s0}</small></span>${sw(on, `${L('Чем делюсь я', 'What I share')}: ${t}`, `${o.off ? 'disabled' : ''} ${o.act ? `data-a="${k}"` : ''}`)}</div>`; };
const gotRow = (k, on) => { const [i, t] = { dish: [I.dish, T.dish()], rec: [I.book, T.rec()], fr: [I.fridge, T.fr()] }[k]; return on && k !== 'dish' ? link(i, t, '', L('Открыто', 'Open')) : `<div class="row">${i}<span class="row__m">${t}</span><span class="row__v">${on ? L('Открыто', 'Open') : L('Закрыто', 'Closed')}</span></div>`; };
const person = (o = {}) => { const nm = o.name || SASHA(), k = o.keys || ['dish', 'rec', 'fr'], g = o.got || { dish: 1 }; return `<div class="scroll">${o.off ? offbar() : ''}${o.desk ? '' : nav()}<div class="empty" style="padding-block:0">${ava(nm, 'ava--l')}<h1 class="bg-h" style="max-width:100%;font-size:var(--text-title-size)">${nm}</h1></div>
${o.note || ''}${list(L('Чем делюсь я', 'What I share'), k.map(x => accRow(x, x === 'dish' || !!o[x], o)).join(''), o.off ? L('Изменить доступ можно, когда появится сеть.', 'You can change access once you’re online.') : o.demo ? L('В демо делиться нельзя: здесь только один человек.', 'You can’t share in the demo: there’s only one person here.') : L('Уведомление не придёт, скажите об этом сами.', 'No notification is sent, so let them know yourself.'))}
${list(L('Чем делятся со мной', 'What they share with me'), k.map(x => gotRow(x, g[x])).join(''), L('Включает только сам человек. Отказаться можно в любой момент.', 'Only they can turn this on. You can opt out at any time.'))}
${list('', `<button type="button" class="row row--del">${L('Удалить связь', 'Remove connection')}</button>`)}</div>${o.desk ? '' : tabbar(4)}`; };
const closeRec = (nm = SASHA(), a = '') => alertBox(L('Закрыть рецепты?', 'Close your recipes?'), L(`${nm} сразу перестанет их видеть. Сохранённые копии и записи в дневнике останутся.`, `${nm} stops seeing them right away. Saved copies and diary entries stay.`), [btn(L('Закрыть', 'Close'), 'btn--sm btn--danger', a), btn(T.cancel(), 'btn--sm btn--plain', 'data-a="close"')]);
/* ---- recipes ---- */
const REC = {
  curry: () => ({ t: L('Куриное карри', 'Chicken curry'), k: 128, s: 384, i: 'poultry', m: { p: 30, f: 16, c: 30 } }), syr: () => ({ t: L('Сырники', 'Cottage cheese pancakes'), k: 212, s: 318, i: 'sweets-pancakes' }), oat: () => ({ t: L('Овсянка с яблоком', 'Apple porridge'), k: 96, s: 288, i: 'grains-porridge' }),
  bor: () => ({ t: L('Борщ', 'Borscht'), k: 62, s: 186, i: 'soup-borscht', a: ANYA() }), pasta: () => ({ t: L('Паста с томатами', 'Tomato pasta'), k: 141, s: 423, i: 'pasta', a: ANYA() }),
};
const per = r => `${kc(r.k)}/100${NB}${L('г', 'g')} · ${r.nos ? '' : `${n(r.s)} ${L('на порцию', 'per serving')}`}`.replace(/ · $/, '');
const recRow = r => `<button type="button" class="row" style="padding-block:var(--space-3)">${th(r.i)}<span class="row__m"><b>${r.t}</b>${r.a ? by(r.a, '') : ''}<small>${per(r)}</small>${r.miss ? `<small style="color:var(--color-warning)">${r.miss}</small>` : ''}${r.hid ? `<span class="badge" style="margin-top:var(--space-1)">${I.eyeoff}<span>${L('Скрыт от других', 'Hidden from others')}</span></span>` : ''}</span>${I.chev}</button>`;
const ksw = (on, a) => segm(L('Раздел', 'Section'), [T.rec(), T.fr()], on, a);
const kTop = (on, o = {}) => `${o.off ? offbar() : ''}${o.desk ? `<div class="dhead"><h1 class="bg-h">${L('Кухня', 'Kitchen')}</h1>${o.desk}</div>` : `${nav('', `<button class="ibtn" aria-label="${on ? L('Добавить продукт', 'Add an item') : L('Добавить рецепт', 'Add a recipe')}" ${o.off && on ? 'disabled' : ''}>${I.plus}</button>`)}<h1 class="bg-h">${L('Кухня', 'Kitchen')}</h1>`}${ksw(on, o.act)}`;
const recChips = (sel, ppl = [[ANYA(), 4]], own = 8, can = 3, act = 0) => chips(L('Какие рецепты', 'Which recipes'), [[T.all(), own + ppl.reduce((a, p) => a + p[1], 0)], ...(can ? [[T.can(), can]] : []), [T.mineR(), own], ...ppl].map(([t, c], i) => chip(t === sel, t, c, i > (can ? 2 : 1) ? I.people : '', act ? `data-a="flt" data-v="${i}"` : '')));
const recScr = (o = {}) => `<div class="scroll">${kTop(0, o)}${o.nochips ? '' : recChips(o.sel || T.all(), o.ppl)}${o.body || list('', (o.rows || [REC.curry(), REC.bor(), REC.syr(), REC.pasta(), REC.oat()]).map(recRow).join(''), L('Сверху те, что записывали недавно.', 'Recently logged first.'))}</div>${o.desk ? '' : tabbar(4)}`;
const nutri = r => `<div class="card">${segm(L('Пищевая ценность', 'Nutrition'), [L('Порция', 'Serving'), `100${NB}${L('г', 'g')}`, L('Целиком', 'Whole')], 0)}<p class="big"><b>${n(r.s)}</b> ${L('ккал · порция', 'kcal · serving')} ${gr(r.g || 300)}</p><p class="meta">${mac(r.m || { p: 9, f: 7, c: 21 })}</p></div>`;
const recActs = (o = {}) => `<div class="foot">${btn(T.log())}<div class="two">${btn(I.play + L('Готовлю', 'Cook'), 'btn--tonal')}${btn(I.pot + L('Приготовил', 'Cooked'), 'btn--tonal', o.off ? 'disabled' : '')}</div></div>`;
const stepList = () => list(`${L('Шаги', 'Steps')} · 2`, [L('Сварить бульон, добавить картофель и капусту.', 'Make the broth, add potatoes and cabbage.'), L('Потушить свёклу и положить в конце.', 'Braise the beetroot and add it last.')].map((t, i) => `<div class="row"><span class="num">${i + 1}</span><span class="row__m">${t}</span></div>`).join(''));
const authorLine = nm => `<div class="author">${ava(nm)}<span>${nm}<small>${L('Рецепт меняет только автор', 'Only the author can change this recipe')}</small></span></div>`;
const saveRow = s => s === 'done' ? list('', link(I.check, L('Копия уже у вас', 'You already have a copy'), L('Открыть свою', 'Open yours'))) : list('', act(I.copy, L('Сохранить себе', 'Save to my recipes'), s === 'off' ? L('Нужна сеть', 'Needs a connection') : L('Своя копия, её можно менять', 'Your own copy that you can edit'), I.chev, s === 'off' ? 'aria-disabled="true"' : ''));
