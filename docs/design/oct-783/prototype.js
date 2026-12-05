// OCT-783 prototype: meal ideas for what's left of today — the Today entry, the ideas sheet and its states, the hand-off to the meal edit screen and the recipe editor.
const NB = ' ';
const KEY = 'oct-preview-lang';
let lang = new URLSearchParams(location.search).get('lang');
try { lang = lang || localStorage.getItem(KEY); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru';
const L = (ru, en) => lang === 'en' ? en : ru;
const n = v => v.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU').replace(/\s/g, NB);
const g = v => `${n(v)}${NB}${L('г', 'g')}`;
const ml = v => `${n(v)}${NB}${L('мл', 'ml')}`;
const pcs = v => `${n(v)}${NB}${L('шт', 'pcs')}`;
const kc = v => `${n(v)}${NB}${L('ккал', 'kcal')}`;
const sv = d => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  camera: sv('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>'),
  chev: sv('<path d="m9 18 6-6-6-6"/>'),
  back: sv('<path d="m15 18-6-6 6-6"/>'),
  close: sv('<path d="M18 6 6 18M6 6l12 12"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  minus: sv('<path d="M5 12h14"/>'),
  search: sv('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  barcode: sv('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 7v10M12 7v10M17 7v10"/>'),
  pencil: sv('<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L4 16v4h4z"/>'),
  fridge: sv('<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6ZM5 10h14M15 7v6"/>'),
  check: sv('<path d="M20 6 9 17l-5-5"/>'),
  alert: sv('<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3ZM12 9v4M12 17h.01"/>'),
  sparkle: sv('<path d="M12 3 9.9 9.9 3 12l6.9 2.1L12 21l2.1-6.9L21 12l-6.9-2.1z"/>'),
  history: sv('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2"/>'),
  undo: sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  swap: sv('<path d="m16 3 4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16"/>'),
  lock: sv('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  cloud: sv('<path d="M2 2l20 20M17.5 19H7a5 5 0 0 1-1.6-9.7M10 5.3A6 6 0 0 1 17.7 10H18a4 4 0 0 1 2.4 7.2"/>'),
  soup: sv('<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9ZM7 21h10M19.5 12 22 6M16.3 6.3c.5-.5.7-1.3.7-2.3M11 6.3c.5-.5.7-1.3.7-2.3"/>'),
  pkg: sv('<path d="M16 16h6M21 10V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l2-1.1M3.3 7 12 12l8.7-5M12 22V12"/>'),
};
const tabbar = (on = 4) => `<nav class="tabbar" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), 'cam', L('Вес', 'Weight'), L('Профиль', 'Profile')]
  .map((t, i) => t === 'cam' ? `<span class="cam">${I.camera}</span>` : `<span class="${i === on ? 'on' : ''}">${t}</span>`).join('')}</nav>`;
const phone = (inner, cap, tall) => `<figure><div class="phone${tall ? ' tall' : ''}">${inner}</div><figcaption>${cap}</figcaption></figure>`;
const head = (t, back) => `<div class="sheet__head">${back ? `<button class="iconbtn" aria-label="${L('Назад', 'Back')}">${I.back}</button>` : '<span></span>'}<h2>${t}</h2><button class="iconbtn" aria-label="${L('Закрыть', 'Close')}">${I.close}</button></div>`;
const sheet = (bg, title, body, o = {}) => `${bg}<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"${o.top ? ` style="top:${o.top}"` : ''}><div class="sheet__handle"></div>${head(title, o.back)}<div class="sheet__body scrolly">${body}</div>${o.foot ? `<div class="sheet__foot">${o.foot}</div>` : ''}</div>`;
const list = (title, rows, foot) => `<div class="list">${title ? `<p class="list__title">${title}</p>` : ''}<ul class="list__rows">${rows}</ul>${foot ? `<p class="list__footer">${foot}</p>` : ''}</div>`;
const row = (main, right = '', o = {}) => `<li class="row${o.tap !== false ? ' row--tap' : ''}${o.cls ? ' ' + o.cls : ''}">${o.lead || ''}<span class="row__main">${main}</span>${right}${o.tap !== false && !o.nochev ? `<span class="chev">${I.chev}</span>` : ''}</li>`;
const two = (a, b) => `<span class="row__name">${a}</span>${b ? `<span class="row__sub">${b}</span>` : ''}`;
const ico = (i, c = '') => `<span class="row__ico ${c}">${i}</span>`;
const offline = t => `<span class="offline-pill">${I.cloud}${t}</span>`;
I.chevd = sv('<path d="m6 9 6 6 6-6"/>');
I.refresh = sv('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>');
I.book = sv('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/>');
const P = L('Б', 'P'), F = L('Ж', 'F'), C = L('У', 'C'), G = L('г', 'g');
const macro = (p, f, c) => `${P}${NB}${p} · ${F}${NB}${f} · ${C}${NB}${c}${NB}${G}`;
const over = v => v < 0 ? `<span class="over">+${-v}</span>` : v;
// "Left after": an overshoot shows as +N on that nutrient (AC-C.3).
const leftLine = (k, p, f, c, kcalOnly) => `<p class="idea__left">${L('Останется', 'Left after')} ${kc(k)}${kcalOnly ? '' : ` · ${P}${NB}${over(p)} · ${F}${NB}${over(f)} · ${C}${NB}${over(c)}${NB}${G}`}</p>`;

/* ---------- Today ---------- */
const MEALS = () => [[L('Завтрак', 'Breakfast'), L('Овсянка с бананом', 'Oatmeal with banana'), 410], [L('Обед', 'Lunch'), L('Борщ, хлеб, салат', 'Borscht, bread, salad'), 650], [L('Перекус', 'Snack'), L('Йогурт 2,5 %', 'Yogurt 2.5%'), 200]];
// mode: 'on' | 'offline' | 'low' (under 100 kcal left)
function todayCard(mode, o = {}) {
  const left = { on: 540, offline: 540, low: 70 }[mode];
  const btn = mode === 'on' ? `<button class="ask${o.mark ? ' mark' : ''}">${I.sparkle}${L('Что съесть?', 'What to eat?')}</button>`
    : mode === 'offline' ? `<span class="ask-wrap"><button class="ask" disabled>${I.sparkle}${L('Что съесть?', 'What to eat?')}</button><span class="ask-why">${L('Нужен интернет', 'Needs internet')}</span></span>` : '';
  const pfc = mode === 'low' ? [104, 55, 184] : [65, 48, 140];
  return `<section class="card"><div class="card__top"><div><p class="muted" style="margin:0">${L('Осталось', 'Left')}</p><p class="kcal"><b>${n(left)}</b>${L('ккал', 'kcal')}</p></div>${btn}</div>
<p class="macros"><span class="p">${P} <b>${pfc[0]}</b>/110</span><span class="f">${F} <b>${pfc[1]}</b>/60</span><span class="c">${C} <b>${pfc[2]}</b>/200</span></p></section>`;
}
const todayScroll = (mode, o = {}) => `<div class="scroll">${mode === 'offline' ? offline(L('Нет сети', 'Offline')) : ''}<h1 class="large">${L('Сегодня', 'Today')}</h1>${todayCard(mode, o)}
${list(L('Приёмы пищи', 'Meals'), MEALS().map(([m, d, k]) => row(two(m, d), `<span class="row__v">${kc(k)}</span>`, { lead: '<span class="thumb"></span>', nochev: true })).join(''))}</div>`;
const today = (mode, o) => `${todayScroll(mode, o)}${tabbar(0)}`;

/* ---------- ideas sheet ---------- */
const MINE = () => [
  [L('Гречка с курицей', 'Buckwheat with chicken'), L('Вы ели', 'You had it'), g(250), 380, [30, 9, 44], [160, 15, 3, 16]],
  [L('Омлет с сыром', 'Cheese omelette'), L('Ваш рецепт', 'Your recipe'), L('1 порция', '1 serving'), 356, [24, 27, 3], [184, 21, -15, 57]],
];
function mine(kcalOnly) {
  return list(L('Из ваших блюд', 'From your dishes'), MINE().map(([nm, tag, q, k, m, l]) => row(
    `<span class="row__name">${nm} <span class="badge">${tag}</span></span><span class="row__sub">${q} · <b>${kc(k)}</b>${kcalOnly ? '' : `<br>${macro(...m)}`}</span>${leftLine(...l, kcalOnly)}`,
    `<button class="btn-plain" aria-label="${L('Записать', 'Log')}: ${nm}">${L('Записать', 'Log')}</button>`, { nochev: true, tap: false })).join(''));
}
const IDEAS = () => [
  { t: L('Курица с булгуром и огурцом', 'Chicken with bulgur and cucumber'), k: 408, m: [44, 5, 47], l: [132, 1, 7, 13], top: true,
    ing: [[L('Куриное филе', 'Chicken breast'), g(130)], [L('Булгур', 'Bulgur'), g(60)], [L('Огурец', 'Cucumber'), g(150)], [L('Йогурт греческий 2 %', 'Greek yogurt 2%'), g(50)], [L('Соль', 'Salt'), g(0)]],
    how: L('Булгур отварите 15 минут, курицу обжарьте без масла 10 минут. Огурец — кубиками, йогурт — вместо соуса.', 'Simmer the bulgur for 15 minutes, pan-fry the chicken without oil for 10. Dice the cucumber, use the yogurt as a sauce.') },
  { t: L('Тунец с фасолью и помидорами', 'Tuna with beans and tomatoes'), k: 387, m: [40, 12, 28], l: [153, 5, 0, 32],
    ing: [[L('Тунец в собственном соку', 'Tuna in water'), g(130)], [L('Фасоль консервированная', 'Canned beans'), g(150)], [L('Помидоры', 'Tomatoes'), g(150)], [L('Масло оливковое', 'Olive oil'), ml(10)]],
    how: L('Без готовки: смешайте, заправьте маслом, поперчите.', 'No cooking: mix, dress with the oil, add pepper.') },
  { t: L('Творожная запеканка с ягодами', 'Cottage cheese bake with berries'), k: 435, m: [43, 16, 29], l: [105, 2, -4, 31],
    ing: [[L('Творог 5 %', 'Cottage cheese 5%'), g(200)], [L('Яйцо', 'Egg'), pcs(1)], [L('Манка', 'Semolina'), g(20)], [L('Ягоды замороженные', 'Frozen berries'), g(100)]],
    how: L('Смешайте творог, яйцо и манку, сверху ягоды. 25 минут при 180°.', 'Mix the cottage cheese, egg and semolina, berries on top. 25 minutes at 180°C.') },
];
function idea(d, o = {}) {
  return `<article class="idea${o.dim ? ' dim' : ''}"><h3>${d.t}</h3>${d.top && !o.kcalOnly ? `<span class="badge badge--ok" style="justify-self:start">${L('Больше всего белка', 'Most protein')}</span>` : ''}
<p class="idea__k"><b>${kc(d.k)}</b>${o.kcalOnly ? '' : ` · ${macro(...d.m)}`}</p>${leftLine(...d.l, o.kcalOnly)}
<div class="ings">${d.ing.map(([a, q]) => `<span class="ing">${a} ${q}</span>`).join('')}</div><p class="idea__how">${d.how}</p>
<div class="idea__act"><button class="btn-tonal${o.mark ? ' mark' : ''}">${L('Записать', 'Log')}</button><button class="btn-plain">${I.book}${L('В рецепты', 'To recipes')}</button></div></article>`;
}
const restLine = (k = 540, kcalOnly) => `<p class="rest">${L('Осталось', 'Left')} <b>${kc(k)}</b>${kcalOnly ? '' : ` · ${k === 540 ? macro(45, 12, 60) : macro(70, 31, 130)}`}</p>`;
const chips = (o = {}) => `<div class="chips wrap"><button class="chip on" aria-pressed="true" aria-haspopup="menu">${L('Ужин', 'Dinner')}${I.chevd}</button><button class="chip${o.nocook ? ' on' : ''}${o.mark ? ' mark' : ''}" aria-pressed="${!!o.nocook}">${L('Без готовки', 'No cooking')}</button><button class="chip" aria-pressed="false">${L('Быстро', 'Quick')}</button></div>`;
const wish = (v, focus) => v ? `<div class="textarea textarea--on${focus ? ' mark' : ''}">${v}${focus ? '<span class="caret"></span>' : ''}</div>` : `<div class="textarea">${L('Пожелание: «из курицы и риса», «без молочного»…', 'A wish: “chicken and rice”, “no dairy”…')}</div>`;
const aiTitle = t => `<p class="list__title" style="margin-bottom:calc(-1 * var(--space-3))">${t}</p>`;
const thinking = () => `<div class="idea" aria-hidden="true"><div class="skel" style="width:60%"></div><div class="skel" style="width:85%"></div><div class="skel" style="width:40%"></div></div><p class="status" role="status">${I.sparkle}${L('Придумываем 3 идеи…', 'Coming up with 3 ideas…')}</p>`;
const note = (cls, text, btn) => `<div class="notice ${cls}" role="alert">${I.alert}<span style="flex:1">${text}</span></div>${btn ? `<button class="btn-tonal">${I.refresh}${btn}</button>` : ''}`;
const foot = (kind = 'more') => kind === 'refresh'
  ? `<button class="btn-primary">${L('Обновить идеи', 'Update ideas')}</button>`
  : kind === 'none' ? '' : `<button class="btn-plain">${L('Ещё варианты', 'More ideas')}</button>`;
const ideasSheet = (body, f = 'more') => sheet(todayScroll('on'), L('Что съесть?', 'What to eat?'), body, { top: 'var(--space-12)', foot: foot(f) });
const AI_TASTE = () => L('Идеи ИИ · новые блюда в вашем вкусе', 'AI ideas · new dishes you’d like');
const WISH = () => L('из курицы и риса', 'chicken and rice');

const SHEETS = {
  loading: () => `${restLine()}${chips()}${wish()}${mine()}${aiTitle(L('Идеи ИИ', 'AI ideas'))}${thinking()}`,
  result: () => `${restLine()}${chips()}${wish()}${mine()}${aiTitle(AI_TASTE())}${IDEAS().map((d, i) => idea(d, { mark: i === 0 })).join('')}`,
  wish: () => `${restLine()}${chips({ nocook: true, mark: true })}${wish(WISH(), true)}${aiTitle(AI_TASTE())}${IDEAS().slice(0, 2).map(d => idea(d, { dim: true })).join('')}`,
  error: () => `${restLine()}${chips()}${wish(WISH())}${mine()}${aiTitle(L('Идеи ИИ', 'AI ideas'))}${note('notice--err', L('ИИ сейчас недоступен. Попробуйте через минуту.', 'The AI is unavailable right now. Try again in a minute.'), L('Повторить', 'Try again'))}`,
  offline: () => `${offline(L('Нет сети', 'Offline'))}${restLine()}${chips()}${wish(WISH())}${mine()}${aiTitle(L('Идеи ИИ', 'AI ideas'))}${note('', L('Нужен интернет. Пожелание сохранили — повторите, когда появится сеть.', 'Needs internet. Your wish is kept — try again once you’re online.'), L('Повторить', 'Try again'))}`,
  nofit: () => `${restLine()}${chips()}${wish(L('пицца', 'pizza'), true)}${mine()}${aiTitle(L('Идеи ИИ', 'AI ideas'))}${note('', L('Не получилось уложиться — попробуйте другое пожелание.', 'Couldn’t fit the budget — try a different wish.'))}`,
  big: () => `${restLine(1450)}${chips()}${wish()}<p class="hint mark">${L('Идеи на один приём — до 900 ккал', 'Ideas for one meal — up to 900 kcal')}</p>${aiTitle(AI_TASTE())}${idea({ ...IDEAS()[0], t: L('Курица с булгуром, огурцом и авокадо', 'Chicken with bulgur, cucumber and avocado'), k: 812, m: [62, 34, 66], l: [638, 8, -3, 64], top: false,
    ing: [[L('Куриное филе', 'Chicken breast'), g(200)], [L('Булгур', 'Bulgur'), g(90)], [L('Авокадо', 'Avocado'), g(100)], [L('Огурец', 'Cucumber'), g(150)]] })}`,
  kcal: () => `${restLine(540, true)}${chips()}${wish()}${mine(true)}${aiTitle(AI_TASTE())}${idea(IDEAS()[0], { kcalOnly: true })}`,
};

/* ---------- consent ---------- */
function consentSheet() {
  const rows = [[L('Кому', 'To'), 'Anthropic', ''], [L('Как', 'How'), L('Через сервер установки', 'Through your server'), ''], [L('Что уйдёт', 'What’s sent'), L('Фото еды', 'Food photo'), L('без геометки и данных камеры', 'no location or camera data')],
    ['', L('Остаток ккал и БЖУ на день, цель, ограничения в питании и названия частых блюд', 'Today’s kcal and macros left, your goal, dietary limits and names of your usual dishes'), L('без фото, дат и граммов', 'no photos, dates or amounts'), true]];
  return `${todayScroll('on')}<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true" style="top:auto;bottom:0"><div class="sheet__handle"></div>
<div class="sheet__body" style="gap:var(--space-3)"><h2 class="sheet__t">${L('Отправлять данные в Anthropic?', 'Send data to Anthropic?')}</h2><p class="muted" style="margin:0">${L('Для ИИ данные уходят во внешний сервис. Решать вам — без ИИ всё тоже работает.', 'AI needs to send data to an outside service. It’s up to you — everything works without AI too.')}</p>
${list('', rows.map(([k, v, s, m]) => `<li class="row${m ? ' mark' : ''}"><span class="row__main">${k ? `<span class="row__sub">${k}</span>` : ''}<span>${v}${s ? `<span class="row__sub"> · ${s}</span>` : ''}</span></span></li>`).join(''))}
<p class="why" style="text-align:start">${L('Отозвать можно в Настройки → ИИ.', 'Revoke in Settings → AI.')}</p></div>
<div class="sheet__foot"><button class="btn-primary">${L('Разрешить', 'Allow')}</button><button class="btn-plain">${L('Не сейчас', 'Not now')}</button></div></div>`;
}

/* ---------- hand-off: meal edit draft and recipe draft ---------- */
const DRAFT = () => [[L('Куриное филе', 'Chicken breast'), 130, 147, [31, 2, 0]], [L('Булгур', 'Bulgur'), 60, 205, [7, 1, 41]], [L('Огурец', 'Cucumber'), 150, 23, [1, 0, 4]], [L('Йогурт греческий 2 %', 'Greek yogurt 2%'), 50, 33, [5, 1, 2]], [L('Соль', 'Salt'), 0, 0, [0, 0, 0]]];
function editDraft() {
  const rows = DRAFT().map(([nm, w, k, m]) => row(two(nm, `${kc(k)} · ${macro(...m)}<br><span class="badge">${L('оценка ИИ', 'AI estimate')}</span>`), `<span class="wv">${w} <small>${G}</small></span>`, { nochev: true })).join('');
  return `<div class="scroll"><div class="nav"><span>${I.back}${L('Идеи', 'Ideas')}</span><span></span></div><h1 class="large" style="font-size:var(--text-title-size)">${L('Ужин · сегодня, 19:40', 'Dinner · today, 7:40 pm')}</h1>
<p class="lock mark">${I.sparkle}${L('Черновик из идеи «Курица с булгуром и огурцом». Поправьте граммы под то, что приготовили, — до «Сохранить» ничего не записано.', 'A draft from the idea “Chicken with bulgur and cucumber”. Adjust the grams to what you actually made — nothing is logged until Save.')}</p>
<section class="card"><p class="kcal"><b>${n(408)}</b>${L('ккал', 'kcal')} · ${L('останется', 'left after')} ${kc(132)}</p><p class="macros"><span class="p">${P} <b>44</b></span><span class="f">${F} <b>5</b></span><span class="c">${C} <b>47</b></span></p></section>
${list('', rows + row(`<span class="link">+ ${L('Добавить', 'Add')}</span>`, '', { nochev: true }))}
<button class="btn-primary">${L('Сохранить', 'Save')}</button></div>`;
}
function recipeDraft() {
  const ings = DRAFT().map(([nm, w]) => row(`<span class="row__name">${nm}</span>`, `<span class="wv">${w} <small>${G}</small></span>`, { nochev: true })).join('');
  const step = (i, t) => row(`<span>${i}. ${t}</span>`, '', { tap: false });
  return `<div class="scroll"><div class="nav"><span>${I.back}${L('Идеи', 'Ideas')}</span><span></span></div><h1 class="large" style="font-size:var(--text-title-size)">${L('Новый рецепт', 'New recipe')}</h1>
<p class="lock">${I.sparkle}${L('Черновик из идеи. Сохраните, чтобы он появился в «Кухне».', 'A draft from an idea. Save it to add it to the Kitchen.')}</p>
<div class="field"><span class="lab">${L('Название', 'Name')}</span><div class="input"><span>${L('Курица с булгуром и огурцом', 'Chicken with bulgur and cucumber')}</span></div></div>
<div class="field"><span class="lab">${L('Порций', 'Servings')}</span><div class="input"><b>1</b></div></div>
${list(L('Ингредиенты · 408 ккал на порцию', 'Ingredients · 408 kcal per serving'), ings)}
${list(L('Как приготовить', 'Steps'), step(1, L('Булгур отварите 15 минут.', 'Simmer the bulgur for 15 minutes.')) + step(2, L('Курицу обжарьте без масла 10 минут.', 'Pan-fry the chicken without oil for 10 minutes.')) + step(3, L('Огурец — кубиками, йогурт — вместо соуса.', 'Dice the cucumber, use the yogurt as a sauce.')))}
<button class="btn-primary">${L('Сохранить рецепт', 'Save recipe')}</button></div>`;
}

/* ---------- desktop ---------- */
const side = () => `<nav class="side" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), L('Кухня', 'Kitchen'), L('Вес', 'Weight'), L('Профиль', 'Profile')].map((t, i) => `<span class="${i === 0 ? 'on' : ''}">${t}</span>`).join('')}</nav>`;
const desk = () => `<figure><div class="desk">${side()}<div class="desk__main"><div class="desk__col">${todayScroll('on').replace(/^<div class="scroll">/, '').replace(/<\/div>$/, '')}</div></div>
<div class="scrim"></div><div class="dialog dialog--wide" role="dialog" aria-modal="true">${head(L('Что съесть?', 'What to eat?'))}<div class="sheet__body">${restLine()}${chips()}${wish()}${mine()}${aiTitle(AI_TASTE())}<div class="cols3">${IDEAS().map(d => idea(d)).join('')}</div></div><div class="sheet__foot">${foot()}</div></div></div>
<figcaption><b>T · ${L('Десктоп', 'Desktop')}</b> — ${L('тот же лист — диалог по центру, шире обычного (--content-max-width-wide): идеи ИИ — три колонки рядом, их удобно сравнить. «Что съесть?» — кнопка (Enter/Space), фокус в диалоге на поле пожелания; Enter в поле — «Обновить идеи», Esc закрывает. «Записать» открывает правку на месте «Сегодня», «‹ Идеи» возвращает диалог с теми же идеями. Уже 900 px — диалог в одну колонку, как на телефоне.', 'the same sheet as a centred dialog, wider than usual (--content-max-width-wide): AI ideas sit in three columns for easy comparison. “What to eat?” is a button (Enter/Space); focus lands on the wish field; Enter there = Update ideas, Esc closes. “Log” opens the edit screen in place of Today, “‹ Ideas” brings the dialog back with the same ideas. Under 900 px — one column, like the phone.')}</figcaption></figure>`;

/* ---------- copy ---------- */
const COPY = () => [
  ['today.ideas', 'Что съесть?', 'What to eat?'],
  ['today.ideas_offline', 'Нужен интернет', 'Needs internet'],
  ['ideas.title', 'Что съесть?', 'What to eat?'],
  ['ideas.left', 'Осталось {kcal} · Б {p} · Ж {f} · У {c} г', 'Left {kcal} · P {p} · F {f} · C {c} g'],
  ['ideas.chip.meal / no_cook / quick', 'Завтрак, Обед, Ужин, Перекус / Без готовки / Быстро', 'Breakfast, Lunch, Dinner, Snack / No cooking / Quick'],
  ['ideas.wish', 'Пожелание: «из курицы и риса», «без молочного»…', 'A wish: “chicken and rice”, “no dairy”…'],
  ['ideas.one_meal', 'Идеи на один приём — до {max} ккал', 'Ideas for one meal — up to {max} kcal'],
  ['ideas.mine', 'Из ваших блюд', 'From your dishes'],
  ['ideas.mine.had / recipe', 'Вы ели / Ваш рецепт', 'You had it / Your recipe'],
  ['ideas.ai / ai_taste', 'Идеи ИИ / Идеи ИИ · новые блюда в вашем вкусе', 'AI ideas / AI ideas · new dishes you’d like'],
  ['ideas.most_protein', 'Больше всего белка', 'Most protein'],
  ['ideas.left_after', 'Останется {kcal} · Б {p} · Ж {f} · У {c} г (перебор — «+N»)', 'Left after {kcal} · P {p} · F {f} · C {c} g (overshoot — “+N”)'],
  ['ideas.thinking', 'Придумываем 3 идеи…', 'Coming up with 3 ideas…'],
  ['ideas.log / to_recipes', 'Записать / В рецепты', 'Log / To recipes'],
  ['ideas.more / update', 'Ещё варианты / Обновить идеи', 'More ideas / Update ideas'],
  ['ideas.no_fit', 'Не получилось уложиться — попробуйте другое пожелание.', 'Couldn’t fit the budget — try a different wish.'],
  ['ideas.invalid', 'Не получилось придумать — попробуйте ещё раз или измените пожелание.', 'Couldn’t come up with ideas — try again or change your wish.'],
  ['ideas.offline', 'Нужен интернет. Пожелание сохранили — повторите, когда появится сеть.', 'Needs internet. Your wish is kept — try again once you’re online.'],
  ['ideas.retry', 'Повторить', 'Try again'],
  ['ideas.draft_note', 'Черновик из идеи «{name}». Поправьте граммы под то, что приготовили, — до «Сохранить» ничего не записано.', 'A draft from the idea “{name}”. Adjust the grams to what you actually made — nothing is logged until Save.'],
  ['ideas.recipe_note', 'Черновик из идеи. Сохраните, чтобы он появился в «Кухне».', 'A draft from an idea. Save it to add it to the Kitchen.'],
  ['edit.back_ideas', 'Идеи', 'Ideas'],
  ['consent.sent.ideas', 'Остаток ккал и БЖУ на день, цель, ограничения в питании и названия частых блюд · без фото, дат и граммов', 'Today’s kcal and macros left, your goal, dietary limits and names of your usual dishes · no photos, dates or amounts'],
];

/* ---------- page ---------- */
function render() {
  document.documentElement.lang = lang;
  const S = (id, title, frames) => `<section id="${id}"><h2 class="doc-h2">${title}</h2><div class="frames">${frames}</div></section>`;
  document.getElementById('doc').innerHTML = `
<h1 class="doc-h1">OCT-783 · ${L('Идеи блюд под остаток дня', 'Meal ideas for what’s left of today')}</h1>
<p class="doc-lead">${L('По «Продукт OCT-548» (OCT-782). Один вход — «Что съесть?» в карточке остатка на «Сегодня». Лист: сначала ваши блюда, которые влезают в остаток (сразу, без ИИ), потом 3 новые идеи ИИ под остаток ккал и Б/Ж/У. «Записать» — обычный экран правки черновиком, ингредиенты — отдельными блюдами. Пунктирная рамка — на что смотреть в кадре. Это тот же лист, который OCT-791 дополняет чипом «Из холодильника».', 'Per the OCT-548 product doc (OCT-782). One entry — “What to eat?” in the Left card on Today. The sheet: your own dishes that fit first (instantly, no AI), then 3 new AI ideas for the kcal and P/F/C left. “Log” opens the usual edit screen as a draft, ingredients as separate items. A dashed outline marks what to look at. It’s the same sheet OCT-791 extends with a “From fridge” chip.')}</p>

${S('entry', `1 · ${L('Вход на «Сегодня»', 'The entry on Today')}`,
  phone(today('on', { mark: true }), `<b>A · ${L('Есть остаток', 'Budget left')}</b> — ${L('компактная tonal-кнопка «✦ Что съесть?» справа от числа остатка, высота --tap-min. Не отдельная плашка: карточка не растёт, кнопка видна ровно тогда, когда вопрос уместен. Условия: открыт сегодняшний день, задана норма, ИИ настроен, остаток ≥ 100 ккал.', 'a compact tonal “✦ What to eat?” button to the right of the number, --tap-min tall. Not a separate banner: the card doesn’t grow, and the button shows exactly when the question makes sense. Conditions: today is open, a target is set, AI is set up, ≥ 100 kcal left.')}`)
  + phone(today('offline'), `<b>B · ${L('Офлайн', 'Offline')}</b> — ${L('кнопка на месте, неактивна, под ней «Нужен интернет» — как у других действий ИИ.', 'the button stays, disabled, with “Needs internet” under it — like other AI actions.')}`)
  + phone(today('low'), `<b>C · ${L('Кнопки нет', 'No button')}</b> — ${L('остаток меньше 100 ккал (на кадре — 70) или перебор: карточка ровно как сейчас, без советов. Так же без кнопки: без ИИ, без нормы (на её месте приглашение «Задайте норму»), прошлый или будущий день. Пояснений не показываем.', 'under 100 kcal left (70 here) or over target: the card exactly as now, no advice. Also no button: without AI, without a target (the “Set a target” prompt is there), past or future days. No explanation shown.')}`))}

${S('sheet', `2 · ${L('Лист «Что съесть?»', 'The “What to eat?” sheet')}`,
  phone(ideasSheet(SHEETS.loading(), 'none'), `<b>D · ${L('Открыли — идёт запрос', 'Opened — request running')}</b> — ${L('запрос уходит сразу, тип приёма — по времени суток (чип «Ужин ▾», меню из 4 типов). Сверху остаток — то же число, что на «Сегодня». «Из ваших блюд» видно сразу: до 3 частых блюд и рецептов, которые влезают (без ИИ); нет таких — блока нет. Ниже — скелет и «Придумываем…» (role=status). Закрыли лист — запрос отменился.', 'the request goes out at once, meal type by time of day (“Dinner ▾” chip, a menu of 4). The budget on top is the same number as on Today. “From your dishes” shows instantly: up to 3 usual dishes and recipes that fit (no AI); none fit — no block. Below — a skeleton and “Coming up with…” (role=status). Closing the sheet cancels the request.')}`, true)
  + phone(ideasSheet(SHEETS.result()), `<b>E · ${L('Идеи готовы', 'Ideas ready')}</b> — ${L('3 карточки ИИ, разные по составу, по близости к остатку Б/Ж/У (2 валидные — показываем 2). Карточка: название, ккал и Б/Ж/У, «Останется …» — перебор честно «+N» (warning, текстом), ингредиенты с граммами, 1–3 строки «как». Самая белковая — бейдж «Больше всего белка». «Записать» (tonal) → правка (K), «В рецепты» (plain) → черновик рецепта (L). В подвале «Ещё варианты» — без повторов в этом листе.', '3 AI cards, different in make-up, sorted by closeness to the P/F/C left (2 valid — show 2). Card: name, kcal and P/F/C, “Left after …” — an overshoot honestly shows “+N” (warning, as text), ingredients with grams, 1–3 lines of how. The highest-protein one gets “Most protein”. “Log” (tonal) → edit (K), “To recipes” (plain) → recipe draft (L). The footer’s “More ideas” never repeats within this sheet.')}`, true)
  + phone(ideasSheet(IDEAS().slice(1).map(d => idea(d)).join('')), `<b>E2 · ${L('Прокрутили', 'Scrolled')}</b> — ${L('вторая и третья идеи. Перебор по жирам у запеканки — «Ж +4» warning; идея не скрыта, скрываются только идеи с перебором ккал больше 15 %.', 'the second and third ideas. The bake overshoots fat — “F +4” in warning; the idea stays, only ideas over the kcal budget by more than 15% are hidden.')}`, true)
  + phone(ideasSheet(SHEETS.wish(), 'refresh'), `<b>F · ${L('Уточнили запрос', 'Refining the request')}</b> — ${L('изменили пожелание или чип — старые идеи приглушены, в подвале primary «Обновить идеи» вместо «Ещё варианты». Return на клавиатуре = «Обновить». До 200 символов. Пока поле в фокусе, «Из ваших блюд» свёрнут — клавиатура занимает пол-экрана.', 'changed the wish or a chip — old ideas dim, the footer shows primary “Update ideas” instead of “More ideas”. Return on the keyboard = Update. Up to 200 characters. While the field has focus, “From your dishes” collapses — the keyboard takes half the screen.')}`, true))}

${S('states', `3 · ${L('Ошибки и края', 'Errors and edge cases')}`,
  phone(ideasSheet(SHEETS.error(), 'none'), `<b>G · ${L('Ошибка ИИ', 'AI error')}</b> — ${L('тексты — общие для ИИ (лимит, недоступен, ключ). «Из ваших блюд» и пожелание остаются, «Повторить» — тот же запрос. Невалидный ответ — один тихий повтор, потом «Не получилось придумать — попробуйте ещё раз или измените пожелание».', 'shared AI copy (limit, unavailable, key). “From your dishes” and the wish stay, “Try again” reruns the same request. An invalid response — one silent retry, then “Couldn’t come up with ideas — try again or change your wish”.')}`)
  + phone(ideasSheet(SHEETS.offline(), 'none'), `<b>H · ${L('Пропала сеть', 'Lost connection')}</b> — ${L('во время запроса: нейтральная плашка, не красная, пожелание сохранено.', 'mid-request: a neutral notice, not red; the wish is kept.')}`)
  + phone(ideasSheet(SHEETS.nofit(), 'none'), `<b>I · ${L('Не уложились', 'Nothing fits')}</b> — ${L('все идеи с перебором ккал больше 15 % отсеяны кодом. Без советов «съешьте меньше». Фокус — в пожелание: поправить и «Обновить».', 'every idea over the kcal budget by more than 15% was dropped by code. No “eat less” advice. Focus goes to the wish: edit and Update.')}`)
  + phone(ideasSheet(SHEETS.big()), `<b>J · ${L('Большой остаток', 'Large budget')}</b> — ${L('больше 900 ккал: строка «Идеи на один приём — до 900 ккал», каждая идея ≤ 900. «Доешьте всё сразу» не предлагаем.', 'over 900 kcal left: “Ideas for one meal — up to 900 kcal”, each idea ≤ 900. We don’t suggest eating it all at once.')}`)
  + phone(ideasSheet(SHEETS.kcal()), `<b>J2 · ${L('Норма только в ккал', 'Kcal-only target')}</b> — ${L('Б/Ж/У в остатке и в «Останется» нет, бейджа «Больше всего белка» нет. Остальное — как E.', 'no P/F/C in the budget line or “Left after”, no “Most protein” badge. Everything else as in E.')}`)
  + phone(consentSheet(), `<b>J3 · ${L('Согласие', 'Consent')}</b> — ${L('нового окна нет: если согласия на провайдера ещё нет, перед первым запросом — обычное окно OCT-176 с новой строкой в «Что уйдёт». «Не сейчас» — лист не открывается, ничего не уходит. Та же фраза — в «Куда уходят данные».', 'no new dialog: without provider consent, the usual OCT-176 dialog shows before the first request, with a new row under “What’s sent”. “Not now” — the sheet doesn’t open, nothing is sent. The same line goes into “Where your data goes”.')}`))}

${S('handoff', `4 · ${L('Переход в правку и в рецепт', 'Hand-off to edit and to a recipe')}`,
  phone(editDraft(), `<b>K · ${L('«Записать» → черновик приёма', '“Log” → a meal draft')}</b> — ${L('обычный экран правки: сегодня, сейчас, тип приёма из листа. Ингредиенты — отдельными блюдами с граммами и бейджем «оценка ИИ», как у распознанных. Сверху пояснение, под итогом — «останется …». «‹ Идеи» возвращает лист с теми же идеями; с изменениями — обычное «Сохранить и выйти / Не сохранять / Остаться». «Записать» у «Из ваших блюд» — черновик с этим блюдом или рецептом, как из частых в листе добавления.', 'the usual edit screen: today, now, meal type from the sheet. Ingredients become separate items with grams and an “AI estimate” badge, like recognised ones. A note on top, “left after …” under the total. “‹ Ideas” brings the sheet back with the same ideas; with changes — the usual Save and leave / Discard / Stay. Log on “From your dishes” opens a draft with that dish or recipe, as from frequent items in the add sheet.')}`, true)
  + phone(recipeDraft(), `<b>L · ${L('«В рецепты» → черновик рецепта', '“To recipes” → a recipe draft')}</b> — ${L('обычный редактор рецепта, 1 порция, шаги — из «как приготовить». Без «Сохранить рецепт» ничего не создаётся. На карточках «Из ваших блюд» этой кнопки нет.', 'the usual recipe editor, 1 serving, steps from the how-to. Nothing is created without Save recipe. “From your dishes” rows don’t have this button.')}`, true))}

${S('desktop', `5 · ${L('Десктоп', 'Desktop')}`, desk())}

<section><h2 class="doc-h2">6 · ${L('Правила для разработки', 'Rules for development')}</h2><ul class="doc-list">${L(`
<li><b>Компоненты:</b> лист — общий компонент идей (его же OCT-791 дополняет холодильником): на телефоне — BottomSheet, на десктопе — Dialog. Карточка идеи — как в OCT-791, без «нет дома» и порций. «Из ваших блюд» — обычные строки списка. Черновик — существующий экран правки с источником «идея»; рецепт — существующий редактор, как «Сохранить как новый рецепт» в «Сделать легче». Новых токенов нет.</li>
<li><b>Чипы:</b> «Под остаток дня» из OCT-791 в этом листе не показываем — с «Сегодня» остаток всегда учитывается. Чип «Из холодильника» появится вместе с OCT-791.</li>
<li><b>Касания:</b> «Что съесть?» → «Записать» → «Сохранить» — 3 касания от «Сегодня» до записи.</li>
<li><b>VoiceOver:</b> кнопка — «Что съесть? Идеи блюд под остаток»; карточка — заголовок h3, затем «408 ккал, белки 44, жиры 5, углеводы 47 г. Останется 132 ккал… жиры: перебор 4 г»; кнопки — «Записать: Курица с булгуром…»; статус и ошибки — role=status / alert; скелет — aria-hidden.</li>
<li><b>Числа:</b> tabular-nums, неразрывный пробел между числом и единицей; «+N» — текстом и цветом --color-warning.</li>`, `
<li><b>Components:</b> the sheet is the shared ideas component (OCT-791 adds the fridge to it): BottomSheet on the phone, Dialog on desktop. The idea card as in OCT-791, without “not at home” and servings. “From your dishes” are ordinary list rows. The draft is the existing edit screen with an “idea” source; the recipe is the existing editor, like “Save as a new recipe” in Make it lighter. No new tokens.</li>
<li><b>Chips:</b> OCT-791’s “Fit today’s budget” chip isn’t shown here — from Today the budget always applies. The “From fridge” chip arrives with OCT-791.</li>
<li><b>Taps:</b> What to eat? → Log → Save — 3 taps from Today to an entry.</li>
<li><b>VoiceOver:</b> the button — “What to eat? Meal ideas for what’s left”; a card — h3 title, then “408 kcal, protein 44, fat 5, carbs 47 g. Left after 132 kcal… fat: 4 g over”; buttons — “Log: Chicken with bulgur…”; status and errors — role=status / alert; the skeleton is aria-hidden.</li>
<li><b>Numbers:</b> tabular-nums, a non-breaking space between number and unit; “+N” as text plus --color-warning.</li>`)}</ul></section>

<section><h2 class="doc-h2">7 · ${L('Тексты', 'Copy')}</h2>
<table class="copy"><thead><tr><th>${L('Ключ', 'Key')}</th><th>RU</th><th>EN</th></tr></thead><tbody>${COPY().map(([k, ru, en]) => `<tr><td>${k}</td><td>${ru}</td><td>${en}</td></tr>`).join('')}</tbody></table></section>`;

  const bar = document.querySelector('.pv-bar');
  if (bar && !bar.querySelector('.lang-bar')) {
    const seg = document.createElement('div');
    seg.className = 'pv-seg lang-bar';
    seg.innerHTML = '<button data-l="ru">RU</button><button data-l="en">EN</button>';
    seg.addEventListener('click', e => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem(KEY, l); } catch (er) {} render(); });
    bar.appendChild(seg);
  }
  document.querySelectorAll('.lang-bar button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
