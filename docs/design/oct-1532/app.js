/* Live phones: every phone is a state object in `phones`, `act` changes it, `draw` renders it with the shipped class names.
 * State: items, splits (newest first), net ok|offline|unsynced|conflict|silent|full, dlg {kind, ...}, sheet, toast. */
const Q = new URLSearchParams(location.search);
let lang = Q.get('lang'); try { lang = lang || localStorage.getItem('oct-preview-lang'); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru'; document.documentElement.lang = lang;
const EN = lang === 'en', L = (r, e) => (EN ? e : r), NB = '\u00a0';
const esc = s => String(s).replace(/[&<"]/g, m => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[m]));
const put = (s, v) => s.replace(/\{(\w+)\}/g, (_, x) => v[x]);
const T = (k, v = {}) => put(COPY.find(x => x[0] === k)[EN ? 2 : 1], v), O = (k, v = {}) => put(OLD[k][EN ? 1 : 0], v);
const num = n => new Intl.NumberFormat(lang).format(Math.round(n)), kc = n => `${num(n)}${NB}${L('ккал', 'kcal')}`, gr = n => `${num(n)}${NB}${L('г', 'g')}`;
const P = {
  x: '<path d="M18 6 6 18M6 6l12 12"/>', dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  pie: '<path d="M21 12c.6 0 1-.4.9-1A10 10 0 0 0 13 2.1c-.6-.1-1 .3-1 .9v8a1 1 0 0 0 1 1z"/><path d="M21.2 15.9A10 10 0 1 1 8 2.8"/>',
  pencil: '<path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5zM15 5l4 4"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
  minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>', clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  declined: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  hour: '<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/>',
};
const I = k => `<svg class="lucide" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const illo = id => `<span class="dish-illo" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#illo-${id}"/></svg></span>`;
const btn = (label, a, v = 'primary', { small, off, load, aria, by, auto } = {}) => `<button type="button" class="button button--${v}${small ? ' button--small' : ''}" data-a="${a}" ${off ? 'disabled' : ''} ${load ? 'aria-disabled="true" aria-busy="true"' : ''} ${aria ? `aria-label="${esc(aria)}"` : ''} ${by ? `aria-describedby="${by}"` : ''} ${auto ? 'data-autofocus' : ''}>${load ? '<span class="button__spinner" aria-hidden="true"></span>' : ''}${label}</button>`;
const mark = n => `<span class="person-mark" aria-hidden="true">${esc([...n][0].toUpperCase())}</span>`, short = n => `<span class="short-name">${esc(n)}</span>`;

const ANNA = L('Аня', 'Anna'), BORIS = L('Борис', 'Boris');
const LONG = L('Александра-Константина Преображенская-Воскресенская и вся её большая семья из Томска', 'Alexandra-Konstantina Featherstonehaugh-Cholmondeley and the whole family in Leeds').slice(0, 80), WORD = L('Преображенсковоскресенскорождественскоеы', 'Featherstonehaughcholmondeleywolfeschleg').slice(0, 40);
const DISH80 = L('Сырники с ванилью, вялеными томатами, шпинатом и сливочным соусом с пармезаном ок', 'Cottage cheese pancakes with sun-dried tomatoes, spinach and a creamy sauce, large').slice(0, 80);
const CHEESE = L('Сырники', 'Syrniki'), YOG = L('Йогурт', 'Yogurt');
const dish = (name, ill, g, kcal, p, f, c) => ({ name, ill, g, kcal, p, f, c });
const WHOLE = () => [dish(CHEESE, 'sweets-pancakes', 120, 216, 16, 8, 20), dish(YOG, 'dairy-yogurt', 120, 72, 6, 2, 8)];
const KEYS = ['g', 'kcal', 'p', 'f', 'c'], scale = (d, k) => ({ ...d, ...Object.fromEntries(KEYS.map(x => [x, Math.round(d[x] * k)])) }), minus = (a, b) => ({ ...a, ...Object.fromEntries(KEYS.map(x => [x, a[x] - b[x]])) });
const sum = (xs, k = 'kcal') => xs.reduce((n, x) => n + x[k], 0), same = (a, b) => a.name === b.name && KEYS.every(k => a[k] === b[k]);
let seq = 0;
/* `at`: index of the only dish, or null for the whole meal. */
function split(S, at, parts, mine, name, status) {
  const set = at === null ? S.items.map((_, i) => i) : [at], before = set.map(i => S.items[i]), kept = before.map(d => scale(d, mine / parts));
  set.forEach((i, n) => { S.items[i] = kept[n]; });
  const s = { id: ++seq, name, status, parts, mine, dish: at === null ? null : before[0].name, before, kept, given: before.map((d, n) => minus(d, kept[n])) };
  S.splits.unshift(s); return s;
}
/* As restoreDishes on the server: an untouched dish becomes whole again, otherwise what was given is a row of its own. */
function takeBack(S, s) { let apart = false; s.kept.forEach((k, n) => { const i = S.items.findIndex(d => same(d, k)); if (i >= 0) S.items[i] = s.before[n]; else { S.items.push(s.given[n]); apart = true; } }); s.restored = true; return apart; }
const openOf = s => !s.restored && !['accepted', 'pending'].includes(s.status);
/* Offers the question is about: of the whole meal, or of this very dish. */
const unreturned = (S, at) => S.splits.filter(s => openOf(s) && (at === null || s.dish === null || s.dish === S.items[at].name));
const blocked = S => ['offline', 'unsynced', 'conflict'].includes(S.net) && S.net;

const LOOK = { pending: ['clock', 'neutral'], accepted: ['check', 'ok'], declined: ['declined', 'warn'], expired: ['hour', 'warn'], recalled: ['undo', 'neutral'], canceled: ['undo', 'neutral'], restored: ['check', 'neutral'] };
const statusText = s => s.restored ? T('split.status.restored') : O(s.status);
function splitList(S, id) {
  const b = blocked(S);
  const foot = b === 'offline' ? O('offline') : b && S.splits.some(openOf) ? T(`split.later.${b}`) : '';
  return `<section class="list"><h2 class="list__title">${O('shared')}</h2><ul class="list__rows">${S.splits.map(s => { const n = s.name ?? O('gone'), [ic, tone] = LOOK[s.restored ? 'restored' : s.status], d = `${id}-s${s.id}`, wait = s.status === 'pending' && !s.restored;
    const acts = b === 'offline' ? '' : (wait ? btn(O('recall'), `recall:${s.id}`, 'plain', { small: 1, aria: `${O('recall')}: ${n}`, by: d }) : `${openOf(s) && !b ? btn(T('split.restore'), `restore:${s.id}`, 'plain', { small: 1, aria: `${T('split.restore')}: ${n}`, by: d }) : ''}${btn(T('split.hide'), `hide:${s.id}`, 'plain', { small: 1, aria: `${T('split.hide')}: ${n}`, by: d })}`);
    return `<li class="split-list__item" data-split="${s.id}" tabindex="-1">${mark(n)}<div class="split-list__main"><p class="split-list__name">${esc(n)}</p><p class="split-list__note" id="${d}n">${esc(s.dish ?? O('whole'))} · ${O('gave', { n: s.parts - s.mine, total: s.parts }).replace(/(\d+) (из|of) (\d+) /, `$1${NB}$2${NB}$3${NB}`)}</p><span class="badge badge--${tone}" id="${d}">${I(ic)}<span>${statusText(s)}</span></span>${acts ? `<div class="split-list__acts">${acts}</div>` : ''}</div></li>`; }).join('')}</ul>${foot ? `<p class="list__footer">${foot}</p>` : ''}</section>`;
}
const dishRow = (d, i) => `<li><div class="dish-row-swipe"><div class="dish-row dish-row--illo"><span class="dish-row__illo">${illo(d.ill)}</span><div class="dish-row__head"><button type="button" class="dish-row__name" tabindex="-1" data-a="split:${i}">${esc(d.name)}</button><span class="dish-row__kcal tabular-nums">${kc(d.kcal)}</span></div><div class="dish-row__meta"><span class="tabular-nums">${L('Б', 'P')} ${num(d.p)} · ${L('Ж', 'F')} ${num(d.f)} · ${L('У', 'C')} ${num(d.c)}</span></div><div class="dish-row__weight"><div class="dish-row__weight-main"><div class="stepper"><div class="stepper__row"><button type="button" class="stepper__button" aria-label="${L('Меньше', 'Less')}">${I('minus')}</button><label class="stepper__box"><input class="stepper__input tabular-nums" aria-label="${L('Вес', 'Weight')}: ${esc(d.name)}" value="${d.g}" readonly><span class="stepper__unit" aria-hidden="true">${L('г', 'g')}</span></label><button type="button" class="stepper__button" aria-label="${L('Больше', 'More')}">${I('plus')}</button></div></div></div><button type="button" class="dish-row__edit" aria-label="${L('Разделить блюдо', 'Split this dish')}: ${esc(d.name)}" data-a="split:${i}">${I('pencil')}</button></div></div><button type="button" class="dish-row__delete" aria-label="${L('Удалить', 'Delete')}: ${esc(d.name)}">${I('trash')}<span class="dish-row__delete-text">${L('Удалить', 'Delete')}</span></button></div></li>`;
const iconBtn = (k, label) => `<button type="button" class="navbar__action" aria-label="${label}">${I(k)}</button>`;
const screen = (S, id) => `<div class="meal-edit"><div class="meal-edit__window"><header class="navbar"><div class="navbar__bar"><div class="navbar__start">${iconBtn('x', L('Закрыть', 'Close'))}</div><h3 class="navbar__title">${L('Перекус', 'Snack')}</h3><div class="navbar__end">${iconBtn('dots', L('Ещё', 'More'))}</div></div></header><div class="meal-edit__body"><aside class="meal-edit__summary"><div class="meal-edit__total tabular-nums"><p class="meal-edit__kcal">${num(sum(S.items))} <span class="meal-edit__unit">${L('ккал', 'kcal')}</span></p><p class="meal-edit__macros">${[['protein', 'p', L('Белки', 'Protein')], ['fat', 'f', L('Жиры', 'Fat')], ['carbs', 'c', L('Углеводы', 'Carbs')]].map(([m, k, l]) => `<span><i class="meal-edit__dot meal-edit__dot--${m}" aria-hidden="true"></i>${l} ${num(sum(S.items, k))} ${L('г', 'g')}</span>`).join('')}</p></div><div class="meal-edit__sum-actions"><span class="meal-edit__split">${btn(I('pie') + L('Разделить', 'Split'), 'split:meal', 'tonal', { small: 1 })}</span></div></aside><div class="meal-edit__main">${S.splits.length ? splitList(S, id) : ''}<ul class="meal-edit__list">${S.items.map(dishRow).join('')}</ul></div></div></div></div>`;

const confirm = ({ title, body, acts, stack }) => `<div class="over mid"><div class="confirm" role="alertdialog" aria-modal="true" aria-label="${title}"><h2 class="confirm__title" tabindex="-1" ${acts.includes('data-autofocus') ? '' : 'data-autofocus'}>${title}</h2><p class="confirm__body">${body}</p><div class="confirm__actions${stack ? ' confirm__actions--stack' : ''}">${acts}</div></div></div>`;
const cancel = (off, auto, v = 'plain', label = O('cancel')) => btn(label, 'close', v, { off, auto });
const from = xs => xs.length > 1 ? T('split.again.many', { count: xs.length, kcal: kc(sum(xs.flatMap(s => s.given))) }) : T('split.again.one', { name: short(xs[0].name ?? O('gone')), status: statusText(xs[0]), kcal: kc(sum(xs[0].given)) });
const DLG = {
  again(S, { at, load }) { const xs = unreturned(S, at), b = blocked(S), rest = btn(T('split.again.rest', { kcal: kc(at === null ? sum(S.items) : S.items[at].kcal) }), 'rest', b ? 'primary' : 'tonal', { off: load });
    const all = at !== null && xs.some(s => s.dish === null) ? ` ${T('split.again.meal')}` : '';
    return confirm({ title: T('split.again.title'), stack: 1, body: `${from(xs)} ${b ? T(b === 'offline' ? 'split.again.offline' : `split.later.${b}`) : T('split.again.now') + all}`, acts: (b ? '' : btn(load ? T('split.restoring') : T('split.again.restore'), 'again', 'primary', { load, auto: 1 })) + rest + cancel(load) }); },
  hide(S, { s, load }) { const b = blocked(S);
    if (!openOf(s)) return confirm({ title: T('split.hide_ask.title'), body: T(s.name === null ? 'split.hide_ask.accepted_gone' : 'split.hide_ask.accepted'), acts: cancel(load, 0, 'tonal') + btn(load ? T('split.hiding') : T('split.hide'), 'hideKeep', 'primary', { load }) });
    return confirm({ title: T('split.hide_ask.title'), stack: 1, body: `${from([s])} ${b ? `${T(`split.later.${b}`)} ` : ''}${T('split.hide_ask.open')}`, acts: b ? btn(T('split.hide_ask.keep'), 'hideKeep', 'danger') + cancel(0) : btn(load === 'back' ? T('split.restoring') : T('split.hide_ask.restore'), 'hideBack', 'primary', { load: load === 'back', off: load === 'keep' }) + btn(load === 'keep' ? T('split.hiding') : T('split.hide_ask.keep'), 'hideKeep', 'danger-plain', { load: load === 'keep', off: load === 'back' }) + cancel(load, 1) }); },
  recall: (S) => confirm({ title: O('ask'), stack: 1, body: blocked(S) ? T(`split.later.${blocked(S)}`) : T('split.ask.body'), acts: blocked(S) ? btn(O('askKeep'), 'recallKeep') + cancel(0, 0, 'plain', O('askNo')) : btn(T('split.restore'), 'recallBack', 'primary', { auto: 1 }) + btn(O('askKeep'), 'recallKeep', 'tonal') + cancel(0, 0, 'plain', O('askNo')) }),
};
const count = (label, k, v, min, max) => `<div class="split__counter"><span aria-hidden="true">${label}</span><div class="stepper__row"><button type="button" class="stepper__button" aria-label="${L('Меньше', 'Fewer')}: ${label}" data-a="n:${k}:-1" ${v <= min ? 'disabled' : ''}>${I('minus')}</button><span class="split__value tabular-nums">${v}</span><button type="button" class="stepper__button" aria-label="${L('Больше', 'More')}: ${label}" data-a="n:${k}:1" ${v >= max ? 'disabled' : ''}>${I('plus')}</button></div></div>`;
function sheet(S) { const { at, parts, mine, only } = S.sheet, xs = at === null ? S.items : [S.items[at]], k = xs.map(d => scale(d, mine / parts)), t = L('Разделить', 'Split'), off = S.net === 'offline' || !!blocked(S), solo = only || off;
  const pt = i => { const a = i / parts * 2 * Math.PI - Math.PI / 2; return `${60 + 50 * Math.cos(a)} ${60 + 50 * Math.sin(a)}`; };
  const who = (n, on, m, a, note) => `<li class="list__item" role="none"><button type="button" role="radio" aria-checked="${on}" ${note && a === 'who:0' ? 'aria-disabled="true"' : ''} class="list-row list-row--icon list-row--interactive" data-a="${a}"><span class="list-row__icon">${m}</span><span class="list-row__label"><span class="split__name">${n}</span>${note ? `<span class="list-row__description">${note}</span>` : ''}</span><span class="split__radio" aria-hidden="true"></span></button></li>`;
  const side = (key, n, kcal, g, c) => `<div class="split__side"><p class="split__who"><i class="split__key split__key--${key}"></i><span>${n}</span></p><p class="split__kcal">${kc(kcal)}</p><p class="split__note">${gr(g)} · ${c}${NB}${L('из', 'of')}${NB}${parts}</p></div>`;
  return `<div class="over"><div class="sheet" role="dialog" aria-label="${t}"><div class="sheet__panel"><div class="sheet__grab"><div class="sheet__handle" aria-hidden="true"></div><div class="sheet__header"><h2 class="sheet__title" tabindex="-1" data-autofocus>${t}</h2><button type="button" class="sheet__close" aria-label="${L('Закрыть', 'Close')}" data-a="closeSheet">${I('x')}</button></div></div><div class="sheet__body"><div class="split"><p class="split__subject">${at === null ? L('Перекус', 'Snack') : esc(xs[0].name)} · ${kc(sum(xs))}</p><section class="list"><h3 class="list__title">${L('С кем делите', 'Split with')}</h3><div class="list__rows"><ul class="split__people" role="radiogroup" aria-label="${L('С кем делите', 'Split with')}">${who(ANNA, !solo, mark(ANNA), 'who:0', off && L('Нужна сеть', 'Needs a connection'))}${who(L('Только моя доля', 'Just my share'), solo, `<span class="person-mark split__me">${I('pie')}</span>`, 'who:1', L('Никому не отправлять', 'Don’t send to anyone'))}</ul></div></section><div class="split__parts"><svg class="split__plate" viewBox="0 0 120 120" aria-hidden="true">${Array.from({ length: parts }, (_, i) => `<path class="${i < mine ? 'split__slice--mine' : 'split__slice'}" d="M60 60 ${pt(i)}A50 50 0 0 1 ${pt(i + 1)}z"/>`).join('')}</svg><div class="split__counters">${count(L('Всего долей', 'Total shares'), 'parts', parts, 2, 12)}${count(L('Из них мои', 'Mine'), 'mine', mine, 1, parts - 1)}</div></div><div class="split__sides tabular-nums" aria-live="polite">${side('mine', L('Мне', 'Me'), sum(k), sum(k, 'g'), mine)}${side('rest', solo ? L('Остальное', 'The rest') : ANNA, sum(xs) - sum(k), sum(xs, 'g') - sum(k, 'g'), parts - mine)}</div></div></div><div class="sheet__footer">${btn(solo ? O('askKeep') : L('Отправить', 'Send'), 'send')}</div></div></div></div>`; }
const news = S => { const s = S.splits[0], n = s.name; return `<div class="news"><section class="split-offer split-offer--closed"><div><p class="split-offer__from">${O('newsTitle', { name: esc(n) })}</p><p class="split-offer__note">${O('whole')}</p><p class="split-offer__sum">${O('newsKept', { kcal: kc(sum(S.items)) })}</p></div><div class="split-offer__acts">${btn(T('split.restore'), 'none', 'tonal', { small: 1 })}${btn(O('newsKeep'), 'none', 'plain', { small: 1 })}</div></section></div>`; };
const toast = t => `<div class="toast" role="status"><div class="toast__inner"><span class="toast__text">${t}</span></div></div>`;

const phones = {};
const draw = id => { const S = phones[id], el = document.getElementById(id), y = el.querySelector('.meal-edit__body')?.scrollTop;
  el.innerHTML = S.news ? news(S) : `${el.matches('.desk,.short') ? '' : '<div class="sbar" aria-hidden="true"><span>13:42</span><span>100%</span></div>'}${screen(S, id)}${S.sheet ? sheet(S) : ''}${S.dlg ? DLG[S.dlg.kind](S, S.dlg) : ''}${S.toast ? toast(S.toast) : ''}`;
  if (y) el.querySelector('.meal-edit__body').scrollTop = y; };
/* `made`: [at, parts, mine, name, status] in the order they were sent. */
const make = ({ items = WHOLE(), made = [[null, 4, 1, ANNA, 'declined']], ...S }) => { const X = { net: 'ok', items, splits: [], ...S }; made.forEach(m => split(X, ...m)); if (X.back) takeBack(X, X.splits[X.back - 1]); if (X.hide !== undefined) X.dlg = { kind: 'hide', s: X.splits[X.hide], load: X.load }; return X; };
const phone = (id, cap, S, cls = '') => { phones[id] = make(S); const w = cls.includes('w320') ? 'w320' : cls.includes('desk') ? 'wdesk' : ''; return `<figure class="${w}">${cap ? `<figcaption>${cap}</figcaption>` : ''}<div class="phone ${cls.replace('w320', '')}" id="${id}"></div></figure>`; };

const focusIn = (id, sel) => { const f = document.querySelector(`#${id} ${sel}`); if (f) f.focus({ preventScroll: false }); };
const opener = at => at === null ? '.meal-edit__split button' : `[data-a="split:${at}"].dish-row__edit`;
/* The row's place after it is gone: the next row, else the one before, else «Split». */
const afterRow = (S, i) => { const n = S.splits[i] || S.splits[i - 1]; return n ? `[data-split="${n.id}"]` : opener(null); };
const fail = S => S.net === 'silent' ? O('noAnswer') : S.net === 'full' ? O('full') : '';
const wait = f => setTimeout(f, 900);
function act(id, a) {
  const S = phones[id], [k, v, w] = a.split(':'), D = S.dlg; let f = null; S.toast = '';
  const openSheet = at => { S.dlg = null; S.sheet = { at, parts: 2, mine: 1 }; f = '[role=dialog] h2'; };
  const byId = () => S.splits.find(s => s.id === +v), done = t => { S.toast = t; };
  const later = (load, go) => { D.load = load; draw(id); focusIn(id, '[aria-busy=true]'); wait(() => { if (S !== phones[id]) return; const sel = go(); draw(id); if (sel) focusIn(id, sel); if (id === 'live') side(); }); };
  if (k === 'split') { const at = v === 'meal' ? null : +v; if (unreturned(S, at).length) { S.dlg = { kind: 'again', at }; f = '[data-autofocus]'; } else openSheet(at); }
  if (k === 'close') { S.dlg = null; f = D.kind === 'again' ? opener(D.at) : `[data-split="${D.s.id}"]`; }
  if (k === 'rest') openSheet(D.at);
  if (k === 'again') return later(1, () => { const e = fail(S), at = D.at; S.dlg = null; if (e) { done(e); return opener(at); }
    let apart = false; const name = at !== null && S.items[at].name; unreturned(S, at).forEach(s => { apart = takeBack(S, s) || apart; });
    if (apart && at !== null) { done(T('split.restored_dish_pick')); return opener(at); }
    S.sheet = { at, parts: 2, mine: 1 }; return '[role=dialog] h2'; });
  if (k === 'restore') { const s = byId(), e = fail(S); done(e || (takeBack(S, s) ? O('separate') : T('split.restored'))); f = `[data-split="${s.id}"]`; }
  if (k === 'hide') { const s = byId(); if (s.restored) { const i = S.splits.indexOf(s); if (S.net === 'silent') done(O('noAnswer')); else { S.splits.splice(i, 1); done(T('split.hidden')); } f = afterRow(S, i); } else { S.dlg = { kind: 'hide', s }; f = '[data-autofocus]'; } }
  if (k === 'hideKeep' || k === 'hideBack') return later(k === 'hideKeep' ? 'keep' : 'back', () => { const s = D.s, i = S.splits.indexOf(s), e = S.net === 'full' && k === 'hideKeep' ? '' : fail(S); S.dlg = null; if (e) { done(e); return `[data-split="${s.id}"]`; }
    done(k === 'hideKeep' ? T('split.hidden') : takeBack(S, s) ? O('separate') : T('split.restored')); S.splits.splice(i, 1); if (s.status === 'accepted') S.gone = (S.gone || 0) + sum(s.given); return afterRow(S, i); });
  if (k === 'recall') { S.dlg = { kind: 'recall', s: byId() }; f = '[data-autofocus]'; }
  if (k === 'recallKeep') { D.s.status = 'recalled'; S.dlg = null; done(O('recalledT')); f = `[data-split="${D.s.id}"]`; }
  if (k === 'recallBack') { const e = fail(S); S.dlg = null; if (!e) D.s.status = 'recalled'; done(e || (takeBack(S, D.s) ? O('separate') : T('split.restored'))); f = `[data-split="${D.s.id}"]`; }
  if (k === 'n') { const q = S.sheet; q[v] += +w; q.mine = Math.min(q.mine, q.parts - 1); f = `[data-a="${a}"]:not([disabled])`; }
  if (k === 'who') { if (!blocked(S)) S.sheet.only = v === '1'; f = `[data-a="${a}"]`; }
  if (k === 'closeSheet') { f = opener(S.sheet.at); S.sheet = null; }
  if (k === 'send') { const { at, parts, mine, only } = S.sheet; if (only || blocked(S)) { const set = at === null ? S.items.map((_, i) => i) : [at]; set.forEach(i => { S.items[i] = scale(S.items[i], mine / parts); }); done(O('keep')); } else { split(S, at, parts, mine, ANNA, 'pending'); done(O('sent', { name: ANNA })); } S.sheet = null; f = opener(at); }
  draw(id); if (f) focusIn(id, f); if (id === 'live') side();
}
const EDIT = S => { S.items[0] = { ...S.items[0], g: 45, kcal: 81 }; return S; };
const START = {
  declined: {}, two: { made: [[null, 4, 1, ANNA, 'declined'], [null, 4, 1, ANNA, 'expired']] }, dish: { made: [[0, 4, 1, ANNA, 'declined']] }, edited: { edited: 1 }, clean: { made: [] },
  all: { made: [[null, 2, 1, BORIS, 'accepted'], [0, 2, 1, ANNA, 'declined'], [1, 2, 1, BORIS, 'canceled'], [0, 2, 1, ANNA, 'pending']] },
};
let start = 'declined', net = 'ok';
const reset = () => { phones.live = make({ ...START[start], net }); if (start === 'edited') EDIT(phones.live); draw('live'); side(); };
const side = () => { document.querySelectorAll('[data-c]').forEach(b => { const [k, v] = b.dataset.c.split(':'); b.setAttribute('aria-pressed', String({ start, net }[k] === v)); });
  const S = phones.live, p = S.splits.find(s => s.status === 'pending'), got = (S.gone || 0) + S.splits.filter(s => s.status === 'accepted').reduce((n, s) => n + sum(s.given), 0);
  document.getElementById('sum').textContent = L(`В вашем дневнике ${kc(sum(S.items))}. У получателей ${kc(got)}. Не записано ни у кого ${kc(S.splits.filter(openOf).reduce((n, s) => n + sum(s.given), 0))}.`, `In your diary: ${kc(sum(S.items))}. With the recipients: ${kc(got)}. In nobody’s diary: ${kc(S.splits.filter(openOf).reduce((n, s) => n + sum(s.given), 0))}.`);
  document.querySelectorAll('[data-r]').forEach(b => { b.disabled = !p; }); };
const ctl = (k, xs) => `<div class="ctl">${xs.map(([v, l]) => `<button type="button" data-c="${k}:${v}">${l}</button>`).join('')}</div>`;
const section = (id, h, p, body) => `<section id="${id}"><h2 class="ph">${h}</h2>${p ? `<p class="pp">${p}</p>` : ''}<div class="frames">${body}</div></section>`;
const again = (at = null, o = {}) => ({ dlg: { kind: 'again', at }, ...o });
const LST = [[null, 2, 1, LONG, 'accepted'], [0, 2, 1, WORD, 'declined'], [1, 2, 1, null, 'canceled'], [0, 3, 1, BORIS, 'expired'], [1, 2, 1, ANNA, 'recalled'], [0, 2, 1, ANNA, 'pending']];
const BIG = () => [dish(DISH80, 'sweets-pancakes', 9600, 21600, 1600, 800, 2000), dish(WORD, 'dairy-yogurt', 9600, 14400, 600, 200, 800)];
const body = `<header><h1 class="pt">${L('Повторное деление и «Убрать» в списке «Разделено»', 'Splitting again and Remove in the Shared list')}</h1></header>
<section class="live"><div>${phone('live', '', {}, 'live-x')}</div><div><h2 class="ph">${L('Попробуйте', 'Try it')}</h2><p class="pp">${L('Перекус 288 ккал разделили: 1 доля из 4 себе. Аня отклонила. Нажмите «Разделить» ещё раз.', 'A 288 kcal snack was split with 1 share of 4 kept. Anna declined. Press Split again.')}</p>${ctl('start', [['declined', L('Отклонено', 'Declined')], ['two', L('Два не приняты', 'Two not accepted')], ['dish', L('Отдавали одно блюдо', 'One dish was given')], ['edited', L('Блюдо потом изменили', 'Dish edited since')], ['all', L('Разные статусы', 'Mixed statuses')], ['clean', L('Ещё не делили', 'Not split yet')]])}
<p class="pp">${L('Ответ на отправленное предложение:', 'Reply to the offer you sent:')}</p><div class="ctl"><button type="button" data-r="accepted">${L('Принять', 'Accept')}</button><button type="button" data-r="declined">${L('Отклонить', 'Decline')}</button></div>
<p class="pp hint" id="sum" aria-live="polite"></p>
<p class="pp">${L('Сеть и сервер:', 'Network and server:')}</p>${ctl('net', [['ok', L('Всё работает', 'All fine')], ['offline', L('Нет сети', 'Offline')], ['unsynced', L('Запись не сохранилась', 'Not synced')], ['conflict', L('Две версии', 'Two versions')], ['silent', L('Сервер молчит', 'No answer')], ['full', L('Нет места (50 блюд)', 'No room (50 dishes)')]])}
<p class="pp">${L('Карандаш у блюда здесь сразу делит это блюдо; в приложении кнопка «Разделить блюдо» внутри листа.', 'A dish’s pencil splits that dish right away here; in the app the button is inside the dish sheet.')}</p></div></section>
${section('again', L('1. Вопрос перед повторным делением', '1. The question before splitting again'), L('Число на второй кнопке показывает, что именно будет делиться.', 'The number on the second button shows what exactly will be split.'),
  phone('a-one', L('<b>Делят весь перекус.</b> Одно предложение не принято.', '<b>The whole snack.</b> One offer was not accepted.'), again()) + phone('a-many', L('<b>Таких предложений два.</b> Вернутся вместе.', '<b>Two such offers.</b> They come back together.'), again(null, START.two)) + phone('a-dish', L('<b>Делят одно блюдо,</b> а отдавали весь приём.', '<b>One dish is being split,</b> but the whole meal was offered.'), again(0)) + phone('a-load', L('<b>Идёт запрос.</b> Потом откроется лист деления.', '<b>Request on its way.</b> The Split sheet opens next.'), again(null, { dlg: { kind: 'again', at: null, load: 1 } })))}
${section('list', L('2. Список «Разделено»', '2. The Shared list'), L('«Убрать» есть у каждой закрытой строки. У ожидающей, как и раньше, «Отозвать».', 'Every closed row has Remove. A waiting one still has Withdraw.'),
  phone('l-all', L('<b>Разные статусы.</b>', '<b>Mixed statuses.</b>'), START.all) + phone('l-back', L('<b>После возврата.</b> «Убрать» срабатывает без вопроса.', '<b>After taking back.</b> Remove works without a question.'), { back: 1, toast: T('split.restored') }) + phone('l-open', L('<b>Часть не возвращена.</b> Фокус на «Отмена».', '<b>Not taken back.</b> Focus on Cancel.'), { hide: 0 }) + phone('l-acc', L('<b>Принятое.</b> Чтобы не опасаться за запись получателя.', '<b>Accepted.</b> So nobody worries about the recipient’s entry.'), { made: [[null, 4, 1, ANNA, 'accepted']], hide: 0 }))}
${section('name', L('3. Новое название кнопки в других местах', '3. The new button name elsewhere'), '',
  phone('n-news', L('<b>Сегодня.</b> Карточка об отказе.', '<b>Today.</b> The card about a refusal.'), { news: 1 }, 'short') + phone('n-ask', L('<b>Отзыв предложения.</b>', '<b>Withdrawing an offer.</b>'), { made: [[null, 4, 1, ANNA, 'pending']], dlg: { kind: 'recall' } }))}
${section('state', L('4. Когда вернуть нельзя', '4. When nothing can be taken back'), L('Поделить остаток можно всегда: «Только моя доля» работает и без сети.', 'What’s left can always be split: Just my share works offline too.'),
  phone('s-off', L('<b>Нет сети.</b> Вопрос.', '<b>Offline.</b> The question.'), again(null, { net: 'offline' })) + phone('s-offl', L('<b>Нет сети.</b> Список: одна строка внизу вместо повтора у каждой.', '<b>Offline.</b> The list: one line below instead of one per row.'), { ...START.all, net: 'offline' }) + phone('s-uns', L('<b>Запись не сохранилась на сервере.</b>', '<b>The entry hasn’t synced.</b>'), again(null, { net: 'unsynced' })) + phone('s-con', L('<b>Две версии записи.</b> «Убрать» остаётся.', '<b>Two versions of the entry.</b> Remove stays.'), { net: 'conflict', hide: 0 }) + phone('s-sil', L('<b>Сервер не ответил.</b> Вопрос закрыт, фокус на «Разделить».', '<b>No answer.</b> The question is closed, focus on Split.'), { net: 'silent', toast: O('noAnswer') }) + phone('s-full', L('<b>В приёме нет места.</b> Можно поделить остаток.', '<b>No room in the meal.</b> What’s left can still be split.'), { net: 'full', toast: O('full') }) + phone('s-pick', L('<b>Блюдо меняли после деления.</b> Отданное добавлено строкой, лист не открывается.', '<b>The dish was edited since.</b> What was given is a row of its own, the sheet doesn’t open.'), { edited: 2, toast: T('split.restored_dish_pick') }))}
${section('edge', L('5. Крайние данные', '5. Edge data'), L('320 px, имя и блюдо из 80 символов, слово из 40, пятизначные числа, крупный шрифт.', '320 px, an 80-character name and dish, a 40-character word, five-digit numbers, large text.'),
  phone('e-list', L('Список на 320 px', 'The list at 320 px'), { items: BIG(), made: LST }, 'w320 short') + phone('e-ask', L('Вопрос, имя из 80 символов', 'The question, 80-character name'), again(0, { items: BIG(), made: [[null, 4, 1, LONG, 'canceled']] }), 'w320') + phone('e-hide', L('«Убрать», слово из 40', 'Remove, 40-character word'), { items: BIG(), made: [[null, 4, 1, WORD, 'declined']], hide: 0 }, 'w320') + phone('e-xl', L('Крупный шрифт', 'Large text'), again(0, { made: [[null, 4, 1, ANNA, 'declined']] }), 'w320 xl') + phone('e-xll', L('Крупный шрифт, список', 'Large text, the list'), START.all, 'w320 xl short'))}
<section id="desk"><h2 class="ph">${L('6. Компьютер', '6. Desktop')}</h2><div class="scrollx">${phone('d-ask', L('Вопрос', 'The question'), again(), 'desk')}</div><div class="scrollx">${phone('d-list', L('Список', 'The list'), START.all, 'desk')}</div></section>
<section id="copy" class="spec"><h2 class="ph">${L('Тексты', 'Copy')}</h2><table><thead><tr><th>key</th><th>RU</th><th>EN</th></tr></thead><tbody>${COPY.map(c => `<tr><td>${c[0]}</td>${[1, 2].map(i => `<td>${c[i]}${c[i + 2] ? `<br><s class="old">${c[i + 2]}</s>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
fetch('sprite.svg').then(r => r.text()).then(s => { document.body.insertAdjacentHTML('beforeend', s); document.getElementById('doc').innerHTML = body;
  EDIT(phones['s-pick']); takeBack(phones['s-pick'], phones['s-pick'].splits[0]);
  Object.keys(phones).forEach(draw); side(); document.body.dataset.ready = 1; });
document.addEventListener('click', e => {
  const c = e.target.closest('[data-c]'); if (c) { const [k, v] = c.dataset.c.split(':'); if (k === 'start') start = v; if (k === 'net') { net = v; phones.live.net = v; draw('live'); return side(); } return reset(); }
  const r = e.target.closest('[data-r]'); if (r) { phones.live.splits.find(s => s.status === 'pending').status = r.dataset.r; phones.live.toast = ''; draw('live'); return side(); }
  const p = e.target.closest('.phone'), b = e.target.closest('[data-a]'); if (p && b && b.getAttribute('aria-disabled') !== 'true') act(p.id, b.dataset.a); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const p = e.target.closest('.phone'), S = p && phones[p.id]; if (S?.dlg && !S.dlg.load) act(p.id, 'close'); else if (S?.sheet) act(p.id, 'closeSheet'); });
addEventListener('DOMContentLoaded', () => { const b = document.querySelector('.pv-bar'); if (!b) return;
  b.insertAdjacentHTML('beforeend', `<span>${L('Язык', 'Language')}</span><div class="pv-seg">${['ru', 'en'].map(l => `<button type="button" data-l="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('')}</div>`);
  b.addEventListener('click', e => { const l = e.target.dataset?.l; if (!l) return; try { localStorage.setItem('oct-preview-lang', l); } catch (x) {} const u = new URL(location); u.searchParams.delete('lang'); location.href = u; }); });
