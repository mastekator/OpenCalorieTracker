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
const th = k => `<span class="thumb"><svg viewBox="0 0 48 48" aria-hidden="true"><use href="sprite.svg#illo-${k}"/></svg></span>`;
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
const openRec = (nm = SASHA(), a = '') => sheet(L('Открыть рецепты?', 'Open your recipes?'), nm, `${facts([
  [I.book, L('Все рецепты, и будущие тоже', 'All recipes, future ones too'), L('С фото, шагами и заметками', 'With photos, steps and notes')],
  [I.copy, L('Готовить, записывать порции, сохранять копии', 'Cook, log servings, save copies'), L('Изменить или удалить ваш рецепт нельзя', 'Your recipe can’t be changed or deleted')],
  [I.eyeoff, L('Любой рецепт можно скрыть', 'You can hide any recipe'), L('В меню рецепта: «Не показывать другим»', 'In the recipe menu: “Hide from others”')]])}
${foot(btn(L('Открыть рецепты', 'Open recipes'), 'btn--primary', a), btn(T.later(), 'btn--plain', 'data-a="close"'))}`);
const openFr = (nm = SASHA(), a = '') => sheet(L('Вести холодильник вместе?', 'Share your fridge?'), nm, `${facts([
  [I.fridge, L('Один общий список', 'One shared list'), L('Можно видеть, добавлять, менять, убирать и списывать продукты', 'They can see, add, change, remove and use up items')],
  [I.pot, L('Готовые блюда тоже общие', 'Cooked dishes are shared too'), L('Порции записывает каждый себе, остаток один', 'Each logs their own servings, the leftovers are shared')],
  [I.eye, L('По остатку можно догадаться, сколько вы съели', 'Leftovers can hint at how much you ate'), L('Кто, когда и сколько записал, не показываем. Дневник не виден.', 'We never show who logged what or when. Your diary stays private.'), 1],
  [I.spark, L('Список можно использовать для идей с ИИ', 'The list can be used for AI ideas'), L('Названия и количества уйдут провайдеру ИИ, который настроен у второго человека', 'Names and amounts go to the AI provider the other person has set up')]])}
${foot(btn(L('Вести вместе', 'Share the fridge'), 'btn--primary', a), btn(T.later(), 'btn--plain', 'data-a="close"'))}`);
const closeRec = (nm = SASHA(), a = '') => alertBox(L('Закрыть рецепты?', 'Close your recipes?'), L(`${nm} сразу перестанет их видеть. Сохранённые копии и записи в дневнике останутся.`, `${nm} stops seeing them right away. Saved copies and diary entries stay.`), [btn(L('Закрыть', 'Close'), 'btn--sm btn--danger', a), btn(T.cancel(), 'btn--sm btn--plain', 'data-a="close"')]);
/* side: 'own' — I own the fridge, 'guest' — I opt out, 'link' — connection removed (both directions). */
const endFr = (side, o = {}) => { const nm = o.name || (side === 'guest' ? ANYA() : SASHA()), p = o.p ?? 4, d = o.d ?? 1, P = o.P ?? 14, D = o.D ?? 2, c = p || d;
  const box = (t, b, s) => `<div><p>${t}</p><b>${b}</b><p>${s}</p></div>`, copy = c ? `${items(p)}${d ? `<br>${dishesN(d)}` : ''}` : L('Ничего', 'Nothing');
  const own = `${items(P)}${D ? `<br>${dishesN(D)}` : ''}`, sw = side === 'guest';
  return sheet({ own: L('Закрыть холодильник?', 'Stop sharing the fridge?'), guest: L('Отказаться от холодильника?', 'Leave this fridge?'), link: L('Удалить связь?', 'Remove the connection?') }[side], nm, `
${side === 'link' ? `<p class="muted">${L('Все доступы закроются у вас обоих, предложения без ответа отменятся. Рецепты друг друга исчезнут, сохранённые копии и записи останутся.', 'All access closes for both of you and unanswered offers are canceled. You stop seeing each other’s recipes; saved copies and diary entries stay.')}</p>` : ''}
<div class="sides">${box(sw ? nm : L('У вас', 'You keep'), own, L('холодильник целиком', 'the whole fridge'))}${box(sw ? L('У вас', 'You get') : nm, copy, c ? L('копия того, что добавлено этим человеком', 'a copy of what they added').replace(...(sw ? [L('этим человеком', 'they'), L('вами', 'you')] : ['', ''])) : L('своих продуктов здесь нет', 'nothing of theirs is here').replace(...(sw ? ['of theirs', 'of yours'] : ['', ''])))}</div>
${c ? `<p class="muted">${L('Скопированное окажется в обоих списках, лишнее каждый уберёт у себя.', 'Copied items end up in both lists; each of you removes the extras.')}</p>` : ''}
${foot(btn({ own: L('Закрыть', 'Stop sharing'), guest: L('Отказаться', 'Leave'), link: L('Удалить связь', 'Remove connection') }[side], 'btn--danger btn--end', o.act || ''), btn(T.cancel(), 'btn--plain', 'data-a="close"'))}`); };
const gotSheet = k => k === 'rec' ? sheet(T.rec(), ANYA(), `${facts([[I.book, L('Вам открыты все рецепты этого человека', 'All of their recipes are open to you'), L('Они в «Кухне», с именем автора', 'Find them in Kitchen, with the author’s name')], [I.copy, L('Хотите изменить рецепт? Сохраните себе', 'Want to change one? Save your copy'), L('Оригинал меняет только автор', 'Only the author can change the original')]])}${foot(btn(L('Открыть рецепты', 'Go to recipes'), 'btn--tonal'), btn(L('Отказаться от доступа', 'Opt out'), 'btn--danger'))}`)
  : sheet(T.fr(), ANYA(), `${facts([[I.fridge, L('Вы ведёте этот холодильник вместе', 'You run this fridge together'), L('Ваш собственный список остаётся отдельно', 'Your own list stays separate')], [I.eye, L('Ваши порции уменьшают общий остаток', 'Your servings reduce the shared leftovers'), L('По нему можно догадаться, сколько вы съели. Дневник не виден.', 'They can hint at how much you ate. Your diary stays private.'), 1]])}${foot(btn(L('Открыть холодильник', 'Go to the fridge'), 'btn--tonal'), btn(L('Отказаться от доступа', 'Opt out'), 'btn--danger'))}`);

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
const ING = () => [[L('Свёкла', 'Beetroot'), 300, 129], [L('Капуста', 'Cabbage'), 250, 63], [L('Картофель', 'Potatoes'), 300, 231], [L('Говядина', 'Beef'), 150, 280]];
const ingList = () => list(`${L('Ингредиенты', 'Ingredients')} · 4`, ING().map(([t, g, k]) => `<div class="row"><span class="row__m">${t}<small>${kc(k)}</small></span><span class="row__v">${gr(g)}</span></div>`).join(''));
const stepList = () => list(`${L('Шаги', 'Steps')} · 2`, [L('Сварить бульон, добавить картофель и капусту.', 'Make the broth, add potatoes and cabbage.'), L('Потушить свёклу и положить в конце.', 'Braise the beetroot and add it last.')].map((t, i) => `<div class="row"><span class="num">${i + 1}</span><span class="row__m">${t}</span></div>`).join(''));
const authorLine = nm => `<div class="author">${ava(nm)}<span>${nm}<small>${L('Рецепт меняет только автор', 'Only the author can change this recipe')}</small></span></div>`;
const saveRow = s => s === 'done' ? list('', link(I.check, L('Копия уже у вас', 'You already have a copy'), L('Открыть свою', 'Open yours'))) : list('', act(I.copy, L('Сохранить себе', 'Save to my recipes'), s === 'off' ? L('Нужна сеть', 'Needs a connection') : L('Своя копия, её можно менять', 'Your own copy that you can edit'), I.chev, s === 'off' ? 'aria-disabled="true"' : ''));
const dietLine = () => `<p class="muted" style="display:flex;gap:var(--space-2)">${I.info}<span>${L('По вашим ограничениям в еде рецепт не проверялся.', 'This recipe hasn’t been checked against your food restrictions.')}</span></p>`;
const recipe = (o = {}) => { const r = o.r || REC.bor(), head = `<div class="hero"><svg viewBox="0 0 48 48" aria-hidden="true"><use href="sprite.svg#illo-${r.i}"/></svg></div>`;
  const top = `<div class="rhead"><h1 class="rname">${r.t}</h1><p class="meta">${L(`4 порции по ${gr(r.g || 300)} · готовое ${gr(1200)}`, `4 servings of ${gr(r.g || 300)} · cooked ${gr(1200)}`)}</p>${o.own ? (o.hid ? `<div><span class="badge">${I.eyeoff}<span>${L('Скрыт от других', 'Hidden from others')}</span></span></div>` : '') : authorLine(r.a)}</div>`;
  const mid = `${nutri(r)}${recActs(o)}${o.own ? '' : saveRow(o.save)}${o.diet ? dietLine() : ''}`;
  if (o.desk) return `<div class="scroll" style="padding:0">${top}<div class="d3"><div>${head}${mid}</div><div>${ingList()}</div><div>${stepList()}</div></div></div>`;
  return `<div class="scroll">${o.off ? offbar() : ''}${nav('', `<button class="ibtn" aria-label="${L('Ещё', 'More')}">${I.dots}</button>`)}${o.gone || ''}${head}${top}${mid}${ingList()}${stepList()}</div>${tabbar(4)}`; };
const menuSheet = hid => sheet(REC.curry().t, '', `<div class="foot">${btn(L('Изменить', 'Edit'), 'btn--plain')}${btn(L('Сделать легче', 'Make it lighter'), 'btn--plain')}${btn(hid ? I.eye + L('Снова показывать другим', 'Show to others again') : I.eyeoff + L('Не показывать другим', 'Hide from others'), 'btn--plain')}${btn(L('Удалить рецепт', 'Delete recipe'), 'btn--danger')}${btn(T.cancel(), 'btn--plain')}</div>`);
const goneBan = t => banner('', I.info, `<b>${L('Рецепт больше недоступен', 'This recipe is no longer available')}</b><br>${t}`);
const stepper = (v, s) => `<div class="card"><div class="cnt__r" style="justify-content:center"><button class="cnt__b" aria-label="${L('Меньше', 'Less')}">${I.minus}</button><span style="flex:1;text-align:center"><b style="font-size:var(--text-title-size)">${v}</b><br><span class="muted">${s}</span></span><button class="cnt__b" aria-label="${L('Больше', 'More')}">${I.plus}</button></div></div>`;
const logSheet = (o = {}) => sheet(T.log(), o.t || REC.bor().t, `${o.top || ''}${stepper(L('1 порция', '1 serving'), `${gr(300)} · ${kc(186)}${o.left ? ` · ${o.left}` : ''}`)}${list('', link(I.clock, L('Обед', 'Lunch'), '', L('сегодня', 'today')))}${o.note ? `<p class="muted">${o.note}</p>` : ''}${foot(btn(L('Записать в обед', 'Log to lunch')))}`);

/* ---- fridge ---- */
/* b: who added it; '' = you, null = someone you are not connected with. */
const F = {
  milk: b => ({ t: L('Молоко', 'Milk'), k: 60, q: `900${NB}${L('мл', 'ml')}`, b }), egg: b => ({ t: L('Яйца', 'Eggs'), k: 157, q: `10${NB}${L('шт', 'pcs')}`, b }), beet: b => ({ t: L('Свёкла', 'Beetroot'), k: 43, q: gr(600), b }),
  pot: b => ({ t: L('Картофель', 'Potatoes'), k: 77, q: gr(1500), b }), cheese: b => ({ t: L('Сыр', 'Cheese'), k: 350, q: gr(200), b }), apple: b => ({ t: L('Яблоки', 'Apples'), k: 52, q: gr(800), b }), rice: b => ({ t: L('Рис', 'Rice'), k: 344, q: gr(900), b }), cream: b => ({ t: L('Сметана', 'Sour cream'), k: 206, q: gr(300), b }),
};
const kg = x => `${kc(x.k)}/100${NB}${L('г', 'g')}`;
const itRow = x => `<button type="button" class="row ${x.off ? 'row--off' : ''}"><span class="row__m">${x.t}${x.b ? by(x.b, kg(x)) : `<small>${kg(x)}</small>`}</span><span class="row__v">${x.q}</span></button>`;
const frChips = (sel, ppl = [ANYA()], a = '') => chips(L('Чей холодильник', 'Whose fridge'), [chip(sel === '', T.mineF(), null, '', a && `${a} data-v="me"`), ...ppl.map(p => chip(sel === p, p, null, I.people, a && `${a} data-v="anya"`))]);
const together = (who, own) => `<button type="button" class="row" style="border-radius:var(--radius-md);background:var(--color-surface)">${I.people}<span class="row__m">${L('Ведёте вместе', 'You run it together')}<small>${who}</small></span>${own ? I.chev : ''}</button>`;
const ready = (t, g, sub, o = {}) => `<div class="row" style="padding-block:var(--space-3)">${th(o.i || 'soup-borscht')}<span class="row__m"><b>${t}</b><small>${g === null ? '' : `≈${NB}${pl(Math.round(g / 300), 'порция', 'порции', 'порций', 'serving', 'servings')} · ${gr(g)} · `}${sub}</small>${o.b ? by(o.b, '') : ''}</span>${o.log ? btn(gr(300), 'btn--sm btn--tonal', `${o.log} aria-label="${T.log()}: ${t}, ${gr(300)}"`) : `<button class="ibtn" aria-label="${L('Действия', 'Actions')}: ${t}">${I.dots}</button>`}</div>`;
const YEST = () => L('вчера', 'yesterday'), TOD = () => L('сегодня', 'today');
const readyList = (o = {}) => list(o.t || L('Готовое', 'Cooked'), (o.rows || [ready(REC.bor().t, 1200, YEST(), { b: o.mine ? '' : ANYA() }), ready(REC.curry().t, 600, TOD(), { i: 'poultry', b: o.mine ? SASHA() : '' })]).join(''), o.f === '' ? '' : L('Остаток общий: порция уменьшает его у всех.', 'Leftovers are shared: a serving reduces them for everyone.'));
const ideaBtn = o => btn(I.spark + L('Придумать из того, что есть', 'Ideas from what I have'), 'btn--tonal', o.off ? 'disabled' : '');
const moveRow = s => list('', act(I.move, L('Перенести моё сюда', 'Move mine here'), s || `${items(6)}, ${dishesN(1)}`), '');
const HIST = () => list('', link(I.clock, L('Готовка за 7 дней', 'Cooking, last 7 days'), ''));
const A5 = () => [F.milk(ANYA()), F.egg(''), F.beet(ANYA()), F.pot(ANYA()), F.cheese('')];
const frScr = (o = {}) => { const its = o.its || A5(), foreign = o.sel; return `<div class="scroll">${kTop(1, o)}${o.nochips ? '' : frChips(o.sel ?? ANYA(), o.ppl)}${o.top || ''}${o.body || `${o.tog === '' ? '' : o.tog || ''}${o.noready ? '' : o.ready || readyList()}${o.off ? '' : o.desk ? '' : ideaBtn(o)}
${list(`${L('Дома', 'At home')} · ${its.length + (o.plus || 0)}`, its.map(itRow).join('') + (o.plus ? `<button class="row row--act"><span class="row__m">${L(`Ещё ${items(o.plus)}`, `${o.plus} more items`)}</span></button>` : ''))}${o.move === '' ? '' : o.move || moveRow()}${HIST()}`}</div>${o.desk ? '' : tabbar(4)}`; };
const itemSheet = (o = {}) => sheet(L('Продукт', 'Item'), '', `${o.top || ''}<label class="field">${L('Название', 'Name')}<span class="field__b">${o.t || L('Молоко', 'Milk')}</span></label>
<div class="field">${L('Сколько дома', 'How much you have')}<span class="field__b">${o.q || 800}</span>${segm(L('Единица', 'Unit'), [L('г', 'g'), L('мл', 'ml'), L('шт', 'pcs')], 1)}</div>
${o.by === '' ? '' : `<p class="muted by">${I.people}<span>${L('Кто добавил', 'Added by')}: ${o.by || ANYA()}</span></p>`}${foot(btn(T.save()), btn(L('Удалить продукт', 'Delete item'), 'btn--danger'))}`);
const conflict = (t, a, b, unit) => sheet(L('Количество уже изменилось', 'The amount has changed'), t, `<p class="muted">${L('Это случилось, пока вы правили. Что оставить?', 'It happened while you were editing. Which one stays?')}</p><div class="list__rows" role="radiogroup" aria-label="${L('Что оставить', 'Which one stays')}">${radio(1, L('Сейчас в холодильнике', 'In the fridge now'), '', a)}${radio(0, L('Ваше значение', 'Your value'), '', b)}</div>${foot(btn(T.save()), btn(L('Вернуться к правке', 'Back to editing'), 'btn--plain'))}`);
const moveSheet = (o = {}) => sheet(L('Перенести моё сюда?', 'Move mine here?'), `${T.fr()}: ${o.name || ANYA()}`, o.full ? `${banner('warn', I.warn, L(`Не поместится: здесь свободно ${n(4)}, а у вас ${items(6)}. Ничего не перенесено.`, `Not enough room: ${n(4)} places left here and you have ${items(6)}. Nothing was moved.`))}<p class="muted">${L('Уберите лишнее в одном из списков и попробуйте снова.', 'Remove extras from either list and try again.')}</p>${foot(btn(L('Открыть мой холодильник', 'Open my fridge')), btn(T.cancel(), 'btn--plain'))}`
  : `${list(L('Перенесём', 'Moving'), `<div class="row">${I.fridge}<span class="row__m">${L('Продукты', 'Items')}</span><span class="row__v">${n(o.p || 6)}</span></div><div class="row">${I.pot}<span class="row__m">${L('Готовые блюда', 'Cooked dishes')}</span><span class="row__v">1</span></div>`)}
${spec([L('Ваш список опустеет, всё будет здесь.', 'Your list becomes empty, everything will be here.'), L(`Менять и убирать это сможет и ${o.name || ANYA()}.`, `${o.name || ANYA()} can change and remove it too.`), L('Одинаковые продукты останутся отдельными строками.', 'Duplicates stay as separate rows.')]).replace('doc-list', 'doc-list muted')}${foot(btn(L('Перенести', 'Move')), btn(T.cancel(), 'btn--plain'))}`);
const whichFr = (sel, l) => list(l || '', link(I.fridge, T.fr(), '', sel || T.mineF()));
const pickFr = (sel, a = [[T.mineF(), items(6)], [ANYA(), items(14)]]) => sheet(L('Какой холодильник?', 'Which fridge?'), '', `<div class="list__rows" role="radiogroup" aria-label="${T.fr()}">${a.map(([t, s]) => radio(t === sel, t, s)).join('')}</div><p class="muted">${L('Выбор действует везде: в «Кухне», на «Сегодня», при готовке и в идеях.', 'Applies everywhere: Kitchen, Today, cooking and ideas.')}</p>`);

/* ---- cooking ---- */
const finish = (o = {}) => sheet(L('Приготовил', 'Cooked'), o.hid ? REC.curry().t : REC.bor().t, `<label class="field">${L('Вес готового', 'Cooked weight')}<span class="field__b">${gr(1200)}</span></label>
${list('', link(I.fridge, T.fr(), '', o.f || ANYA()) + act(I.check, L('Списать продукты', 'Use up ingredients'), L('4 из 4 есть дома · проверить и списать', '4 of 4 at home · check and use up')))}
<div class="list__rows"><div class="row"><span class="row__m">${L('Оставить остаток', 'Keep leftovers')}<small>${o.hid ? L('Рецепт скрыт. Если оставить, название блюда увидят все, кто ведёт этот холодильник.', 'This recipe is hidden. If you keep leftovers, everyone in this fridge will see the dish name.') : L('Блюдо и остаток увидят все, кто ведёт этот холодильник', 'Everyone in this fridge will see the dish and leftovers')}</small></span>${sw(!o.hid, L('Оставить остаток', 'Keep leftovers'))}</div></div>
${foot(btn(T.log()), btn(L('Сохранить и закрыть', 'Save and close'), 'btn--plain'))}`);
const wo = (t, s, q, c = '') => `<div class="row"><span class="row__m">${t}<small style="${c ? 'color:var(--color-warning)' : ''}">${s}</small></span>${q === '' ? `<span class="row__v row__v--w">${L('не списываем', 'skip')}</span>` : `<span class="qty">${q}</span>`}</div>`;
const have = (t, q) => L(`${t} · есть ${q}`, `${t} · have ${q}`);
const writeoff = (o = {}) => { const g = ING(); return sheet(L('Списать продукты', 'Use up ingredients'), '', `${o.top || ''}${list('', link(I.fridge, T.fr(), '', o.f || ANYA()))}${list(L('Приготовили × 1', 'You cooked × 1'), o.rows || g.map(([t, v], i) => wo(`${t} · ${gr(v)}`, have(t, gr([600, 800, 1500, 500][i])), gr(v))).join(''), L('Касание продукта — сменить или «Не списывать».', 'Tap an item to change it or skip.'))}${foot(btn(o.b || L('Списать 4 продукта', 'Use up 4 items')))}`); };
const hRow = (t, w, b, s, a) => `<div class="row"><span class="row__m">${t}${b ? by(b, `${w} · ${s}`) : `<small>${w} · ${s}</small>`}</span>${a || ''}</div>`;
const history = () => sheet(L('Готовка за 7 дней', 'Cooking, last 7 days'), `${T.fr()}: ${ANYA()}`, list('', [
  hRow(REC.curry().t, `${TOD()}, ${tm(18, 40)}`, '', items(5), btn(T.undo(), 'btn--sm btn--plain')),
  hRow(REC.bor().t, `${YEST()}, ${tm(13, 10)}`, ANYA(), items(4)),
  hRow(L('Готовка', 'Cooking'), `${L('20 дек.', 'Dec 20')}, ${tm(19, '05')}`, ANYA(), items(3)),
  hRow(REC.oat().t, `${L('19 дек.', 'Dec 19')}, ${tm(9, 30)}`, '', items(2), `<span class="row__v">${L('Отменено', 'Undone')}</span>`)].join(''), L('Отменить можно только своё списание, один раз и за 7 дней. Продукты прибавятся к тому, что есть сейчас.', 'You can undo only your own cooking, once, within 7 days. Amounts are added to what’s there now.')));
const ideas = () => sheet(L('Что съесть?', 'What to eat?'), '', `${chips(L('Откуда', 'Source'), [chip(1, L('Из холодильника', 'From fridge'), 14)])}${whichFr(ANYA())}<p class="muted">${L('Ваш ИИ получит только названия и количества продуктов.', 'Your AI only gets item names and amounts.')}</p>${foot(btn(I.spark + L('Предложить идеи', 'Suggest ideas')))}`);
const today = (o = {}) => `<div class="scroll">${o.off ? offbar() : ''}<p class="date">${L('Вторник, 22 декабря', 'Tuesday, December 22')}</p><h1 class="bg-h">${L('Сегодня', 'Today')}</h1><div class="card"><p class="big"><b>${n(1240)}</b> ${L('ккал осталось', 'kcal left')}</p></div>
${readyList({ t: `${L('Готово дома', 'Cooked at home')} · ${o.name || ANYA()}`, ...o.r })}</div>${tabbar(0)}`;
const readyMenu = () => sheet(REC.bor().t, L(`Осталось ${gr(1200)}`, `${gr(1200)} left`), list('', [[I.plus, T.log(), ''], [I.pen, L('Изменить остаток', 'Change leftovers'), L('Изменится у всех', 'Changes for everyone')], [I.book, L('Открыть рецепт', 'Open recipe'), '']].map(([i, t, s]) => `<button class="row">${i}<span class="row__m">${t}${s ? `<small>${s}</small>` : ''}</span></button>`).join('') + `<button class="row" style="color:var(--color-danger)">${I.trash.replace('class="i"', 'class="i" style="color:inherit"')}<span class="row__m">${L('Выбросить остаток', 'Throw out leftovers')}<small>${L('Исчезнет у всех', 'Disappears for everyone')}</small></span></button>`));
const endedBan = c => banner('', I.info, `<b>${L('Общий холодильник закрыт', 'The shared fridge is closed')}</b><br>${c ? L(`Сюда скопировано то, что добавили вы: ${items(4)}, ${dishesN(1)}. Лишнее можно убрать.`, `What you added was copied here: ${items(4)}, ${dishesN(1)}. Remove what you don’t need.`) : L('Своих продуктов вы туда не добавляли, поэтому копировать нечего.', 'You hadn’t added anything there, so there was nothing to copy.')}`, btn(L('Понятно', 'Got it'), 'btn--sm btn--plain'));
const emptyFr = foreign => `<div class="empty"><span class="empty__i">${I.fridge}</span><h2>${L('Холодильник пуст', 'The fridge is empty')}</h2><p>${foreign ? L('Добавьте, что есть дома, или перенесите свой список.', 'Add what you have at home or move your own list here.') : L('Добавьте, что есть дома: покажем, какие рецепты можно приготовить.', 'Add what you have at home: we’ll show what you can cook.')}</p>${btn(L('Добавить продукт', 'Add an item'))}</div>${foreign ? moveRow() : ''}`;
const loading = () => `<div class="list__rows" role="status" aria-label="${L('Загружаем', 'Loading')}">${[60, 45, 70].map(w => `<div class="row"><span class="row__m"><span class="skel" style="display:block;width:${w}%"></span></span><span class="skel" style="width:48px"></span></div>`).join('')}</div>`;
const mutual = () => banner('', I.people, L('Вы открыли холодильники друг другу. Удобнее вести один: перенесите своё в него.', 'You’ve shared your fridges with each other. One is easier: move your items into it.'), btn(L('Понятно', 'Got it'), 'btn--sm btn--plain'));

/* ---- live demo ---- */
const S0 = () => ({ left: 'person', rec: false, fr: false, dlg: null, tab: 1, who: 'me', flt: 0, ta: null, tb: null, soup: 1200, snap: null, ended: false, add: 0,
  anya: ['milk', 'beet', 'pot'].map(k => ({ k, by: 'a' })), sasha: ['apple', 'rice'].map(k => ({ k, by: 's' })) });
let S = S0();
const EXTRA = ['cheese', 'cream', 'egg'];
function demoFr(side) { /* side 'a' — owner's phone, 's' — the other person */
  const own = side === 'a', shared = own || S.who === 'anya', src = shared ? S.anya : S.sasha, other = own ? SASHA() : ANYA(), left = EXTRA[S.add];
  const rows = src.map(x => itRow(F[x.k](x.by === side ? '' : other))).join('');
  const dish = shared && S.soup > 0 ? list(L('Готовое', 'Cooked'), ready(REC.bor().t, S.soup, YEST(), { b: own ? '' : ANYA(), log: `data-a="eat-${side}"` }), S.fr ? L('Остаток общий: порция уменьшает его у всех.', 'Leftovers are shared: a serving reduces them for everyone.') : '') : '';
  return `${S.ended && !own ? banner('', I.info, `<b>${L('Общий холодильник закрыт', 'The shared fridge is closed')}</b><br>${L('То, что добавили вы, скопировано сюда.', 'What you added was copied here.')}`) : ''}${!own && S.fr ? frChips(S.who === 'me' ? '' : ANYA(), [ANYA()], 'data-a="who"') : ''}${own && S.fr ? together(SASHA(), 1) : ''}${dish}${list(`${L('Дома', 'At home')} · ${src.length}`, rows || `<div class="row row--off">${L('Пусто', 'Empty')}</div>`)}
${left ? btn(I.plus + `${L('Добавить', 'Add')}: ${F[left]().t}`, 'btn--tonal', `data-a="add-${side}"`) : ''}${!own && S.who === 'anya' && S.sasha.length ? list('', act(I.move, L('Перенести моё сюда', 'Move mine here'), items(S.sasha.length), I.chev, 'data-a="move"')) : ''}`; }
function drawDemo() {
  const A = document.getElementById('demo-a'), B = document.getElementById('demo-b'); if (!A) return;
  const last = document.activeElement?.closest?.('#demo [data-a]'), key = last && [last.dataset.a, last.dataset.v];
  const dl = { rec: () => openRec(SASHA(), 'data-a="ok"'), fr: () => openFr(SASHA(), 'data-a="ok"'), recx: () => closeRec(SASHA(), 'data-a="ok"'), frx: () => { const m = S.anya.filter(x => x.by === 's').length; return endFr('own', { P: S.anya.length, D: S.soup > 0 ? 1 : 0, p: m, d: 0, act: 'data-a="ok"' }); } }[S.dlg];
  const left = S.left === 'person' ? person({ rec: S.rec, fr: S.fr, act: 1 }) : `<div class="scroll">${kTop(1)}${demoFr('a')}</div>${tabbar(4)}`;
  A.innerHTML = (dl ? over(left, dl()) : left) + (S.ta ? toast(...S.ta) : '');
  const sel = S.flt, rows = [REC.curry(), ...(S.rec ? [REC.bor()] : []), REC.syr(), ...(S.rec ? [REC.pasta()] : [])].filter(r => sel < 1 || (sel === 1 ? !r.a : r.a));
  const tabs = ['data-a="tab" data-v="0"', 'data-a="tab" data-v="1"'];
  B.innerHTML = `<div class="scroll">${kTop(S.tab, { act: tabs })}${S.tab ? demoFr('s') : `${S.rec ? recChips([T.all(), T.mineR(), ANYA()][sel], [[ANYA(), 2]], 2, 0, 1) : ''}${list('', rows.map(recRow).join(''))}`}</div>${tabbar(4)}${S.tb ? toast(...S.tb) : ''}`;
  document.querySelectorAll('.demo-sw button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === S.left)));
  if (key) (document.querySelector(`#demo [data-a="${key[0]}"]${key[1] ? `[data-v="${key[1]}"]` : ''}`) || document.querySelector('#demo-a .sheet .btn, #demo-a .alert .btn'))?.focus({ preventScroll: true });
}
function run(a, v) {
  S.ta = S.tb = null;
  if (a === 'reset') S = S0();
  else if (a === 'left') { S.left = v; S.dlg = null; }
  else if (a === 'rec' || a === 'fr') S.dlg = S[a] ? a + 'x' : a;
  else if (a === 'close') S.dlg = null;
  else if (a === 'ok') { const d = S.dlg; S.dlg = null;
    if (d === 'rec') S.rec = true;
    if (d === 'recx') { S.rec = false; S.flt = 0; }
    if (d === 'fr') { S.fr = true; S.ended = false; }
    if (d === 'frx') { S.fr = false; S.who = 'me'; S.ended = true; S.sasha = [...S.sasha, ...S.anya.filter(x => x.by === 's')]; } }
  else if (a === 'tab') S.tab = +v; else if (a === 'flt') S.flt = +v; else if (a === 'who') S.who = v;
  else if (a.startsWith('add')) { const k = EXTRA[S.add++]; (a === 'add-a' || S.who === 'anya' ? S.anya : S.sasha).unshift({ k, by: a.slice(-1) }); }
  else if (a.startsWith('eat')) { S.snap = S.soup; S.soup = Math.max(0, S.soup - 300); S[a === 'eat-a' ? 'ta' : 'tb'] = [`${REC.bor().t} · ${gr(300)} ${L('в обед', 'to lunch')}`, T.undo(), 'data-a="uneat"']; }
  else if (a === 'uneat') S.soup = S.snap;
  else if (a === 'move') { S.back = [S.anya, S.sasha]; S.tb = [`${L('Перенесено', 'Moved')}: ${items(S.sasha.length)}`, T.undo(), 'data-a="unmove"']; S.anya = [...S.sasha, ...S.anya]; S.sasha = []; }
  else if (a === 'unmove') [S.anya, S.sasha] = S.back;
  drawDemo();
}
document.addEventListener('click', e => { const el = e.target.closest('#demo [data-a]'); if (el) run(el.dataset.a, el.dataset.v); });

function render() {
  document.documentElement.lang = lang;
  const AN = ANYA(), SN = SASHA(), LG = LONGN();
  const sec = (id, t, lead, f, extra = '') => `<section id="${id}"><h2 class="doc-h2">${t}</h2><p class="doc-lead">${lead}</p><div class="frames">${f.join('')}</div>${extra}</section>`;
  const P = (inner, t, s, c = '') => phone(inner, cap(t, s), c);
  const pS = person({ fr: 0, rec: 0 }), pOn = person({ rec: 1, fr: 1 }), pGot = person({ name: AN, got: { dish: 1, rec: 1, fr: 1 } }), rB = recipe(), fA = frScr();
  const longR = [{ t: LONG80(), k: 12480, s: 99999, i: 'vegetables', a: LG }, { t: WORD40(), k: 128, s: 384, i: 'salad', a: AN }, { ...REC.curry(), hid: 1 }];
  const longF = [{ t: LONG80(), k: 12480, q: gr(9999), b: LG }, { t: WORD40(), k: 60, q: `${n(9999)}${NB}${L('мл', 'ml')}`, b: AN }, F.egg('')];
  const longReady = () => readyList({ rows: [ready(LONG80(), 9999, YEST(), { b: LG }), ready(WORD40(), 600, TOD(), { b: AN, i: 'salad' })] });
  const many = [AN, L('Мама', 'Mom'), L('Папа', 'Dad'), L('Лиза', 'Lisa'), L('Дедушка', 'Grandpa'), LG];
  const toc = [['demo', L('Попробовать', 'Try it')], ['a-access', L('A. Рецепты', 'A. Recipes')], ['b-access', L('B. Холодильник', 'B. Fridge')], ['b-cook', L('Готовка и остаток', 'Cooking and leftovers')], ['b-end', L('Доступ закончился', 'Access ends')], ['states', L('Офлайн и ошибки', 'Offline and errors')], ['edge', L('Крайние данные', 'Extreme data')], ['desktop', L('Компьютер', 'Desktop')], ['spec', L('Правила', 'Rules')]];
  document.getElementById('doc').innerHTML = `<h1 class="doc-h1">${L('Общие рецепты и холодильник', 'Shared recipes and fridge')}</h1>
<p class="doc-lead">${L('Каждый сам решает, что и кому открыть. Чужое всегда подписано именем. Кто ни с кем не делится, видит «Кухню» такой же, как сейчас.', 'Everyone decides what to open and to whom. Anything that isn’t yours always carries a name. If you share with no one, Kitchen looks exactly as it does now.')}</p>
<nav class="toc" aria-label="${L('Разделы', 'Sections')}">${toc.map(([i, t]) => `<a href="#${i}">${t}</a>`).join('')}</nav>
${sec('demo', L('Попробуйте: два телефона', 'Try it: two phones'), L(`Слева ${AN}, справа ${SN}. Включите доступы слева и посмотрите, что появится справа. Затем выберите холодильник «${AN}», запишите порцию борща, перенесите своё, закройте доступ. В приложении порцию подтверждает лист, здесь она записывается сразу. ${btn('Начать заново', 'btn--sm btn--plain', 'data-a="reset"')}`, `${AN} on the left, ${SN} on the right. Turn on access on the left and see what appears on the right. Then pick ${AN}’s fridge, log a serving of borscht, move your items, stop sharing. In the app a sheet confirms the serving; here it’s logged right away. ${btn('Start over', 'btn--sm btn--plain', 'data-a="reset"')}`), [
  `<div><div class="seg seg--2 demo-sw" role="radiogroup" aria-label="${L('Экран слева', 'Left screen')}"><button role="radio" data-a="left" data-v="person">${L('Люди', 'People')}</button><button role="radio" data-a="left" data-v="fridge">${T.fr()}</button></div>${phone('', cap(AN, L('владеет холодильником и рецептами', 'owns the fridge and recipes')), '', 'demo-a')}</div>`,
  `<div style="padding-top:calc(var(--tap-min) + 2 * var(--space-1) + var(--space-3))">${phone('', cap(SN, L('«Кухня»', 'Kitchen')), '', 'demo-b')}</div>`])}

<h2 class="part">${L('Часть A. Рецепты', 'Part A. Recipes')}</h2>
${sec('a-access', L('A1 · Доступ «Рецепты»', 'A1 · Recipes access'), L('Переключатель открывает лист: что увидит человек. Включается только кнопкой в листе.', 'The switch opens a sheet with what the person will see. Only the button in the sheet turns it on.'), [
  P(person({ keys: ['dish', 'rec'] }), L('Выпущена только часть A', 'Only part A released'), L('строка «Холодильник» появится со своей частью', 'the Fridge row arrives with its own part')),
  P(over(pS, openRec()), L('До включения', 'Before turning on'), L('три факта и одна кнопка', 'three facts and one button')),
  P(person({ keys: ['dish', 'rec'], rec: 1, hidden: 2 }), L('Включено', 'On'), L('видно, сколько рецептов скрыто', 'shows how many recipes are hidden')),
  P(over(person({ keys: ['dish', 'rec'], rec: 1 }), closeRec()), L('Выключение', 'Turning off'), L('честно: копии и записи останутся', 'honest: copies and entries stay')),
  P(over(person({ name: AN, keys: ['dish', 'rec'], got: { dish: 1, rec: 1 } }), gotSheet('rec')), L('У получателя', 'The recipient'), L('что открыто и как отказаться', 'what is open and how to opt out')),
  P(over(person({ name: AN, keys: ['dish', 'rec'], got: { dish: 1, rec: 1 } }), alertBox(L('Отказаться от рецептов?', 'Opt out of these recipes?'), L('Рецепты этого человека исчезнут из «Кухни». Ваши копии и записи останутся. Вернуть доступ сможет только автор.', 'Their recipes disappear from Kitchen. Your copies and entries stay. Only the author can open them again.'), [btn(L('Отказаться', 'Opt out'), 'btn--sm btn--danger'), btn(T.cancel(), 'btn--sm btn--plain')])), L('Отказ', 'Opting out'), L('связь остаётся', 'the connection stays')),
])}
${sec('a-recipes', L('A2 · Чужой рецепт', 'A2 · Someone else’s recipe'), L('Автор подписан значком и именем в списке и в рецепте. Отбор один: выбирается ровно одна кнопка.', 'The author is marked with an icon and a name in the list and the recipe. One filter, one choice at a time.'), [
  P(recScr(), L('Список', 'List'), L('«Мои» и имена добавлены к прежним кнопкам', 'Mine and names join the existing chips')),
  P(recScr({ sel: AN, rows: [REC.bor(), REC.pasta()] }), L('Отбор по человеку', 'Filtered by person'), L('свои и чужие не спутать', 'yours and theirs can’t be confused')),
  P(recScr({ nochips: 1, rows: [REC.curry(), REC.syr(), REC.oat()] }), L('Никто не делится', 'No one shares'), L('экран прежний, кнопок нет', 'the screen is unchanged, no chips')),
  P(recipe({ diet: 1 }), L('Рецепт', 'Recipe'), L('порция: 2 касания, как у своего. Нет «Изменить», «Сделать легче» и расчёта микронутриентов', 'a serving takes 2 taps, like your own. No Edit, Make it lighter or nutrient estimate'), 'tall'),
  P(recipe({ save: 'done' }) + toast(L('Рецепт сохранён', 'Recipe saved'), L('Открыть', 'Open')), L('Сохранили себе', 'Saved a copy'), L('строка теперь ведёт к своей копии', 'the row now leads to your copy'), 'tall'),
  P(over(rB, alertBox(L('Копия уже есть', 'You already have a copy'), L('Она сохранена раньше и не изменится. Можно открыть её или сохранить ещё одну.', 'It was saved earlier and won’t change. Open it or save another one.'), [btn(L('Открыть копию', 'Open the copy'), 'btn--sm btn--primary'), btn(L('Сохранить ещё одну', 'Save another'), 'btn--sm btn--plain'), btn(T.cancel(), 'btn--sm btn--plain')])), L('Повторное сохранение', 'Saving again'), L('из меню «⋯», ничего не перезаписывается', 'from the ⋯ menu, nothing is overwritten')),
])}
${sec('a-hide', L('A3 · Скрыть рецепт и потерять доступ', 'A3 · Hiding a recipe and losing access'), L('Пункт меню виден, только если рецепты кому-то открыты или этот рецепт уже скрыт.', 'The menu item appears only if your recipes are open to someone or this one is already hidden.'), [
  P(over(recipe({ own: 1, r: REC.curry() }), menuSheet(0)), L('Меню автора', 'Author’s menu'), L('без вопроса: действие можно отменить', 'no question asked: it can be undone')),
  P(recipe({ own: 1, hid: 1, r: REC.curry() }) + toast(L('Рецепт скрыт от других', 'Recipe hidden from others'), T.undo()), L('Скрыт', 'Hidden'), L('пометка в рецепте и в списке', 'marked in the recipe and the list')),
  P(recScr({ nochips: 1, rows: [{ ...REC.curry(), hid: 1 }, REC.syr(), REC.oat()] }), L('В списке автора', 'In the author’s list'), L('другим рецепт не виден', 'others don’t see the recipe')),
  P(over(rB, logSheet({ top: goneBan(L('Порцию можно записать по уже загруженным данным.', 'You can still log this serving from the data already loaded.')) })), L('Исчез во время записи', 'Gone while logging'), L('введённое не теряется', 'nothing you entered is lost')),
  P(`<div class="scroll">${nav()}<div class="empty"><span class="empty__i">${I.book}</span><h2>${L('Рецепт недоступен', 'Recipe unavailable')}</h2><p>${L('Его больше нет или он закрыт для вас. Записи в дневнике остались.', 'It’s gone or no longer open to you. Your diary entries are still there.')}</p>${btn(L('К рецептам', 'Back to recipes'), 'btn--tonal')}</div></div>${tabbar(4)}`, L('По старой ссылке', 'From an old link'), L('один текст для удалённого, скрытого и закрытого', 'the same text for deleted, hidden and closed')),
])}

<h2 class="part">${L('Часть B. Холодильник', 'Part B. Fridge')}</h2>
${sec('b-access', L('B1 · Доступ «Холодильник»', 'B1 · Fridge access'), L('Про остаток предупреждаем обоих: владельца до включения, второго в «Людях».', 'Both are told about leftovers: the owner before turning it on, the other person in People.'), [
  P(over(pS, openFr()), L('До включения', 'Before turning on'), L('жёлтым выделено главное предупреждение', 'the key warning is highlighted')),
  P(pOn, L('Включено', 'On'), L('оба доступа независимы', 'the two are independent')),
  P(over(pGot, gotSheet('fr')), L('У получателя', 'The recipient'), L('предупреждение об остатке и отказ', 'the leftovers warning and opting out')),
])}
${sec('b-fridge', L('B2 · Общий список', 'B2 · The shared list'), L('Кнопки «Мой» и имя стоят там же, где отбор рецептов. Выбор запоминается и действует во всём приложении.', 'Mine and the name sit where the recipe filter is. The choice is remembered and applies across the app.'), [
  P(fA, L(`Открыт «${AN}»`, `${AN}’s fridge open`), L('имя стоит только у того, что добавили не вы', 'a name appears only on what you didn’t add'), 'tall'),
  P(frScr({ nochips: 1, tog: together(SN, 1), ready: readyList({ mine: 1 }), its: [F.milk(''), F.egg(SN), F.beet(''), F.pot('')], move: '' }), L('У владельца', 'The owner'), L('видно, кто ещё ведёт холодильник; строка ведёт в «Люди»', 'shows who else runs it; the row leads to People')),
  P(frScr({ nochips: 1, noready: 1, its: [F.apple(''), F.rice(''), F.cream('')], move: '' }), L('Никто не делится', 'No one shares'), L('экран прежний', 'the screen is unchanged')),
  P(frScr({ sel: '', noready: 1, top: mutual(), its: [F.apple(''), F.rice(''), F.cream('')], move: '' }), L('Открыли друг другу', 'Both shared'), L('подсказка один раз, сама ничего не объединяет', 'a one-time hint, nothing merges by itself')),
  P(over(fA, moveSheet()), L('Перенос', 'Moving'), L('видно, сколько уйдёт и что изменится', 'shows what moves and what changes')),
  P(frScr({ its: [F.apple(''), F.rice(''), ...A5()], plus: 4, move: '' }) + toast(`${L('Перенесено', 'Moved')}: ${items(6)}, ${dishesN(1)}`, T.undo()), L('Перенесли', 'Moved'), L('строка переноса исчезает: переносить нечего', 'the move row goes away: nothing left to move')),
  P(over(fA, moveSheet({ full: 1 })), L('Не помещается', 'Doesn’t fit'), L('переносится всё или ничего', 'all or nothing')),
  P(over(fA, itemSheet()), L('Продукт', 'Item'), L('кто добавил: строкой под количеством', 'who added it: a line under the amount')),
  P(over(fA, conflict(L('Молоко', 'Milk'), `400${NB}${L('мл', 'ml')}`, `800${NB}${L('мл', 'ml')}`)), L('Правку опередили', 'Someone was faster'), L('появляется после «Сохранить»; выбрано новое значение, кто менял не пишем', 'appears after Save; the new value is preselected, we don’t say who')),
  P(frScr({ its: A5().slice(1) }) + toast(`${L('Убрано', 'Removed')}: ${L('Молоко', 'Milk')}`, T.undo()), L('Убрали продукт', 'Item removed'), L('«Отменить» возвращает прежнее количество', 'Undo brings back the amount')),
])}
${sec('b-cook', L('B3 · Готовка и общий остаток', 'B3 · Cooking and shared leftovers'), L('Холодильник назван везде, где из него берут или кладут. Строка выбора есть, только если холодильников больше одного.', 'The fridge is named wherever something is taken or put. The picker row appears only when there’s more than one.'), [
  P(today(), L('«Сегодня»', 'Today'), L('в заголовке видно, чей холодильник', 'the title says whose fridge it is')),
  P(over(today(), logSheet({ left: L(`останется ${gr(900)}`, `will be ${gr(900)}`) })), T.log(), L('как сейчас: 2 касания', 'as now: 2 taps')),
  P(over(today(), readyMenu()), L('Действия с блюдом', 'Dish actions'), L('«Открыть рецепт» есть только при доступе к нему', 'Open recipe appears only if you have access')),
  P(over(today(), conflict(REC.bor().t, gr(500), gr(900))), L('Остаток изменился', 'Leftovers changed'), L('тот же лист, что у продукта', 'the same sheet as for an item')),
  P(over(rB, finish()), L('«Приготовил»', 'Cooked'), L('куда положим и кто увидит', 'where it goes and who sees it')),
  P(over(rB, pickFr(ANYA())), L('Выбор холодильника', 'Picking a fridge'), L('один и тот же лист во всех местах', 'the same sheet everywhere')),
  P(over(recipe({ own: 1, hid: 1, r: REC.curry() }), finish({ hid: 1 })), L('Рецепт скрыт', 'Hidden recipe'), L('остаток выключен, пока не решите сами', 'leftovers stay off until you decide')),
  P(over(rB, writeoff({ top: banner('warn', I.warn, L(`Этот рецепт уже списали: ${AN}, сегодня в ${tm(18, 40)}. Возможно, это та же готовка.`, `This recipe was already used up: ${AN}, today at ${tm(18, 40)}. It may be the same cooking.`)) })), L('Повторное списание', 'Used up twice'), L('предупреждаем, но не мешаем', 'a warning, not a block')),
  P(over(rB, writeoff({ b: L('Списать 2 продукта', 'Use up 2 items'), top: banner('', I.info, L('Холодильник изменился, проверьте список.', 'The fridge has changed, check the list.')), rows: (g => wo(`${g[0][0]} · ${gr(300)}`, L(`Было меньше — останется ${gr(0)}`, `You had less — will be ${gr(0)}`), gr(200), 1) + wo(`${g[1][0]} · ${gr(250)}`, L('Уже убрали из холодильника', 'Already removed from the fridge'), '', 1) + wo(`${g[2][0]} · ${gr(300)}`, L('Теперь в штуках: укажите сколько', 'Now in pieces: enter how many'), `—${NB}${L('шт', 'pcs')}`, 1) + wo(`${g[3][0]} · ${gr(150)}`, have(g[3][0], gr(500)), gr(150)))(ING()) })), L('Список изменился по ходу', 'The list changed meanwhile'), L('остальное списывается, непонятное ждёт вас', 'the rest is used up, unclear items wait for you')),
  P(over(fA, history()), L('Готовка за 7 дней', 'Cooking, last 7 days'), L('«Готовка» вместо названия, если рецепт вам не открыт', '“Cooking” replaces the name when the recipe isn’t open to you')),
  P(over(fA, ideas()), L('Идеи блюд', 'Meal ideas'), L('видно, чей холодильник, и его можно сменить', 'shows whose fridge and lets you switch')),
])}
${sec('b-end', L('B4 · Доступ закончился', 'B4 · When access ends'), L('Один лист для трёх случаев. Показываем, что останется у каждого, до подтверждения.', 'One sheet for three cases. Before confirming, it shows what each person keeps.'), [
  P(over(pOn, endFr('own')), L('Закрывает владелец', 'The owner closes'), L('ничего не пропадает', 'nothing is lost')),
  P(over(pGot, endFr('guest')), L('Отказывается второй', 'The other person leaves'), L('те же последствия', 'the same outcome')),
  P(over(pOn, endFr('link')), L('Удаление связи', 'Removing the connection'), L('закрывает всё в обе стороны', 'closes everything both ways')),
  P(over(pOn, endFr('own', { p: 0, d: 0 })), L('Второй ничего не добавлял', 'They added nothing'), L('без лишних объяснений', 'no extra explanation')),
  P(frScr({ sel: '', nochips: 1, top: endedBan(1), ready: readyList({ f: '', rows: [ready(REC.curry().t, 600, TOD(), { i: 'poultry' })] }), its: [F.egg(''), F.cheese(''), F.apple(''), F.rice('')], move: '' }), L('У второго после закрытия', 'The other person afterwards'), L('открыт «Мой», сообщение до «Понятно»', 'Mine is open, the message stays until Got it')),
])}
<h2 class="part">${L('Для обеих частей', 'For both parts')}</h2>
${sec('states', L('Нет сети, ошибки, пусто', 'Offline, errors, empty'), L('Без сети чужое читается и порция записывается. Остальное ждёт сети, в очередь не ставится.', 'Offline you can read and log servings. Everything else waits for a connection and isn’t queued.'), [
  P(person({ off: 1, rec: 1, fr: 1 }), L('Доступы офлайн', 'Access offline'), L('видны, но не меняются', 'visible but locked')),
  P(recipe({ off: 1, save: 'off' }), L('Чужой рецепт офлайн', 'Their recipe offline'), L('порция доступна', 'servings work')),
  P(frScr({ off: 1, top: banner('warn', I.off, L(`Холодильник на ${tm(14, 20)}, правка — когда появится сеть`, `Fridge as of ${tm(14, 20)}, editing when you’re back online`)), move: list('', act(I.move, L('Перенести моё сюда', 'Move mine here'), L('Нужна сеть', 'Needs a connection'), '', 'aria-disabled="true"')) }), L('Холодильник офлайн', 'Fridge offline'), L('время последнего обновления', 'the time of the last update')),
  P(over(today({ off: 1 }), logSheet({ left: L(`останется ${gr(900)}`, `will be ${gr(900)}`), note: L('Нет сети. Порция запишется сейчас, общий остаток уточнится позже.', 'You’re offline. The serving is logged now, the shared leftovers update later.') })), L('Порция офлайн', 'Serving offline'), L('запись в дневнике не меняется, даже если еды было меньше', 'your diary entry stays even if there was less food')),
  P(frScr({ body: emptyFr(1) }), L('Чужой пуст', 'Their fridge is empty'), L('можно добавить или перенести своё', 'add items or move yours')),
  P(frScr({ body: loading() }), L('Первая загрузка', 'First load'), L('дальше список берётся с устройства', 'after that the list comes from the device')),
  P(frScr({ body: list('', `<div class="row"><span class="row__m">${L('Не удалось загрузить холодильник', 'Couldn’t load the fridge')}</span></div>` + act(I.undo, L('Повторить', 'Try again'), '', '')) }), L('Ошибка загрузки', 'Load error'), L('«Мой» остаётся доступен', 'Mine still works')),
  P(over(pS, openFr().replace('<div class="foot">', `${banner('err', I.warn, L('Не получилось открыть доступ. Ничего не изменилось.', 'Couldn’t open access. Nothing changed.'))}<div class="foot">`)), L('Доступ не сохранился', 'Access not saved'), L('лист остаётся, кнопка та же', 'the sheet stays, same button')),
  P(over(fA, moveSheet().replace('<div class="foot">', `${banner('err', I.warn, L('Не получилось перенести. Всё осталось в вашем холодильнике.', 'Couldn’t move. Everything is still in your fridge.'))}<div class="foot">`)), L('Перенос не удался', 'Move failed'), L('всё на прежнем месте', 'everything is where it was')),
  P(person({ demo: 1, off: 0 }).replace(/class="switch"/g, 'class="switch" disabled'), L('Демо', 'Demo'), L('переключатели недоступны, причина рядом', 'switches are locked, the reason is next to them')),
])}
${sec('edge', L('Длинные названия, 320 px, крупный шрифт', 'Long names, 320 px, large text'), L('Название из 80 знаков, слово из 40 без пробелов, имя из 53 знаков, 5 цифр ккал, 4 цифры граммов, шесть человек.', 'An 80-character name, a 40-character word, a 50-character person name, 5-digit kcal, 4-digit grams, six people.'), [
  P(recScr({ rows: longR, ppl: [[LG, 1000], [AN, 4]] }), '320 px', L('имя в кнопке обрезается, число остаётся', 'the chip name is cut, the number stays'), 'w320 tall'),
  P(frScr({ its: longF, ready: longReady(), ppl: [LG, AN], sel: LG, plus: 994 }), '320 px', T.fr(), 'w320 tall'),
  P(recipe({ r: { t: LONG80(), k: 12480, s: 99999, g: 9999, i: 'vegetables', a: LG, m: { p: 9999, f: 9999, c: 9999 } }, diet: 1 }), '320 px', L('чужой рецепт', 'someone else’s recipe'), 'w320 tall'),
  P(over(person({ name: LG, rec: 1, fr: 1 }), openFr(LG)), L('320 px, крупный шрифт', '320 px, large text'), L('лист прокручивается', 'the sheet scrolls'), 'w320 xl tall'),
  P(over(pOn, endFr('own', { name: LG, p: 999, P: 1000, d: 12, D: 24 })), L('320 px, крупный шрифт', '320 px, large text'), L('стороны встают друг под друга', 'the two sides stack'), 'w320 xl tall'),
  P(frScr({ its: longF, ready: longReady(), ppl: many, sel: LG }), L('Крупный шрифт, шесть человек', 'Large text, six people'), L('кнопки переносятся', 'chips wrap'), 'xl tall'),
  P(over(fA, conflict(LONG80(), gr(9999), gr(1250))), L('Крупный шрифт', 'Large text'), L('правку опередили', 'someone was faster'), 'xl'),
  P(over(rB, writeoff({ f: LG, b: L('Списать 1 продукт', 'Use up 1 item'), rows: wo(`${WORD40()} · ${gr(9999)}`, have(LONG80(), gr(9999)), gr(9999)) + wo(`${LONG80()} · ${gr(300)}`, L('Уже убрали из холодильника', 'Already removed from the fridge'), '', 1) })), '320 px', L('списание', 'using up'), 'w320 tall'),
])}
${sec('desktop', L('Компьютер', 'Desktop'), L('Те же части в раскладке, которая есть сейчас: рецепт в три колонки, холодильник в две, листы становятся окнами.', 'The same parts in today’s layout: the recipe in three columns, the fridge in two, sheets become dialogs.'), [
  desk(3, recScr({ desk: btn(I.plus + L('Добавить рецепт', 'Add a recipe'), 'btn--sm btn--primary'), rows: [REC.curry(), REC.bor(), REC.syr(), REC.pasta()] }).replace('class="scroll"', 'class="scroll" style="padding:0"'), '', cap(T.rec(), L('отбор под переключателем разделов', 'the filter sits under the section switch'))),
  desk(3, recipe({ desk: 1, diet: 1 }), '', cap(L('Чужой рецепт', 'Someone else’s recipe'), L('автор под названием', 'the author under the name'))),
  desk(3, `${kTop(1, { desk: `<div class="acts2">${btn(I.spark + L('Придумать', 'Ideas'), 'btn--sm btn--tonal')}${btn(I.plus + L('Добавить продукт', 'Add an item'), 'btn--sm btn--primary')}</div>` })}${frChips(AN)}<div class="d2"><div>${list(`${L('Дома', 'At home')} · 14`, A5().map(itRow).join(''))}</div><div>${readyList()}${moveRow()}${HIST()}</div></div>`, '', cap(T.fr(), L('слева продукты, справа готовое и перенос', 'items on the left, cooked dishes and moving on the right'))),
  desk(5, person({ desk: 1, rec: 1, fr: 1 }).replace('class="scroll"', 'class="scroll" style="padding:0"'), `<div class="dim"></div>${endFr('own')}`, cap(L('Закрытие доступа', 'Closing access'), L('Esc и «Отмена» ничего не меняют', 'Esc and Cancel change nothing'))),
])}
<section id="spec"><h2 class="doc-h2">${L('Правила для разработки', 'Rules for development')}</h2>${spec([
  L('Имя человека не склоняется и стоит отдельно: «Кто добавил: Аня», «Холодильник: Аня». Глаголов в прошедшем времени рядом с именем нет.', 'A person’s name stands on its own: “Added by: Alex”, “Fridge: Alex”. No gendered wording next to a name.'),
  L('Подпись «чужое»: значок людей и имя в строке под названием. Диктор читает «Автор: …» или «Кто добавил: …». Если связи с человеком нет, строки с именем нет.', 'The “not yours” mark: a people icon and the name under the title. Screen readers say “Author: …” or “Added by: …”. With no connection there is no name line.'),
  L('Рецепты: «Все», «Можно приготовить», «Мои», затем люди по алфавиту. Человек без видимых рецептов не показывается. Кнопок нет, если чужих рецептов нет.', 'Recipes: All, Can cook, Mine, then people alphabetically. A person with no visible recipes isn’t listed. No chips when there are no shared recipes (Can cook keeps its current behavior).'),
  L('Холодильник: «Мой», затем люди. Если свой пуст, а чужой один, сразу открыт чужой.', 'Fridge: Mine, then people. If yours is empty and there is exactly one other, it opens first.'),
  L('«Готовое» при общем холодильнике стоит первым и во вкладке «Холодильник». На «Сегодня» и в «Рецептах» остаётся на прежних местах, к заголовку добавляется имя.', 'With a shared fridge, Cooked is also shown first on the Fridge tab. On Today and in Recipes it stays where it is, with the name added to the title.'),
  L('Переключатель не меняется, пока человек не подтвердил в листе. Пока идёт запрос, кнопка листа занята. При ошибке лист остаётся.', 'The switch doesn’t move until the sheet is confirmed. The sheet button shows progress; on error the sheet stays open.'),
  L('После «Сохранить» с чужой правкой открывается лист выбора. Он один для продукта и для остатка. Кто и когда менял, не пишем: иначе по остатку видно чужую порцию.', 'If someone changed the value first, Save opens the choice sheet. It’s the same for items and leftovers. We don’t say who or when: for leftovers that would reveal a serving.'),
  L('Сообщения с «Отменить» живут 6 секунд: убрали продукт, перенесли, скрыли рецепт, выбросили остаток.', 'Toasts with Undo stay for 6 seconds: item removed, moved, recipe hidden, leftovers thrown out.'),
  L('Новых токенов нет. Зоны нажатия от 44 px, листы ловят фокус и возвращают его на строку, с которой открыты.', 'No new tokens. Tap targets are at least 44 px; sheets trap focus and return it to the row that opened them.')])}</section>`;
  drawDemo();
  const bar = document.querySelector('.pv-bar');
  if (bar && !bar.querySelector('.lang-bar')) {
    const seg = document.createElement('div'); seg.className = 'pv-seg lang-bar'; seg.innerHTML = '<button data-l="ru">RU</button><button data-l="en">EN</button>';
    seg.addEventListener('click', e => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem(KEY, l); } catch (er) {} render(); }); bar.appendChild(seg);
  }
  document.querySelectorAll('.lang-bar button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
