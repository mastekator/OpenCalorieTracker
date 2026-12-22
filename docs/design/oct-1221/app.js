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
/* A drawn stand-in for the user's photo: pizza and a salad on a wooden table. */
const PHOTO = `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="200" fill="#8a6444"/><path d="M0 48h200M0 102h200M0 158h200" stroke="#6f4e34" stroke-width="3"/><circle cx="84" cy="108" r="72" fill="#efe9df"/><circle cx="84" cy="108" r="62" fill="#c98a45"/><circle cx="84" cy="108" r="53" fill="#d9573a"/>${[[60,84],[104,78],[84,116],[52,122],[112,120],[86,146]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="#f7e7bd"/>`).join('')}${[[80,92],[70,134],[108,100]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="5" fill="#3f7d3a" transform="rotate(${x} ${x} ${y})"/>`).join('')}<g stroke="#8c5a2a" stroke-width="1.5" opacity=".6"><path d="M84 46v124M22 108h124M40 64l88 88M128 64l-88 88"/></g><circle cx="168" cy="40" r="38" fill="#f4f1ea"/><circle cx="168" cy="40" r="29" fill="#6fa653"/><circle cx="158" cy="34" r="7" fill="#d84c3c"/><circle cx="176" cy="48" r="7" fill="#d84c3c"/><path d="M160 50q8-8 18-20" stroke="#e7c9a8" stroke-width="7" stroke-linecap="round"/></svg>`;
const illo = c => `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="var(--illo-tile)"/>${c === 'pizza' ? '<path d="M24 38 11 15q13-7 26 0z" fill="var(--illo-yellow)"/><path d="M11 15q13-7 26 0" stroke="var(--illo-tan)" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="20" cy="21" r="2.6" fill="var(--illo-red)"/><circle cx="28" cy="21" r="2.6" fill="var(--illo-red)"/><circle cx="24" cy="29" r="2.6" fill="var(--illo-red)"/>' : '<path d="M10 23h28a14 14 0 0 1-28 0z" fill="var(--illo-white)"/><circle cx="18" cy="20" r="6" fill="var(--illo-green)"/><circle cx="28" cy="19" r="6" fill="var(--illo-leaf)"/><circle cx="23" cy="17" r="3.5" fill="var(--illo-red)"/>'}</svg>`;
const pic = (k, s = '') => `<span class="pic ${s} ${k === 'photo' ? '' : 'pic--illo'}">${k === 'photo' ? PHOTO : illo(k)}</span>`;

/* ---- data ---- */
const SASHA = () => L('Саша', 'Sam'), ANYA = () => L('Аня', 'Alex');
const LONGN = () => L('Александра-Виктория Константинопольская-Преображенская', 'Alexandria-Victoria Featherstonehaugh-Cholmondeley');
const LONG80 = () => L('Пицца на тонком тесте с томатами, моцареллой, базиликом, рукколой и оливками 32', 'Thin crust pizza with tomatoes, mozzarella, basil, arugula and black olives, 32');
const WORD40 = () => L('Сверхдлинноеназваниеблюдабезпробеловвооо', 'Superlongdishnamewithoutanyspacesatall40');
const PIZZA = () => ({ t: L('Пицца «Маргарита»', 'Pizza Margherita'), g: 400, k: 1001, p: 44, f: 36, c: 124, i: 'pizza' });
const SALAD = () => ({ t: L('Салат с тунцом', 'Tuna salad'), g: 250, k: 310, p: 24, f: 18, c: 12, i: 'salad' });
const DINNER = () => [PIZZA(), SALAD()];
const add = ds => ds.reduce((a, d) => ({ g: a.g + d.g, k: a.k + d.k, p: a.p + d.p, f: a.f + d.f, c: a.c + d.c }), { g: 0, k: 0, p: 0, f: 0, c: 0 });
/* Recipient part = whole − sender part, per dish and per value (AC-B.4). */
const part = (d, m, t, rest) => { const o = { ...d }; for (const k of ['g', 'k', 'p', 'f', 'c']) { const a = Math.round(d[k] * m / t); o[k] = rest ? d[k] - a : a; } return o; };
console.assert(part(PIZZA(), 1, 2).k === 501 && part(PIZZA(), 1, 2, true).k === 500 && part(PIZZA(), 3, 7).g + part(PIZZA(), 3, 7, true).g === 400, 'parts must add up');
const ofParts = (m, t) => L(`${m}${NB}из${NB}${t} частей`, `${m}${NB}of${NB}${t} parts`);
const DIN = () => L('Ужин', 'Dinner'), TODAYW = () => L('сегодня', 'today');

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

/* ---- NEW: plate + counters ---- */
const plate = (t, m, only) => {
  const pt = i => { const a = i / t * 2 * Math.PI - Math.PI / 2; return [60 + 50 * Math.cos(a), 60 + 50 * Math.sin(a)]; };
  let s = '';
  for (let i = 0; i < t; i++) { const [a, b] = pt(i), [c, d] = pt(i + 1); s += `<path class="${i < m ? 'mine' : 'rest'}" d="M60 60 ${a} ${b}A50 50 0 0 1 ${c} ${d}z"/>`; }
  return `<svg class="plate" viewBox="0 0 120 120" aria-hidden="true">${s}<circle class="rim" cx="60" cy="60" r="57"${only ? ' stroke-dasharray="5 5"' : ''}/></svg>`;
};
const counter = (id, l, v, min, max) => `<div class="cnt" role="group" aria-label="${l}"><span class="cnt__l">${l}</span><div class="cnt__r"><button type="button" class="cnt__b" data-a="${id}-" aria-label="${L('Меньше', 'Fewer')}: ${l}"${v <= min ? ' disabled' : ''}>${I.minus}</button><span class="cnt__v" role="spinbutton" tabindex="0" data-spin="${id}" aria-label="${l}" aria-valuenow="${v}" aria-valuemin="${min}" aria-valuemax="${max}">${v}</span><button type="button" class="cnt__b" data-a="${id}+" aria-label="${L('Больше', 'More')}: ${l}"${v >= max ? ' disabled' : ''}>${I.plus}</button></div></div>`;
const personRow = (name, on, o = {}) => `<button type="button" class="row" role="radio" aria-checked="${!!on}" ${o.a || ''}${o.dis ? ' aria-disabled="true"' : ''}>${o.me ? `<span class="ava ava--me">${I.pie}</span>` : ava(name)}<span class="row__m">${name}${o.sub ? `<small>${o.sub}</small>` : ''}</span><span class="radio"></span></button>`;

function splitSheet(o = {}) {
  const ds = o.ds || DINNER(), t = o.t || 2, m = o.m || 1, only = o.who === 'me', name = o.name || SASHA(), max = o.max || 12;
  const A = add(ds.map(d => part(d, m, t))), B = add(ds.map(d => part(d, m, t, true)));
  const people = o.people || [name];
  const rows = o.none || o.alloff ? '' : people.map((p, i) => personRow(p, !only && i === 0, { a: 'data-a="who-sasha"', dis: o.block, sub: o.block && i === 0 ? o.block : '' })).join('');
  const extra = o.none ? `<button type="button" class="row row--act">${I.add}<span class="row__m">${L('Добавить человека', 'Add a person')}</span></button>`
    : o.alloff ? `<button type="button" class="row">${I.people}<span class="row__m">${L('Открыть «Люди»', 'Open People')}<small>${L('Вы пока ни с кем не делитесь блюдами. Это можно включить у нужного человека.', 'You aren’t sharing dishes with anyone yet. Turn it on for the person you want.')}</small></span>${I.chev}</button>`
    : o.many ? `<button type="button" class="row row--act"><span class="row__m">${L('Показать всех', 'Show all')} · ${o.many}</span></button>` : '';
  return sheet(L('Разделить', 'Split'), `${o.title || DIN()} · ${kc(add(ds).k)}`, `
${o.err || ''}
<section class="list" role="radiogroup" aria-label="${L('С кем делите', 'Split with')}"><p class="list__title">${L('С кем делите', 'Split with')}</p><div class="list__rows">${rows}${personRow(L('Только моя доля', 'Just my share'), only, { me: 1, a: 'data-a="who-me"', sub: L('Никому не отправлять', 'Don’t send to anyone') })}${extra}</div></section>
<div class="parts">${plate(t, m, only)}<div class="counts">${counter('t', L('Всего частей', 'Total parts'), t, 2, max)}${counter('m', L('Из них мои', 'Mine'), m, 1, t - 1)}</div></div>
${o.tiny ? `<p class="muted">${o.tiny}</p>` : ''}
<div class="split" aria-live="polite"><div><p class="split__n"><i></i><span>${L('Мне', 'Me')}</span></p><p><b>${kc(A.k)}</b></p><p class="muted">${gr(A.g)} · ${m}${NB}${L('из', 'of')}${NB}${t}</p></div>${only ? '' : `<div><p class="split__n"><i class="rest"></i><span>${name}</span></p><p><b>${kc(B.k)}</b></p><p class="muted">${gr(B.g)} · ${t - m}${NB}${L('из', 'of')}${NB}${t}</p></div>`}</div>
${only || o.nophoto ? '' : `<div class="list__rows"><div class="row">${pic('photo', 'pic--s')}<span class="row__m">${L('С фото', 'Include photo')}</span>${sw(o.photo !== false, L('С фото', 'Include photo'), 'data-a="photo"')}</div>${o.partial && o.photo !== false ? `<p class="warnline">${I.warn}<span>${L(`${name} увидит весь снимок, а не только это блюдо.`, `${name} will see the whole photo, not just this dish.`)}</span></p>` : ''}</div>`}
<div class="foot">${btn(only ? L('Оставить мою долю', 'Keep my share') : L('Отправить', 'Send'), 'btn--primary', 'data-a="send"' + (o.dis ? ' disabled' : ''))}${only ? '' : `<p class="muted">${L(`${name} увидит предложение, когда откроет приложение. Уведомление не придёт.`, `${name} will see this next time they open the app. No notification is sent.`)}</p>`}</div>`);
}

/* ---- sender: meal ---- */
const ST = {
  wait: () => ['clock', '', L('Ждёт ответа · ещё 7 дней', 'Waiting for a reply · 7 days left'), L('Отозвать', 'Withdraw')],
  ok: () => ['check', 'badge--ok', L('Принято', 'Accepted'), ''],
  no: () => ['no', 'badge--warn', L('Отклонено', 'Declined'), L('Вернуть целое', 'Restore the whole')],
  exp: () => ['hour', 'badge--warn', L('Срок истёк', 'Expired'), L('Вернуть целое', 'Restore the whole')],
  rev: () => ['undo', '', L('Отозвано', 'Withdrawn'), L('Вернуть целое', 'Restore the whole')],
  gone: () => ['undo', '', L('Отменено: связь удалена', 'Canceled: no longer connected'), L('Вернуть целое', 'Restore the whole')],
  back: () => ['check', '', L('Целое возвращено', 'Whole restored'), ''],
};
const share = (st, o = {}) => { const [i, c, t, a] = ST[st](), nm = o.name || SASHA(), m = o.m || 1, T = o.t || 2;
  return `<div class="share">${ava(nm)}<div class="share__m"><div>${nm}<p class="muted">${o.what || L('Весь ужин', 'Whole dinner')} · ${L('отдано', 'gave')} ${ofParts(T - m, T)}</p></div><span class="badge ${c}">${I[i]}<span>${t}</span></span>${a && !o.off ? btn(a, 'btn--sm btn--plain', `data-a="${st === 'wait' ? 'revoke' : 'restore'}"`) : ''}${a && o.off ? `<p class="muted">${L('Изменить можно, когда появится сеть.', 'You can change this once you’re online.')}</p>` : ''}</div></div>`; };
const mineRow = () => `<div class="share"><span class="ava ava--me">${I.pie}</span><div class="share__m"><div>${L('Только моя доля', 'Just my share')}<p class="muted">${L('Весь ужин', 'Whole dinner')} · ${ofParts(1, 2)}</p></div></div></div>`;
const dishRow = d => `<div class="dish">${pic(d.i, 'pic--s')}<div class="dish__h"><span>${d.t}</span><span>${kc(d.k)}</span></div><p class="muted">${gr(d.g)} · ${mac(d)}</p></div>`;
const meal = (o = {}) => { const ds = o.ds || DINNER(), s = add(ds);
  return `<div class="scroll scroll--flow">${o.off ? offbar() : ''}${nav(`${DIN()}, ${TODAYW()}`, `<button class="ibtn" aria-label="${L('Действия с приёмом пищи', 'Meal actions')}">${I.dots}</button>`, I.x, L('Закрыть', 'Close'))}
${o.top || ''}<div class="sum">${pic(o.pic || 'photo')}<div><p class="big"><b>${n(s.k)}</b> ${L('ккал', 'kcal')}</p><p class="muted">${mac(s)}</p></div></div>
<div class="acts2">${btn(I.pie + L('Разделить', 'Split'), 'btn--sm btn--tonal', 'data-a="open"')}${btn(L('Пересчитать по фото', 'Recalculate from photo'), 'btn--sm btn--plain')}</div>
${o.shares ? `<section class="list shares"><p class="list__title">${L('Разделено', 'Shared')}</p><div class="list__rows">${o.shares}</div></section>` : ''}
${list(L('Блюда', 'Dishes'), ds.map(dishRow).join(''))}<div style="margin-top:auto" class="foot">${btn(L('Сохранить', 'Save'))}${btn(L('Удалить запись', 'Delete entry'), 'btn--sm btn--danger')}</div></div>`; };
const dishSheet = () => sheet(L('Блюдо', 'Dish'), '', `<label class="field">${L('Название', 'Name')}<span class="field__b">${PIZZA().t}</span></label><label class="field">${L('Вес, г', 'Weight, g')}<span class="field__b">400</span></label><p class="muted">${kc(1001)} · ${mac(PIZZA())}</p><div class="list__rows"><button class="row row--act">${I.pie}<span class="row__m">${L('Разделить блюдо', 'Split this dish')}</span>${I.chev}</button></div><div class="foot">${btn(L('Готово', 'Done'))}${btn(L('Удалить блюдо', 'Delete dish'), 'btn--sm btn--danger')}</div>`);

/* ---- recipient: offers ---- */
const GOT = () => DINNER().map(d => part(d, 1, 2, true));
const offer = (o = {}) => { const ds = o.ds || GOT(), s = add(ds), nm = o.name || ANYA();
  return `<section class="offer" aria-label="${L('Предложение', 'Offer')}: ${nm}"><p class="offer__cap">${L(`${nm} делится с вами`, `${nm} is sharing with you`)}</p>
<div class="offer__b">${pic(o.pic || 'photo')}<div><p class="offer__t">${ds.map(d => d.t).join(', ')}</p><p class="offer__n">${kc(s.k)} · ${gr(s.g)}</p><p class="muted">${mac(s)}</p></div></div>
<button type="button" class="when" data-a="details" aria-label="${L('Куда записать', 'Where to log it')}: ${o.when || `${DIN()}, ${TODAYW()}`}">${I.cal}<span>${o.when || `${DIN()} · ${TODAYW()}, ${tm(19, 20)}`}</span>${I.chev}</button>
${o.err || ''}<div class="offer__a">${btn(L('Принять', 'Accept'), 'btn--sm btn--primary', 'data-a="accept"' + (o.off ? ' disabled' : ''))}${btn(L('Отклонить', 'Decline'), 'btn--sm btn--plain', 'data-a="decline"' + (o.off ? ' disabled' : ''))}</div>
${o.off ? `<p class="muted">${L('Ответить можно, когда появится сеть.', 'You can reply once you’re online.')}</p>` : ''}${o.more ? `<button type="button" class="more"><span>${o.more}</span>${I.chev}</button>` : ''}</section>`; };
const quiet = (c, t, a) => `<section class="offer offer--quiet" role="status"><p class="offer__cap">${c}</p><p class="offer__n">${t}</p><div class="offer__a">${a}</div></section>`;
const mealRow = (k, time, names, kcal, p, b = '') => `<div class="row">${pic(p, 'pic--s')}<span class="row__m">${k} · ${time}<small>${names}</small>${b}</span><span class="row__v">${n(kcal)}</span></div>`;
const today = (o = {}) => `<div class="scroll">${o.off ? offbar() : ''}<p class="date">${L('Вторник, 22 декабря', 'Tuesday, December 22')}</p><h1 class="bg-h">${L('Сегодня', 'Today')}</h1>
<section class="card"><p class="muted">${L('Осталось', 'Left')}</p><p class="big"><b>${n(o.left || 1240)}</b> ${L('ккал', 'kcal')}</p></section>${o.card || ''}
${list(L('Приёмы пищи', 'Meals'), (o.rows || '') + mealRow(L('Обед', 'Lunch'), tm(13, 10), L('Куриный суп, хлеб', 'Chicken soup, bread'), 420, 'salad') + mealRow(L('Завтрак', 'Breakfast'), tm(8, 40), L('Овсянка с ягодами', 'Oatmeal with berries'), 340, 'salad'))}</div>${o.desk ? '' : tabbar(0)}${o.toast || ''}`;
const offerSheet = (o = {}) => { const ds = o.ds || GOT(), s = add(ds), nm = o.name || ANYA(); return sheet(L(`${nm} делится с вами`, `${nm} is sharing with you`), '', `
${o.nophoto ? '' : pic('photo', 'pic--l')}${list('', ds.map(dishRow).join(''), `${L('Всего', 'Total')}: ${kc(s.k)}, ${gr(s.g)}. ${L('Оценка по фото. По вашим ограничениям не проверялось.', 'Estimated from a photo. Not checked against your dietary restrictions.')}`)}
<section class="list"><p class="list__title">${L('Куда записать', 'Where to log it')}</p><div class="seg" role="radiogroup" aria-label="${L('Приём пищи', 'Meal')}">${[L('Завтрак', 'Breakfast'), L('Обед', 'Lunch'), DIN(), L('Перекус', 'Snack')].map((t, i) => `<button role="radio" aria-checked="${i === (o.night ? 3 : 2)}">${t}</button>`).join('')}</div>
${o.night ? `<div class="list__rows" role="radiogroup" aria-label="${L('День', 'Day')}"><button class="row" role="radio" aria-checked="true"><span class="row__m">${L('Вчера, 21 декабря', 'Yesterday, December 21')}<small>${L('Как поздний приём', 'As a late meal')}</small></span><span class="radio"></span></button><button class="row" role="radio" aria-checked="false"><span class="row__m">${L('Сегодня, 22 декабря', 'Today, December 22')}<small>${tm(1, 20)}</small></span><span class="radio"></span></button></div>` : `<div class="list__rows"><button class="row">${I.cal}<span class="row__m">${o.day || L('Сегодня, 22 декабря', 'Today, December 22')}<small>${tm(19, 20)}</small></span>${I.chev}</button></div>`}</section>
<div class="foot">${btn(L('Принять', 'Accept'))}${btn(L('Отклонить', 'Decline'), 'btn--sm btn--plain')}</div>`); };

/* ---- People ---- */
const pRow = (nm, sub) => `<button type="button" class="row">${ava(nm)}<span class="row__m">${nm}<small>${sub}</small></span>${I.chev}</button>`;
const DISHES = () => L('Блюда', 'Dishes');
const sharesD = () => L('Вы делитесь: блюда', 'You share: dishes'), sharesN = () => L('Вы ничем не делитесь', 'You share nothing');
const peopleScr = (rows, o = {}) => `<div class="scroll">${o.off ? offbar() : ''}${o.desk ? '' : nav()}<h1 class="bg-h">${L('Люди', 'People')}</h1>${rows ? list('', rows) + (o.inv ? list(L('Ждёт ответа', 'Pending'), `<div class="row row--wrap">${I.link}<span class="row__m">${L('Приглашение', 'Invitation')}<small>${L(`Действует до завтра, ${tm(14, 20)}`, `Valid until tomorrow, ${tm(14, 20)}`)}</small></span>${btn(L('Отозвать', 'Withdraw'), 'btn--sm btn--plain')}</div>`) : '') + btn(I.add + L('Добавить человека', 'Add a person'), 'btn--tonal', o.off ? 'disabled' : '') + `<p class="muted">${o.off ? L('Добавить человека и изменить доступ можно, когда появится сеть.', 'You can add people and change access once you’re online.') : L('Люди из списка видят только ваше имя и то, чем вы делитесь. Дневник, вес и цели не видны.', 'People here only see your name and what you share. Your diary, weight and goals stay private.')}</p>`
  : `<div class="empty"><span class="empty__i">${I.people}</span><h2>${L('Делите еду с близкими', 'Share food with people you know')}</h2><p>${L('Добавьте человека один раз. Потом можно разделить блюдо, и каждый запишет свою часть.', 'Add someone once. Then split a dish and each of you logs your own part.')}</p>${btn(I.add + L('Добавить человека', 'Add a person'))}${btn(L('У меня есть код', 'I have a code'), 'btn--sm btn--plain')}</div>`}</div>${o.desk ? '' : tabbar(4)}`;
const personScr = (o = {}) => { const nm = o.name || SASHA(), on = o.on !== false; return `<div class="scroll">${o.desk ? '' : nav()}<div class="empty" style="padding-block:0">${ava(nm, 'ava--l')}<h1 class="bg-h" style="max-width:100%;font-size:var(--text-title-size)">${nm}</h1></div>
${list(L('Чем делюсь я', 'What I share'), `<div class="row">${I.dish}<span class="row__m">${DISHES()}</span>${sw(on, `${L('Чем делюсь я', 'What I share')}: ${DISHES()}`)}</div>`, on ? L('Можно отправить часть блюда. Каждую отправку подтверждаете вы.', 'You can send part of a dish. You confirm each one.') : L(`${nm} не появится в списке, когда вы делите блюдо. Уже отправленное останется.`, `${nm} won’t appear when you split a dish. Anything already sent stays.`))}
${list(L('Чем делятся со мной', 'What they share with me'), `<div class="row">${I.dish}<span class="row__m">${DISHES()}</span><span class="row__v">${o.their === false ? L('Выключено', 'Off') : L('Включено', 'On')}</span></div>`, L('Это меняет только сам человек.', 'Only they can change this.'))}
${list('', `<button type="button" class="row row--del">${L('Удалить связь', 'Remove connection')}</button>`)}</div>${o.desk ? '' : tabbar(4)}`; };
const settings = () => `<div class="scroll"><h1 class="bg-h">${L('Профиль', 'Profile')}</h1>${list(L('Дополнительно', 'More'), [L('Серии и награды', 'Streaks and awards'), L('Вода и напитки', 'Water and drinks'), L('Клетчатка и микроэлементы', 'Fiber and micronutrients')].map(t => `<div class="row">${I.drop}<span class="row__m">${t}</span>${I.chev}</div>`).join(''))}${list('', `<div class="row">${I.people}<span class="row__m">${L('Люди', 'People')}</span><span class="row__v">2</span>${I.chev}</div>`, L('С кем вы делите блюда.', 'Who you split dishes with.'))}${list(L('На этом телефоне', 'On this phone'), `<div class="row">${I.clock}<span class="row__m">${L('Напоминания', 'Reminders')}</span>${I.chev}</div>`)}</div>${tabbar(4)}`;
const codeField = (v, e) => `<label class="field ${e ? 'field--err' : ''}">${L('Код приглашения', 'Invitation code')}<span class="field__b code">${v}</span>${e ? `<span class="field__e">${I.warn}<span>${e}</span></span>` : ''}</label>`;
const addSheet = (v = '', e = '') => sheet(L('Добавить человека', 'Add a person'), '', `<div class="list__rows"><button class="row">${I.link}<span class="row__m">${L('Пригласить', 'Invite')}<small>${L('Ссылка и код для одного человека на этом сервере', 'A link and code for one person on this server')}</small></span>${I.chev}</button></div><p class="muted" style="text-align:center">${L('или', 'or')}</p>${codeField(v || `<span style="color:var(--color-text-secondary)">XXXX-XXXX</span>`, e)}${btn(L('Продолжить', 'Continue'))}`);
const inviteSheet = () => sheet(L('Приглашение готово', 'Invitation ready'), '', `<div class="invite"><span class="muted">${L('Код', 'Code')}</span><b class="code">K7M4-9QXD</b><span class="muted">${L(`Действует 24 часа, до завтра, ${tm(14, 20)}`, `Valid for 24 hours, until tomorrow, ${tm(14, 20)}`)}</span></div><p class="muted">${L('Приглашение подойдёт одному человеку и один раз. Срок есть только у него: сама связь останется, пока её не удалит один из вас.', 'It works once, for one person. Only the invitation expires: the connection stays until one of you removes it.')}</p><p class="muted">${L('Код и ссылку показываем один раз.', 'The code and link are shown only once.')}</p><div class="foot">${btn(I.send + L('Поделиться ссылкой', 'Share link'))}${btn(L('Скопировать ссылку', 'Copy link'), 'btn--tonal')}</div>`);
const connect = (nm = ANYA()) => sheet(L('Связаться?', 'Connect?'), '', `<div class="empty" style="padding-block:0">${ava(nm, 'ava--l')}<h2 style="max-width:100%;overflow-wrap:break-word;hyphens:auto">${nm}</h2><p>${L('Вы сможете делить блюда друг с другом. Каждую отправку подтверждаете вы.', 'You’ll be able to split dishes with each other. You confirm each one.')}</p></div>${list('', `<div class="row">${ava(SASHA())}<span class="row__m">${SASHA()}<small>${L('Так вас увидят. Больше о вас ничего не видно', 'How you’ll appear. Nothing else about you is visible')}</small></span></div>`)}<div class="foot">${btn(L('Связаться', 'Connect'))}${btn(L('Не сейчас', 'Not now'), 'btn--sm btn--plain')}</div>`);
const nameSheet = () => sheet(L('Как вас подписать?', 'What’s your name?'), L('Имя увидят только люди, с которыми вы связаны.', 'Only people you’re connected with will see it.'), `<label class="field">${L('Имя', 'Name')}<span class="field__b">${SASHA()}</span></label>${btn(L('Продолжить', 'Continue'))}`);

/* ---- live demo: one state, two phones ---- */
const D0 = () => ({ scr: 'meal', who: 'sasha', t: 2, m: 1, photo: true, st: null, toast: false, dlg: null });
let D = D0();
const mine = () => DINNER().map(d => part(d, D.sm, D.stt)), theirs = () => DINNER().map(d => part(d, D.sm, D.stt, true));
function drawDemo() {
  const a = document.getElementById('demo-a'), b = document.getElementById('demo-b'); if (!a) return;
  const cut = D.st && D.st !== 'back';
  const base = meal({ ds: cut ? mine() : DINNER(), shares: D.st === 'me' ? mineRow().replace(ofParts(1, 2), ofParts(D.sm, D.stt)) : D.st ? share(D.st, { m: D.sm, t: D.stt }) : '' });
  a.innerHTML = D.scr === 'split' ? over(base, splitSheet({ who: D.who, t: D.t, m: D.m, photo: D.photo }))
    : D.dlg === 'revoke' ? over(base, revokeBox()) : base + (D.toast ? toast(D.st === 'me' ? L('Оставили вашу долю', 'Kept your share') : `${L('Отправлено', 'Sent')} · ${SASHA()}`, L('Отменить', 'Undo'), 'data-a="undo"') : '');
  const got = D.st === 'ok' ? theirs() : null;
  b.innerHTML = today({ card: D.st === 'wait' ? offer({ ds: theirs(), pic: D.sp ? 'photo' : 'pizza' }) : '', rows: got ? mealRow(DIN(), tm(19, 20), got.map(d => d.t).join(', '), add(got).k, D.sp ? 'photo' : 'pizza') : '', left: got ? 1240 - add(got).k : 1240, toast: got ? toast(`${L('Записано', 'Logged')}: ${DIN()}, ${TODAYW()}`, L('Открыть', 'Open')) : '' });
}
const revokeBox = () => alertBox(L('Отозвать предложение?', 'Withdraw the offer?'), L('Что оставить в вашем дневнике?', 'What should stay in your diary?'), [btn(L('Вернуть целое', 'Restore the whole'), 'btn--sm btn--primary', 'data-a="rev-whole"'), btn(L('Оставить мою часть', 'Keep my part'), 'btn--sm btn--tonal', 'data-a="rev-keep"'), btn(L('Не отзывать', 'Don’t withdraw'), 'btn--sm btn--plain', 'data-a="close"')]);
function act(a) {
  if (a === 't+' && D.t < 12) D.t++; else if (a === 't-' && D.t > 2) { D.t--; D.m = Math.min(D.m, D.t - 1); }
  else if (a === 'm+' && D.m < D.t - 1) D.m++; else if (a === 'm-' && D.m > 1) D.m--;
  else if (a === 'who-me') D.who = 'me'; else if (a === 'who-sasha') D.who = 'sasha'; else if (a === 'photo') D.photo = !D.photo;
  else if (a === 'open' && (!D.st || D.st === 'back')) { D = D0(); D.scr = 'split'; }
  else if (a === 'close') { D.scr = 'meal'; D.dlg = null; }
  else if (a === 'send') Object.assign(D, { scr: 'meal', st: D.who === 'me' ? 'me' : 'wait', sm: D.m, stt: D.t, sp: D.photo, toast: true });
  else if (a === 'undo') D = D0(); else if (a === 'accept') Object.assign(D, { st: 'ok', toast: false }); else if (a === 'decline') Object.assign(D, { st: 'no', toast: false });
  else if (a === 'revoke') Object.assign(D, { dlg: 'revoke', toast: false }); else if (a === 'rev-keep') Object.assign(D, { dlg: null, st: 'rev' });
  else if (a === 'rev-whole' || a === 'restore') Object.assign(D, { dlg: null, st: 'back', toast: false }); else if (a === 'reset') D = D0(); else return;
  drawDemo();
}
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || !el.closest('#demo')) return; const a = el.dataset.a, p = el.closest('.phone')?.id, y = p && document.querySelector(`#${p} .sheet`)?.scrollTop; act(a); if (p) { document.querySelector(`#${p} [data-a="${a}"]`)?.focus({ preventScroll: true }); const s = document.querySelector(`#${p} .sheet`); if (s && y) s.scrollTop = y; } });
document.addEventListener('keydown', e => { const id = e.target.dataset?.spin; if (!id || !e.target.closest('#demo')) return; const d = { ArrowUp: '+', ArrowRight: '+', ArrowDown: '-', ArrowLeft: '-' }[e.key]; if (!d) return; e.preventDefault(); act(id + d); document.querySelector(`#demo [data-spin="${id}"]`).focus(); });

function render() {
  document.documentElement.lang = lang;
  const m0 = meal(), t0 = today(), P = peopleScr(pRow(SASHA(), sharesD()) + pRow(L('Мама', 'Mom'), sharesN()), {});
  const half = () => DINNER().map(d => part(d, 1, 2)), SN = SASHA(), AN = ANYA();
  const longD = () => [{ ...PIZZA(), t: LONG80(), g: 9999, k: 12480 }, { ...SALAD(), t: WORD40() }];
  const sec = (id, t, lead, f) => `<section id="${id}"><h2 class="doc-h2">${t}</h2><p class="doc-lead">${lead}</p><div class="frames">${f.join('')}</div></section>`;
  document.getElementById('doc').innerHTML = `<h1 class="doc-h1">${L('Разделить блюдо с другим человеком', 'Split a dish with another person')}</h1>
<p class="doc-lead">${L('Один записывает ужин и делит его на части. Второй получает свою часть карточкой на «Сегодня» и принимает её. Первый раздел живой: кнопки и счётчики работают, оба телефона связаны.', 'One person logs dinner and splits it into parts. The other gets their part as a card on Today and accepts it. The first section is live: buttons and counters work and the two phones are linked.')}</p>
${sec('demo', L('1 · Попробуйте: два телефона', '1 · Try it: two phones'), L(`Слева ${AN}, справа ${SN}. «Разделить» → «Отправить»: два касания. Затем «Принять» или «Отклонить» справа. ${btn('Начать заново', 'btn--sm btn--plain', 'data-a="reset"')}`, `${AN} on the left, ${SN} on the right. Split → Send: two taps. Then Accept or Decline on the right. ${btn('Start over', 'btn--sm btn--plain', 'data-a="reset"')}`), [phone('', cap(AN, L('открытый ужин', 'an opened dinner')), '', 'demo-a'), phone('', cap(SN, L('экран «Сегодня»', 'the Today screen')), '', 'demo-b')])}
${sec('split', L('2 · Лист «Разделить»', '2 · The Split sheet'), L('Тарелка показывает, сколько частей всего и какие мои. Отдельная кнопка у приёма, для одного блюда — строка в его карточке.', 'The plate shows the total and which parts are mine. A button on the meal; for a single dish, a row in its sheet.'), [
  phone(over(m0, splitSheet()), cap(L('Пополам', 'In half'), L('всё выбрано заранее, остаётся «Отправить»', 'everything is preselected, just tap Send'))),
  phone(over(m0, dishSheet()), cap(L('Одно блюдо', 'One dish'), L('вход из карточки блюда', 'entry from the dish sheet'))),
  phone(over(m0, splitSheet({ ds: [PIZZA()], title: PIZZA().t, t: 8, m: 3, partial: 1 })), cap(L('Пицца на 8 кусков, мои 3', 'Pizza in 8, 3 are mine'), L('отправляется не весь ужин, поэтому есть предупреждение о снимке', 'not the whole dinner, so there is a photo warning'))),
  phone(over(m0, splitSheet({ who: 'me' })), cap(L('Только моя доля', 'Just my share'), L('без отправки и без «С фото», работает офлайн', 'nothing is sent, no photo switch, works offline'))),
  phone(over(m0, splitSheet({ none: 1, who: 'me' })), cap(L('Людей ещё нет', 'No people yet'), L('своя доля доступна сразу', 'your own share still works'))),
  phone(over(m0, splitSheet({ alloff: 1, who: 'me' })), cap(L('«Блюда» выключены у всех', 'Dishes off for everyone'), L('переход в «Люди»', 'a way to People'))),
])}
${sec('sender', L('3 · У отправителя', '3 · The sender'), L('Состояние видно в самом приёме. Отказ и истечение ещё и карточкой на «Сегодня»: своя часть остаётся, целое возвращается только кнопкой.', 'The state is shown in the meal. A decline or expiry also appears on Today: your part stays, and only a button restores the whole.'), [
  phone(meal({ ds: half(), shares: share('wait') }) + toast(`${L('Отправлено', 'Sent')} · ${SN}`, L('Отменить', 'Undo')), cap(L('Сразу после отправки', 'Right after sending'), L('«Отменить» возвращает прежние числа', 'Undo brings the old numbers back'))),
  phone(meal({ ds: half(), shares: ['wait', 'ok', 'no', 'exp', 'rev', 'gone', 'back'].map(s => share(s)).join('') + mineRow() }), cap(L('Все состояния', 'Every state'), L('для сравнения в одном списке; обычно строка одна', 'side by side for comparison; usually there is one row')), 'tall'),
  phone(over(meal({ ds: half(), shares: share('wait') }), revokeBox()), cap(L('Отозвать', 'Withdraw'), L('сразу спрашиваем, что оставить', 'asks what to keep right away'))),
  phone(today({ card: quiet(`${SN} · ${L('предложение отклонено', 'offer declined')}`, L('Ваша часть ужина осталась в дневнике: 656 ккал.', 'Your part of dinner is still in your diary: 656 kcal.'), btn(L('Вернуть целое', 'Restore the whole'), 'btn--sm btn--tonal') + btn(L('Оставить так', 'Leave as is'), 'btn--sm btn--plain')), rows: mealRow(DIN(), tm(19, 20), DINNER().map(d => d.t).join(', '), 656, 'photo', `<span class="badge badge--warn">${I.no}<span>${SN}: ${L('отклонено', 'declined')}</span></span>`) }), cap(L('Отказ на «Сегодня»', 'A decline on Today'), L('при истечении заголовок «срок предложения истёк»', 'on expiry the title says the offer expired'))),
  phone(over(meal({ ds: half(), shares: share('ok') }), alertBox(L('Пересчитать целое?', 'Recalculate the whole?'), L('На фото еда целиком, поэтому результат будет за всё. Свою долю нужно будет указать заново. Второму человеку ничего не отправится.', 'The photo shows all the food, so the result will be for all of it. You’ll need to set your share again. Nothing is sent to the other person.'), [btn(L('Пересчитать', 'Recalculate'), 'btn--sm btn--primary'), btn(L('Отмена', 'Cancel'), 'btn--sm btn--plain')])), cap(L('Пересчёт по фото', 'Recalculate from photo'), L('одинаково у отправителя и получателя', 'the same for sender and recipient'))),
])}
${sec('offer', L('4 · У получателя', '4 · The recipient'), L('Карточка стоит сразу под остатком. Сколько было всего и какая доля у второго, не показываем.', 'The card sits right below what’s left. The whole and the other person’s share are never shown.'), [
  phone(today({ card: offer() }), cap(L('Одно, с фото', 'One, with a photo'), L('«Принять» — одно касание', 'Accept is one tap'))),
  phone(today({ card: offer({ ds: [part(PIZZA(), 3, 8, true)], pic: 'pizza', when: `${DIN()} · ${L('вчера', 'yesterday')}, ${tm(19, 20)}` }) }), cap(L('Без фото, за вчера', 'No photo, for yesterday'), L('иллюстрация блюда, день словами', 'dish illustration, the day in words'))),
  phone(today({ card: offer({ more: L('Ещё 2 предложения', '2 more offers') }) }), cap(L('Несколько', 'Several'), L('на «Сегодня» всегда одна карточка, остальные в листе', 'Today always shows one card, the rest open in a sheet'))),
  phone(over(t0, sheet(L('Предложения', 'Offers'), '', offer() + offer({ ds: [part(PIZZA(), 1, 2, true)], pic: 'pizza', name: L('Мама', 'Mom'), when: `${L('Обед', 'Lunch')} · ${L('вчера', 'yesterday')}, ${tm(13, '05')}` }))), cap(L('Все предложения', 'All offers'), L('каждое принимается отдельно', 'each is accepted separately'))),
  phone(over(t0, offerSheet()), cap(L('Подробно', 'Details'), L('блюда по отдельности, день и приём пищи', 'each dish, day and meal'))),
  phone(over(t0, offerSheet({ night: 1, nophoto: 1 })), cap(L('Ночная еда', 'Late-night food'), L('с 00:00 до 03:59 можно отнести к прошлому дню', 'from 12:00 to 3:59 AM it can go to the previous day'))),
  phone(over(t0, alertBox(L('Отклонить предложение?', 'Decline the offer?'), L(`В ваш дневник ничего не запишется. ${AN} увидит, что вы отклонили.`, `Nothing is added to your diary. ${AN} will see that you declined.`), [btn(L('Отклонить', 'Decline'), 'btn--sm btn--primary'), btn(L('Отмена', 'Cancel'), 'btn--sm btn--plain')])), cap(L('Отказ', 'Declining'), L('один вопрос, потому что вернуть предложение нельзя', 'one question, because it can’t be undone'))),
])}
${sec('people', L('5 · Раздел «Люди»', '5 · People'), L('Настройки → «Люди». Человека добавляют один раз. Ссылка и код живут 24 часа, связь постоянная.', 'Settings → People. You add someone once. The link and code last 24 hours, the connection is permanent.'), [
  phone(settings(), cap(L('Место в профиле', 'Place in Profile'), L('отдельной строкой после «Дополнительно»', 'its own row after More'))),
  phone(peopleScr(''), cap(L('Пусто', 'Empty'), L('зачем это и две кнопки', 'why, plus two actions'))),
  phone(over(P, addSheet()), cap(L('Добавить', 'Add'), L('пригласить или ввести код', 'invite or enter a code'))),
  phone(over(P, nameSheet()), cap(L('Имени нет', 'No name yet'), L('спрашиваем до приглашения или связи', 'asked before inviting or connecting'))),
  phone(over(P, inviteSheet()), cap(L('Приглашение', 'Invitation'), L('срок написан рядом с кодом', 'the expiry is next to the code'))),
  phone(over(P, connect()), cap(L('Подтверждение', 'Confirmation'), L('видно, кто зовёт и как увидят вас', 'who invites you and how you’ll appear'))),
  phone(peopleScr(pRow(SN, sharesD()) + pRow(L('Мама', 'Mom'), sharesN()), { inv: 1 }), cap(L('Список', 'List'), L('неиспользованное приглашение можно отозвать', 'an unused invitation can be withdrawn'))),
  phone(personScr(), cap(L('Экран человека', 'Person'), L('меняю только своё', 'I only change my side'))),
  phone(personScr({ on: false, their: true }), cap(L('Я не делюсь блюдами', 'I don’t share dishes'), L('направления независимы', 'the two directions are independent'))),
  phone(over(personScr(), alertBox(L('Удалить связь?', 'Remove connection?'), L(`${SN}: доступы закроются у вас обоих, предложения без ответа отменятся. Принятые записи останутся. Чтобы связаться снова, понадобится новое приглашение.`, `${SN}: access ends for both of you and unanswered offers are canceled. Accepted entries stay. You’ll need a new invitation to reconnect.`), [btn(L('Удалить', 'Remove'), 'btn--sm btn--danger'), btn(L('Отмена', 'Cancel'), 'btn--sm btn--plain')])), cap(L('Удаление', 'Removing'), L('без согласия второго', 'no consent needed from the other person'))),
])}
${sec('errors', L('6 · Нет сети и ошибки', '6 · Offline and errors'), L('Ничего не ставим в очередь молча. Своя доля работает всегда.', 'Nothing is queued silently. Your own share always works.'), [
  phone(over(meal({ off: 1 }), splitSheet({ who: 'me', block: L('Нужна сеть', 'Needs a connection') })), cap(L('Лист офлайн', 'Sheet offline'), L('выбрана своя доля; при неотправленной записи под именем «Сначала запись должна сохраниться на сервере», в демо «В демо отправка недоступна»', 'your share is selected; for an unsynced entry the line says “This entry has to sync first”, in the demo “Sending isn’t available in the demo”'))),
  phone(today({ off: 1, card: offer({ off: 1 }) }), cap(L('Предложение офлайн', 'Offer offline'), L('видно, но ответить нельзя', 'visible, but no reply possible'))),
  phone(over(m0, splitSheet({ err: banner('err', I.warn, L('Фото не скопировалось, поэтому ничего не отправлено. Ваша запись не изменилась.', 'The photo couldn’t be copied, so nothing was sent. Your entry hasn’t changed.'), btn(L('Отправить без фото', 'Send without photo'), 'btn--sm btn--plain')) })), cap(L('Фото не ушло', 'Photo failed'), L('«Отправить» повторяет попытку', 'Send tries again'))),
  phone(today({ card: quiet(L('Предложение отозвано', 'Offer withdrawn'), L(`${AN} больше не делится этим блюдом. В дневник ничего не записано.`, `${AN} is no longer sharing this. Nothing was added to your diary.`), btn(L('Понятно', 'Got it'), 'btn--sm btn--tonal')) + quiet(L('Срок предложения истёк', 'Offer expired'), L('Прошло 7 дней. В дневник ничего не записано.', '7 days have passed. Nothing was added to your diary.'), btn(L('Понятно', 'Got it'), 'btn--sm btn--tonal')) + quiet(L('Уже принято', 'Already accepted'), L('Вы приняли его на другом устройстве.', 'You accepted it on another device.'), btn(L('Открыть запись', 'Open entry'), 'btn--sm btn--tonal')) }), cap(L('Опоздали с ответом', 'Too late to reply'), L('карточка меняется на месте; здесь все три варианта', 'the card changes in place; all three variants shown'))),
  phone(over(t0, sheet(L('Предложения', 'Offers'), '', offer({ err: banner('err', I.warn, L('Не получилось принять. Проверьте сеть и попробуйте ещё раз.', 'Couldn’t accept. Check your connection and try again.')) }))), cap(L('Сбой при ответе', 'Reply failed'), L('повтор не создаёт дубль', 'retrying never makes a duplicate'))),
  phone(over(P, addSheet('K7M4-9QXX', L('Код не подошёл. Проверьте его или попросите новый.', 'That code didn’t work. Check it or ask for a new one.'))), cap(L('Код не подошёл', 'Wrong code'), L('один текст для неверного, использованного и просроченного', 'one message for wrong, used and expired'))),
  phone(over(m0, splitSheet({ ds: [...DINNER(), { t: L('Соль', 'Salt'), g: 0.5, k: 0, p: 0, f: 0, c: 0, i: 'salad' }], t: 5, m: 2, max: 5, tiny: L('Больше 5 частей не выйдет: в каждой будет меньше 0,1 г («Соль»).', 'No more than 5 parts: each would have under 0.1 g (Salt).') })), cap(L('Слишком мелкие части', 'Parts too small'), L('счётчик останавливается сам и объясняет', 'the counter stops by itself and says why'))),
])}
${sec('edge', L('7 · Длинные названия, 320 px, крупный шрифт', '7 · Long names, 320 px, large text'), L('Названия на 80 символов и слово на 40, пятизначные ккал, 12 человек.', 'An 80-character name, a 40-character word, five-digit kcal, 12 people.'), [
  phone(over(m0, splitSheet({ ds: longD(), title: LONG80(), name: LONGN(), people: [LONGN(), L('Мама', 'Mom'), WORD40()], many: 12, t: 12, m: 11, partial: 1 })), cap(L('Лист, 390', 'Sheet, 390'), L('первые три — с кем делились недавно', 'the first three are the most recent')), 'tall'),
  phone(over(m0, splitSheet({ ds: [PIZZA()], title: PIZZA().t, partial: 1 })), cap('320', L('обычные данные', 'ordinary data')), 'w320 tall'),
  phone(over(m0, splitSheet({ name: LONGN(), ds: longD(), t: 12, m: 1 })), cap(L('320, крупный шрифт', '320, large text'), L('тарелка встаёт над счётчиками', 'the plate moves above the counters')), 'w320 xl tall'),
  phone(today({ card: offer({ ds: longD(), name: LONGN() }) }), cap(L('Карточка, 320', 'Card, 320'), L('название до трёх строк, целиком в подробностях', 'up to three lines, full name in details')), 'w320 tall'),
  phone(today({ card: offer({ ds: longD(), more: L('Ещё 19 предложений', '19 more offers') }) }), cap(L('Карточка, крупный шрифт', 'Card, large text'), L('кнопки переносятся', 'buttons wrap')), 'xl tall'),
  phone(over(t0, offerSheet({ ds: longD(), name: LONGN() })), cap(L('Подробно, 320', 'Details, 320'), ''), 'w320 tall'),
  phone(meal({ ds: longD(), shares: share('wait', { name: LONGN(), what: LONG80() }) + share('no', { name: WORD40() }) }), cap(L('Приём, 320, крупный', 'Meal, 320, large'), ''), 'w320 xl tall'),
  phone(peopleScr([LONGN(), WORD40(), SN, L('Мама', 'Mom')].map(x => pRow(x, sharesD())).join(''), { inv: 1 }), cap(L('Люди, 320, крупный', 'People, 320, large'), ''), 'w320 xl tall'),
  phone(personScr({ name: LONGN() }), cap(L('Человек, 320', 'Person, 320'), ''), 'w320 tall'),
])}
${sec('desktop', L('8 · Компьютер', '8 · Desktop'), L('Те же части: лист становится окном по центру.', 'The same parts: the sheet becomes a centered dialog.'), [
  desk(0, today({ desk: 1 }), `<div class="dim"></div><div class="dmodal" inert>${m0}</div><div class="dim"></div>${splitSheet()}`, cap(L('Разделить', 'Split'), L('окно поверх приёма пищи; Enter отправляет, стрелки меняют счётчик', 'a dialog over the meal; Enter sends, arrow keys change a counter'))),
  desk(0, today({ desk: 1, card: offer({ more: L('Ещё 2 предложения', '2 more offers') }) }), '', cap(L('Предложение', 'Offer'), L('в основной колонке под остатком', 'in the main column below what’s left'))),
  desk(5, personScr({ desk: 1 }), '', cap(L('Экран человека', 'Person'), L('в колонке настроек', 'in the settings column'))),
])}
<section id="spec"><h2 class="doc-h2">${L('9 · Поведение для разработки', '9 · Behavior for development')}</h2><ul class="doc-list">${[
  L('«Разделить» стоит рядом с «Пересчитать по фото» в сводке сохранённого приёма. У несохранённого нового приёма кнопки нет. Для блюда — строка «Разделить блюдо» в листе блюда.', 'Split sits next to Recalculate from photo in the summary of a saved meal. A new unsaved meal has no button. For a dish it is the “Split this dish” row in the dish sheet.'),
  L('Если в приёме есть несохранённые правки, лист считает по числам на экране, а «Отправить» сохраняет правки и делит одним действием.', 'If the meal has unsaved edits, the sheet uses the numbers on screen, and Send saves the edits and splits in one action.'),
  L('Касаний до отправки: приём пополам — 2, одно блюдо — 3 (имя блюда, «Разделить блюдо», «Отправить»).', 'Taps to send: half a meal is 2, one dish is 3 (dish name, Split this dish, Send).'),
  L('Выбор человека: единственный выбран сразу; если людей несколько, первым выбран тот, с кем делились последним. Видны трое, остальные по «Показать всех». Люди с выключенными «Блюдами» не показываются.', 'Person: a single one is preselected; with several, the most recent is. Three are shown, the rest under Show all. People with Dishes off are not listed.'),
  L('Счётчики: 2–12 и 1…«всего − 1». Уменьшили «всего» — «мои» уменьшаются сами. На границе кнопка неактивна. Верхняя граница ниже 12, если часть любого блюда станет меньше 0,1 г; тогда под тарелкой причина. Не делится даже на 2 — «Отправить» неактивна с той же строкой.', 'Counters: 2–12 and 1…total − 1. Lowering the total lowers mine. At a limit the button is disabled. The upper limit drops below 12 if any dish’s part would be under 0.1 g, with the reason below the plate. If even 2 is impossible, Send is disabled with the same line.'),
  L('Счётчик — role=spinbutton со стрелками; тарелка скрыта от диктора; блок «Мне / второму» — aria-live=polite. Мои части отличаются заливкой и подписью, а не только цветом.', 'A counter is role=spinbutton with arrow keys; the plate is hidden from screen readers; the Me / them block is aria-live=polite. My parts differ by fill and label, not colour alone.'),
  L('«С фото» есть только при фото и выбранном человеке. Предупреждение о снимке — когда делят одно блюдо из нескольких и переключатель включён.', 'Include photo appears only when there is a photo and a person is selected. The whole-photo warning shows when one dish of several is split and the switch is on.'),
  L('«Разделено» в приёме: новые сверху. «Вернуть целое» пропадает после использования. На строке приёма в «Сегодня» значок только у «ждёт ответа», «отклонено» и «срок истёк».', 'Shared in the meal: newest first. Restore the whole disappears once used. On the Today meal row the badge shows only for waiting, declined and expired.'),
  L('На «Сегодня» предложение идёт сразу после остатка, до итогов недели и «Что нового». Карточка всегда одна (самая старая), дальше «Ещё N» открывает лист. Касание фото открывает просмотр снимка.', 'On Today the offer comes right after what’s left, before the weekly check-in and What’s new. Always one card (the oldest); “N more” opens a sheet. Tapping the photo opens the photo viewer.'),
  L('«По вашим ограничениям не проверялось» — только если у получателя есть ограничения. «Оценка по фото» — только если так помечено у отправителя.', '“Not checked against your dietary restrictions” only if the recipient has restrictions. “Estimated from a photo” only if it is marked so for the sender.'),
  L('Место под OCT-1230: «Рецепты» и «Холодильник» станут строками под «Блюдами» в обеих группах экрана человека, а в списке людей добавятся через запятую: «Вы делитесь: блюда, рецепты». Сейчас их нигде нет.', 'Room for OCT-1230: Recipes and Fridge become rows below Dishes in both groups on the person screen, and join the people list after a comma: “You share: dishes, recipes”. They are not shown anywhere now.'),
  L('Ссылка открывает то же подтверждение, что и код. Без входа сначала обычный экран входа, имя пригласившего на нём не показывается.', 'The link opens the same confirmation as the code. When signed out, the regular sign-in comes first and does not show who invited you.'),
  L('Состав: Sheet, ConfirmDialog, List/ListRow, Switch, Badge, Banner, Toast, Button, ScreenState, MealTypeSegment уже есть. Новые: тарелка со счётчиками, строка «Разделено», карточка предложения, кружок с буквой. Новых токенов нет.', 'Parts: Sheet, ConfirmDialog, List/ListRow, Switch, Badge, Banner, Toast, Button, ScreenState and MealTypeSegment exist. New: plate with counters, Shared row, offer card, initial circle. No new tokens.'),
].map(s => `<li>${s}</li>`).join('')}</ul></section>
<section id="copy"><h2 class="doc-h2">${L('10 · Остальные тексты', '10 · Remaining copy')}</h2><p class="doc-lead">${L('Тексты с экранов выше берутся с них на обоих языках. Имя всегда в именительном падеже, глаголы без рода.', 'Copy on the screens above is taken from them in both languages. In Russian the name stays in the nominative and verbs carry no gender.')}</p><table class="copy"><tr><th>${L('Когда', 'When')}</th><th>RU</th><th>EN</th></tr>${[
  [L('Своя ссылка', 'Own link'), 'Это ваше приглашение. Отправьте его другому человеку.', 'This is your own invitation. Send it to someone else.'],
  [L('Уже связаны', 'Already connected'), 'Вы уже связаны: {имя}.', 'You’re already connected with {name}.'],
  [L('Много попыток', 'Too many attempts'), 'Слишком много попыток. Попробуйте позже.', 'Too many attempts. Try again later.'],
  [L('Связь создана', 'Connected'), 'Теперь вы связаны: {имя}', 'You’re now connected with {name}'],
  [L('Приглашение отозвано', 'Invitation withdrawn'), 'Приглашение отозвано', 'Invitation withdrawn'],
  [L('Связь удалена', 'Connection removed'), 'Связь удалена', 'Connection removed'],
  [L('20 без ответа', '20 unanswered'), '{имя}: уже 20 предложений без ответа. Дождитесь ответа или отзовите лишние.', '{name} already has 20 unanswered offers from you. Wait for a reply or withdraw some.'],
  [L('Доступ закрыли, пока лист открыт', 'Access ended while the sheet was open'), 'Отправить не получилось: связь или доступ изменились. Ваша запись не изменилась.', 'Couldn’t send: the connection or access has changed. Your entry hasn’t changed.'],
  [L('Сбой отправки', 'Send failed'), 'Не получилось отправить. Ваша запись не изменилась. Попробуйте ещё раз.', 'Couldn’t send. Your entry hasn’t changed. Try again.'],
  [L('Опоздали отозвать', 'Withdrawn too late'), '{имя}: часть уже принята, отозвать нельзя.', '{name} has already accepted, so this can’t be withdrawn.'],
  [L('Карточка: срок истёк', 'Card: expired'), '{имя} · срок предложения истёк', '{name} · offer expired'],
  [L('Карточка: связь удалена', 'Card: disconnected'), '{имя} · предложение отменено', '{name} · offer canceled'],
  [L('Вернули целое', 'Whole restored'), 'Целое возвращено в дневник', 'The whole is back in your diary'],
  [L('Вернули отдельным блюдом', 'Restored as a dish'), 'Отданная часть добавлена отдельным блюдом', 'The part you gave was added as a separate dish'],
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
