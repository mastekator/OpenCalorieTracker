/* Live phones. A phone: { rows, saved, toast }. A row: { name, ill, g, given, est, rec, pots, pot, on, q, chosen, hint }.
 * A pot: { when, avail (left without this row), serving, per, whose }. `act` changes the state, `draw` renders shipped class names. */
const Q = new URLSearchParams(location.search);
let lang = Q.get('lang'); try { lang = lang || localStorage.getItem('oct-preview-lang'); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru'; document.documentElement.lang = lang;
const EN = lang === 'en', L = (r, e) => (EN ? e : r), NB = '\u00a0';
const esc = s => String(s).replace(/[&<"]/g, m => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[m]));
/* Strings of OCT-1563 and shipped ones. */
const MORE = {
  'ready.row.title': ['Из готового · {when}', 'From cooked · {when}'], 'ready.row.a11y': ['Из готового, {when}: {name}', 'From cooked, {when}: {name}'],
  'ready.row.on': ['Вычитаем {g}. Остаётся {left}.', 'Uses {g}. Left: {left}.'], 'ready.row.on_last': ['Вычитаем {g}. Ничего не остаётся.', 'Uses {g}. Nothing left.'],
  'ready.row.over': ['Больше, чем осталось ({left}). Блюдо закончится.', 'More than is left ({left}). The dish will be finished.'],
  'ready.row.off': ['Не вычитаем. В готовом {left}.', 'Not used. Left: {left}.'], 'fridge.history.whose': ['Холодильник: {name}', 'Fridge: {name}'],
};
const T = (k, v = {}) => (MORE[k]?.[EN ? 1 : 0] ?? COPY.find(x => x[0] === k)[EN ? 2 : 1]).replace(/\{(\w+)\}/g, (_, x) => v[x]).replace(/ —/g, `${NB}—`);
const num = n => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(n), R = Math.round;
const kc = n => `${num(R(n))}${NB}${L('ккал', 'kcal')}`, gr = n => `${num(R(n))}${NB}${L('г', 'g')}`;
const P = {
  pot: '<path d="M2 12h20M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8M4 8l16-4M8.86 6.78l-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8"/>',
  hat: '<path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z"/><path d="M6 17h12"/>',
  spark: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', check: '<path d="M20 6 9 17l-5-5"/>', minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>',
  pencil: '<path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5zM15 5l4 4"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
};
const I = k => `<svg class="lucide" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const illo = (id, st = '') => `<span class="dish-illo" aria-hidden="true" ${st}><svg viewBox="0 0 48 48"><use href="#illo-${id}"/></svg></span>`;
const btn = (label, a, v = 'primary', small) => `<button type="button" class="button button--${v}${small ? ' button--small' : ''}" data-a="${a}">${label}</button>`;
const badge = (ic, t, tone = 'neutral') => `<span class="badge badge--${tone}">${ic ? I(ic) : ''}<span>${t}</span></span>`;

const PILAF = L('Плов с курицей', 'Chicken pilaf'), ANNA = L('Аня', 'Anna'), TODAY = L('сегодня', 'today'), YEST = L('вчера', 'yesterday'), D30 = L(`30${NB}дек.`, `Dec${NB}30`);
const N80 = L('Плов с курицей, барбарисом, нутом, сладкой морковью и чесноком по-домашнему, остр', 'Chicken pilaf with barberries, chickpeas, sweet carrots and whole garlic, homemade').slice(0, 80);
const W40 = L('Преображенсковоскресенскорождественскоеы', 'Featherstonehaughcholmondeleywolfeschleg').slice(0, 40);
const LONGMAN = L('Александра-Константина Преображенская-Воскресенская и вся её большая семья из Томска', 'Alexandra-Konstantina Featherstonehaugh-Cholmondeley and the whole family in Leeds').slice(0, 80);
const per = (k, p, f, c) => ({ k, p, f, c }), EST = per(142, 6, 5, 18), REC = per(166, 8.4, 6.2, 19), COOKED = per(158, 8, 5.9, 18.1);
const pot = (o = {}) => ({ when: YEST, avail: 3400, serving: 350, per: COOKED, ...o });
const row = (o = {}) => ({ name: PILAF, ill: 'grains', g: 535, given: 0, est: EST, rec: null, pots: [pot()], pot: 0, on: false, ...o });
const mine = (o = {}) => row({ rec: REC, on: true, ...o });
const ask = (o = {}) => ({ q: [[L('Мой плов', 'My pilaf'), 1], [L('Обычный плов', 'Regular pilaf')], [L('Рис с курицей', 'Rice with chicken')]], guess: 1, ...o });
const TEA = () => ({ name: L('Помидор', 'Tomato'), ill: 'salad-tomato', g: 120, given: 0, est: per(18, .9, .2, 3.9), rec: null, pots: [] });

/* ADR-0095 §2: the oldest pot with enough for the portion, else the one with the most left. */
const pick = r => { const need = r.g + r.given, i = r.pots.findIndex(p => p.avail >= need); return i >= 0 ? i : r.pots.reduce((b, p, j) => (p.avail > r.pots[b].avail ? j : b), 0); };
const cur = r => r.on ? r.pots[r.pot].per : r.rec || r.est, val = (r, k) => R(cur(r)[k] * r.g / 100);
const left = (n, s) => { const w = gr(n); if (!s) return w; const q = R(n / s * 2) / 2; if (q < .5) return `<${NB}½${NB}${L('порции', 'serving')}${NB}· ${w}`;
  const f = new Intl.PluralRules(lang).select(q); return `≈${NB}${num(q)}${NB}${L({ one: 'порция', few: 'порции', many: 'порций', other: 'порции' }[f], f === 'one' ? 'serving' : 'servings')}${NB}· ${w}`; };
function note(r, saved) {
  const p = r.pots[r.pot], use = r.g + r.given, rest = Math.max(0, p.avail - use), v = { g: gr(use), left: left(rest, p.serving) };
  if (!r.on) return [T('ready.row.off', { left: left(p.avail, p.serving) })];
  if (use > p.avail && !saved) return [T('ready.row.over', { left: left(p.avail, p.serving) }), 1];
  return [T(`ready.row.on${rest ? '' : '_last'}${r.given ? '_given' : ''}`, v)];
}
/* NEW */
function readySwitch(r, i, id, saved) {
  if (!r.rec || !r.pots.length) return '';
  const p = r.pots[r.pot], [text, over] = note(r, saved), s = `${id}-sw${i}`;
  return `<div class="ready-switch"><label class="ready-switch__text" for="${s}"><span class="ready-switch__title">${I('pot')}<span>${T('ready.row.title', { when: p.when })}</span></span><span id="${s}n">${p.whose ? `<span class="ready-switch__note ready-switch__note--whose" style="display:block">${T('fridge.history.whose', { name: esc(p.whose) })}</span>` : ''}<span class="ready-switch__note${over ? ' ready-switch__note--over' : ''}" style="display:block">${text}</span></span></label><button type="button" id="${s}" role="switch" aria-checked="${!!r.on}" aria-label="${esc(T('ready.row.a11y', { when: p.when, name: r.name }))}" aria-describedby="${s}n" class="switch" data-a="sw:${i}"></button></div>`;
}
/* NEW: an answer says whose it is. o: { t, by: own | other | ready, per, who, when, pot } */
const per100 = p => `${num(p.k)}${NB}${L('ккал/100', 'kcal/100')}${NB}${L('г', 'g')}`;
const option = o => {
  const v = { name: o.t, person: o.who, when: o.when, per100: per100(o.per || REC) };
  if (o.by === 'own') return { icon: 'hat', hint: [T('edit.question.recipe_own', v)], say: T('edit.question.recipe_own_label', v) };
  if (o.by === 'other') return { icon: 'hat', hint: [T('edit.question.recipe_by', v)], say: T('edit.question.recipe_by_label', v) };
  if (o.by === 'ready') return { icon: 'pot', hint: [T('edit.question.ready', v), ...(o.who ? [T('fridge.history.whose', { name: o.who })] : [])], say: T(`edit.question.ready${o.who ? '_whose' : ''}_label`, v) };
  return o.photo ? { hint: [L('По фото', 'From the photo')], say: `${o.t}, ${L('по фото', 'from the photo')}` } : { say: o.guess ? L(`${o.t}, предположение ИИ`, `${o.t}, AI guess`) : '' };
};
const question = (r, i) => { if (!r.q) return ''; const on = r.chosen ?? r.q.findIndex(o => o.guess), id = `q${r.uid}`;
  return `<div class="ai-question"><p class="ai-question__text" id="${id}">${I('spark').replace('lucide"', 'lucide ai-question__icon"')}<span><span class="ai-question__label">${L('ИИ сомневается:', 'Not sure:')}</span> ${r.ask || L('что это?', 'what is it?')}</span></p><div class="ai-question__chips" role="radiogroup" aria-labelledby="${id}">${r.q.map((o, n) => { const x = option(o), c = n === on; return `<button type="button" role="radio" aria-checked="${c}" tabindex="${c ? 0 : -1}" class="ai-question__chip"${x.say ? ` aria-label="${esc(x.say)}"` : ''} data-a="ans:${i}:${n}">${c ? I('check') : x.icon ? I(x.icon) : ''}${x.hint ? `<span class="ai-question__recipe">${esc(o.t)}${x.hint.map(h => `<span class="ai-question__hint">${esc(h)}</span>`).join('')}</span>` : esc(o.t)}</button>`; }).join('')}<button type="button" class="ai-question__chip ai-question__chip--other" data-a="none">${L('Другое…', 'Other…')}</button></div></div>`; };
/* The shipped dish with parts, folded. Its question goes when a recipe or a cooked dish replaces the parts with one row. */
const group = (r, i) => `<li><div class="dish-row-swipe dish-group-swipe"><div class="dish-row dish-group"><div class="dish-group__top"><span class="dish-row__illo">${illo(r.ill)}</span><div class="dish-row__head"><button type="button" class="dish-group__toggle" aria-expanded="false" data-a="none"><span class="dish-group__name">${esc(r.name)}</span></button><span class="dish-row__kcal tabular-nums">${kc(val(r, 'k'))}</span></div><div class="dish-group__facts"><div class="dish-row__meta"><span class="tabular-nums">${gr(r.g)}${NB}· ${L(`3${NB}части`, `3${NB}parts`)}</span></div></div></div></div></div><div class="dish-row__extra">${question(r, i)}</div></li>`;
const hint = (r, i) => !r.hint ? '' : `<div class="history-hint"><p class="history-hint__text tabular-nums">${illo(r.ill, 'style="--dish-illo-size: var(--hint-illo-size)"')}<span>${L('Ваш рецепт:', 'Your recipe:')} <strong>${esc(r.name)}</strong> · ${num(REC.k)}${NB}${L('ккал/100', 'kcal/100')}${NB}${L('г', 'g')}</span></p><div class="history-hint__actions">${btn(L('Взять из рецепта', 'Use the recipe'), `take:${i}`, 'plain', 1)}<span class="history-hint__keep">${btn(L('Оставить оценку', 'Keep estimate'), `keep:${i}`, 'plain', 1)}</span></div></div>`;
/* The shipped «from cooked» badge goes: the switch says it. Without a switch it stays (the pot was thrown out). */
const src = r => !r.rec ? '' : r.orphan ? badge('pot', L('из готового', 'from cooked')) : r.on ? '' : badge('hat', L('рецепт', 'recipe'));
const dishRow = (r, i, id, saved) => {  const extra = question(r, i) + readySwitch(r, i, id, saved);
  return `<li><div class="dish-row-swipe"><div class="dish-row dish-row--illo"><span class="dish-row__illo">${illo(r.ill)}</span><div class="dish-row__head"><button type="button" class="dish-row__name" tabindex="-1" data-a="none">${esc(r.name)}</button><span class="dish-row__kcal tabular-nums">${kc(val(r, 'k'))}</span></div><div class="dish-row__meta">${src(r)}<span class="tabular-nums">${L('Б', 'P')} ${num(val(r, 'p'))} · ${L('Ж', 'F')} ${num(val(r, 'f'))} · ${L('У', 'C')} ${num(val(r, 'c'))}</span></div><div class="dish-row__weight"><div class="dish-row__weight-main"><div class="stepper"><div class="stepper__row"><button type="button" class="stepper__button" aria-label="${L('Меньше', 'Less')}: ${esc(r.name)}" data-a="g:${i}:-10">${I('minus')}</button><label class="stepper__box"><input class="stepper__input tabular-nums" inputmode="numeric" aria-label="${L('Вес', 'Weight')}: ${esc(r.name)}" data-g="${i}" value="${R(r.g)}"><span class="stepper__unit" aria-hidden="true">${L('г', 'g')}</span></label><button type="button" class="stepper__button" aria-label="${L('Больше', 'More')}: ${esc(r.name)}" data-a="g:${i}:10">${I('plus')}</button></div></div></div><button type="button" class="dish-row__edit" aria-label="${L('Изменить', 'Edit')}: ${esc(r.name)}" data-a="none">${I('pencil')}</button></div></div><button type="button" class="dish-row__delete" tabindex="-1" aria-label="${L('Удалить', 'Delete')}: ${esc(r.name)}" data-a="none">${I('trash')}<span class="dish-row__delete-text">${L('Удалить', 'Delete')}</span></button></div>${extra ? `<div class="dish-row__extra">${extra}</div>` : ''}${hint(r, i)}</li>`; };
const shared = S => !S.split ? '' : `<section class="list"><h2 class="list__title">${L('Разделено', 'Shared')}</h2><ul class="list__rows"><li class="split-list__item"><span class="person-mark" aria-hidden="true">${ANNA[0]}</span><div class="split-list__main"><p class="split-list__name">${ANNA}</p><p class="split-list__note">${PILAF} · ${L(`отдано 1${NB}из${NB}3${NB}долей`, `gave 1${NB}of${NB}3${NB}shares`)}</p>${badge('check', L('Принято', 'Accepted'), 'ok')}</div></li></ul></section>`;
const all = (S, k) => S.rows.reduce((n, r) => n + val(r, k), 0);
const screen = (S, id) => `<div class="meal-edit"><div class="meal-edit__window"><header class="navbar"><div class="navbar__bar"><div class="navbar__start"><button type="button" class="navbar__action" data-a="none" aria-label="${L('Закрыть', 'Close')}">${I('x')}</button></div><h3 class="navbar__title">${L('Завтрак', 'Breakfast')}</h3><div class="navbar__end"></div></div></header><div class="meal-edit__body"><aside class="meal-edit__summary"><div class="meal-edit__total tabular-nums"><p class="meal-edit__kcal">${num(all(S, 'k'))} <span class="meal-edit__unit">${L('ккал', 'kcal')}</span></p><p class="meal-edit__macros">${[['protein', 'p', L('Белки', 'Protein')], ['fat', 'f', L('Жиры', 'Fat')], ['carbs', 'c', L('Углеводы', 'Carbs')]].map(([m, k, l]) => `<span><i class="meal-edit__dot meal-edit__dot--${m}" aria-hidden="true"></i>${l} ${num(all(S, k))} ${L('г', 'g')}</span>`).join('')}</p></div></aside><div class="meal-edit__main">${shared(S)}<ul class="meal-edit__list">${S.rows.map((r, i) => r.parts ? group(r, i) : dishRow(r, i, id, S.saved)).join('')}</ul></div></div>${S.foot ? `<footer class="meal-edit__footer"><div class="meal-edit__actions button-row">${btn(S.saved ? L('Сохранено', 'Saved') : L('Сохранить', 'Save'), 'save')}</div></footer>` : ''}</div></div>`;
/* Picking an answer. A recipe opened by someone else gives its numbers and no link; a cooked dish comes off its leftovers. */
const take = (r, n) => { const o = r.q[n]; r.chosen = n; r.name = o.t; r.rec = o.by ? o.per || REC : null; r.pots = o.pot ? [o.pot] : []; r.pot = 0; r.on = !!o.pot; };
const phones = {};
const draw = id => { const S = phones[id], el = document.getElementById(id), y = el.querySelector('.meal-edit__body')?.scrollTop;
  el.innerHTML = `${el.matches('.desk,.short') ? '' : '<div class="sbar" aria-hidden="true"><span>09:12</span><span>100%</span></div>'}${screen(S, id)}`; if (y) el.querySelector('.meal-edit__body').scrollTop = y; if (id === 'live') side(); };
const phone = (id, cap, S, cls = '') => { phones[id] = S; const w = cls.includes('w320') ? 'w320' : cls.includes('desk') ? 'wdesk' : ''; return `<figure class="${w}">${cap ? `<figcaption>${cap}</figcaption>` : ''}<div class="phone ${cls.replace('w320', '')}" id="${id}"></div></figure>`; };
function act(id, a) { const S = phones[id], [k, i, v] = a.split(':'), r = S.rows[+i]; let f = `[data-a="${a}"]`; if (k === 'none') return;
  if (k !== 'save') S.saved = false;
  if (k === 'sw') { r.on = !r.on; f = `#${id}-sw${i}`; }
  if (k === 'ans') { take(r, +v); if (r.parts && r.q[+v].by) { r.parts = 0; r.q = null; f = r.pots.length ? `#${id}-sw${i}` : '.dish-row__edit'; } }
  if (k === 'take') { r.hint = 0; r.rec = REC; r.on = !!r.pots.length; if (r.on) { r.pot = pick(r); f = `#${id}-sw${i}`; } }
  if (k === 'keep') { r.hint = 0; f = '.dish-row__edit'; }
  if (k === 'g') r.g = Math.max(1, r.g + +v);
  if (k === 'save') S.saved = true;
  draw(id); document.querySelector(`#${id} ${f}`)?.focus({ preventScroll: true }); }

let uid = 0;
const HERS = per(181, 9.1, 7.4, 19.5), RICE = L('Рис с мясом', 'Rice with meat'), BEEF = L('Плов с говядиной', 'Beef pilaf'), TASH = L('Плов по-ташкентски', 'Tashkent pilaf');
const guess = (t, o = {}) => ({ t, guess: 1, ...o }), own = (t = PILAF, o = {}) => ({ t, by: 'own', per: REC, ...o }), other = (t = TASH, who = ANNA, o = {}) => ({ t, by: 'other', per: HERS, who, ...o });
const ready = (t = PILAF, who, o = {}) => ({ t, by: 'ready', who, when: YEST, per: COOKED, pot: pot({ whose: who, ...o }), ...o });
const asks = (q, n, o = {}) => { const r = row({ q, name: q.find(x => x.guess).t, pots: [], uid: ++uid, ask: L('какой это плов?', 'which pilaf is it?'), ...o }); if (n !== undefined) { take(r, n); if (r.parts) { r.parts = 0; r.q = null; } } return r; };
const SETS = {
  recipe: () => [guess(BEEF), other(), { t: RICE }], ready: () => [guess(BEEF), ready(PILAF, ANNA), { t: RICE }],
  same: () => [guess(BEEF), own(), ready(PILAF, ANNA)], mine: () => [guess(BEEF), ready(), { t: RICE }], all: () => [guess(BEEF), own(), ready(L('Плов с нутом', 'Chickpea pilaf'), ANNA), other()],
};
const whole = (q, n) => asks(q, n, { parts: 1, name: L('Рис с курицей и морковью', 'Rice with chicken and carrots'), ask: L('Что это?', 'What is it?') });
const WHOLE = () => [guess(L('Рис с курицей и морковью', 'Rice with chicken and carrots')), own(), ready(PILAF, ANNA), other()];
let start = 'same';
const live = () => ({ foot: 1, rows: [start === 'whole' ? whole(WHOLE()) : asks(SETS[start]()), TEA()] });
const side = () => { document.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === start)));
  const r = phones.live.rows[0]; document.getElementById('say').innerHTML = r.q ? r.q.map(o => `<li>${esc(option(o).say || o.t)}</li>`).join('') : `<li>${esc(r.pots.length ? T('ready.row.a11y', { when: r.pots[0].when, name: r.name }) : r.name)}</li>`; };
const section = (id, h, p, body) => `<section id="${id}"><h2 class="ph">${h}</h2>${p ? `<p class="pp">${p}</p>` : ''}<div class="frames">${body}</div></section>`;
const one = (r, o = {}) => ({ rows: [r], ...o });
const still = (cap, html, cls = '') => `<figure class="${cls.includes('w320') ? 'w320' : cls.includes('desk') ? 'wdesk' : ''}"><figcaption>${cap}</figcaption><div class="phone ${cls.replace('w320', '')}">${html}</div></figure>`;

/* Shipped sheets with the new words. */
const F = {
  book: '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>', copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.100 0-2-.9-2-2V4c0-1.100.9-2 2-2h10c1.100 0 2 .9 2 2"/>',
  off: '<path d="M10.700 5.100a10.700 10.700 0 0 1 11.200 6.600 1 1 0 0 1 0 .7 10.700 10.700 0 0 1-1.400 2.500M14.100 14.200a3 3 0 0 1-4.200-4.200M17.500 17.500a10.700 10.700 0 0 1-15.400-5.200 1 1 0 0 1 0-.7 10.700 10.700 0 0 1 4.400-5.100M2 2l20 20"/>', eye: '<path d="M2.100 12.300a1 1 0 0 1 0-.7 10.700 10.700 0 0 1 19.800 0 1 1 0 0 1 0 .7 10.700 10.700 0 0 1-19.800 0"/><circle cx="12" cy="12" r="3"/>',
  fridge: '<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM5 10h14M15 7v6"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>', link: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
};
Object.assign(P, F);
const sheet = (title, body, foot, icon) => `<div class="sheet" role="dialog" aria-label="${title}"><div class="sheet__panel"><div class="sheet__grab"><div class="sheet__handle" aria-hidden="true"></div><div class="sheet__header">${icon ? `<span class="sheet__icon" aria-hidden="true">${I(icon)}</span>` : ''}<h3 class="sheet__title">${title}</h3><button type="button" class="sheet__close" aria-label="${L('Закрыть', 'Close')}">${I('x')}</button></div></div><div class="sheet__body">${body}</div><div class="sheet__footer">${foot}</div></div></div>`;
const NEW = '<i class="mark-new" aria-hidden="true"></i>';
const facts = xs => `<ul class="people-facts" role="list">${xs.map(([ic, t, h, warn, fresh]) => `<li class="people-facts__item"><span class="people-facts__icon${warn ? ' people-facts__icon--warn' : ''}" aria-hidden="true">${I(ic)}</span><div><b>${t}</b><p class="people-facts__hint">${h}</p></div>${fresh ? NEW : ''}</li>`).join('')}</ul>`;
const access = (title, name, xs, ok) => sheet(title, `<div class="people-sheet"><p class="people-sheet__name">${esc(name)}</p>${facts(xs)}</div>`, `<div class="people-sheet__actions">${btn(ok, 'none')}${btn(L('Не сейчас', 'Not now'), 'none', 'plain')}</div>`);
const recipesSheet = (name = ANNA) => access(L('Открыть рецепты?', 'Open your recipes?'), name, [
  ['book', L('Все рецепты, и будущие тоже', 'All recipes, future ones too'), L('С фото, шагами и заметками', 'With photos, steps and notes')],
  ['copy', L('Готовить, записывать порции, сохранять копии', 'Cook, log servings, save copies'), L('Изменить или удалить ваш рецепт нельзя', 'Your recipe can’t be changed or deleted')],
  ['spark', T('people.recipes_ai'), T('people.recipes_ai_hint'), 0, 1],
  ['off', L('Любой рецепт можно скрыть', 'You can hide any recipe'), L('В меню рецепта: «Не показывать другим»', 'In the recipe menu: “Hide from others”')]], L('Открыть рецепты', 'Open recipes'));
const fridgeSheet = (name = ANNA) => access(L('Вести холодильник вместе?', 'Share your fridge?'), name, [
  ['fridge', L('Один общий список', 'One shared list'), L('Можно видеть, добавлять, менять, убирать и списывать продукты', 'They can see, add, change, remove and use up items')],
  ['pot', L('Готовые блюда тоже общие', 'Cooked dishes are shared too'), L('Порции записывает каждый себе, остаток один', 'Each logs their own servings, the leftovers are shared')],
  ['eye', L('По остатку можно догадаться, сколько вы съели', 'Leftovers can hint at how much you ate'), L('Кто, когда и сколько записал, не показываем. Дневник не виден.', 'We never show who logged what or when. Your diary stays private.'), 1],
  ['spark', T('people.fridge_ai'), T('people.fridge_ai_hint'), 0, 1]], L('Вести вместе', 'Share the fridge'));
const checksSheet = () => access(L('Разрешить проверку?', 'Allow recipe checks?'), ANNA, [
  ['spark', L('Названия ингредиентов могут уйти в ИИ другого человека', 'Ingredient names may go to the other person’s AI'), T('people.checks_fact_hint'), 0, 1],
  ['book', L('Сами рецепты открыты, как раньше', 'Your recipes stay open as before'), L('Без разрешения в них просто нет проверки', 'Without permission, they just can’t be checked')],
  ['info', L('Отдельно отключить проверку нельзя', 'Checks can’t be turned off separately'), L('Если передумаете, закройте доступ к рецептам', 'If you change your mind, close access to your recipes')]], L('Разрешить проверку', 'Allow checks'));
const consent = k => sheet(L('Отправлять данные в OpenAI?', 'Send data to OpenAI?'), `<div class="consent-sheet"><p>${k === 'dishes' ? L(`Для распознавания ИИ нужно передать данные внешнему сервису. Решите сами${NB}— без ИИ всё тоже работает.`, 'AI recognition needs to send data to an outside service. It’s up to you — everything works without AI too.') : L(`Для работы ИИ нужно передать данные внешнему сервису. Решите сами${NB}— без ИИ всё тоже работает.`, 'AI needs to send data to an outside service. It’s up to you — everything works without AI too.')}</p><dl class="consent-sheet__rows">${[[L('Кому', 'To'), 'OpenAI'], [L('Как', 'How'), L('Через сервер установки', 'Through your server'), 'oct.example.com', 1], [L('Что уйдёт', 'What’s sent'), T(`ai.consent.what_${k}`), k === 'refine_text' ? L('Без фото', 'No photos') : L('Без геолокации и данных камеры', 'No location or camera data'), 0, 1]].map(([d, v, s, mono, fresh]) => `<div class="consent-sheet__row"><dt>${d}</dt><dd>${v}${s ? `<span class="consent-sheet__sub${mono ? ' consent-sheet__sub--mono' : ''}">${s}</span>` : ''}</dd>${fresh ? NEW : ''}</div>`).join('')}</dl></div>`, btn(L('Разрешить', 'Allow'), 'none') + btn(L('Не сейчас', 'Not now'), 'none', 'plain'), 'spark');
const date = L(`2${NB}января 2027${NB}г.`, `January${NB}2, 2027`);
const news = () => `<div class="news"><h3>${L('Что нового', 'What’s new')}</h3><div class="whats-new"><section class="whats-new__ver"><div class="whats-new__head"><h2>0.9.2</h2><span class="whats-new__date">${date}</span>${`<span class="badge badge--new">${L('Новое', 'New')}</span>`}</div><p class="whats-new__summary">${T('whats-new: summary')}</p><ul>${[1, 2, 3].map(n => `<li>${T(`whats-new: item ${n}`)}</li>`).join('')}</ul></section></div></div>`;
const card = () => `<div class="news"><h3>${L('Сегодня', 'Today')}</h3><section class="offer ci"><div class="ci__h"><p class="offer__cap">${L(`Обновлено до${NB}0.9.2`, `Updated to${NB}0.9.2`)}</p><button type="button" class="ci__x" aria-label="${L('Скрыть «Что нового»', 'Hide What’s new')}">${I('x')}</button></div><p class="ci__t">${I('spark')}<span>${T('whats-new: summary')}</span></p>${btn(L('Что нового', 'What’s new'), 'none', 'primary', 1)}</section></div>`;

const edge = [own(N80, { guess: 1 }), ready(W40, LONGMAN), other(N80, W40)], b = (h, t) => `<b>${h}</b> ${t}`;
const tries = [['same', L('Мой рецепт и плов Ани с тем же названием', 'My recipe and Anna’s pilaf with the same name')], ['recipe', L('Рецепт Ани', 'Anna’s recipe')], ['ready', L('Плов из холодильника Ани', 'Pilaf from Anna’s fridge')], ['mine', L('Плов из моего холодильника', 'Pilaf from my fridge')], ['whole', L('Блюдо с частями', 'A dish with parts')]];
const body = `<header><h1 class="pt">${L('Чужой рецепт и готовое блюдо в вопросе', 'A shared recipe and a cooked dish in the question')}</h1></header>
<section class="live" id="try"><div>${phone('live', '', live(), 'live-x')}</div><div><h2 class="ph">${L('Попробуйте', 'Try it')}</h2><p class="pp">${L('Выберите вариант. Готовое блюдо сразу вычитается из остатка, отказаться можно переключателем под вопросом.', 'Pick an answer. A cooked dish comes off the leftovers right away; the switch under the question turns that off.')}</p>
<p class="pp">${L('Что есть у человека:', 'What the person has:')}</p><div class="ctl">${tries.map(([v, l]) => `<button type="button" data-c="${v}">${l}</button>`).join('')}</div>
<p class="pp">${L('Так это прочитает экранный диктор:', 'A screen reader says:')}</p><ul class="say" id="say"></ul></div></section>
${section('options', L('1. Варианты', '1. Answers'), L('Вторая строка говорит, чьё это и откуда. Она остаётся и у выбранного варианта, где вместо значка галочка.', 'The second line says whose it is and where it comes from. It stays on the picked answer, where a check replaces the icon.'),
  phone('o-recipe', b(L('Рецепт Ани.', 'Anna’s recipe.'), L('Имя автора, как в «Кухне».', 'The author’s name, as in Kitchen.')), one(asks(SETS.recipe())), 'short') + phone('o-ready', b(L('Готовое блюдо Ани.', 'Anna’s cooked dish.'), L('Когда приготовлено и чей холодильник.', 'When it was cooked and whose fridge.')), one(asks(SETS.ready())), 'short') + phone('o-mine', b(L('Готовое из своего холодильника.', 'Cooked, in my own fridge.'), L('Имени нет.', 'No name.')), one(asks(SETS.mine())), 'short')
  + phone('o-same', b(L('Одинаковые названия.', 'The same name twice.'), L('Мой рецепт и блюдо из холодильника Ани.', 'My recipe and a dish from Anna’s fridge.')), one(asks(SETS.same())), 'short') + phone('o-all', b(L('Все виды сразу.', 'All kinds at once.'), L('Больше четырёх не бывает.', 'Never more than four.')), one(asks(SETS.all())), 'short') + phone('o-whole', b(L('Блюдо с частями.', 'A dish with parts.'), L('Те же варианты под блюдом.', 'The same answers under the dish.')), one(whole(WHOLE())), 'short'))}
${section('picked', L('2. После выбора', '2. After the answer'), '',
  phone('p-recipe', b(L('Рецепт Ани.', 'Anna’s recipe.'), L('Калории по рецепту. Готового нет, вычитать не из чего.', 'Calories by the recipe. Nothing is cooked, so nothing to subtract.')), one(asks(SETS.recipe(), 1)), 'short') + phone('p-ready', b(L('Готовое блюдо Ани.', 'Anna’s cooked dish.'), L('Остаток уменьшается у обоих.', 'The leftovers go down for both.')), one(asks(SETS.ready(), 1)), 'short') + phone('p-off', b(L('Переключатель выключен.', 'The switch is off.'), L('Если рецепта не видно, калории остаются от готового блюда.', 'With no recipe to see, the calories stay those of the cooked dish.')), one({ ...asks(SETS.ready(), 1), rec: COOKED, on: false }), 'short')
  + phone('p-over', b(L('Осталось меньше порции.', 'Less than the portion is left.'), L('Сохранить можно.', 'Saving still works.')), one(asks([guess(BEEF), ready(PILAF, ANNA, { avail: 420 }), { t: RICE }], 1)), 'short') + phone('p-whole', b(L('Блюдо с частями.', 'A dish with parts.'), L('Части заменяет одна строка, вопроса больше нет. Так уже работает свой рецепт.', 'One row replaces the parts and the question goes. Your own recipe already works this way.')), one(whole(WHOLE(), 2)), 'short'))}
${section('edge', L('3. Крайние данные', '3. Edge data'), L('320 px, название из 80 символов, слово из 40, длинное имя, шрифт 200 %.', '320 px, an 80-character name, a 40-character word, a long person’s name, 200% text.'),
  phone('e-ask', L('Длинные названия и имена', 'Long names'), one(asks(edge)), 'w320 short') + phone('e-on', L('Выбрано слово из 40', 'The 40-character word picked'), one(asks(edge, 1)), 'w320 short') + phone('e-x2', L('Шрифт 200 %', '200% text'), one(asks(SETS.all())), 'w320 x2 short') + phone('e-x2on', L('200 %, выбрано готовое', '200%, a cooked dish picked'), one(asks(SETS.same(), 2)), 'w320 x2 short') + phone('e-x2l', L('200 %, длинные', '200%, long names'), one(asks(edge, 2)), 'w320 x2 short'))}
${section('access', L('4. Когда открывают доступ', '4. When access is opened'), L('Оранжевая полоса отмечает новый текст, в приложении её нет.', 'The orange bar marks new words; it is not in the app.'),
  still(b(L('Открыть рецепты?', 'Open your recipes?'), L('Один пункт про ИИ вместо двух, которые спорили бы друг с другом.', 'One fact about AI instead of two that would argue.')), recipesSheet(), 'short') + still(b(L('Вести холодильник вместе?', 'Share your fridge?'), L('К идеям добавился разбор фото.', 'Food photos are added to ideas.')), fridgeSheet(), 'short') + still(b(L('Разрешить проверку?', 'Allow recipe checks?'), L('Ясно, что обещание о названии касается только проверки.', 'The promise about the name is only about the check.')), checksSheet(), 'short') + still(L('320 px, 200 %, длинное имя', '320 px, 200%, a long name'), recipesSheet(W40), 'w320 x2 short') + still(L('320 px, 200 %, холодильник', '320 px, 200%, the fridge'), fridgeSheet(LONGMAN), 'w320 x2 short'))}
${section('consent', L('5. Согласие того, кто фотографирует', '5. Consent of the one who takes the photo'), '',
  still(b(L('Фото.', 'A photo.'), ''), consent('dishes'), 'short') + still(b(L('Уточнение с фото.', 'Refining with a photo.'), ''), consent('refine'), 'short') + still(b(L('Уточнение без фото.', 'Refining without a photo.'), ''), consent('refine_text'), 'short') + still(L('320 px, 200 %', '320 px, 200%'), consent('refine'), 'w320 x2 short'))}
${section('news', L('6. Что нового', '6. What’s new'), L('Для тех, кто открыл доступ раньше. Остальные изменения версии лид добавит при выпуске.', 'For those who opened access earlier. The rest of the release is added when it ships.'),
  still(b(L('Карточка на «Сегодня».', 'The card on Today.'), L('О данных сказано уже здесь.', 'It mentions the data already here.')), card(), 'short') + still(b(L('Экран «Что нового».', 'The What’s new screen.'), ''), news(), 'short') + still('320 px, 200 %', news(), 'w320 x2 short'))}
<section id="desk"><h2 class="ph">${L('7. Компьютер', '7. Desktop')}</h2><div class="scrollx">${phone('d-on', '', { foot: 1, rows: [asks(SETS.same(), 2), whole(WHOLE()), TEA()] }, 'desk')}</div><div class="scrollx">${still('', `<div class="over">${recipesSheet()}</div>`, 'desk')}</div></section>
<section id="copy" class="spec"><h2 class="ph">${L('Тексты', 'Copy')}</h2><table><thead><tr><th>key</th><th>RU</th><th>EN</th><th>${L('Где', 'Where')}</th></tr></thead><tbody>${COPY.map(c => `<tr><td>${c[0]}</td>${[1, 2].map(n => `<td>${c[n]}${c[4] ? `<p class="old">${L('Было:', 'Was:')} ${c[4][n - 1]}</p>` : ''}</td>`).join('')}<td>${c[3][EN ? 1 : 0]}</td></tr>`).join('')}</tbody></table></section>`;
fetch('sprite.svg').then(r => r.text()).then(s => { document.body.insertAdjacentHTML('beforeend', s); document.getElementById('doc').innerHTML = body; Object.keys(phones).forEach(draw); document.body.dataset.ready = 1; });
document.addEventListener('click', e => {
  const c = e.target.closest('[data-c]'); if (c) { start = c.dataset.c; phones.live = live(); return draw('live'); }
  const p = e.target.closest('.phone'), b = e.target.closest('[data-a]'); if (p && b) act(p.id, b.dataset.a); });
document.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], g = d && e.target.closest('.ai-question [role=radio]')?.parentElement; if (!g) return; e.preventDefault(); const q = [...g.querySelectorAll('[role=radio]')]; q[(q.indexOf(e.target) + d + q.length) % q.length].click(); });
document.addEventListener('change', e => { const i = e.target.dataset?.g, p = e.target.closest('.phone'); if (i === undefined || !p) return; const S = phones[p.id]; S.rows[+i].g = Math.min(9999, Math.max(1, parseInt(e.target.value, 10) || 1)); S.saved = false; draw(p.id); });
addEventListener('DOMContentLoaded', () => { const b = document.querySelector('.pv-bar'); if (!b) return;
  b.insertAdjacentHTML('beforeend', `<span>${L('Язык', 'Language')}</span><div class="pv-seg">${['ru', 'en'].map(l => `<button type="button" data-l="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('')}</div>`);
  b.addEventListener('click', e => { const l = e.target.dataset?.l; if (!l) return; try { localStorage.setItem('oct-preview-lang', l); } catch (x) {} const u = new URL(location); u.searchParams.delete('lang'); location.href = u; }); });
