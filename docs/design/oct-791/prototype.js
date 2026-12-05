// OCT-791 prototype: fridge in the Kitchen, write-off on "Cooked", "Can cook", and the fridge input of the shared ideas sheet.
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
const sheet = (bg, title, body, o = {}) => `${bg}<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"${o.top ? ` style="top:${o.top};max-height:none"` : ''}><div class="sheet__handle"></div>${head(title, o.back)}<div class="sheet__body scrolly">${body}</div>${o.foot ? `<div class="sheet__foot">${o.foot}</div>` : ''}</div>`;
const list = (title, rows, foot) => `<div class="list">${title ? `<p class="list__title">${title}</p>` : ''}<ul class="list__rows">${rows}</ul>${foot ? `<p class="list__footer">${foot}</p>` : ''}</div>`;
const row = (main, right = '', o = {}) => `<li class="row${o.tap !== false ? ' row--tap' : ''}${o.cls ? ' ' + o.cls : ''}">${o.lead || ''}<span class="row__main">${main}</span>${right}${o.tap !== false && !o.nochev ? `<span class="chev">${I.chev}</span>` : ''}</li>`;
const two = (a, b) => `<span class="row__name">${a}</span>${b ? `<span class="row__sub">${b}</span>` : ''}`;
const ico = (i, c = '') => `<span class="row__ico ${c}">${i}</span>`;
const offline = t => `<span class="offline-pill">${I.cloud}${t}</span>`;

/* ---------- data ---------- */
const FRIDGE = () => [
  [L('Грудка куриная', 'Chicken breast'), 113, g(600)],
  [L('Рис басмати', 'Basmati rice'), 350, g(850)],
  [L('Гречка', 'Buckwheat'), 313, g(900)],
  [L('Яйца', 'Eggs'), 157, pcs(6)],
  [L('Молоко 2,5%', 'Milk 2.5%'), 52, ml(1000)],
  [L('Помидоры', 'Tomatoes'), 20, g(500)],
  [L('Морковь', 'Carrots'), 35, g(400)],
  [L('Лук репчатый', 'Onion'), 41, pcs(3)],
  [L('Сыр гауда', 'Gouda'), 356, g(180)],
];
const OUT = () => [[L('Сливочное масло', 'Butter'), 748, g(0)], [L('Огурцы', 'Cucumbers'), 15, pcs(0)]];
const k100 = k => `${n(k)}${NB}${L('ккал/100 г', 'kcal/100 g')}`;
const RECIPES = () => [
  [L('Плов с курицей', 'Chicken pilaf'), 166, 581],
  [L('Гречка по-купечески', 'Merchant-style buckwheat'), 142, 412],
  [L('Омлет с сыром', 'Cheese omelette'), 198, 356],
  [L('Сырники', 'Cottage cheese pancakes'), 224, 310],
  [L('Тыквенный суп', 'Pumpkin soup'), 54, 189],
];

/* ---------- Kitchen ---------- */
const kitchenTop = (tab, o = {}) => `<div class="nav"><span>${I.back}${L('Профиль', 'Profile')}</span><button class="iconbtn" aria-label="${tab ? L('Добавить продукт', 'Add an item') : L('Добавить рецепт', 'Add a recipe')}"${o.plusOff ? ' aria-disabled="true"' : ''}>${I.plus}</button></div>
<h1 class="large">${L('Кухня', 'Kitchen')}</h1>
<div class="seg${o.mark ? ' mark' : ''}" role="tablist"><span class="${tab ? '' : 'on'}" role="tab">${L('Рецепты', 'Recipes')}</span><span class="${tab ? 'on' : ''}" role="tab">${L('Холодильник', 'Fridge')}</span></div>`;

const readyBlock = () => list(L('Готовое', 'Cooked'), row(two(L('Плов с курицей', 'Chicken pilaf'), L('сегодня, 19:10 · 166 ккал/100 г', 'today, 7:10 pm · 166 kcal/100 g')), `<span class="row__v">${g(1250)}</span>`, { lead: `<span class="thumb">${I.soup}</span>` }));

function recipesTab(filter) {
  const chips = `<div class="chips mark"><button class="chip${filter ? '' : ' on'}" aria-pressed="${!filter}">${L('Все', 'All')} · 6</button><button class="chip${filter ? ' on' : ''}" aria-pressed="${!!filter}">${L('Можно приготовить', 'Can cook')} · 2</button></div>`;
  const R = RECIPES();
  if (filter) {
    const ok = [R[1], R[2]].map(r => row(two(r[0], `${k100(r[1])} · ${n(r[2])} ${L('на порцию', 'per serving')}`), '', { lead: `<span class="thumb">${I.soup}</span>` })).join('');
    const almost = row(two(R[0][0], `<span class="match warn">${I.alert}${L('Не хватает: чеснок, масло растительное', 'Missing: garlic, vegetable oil')}</span>`), '', { lead: `<span class="thumb">${I.soup}</span>` });
    return `${chips}${list(`<span class="match">${I.check}<b>${L('Всё есть дома', 'You have everything')}</b></span>`, ok)}${list(`<span class="match warn">${I.alert}<b>${L('Почти — не хватает 1–2', 'Almost — 1–2 missing')}</b></span>`, almost, L('Считается на 1 порцию; соль и специи с 0 г не учитываются.', 'Checked for 1 serving; 0 g salt and spices are ignored.'))}`;
  }
  const rows = R.map(r => row(two(r[0], `${k100(r[1])} · ${n(r[2])} ${L('на порцию', 'per serving')}`), '', { lead: `<span class="thumb">${I.soup}</span>` })).join('')
    + row(two(L('Мой чизкейк', 'My cheesecake'), `${k100(321)} <span class="badge">${L('без состава', 'no ingredients')}</span>`), '', { lead: `<span class="thumb">${I.soup}</span>` });
  return `${readyBlock()}${chips}${list(L('Рецепты', 'Recipes'), rows, L('Сверху — те, что записывали недавно.', 'Recently logged first.'))}`;
}

function fridgeTab(o = {}) {
  const rows = FRIDGE().slice(0, o.short ? 6 : 9).map(([name, k, have]) => row(two(name, k100(k)), `<span class="row__v">${have}</span>`, { nochev: true })).join('')
    + (o.short ? row(`<span class="link">${L('Ещё 3 продукта', '3 more items')}</span>`, '', { nochev: true }) : '');
  const out = OUT().map(([name, k, have]) => row(two(name, k100(k)), `<span class="row__v">${have}</span>`, { cls: 'row--off', nochev: true })).join('');
  const invent = o.offline
    ? `<button class="btn-tonal" disabled>${I.sparkle}${L('Придумать из того, что есть', 'Ideas from what I have')}</button><p class="why">${L('Нужен интернет', 'Needs internet')}</p>`
    : `<button class="btn-tonal mark">${I.sparkle}${L('Придумать из того, что есть', 'Ideas from what I have')}</button>`;
  return `${o.offline ? offline(L('Офлайн · холодильник на 12:40, правка — когда появится сеть', 'Offline · fridge as of 12:40, editing when you’re back online')) : ''}${invent}
${list(L('Дома · 9', 'At home · 9'), rows)}
${list(L('Закончились · напоминание, что купить', 'Ran out · reminder to buy'), out, L('Смахните влево, чтобы удалить. Холодильник не влияет на дневник и норму.', 'Swipe left to delete. The fridge doesn’t affect your diary or target.'))}
${list('', row(`<span class="row__name">${L('Готовка за 7 дней', 'Cooking, last 7 days')}</span>`, `<span class="row__v">2</span>`, { lead: ico(I.history, 'muted') }))}`;
}

const fridgeEmpty = () => `<div class="empty"><span class="thumb" style="width:72px;height:72px;border-radius:var(--radius-full)">${I.fridge}</span>
<p class="t">${L('Холодильник пуст', 'Your fridge is empty')}</p><p class="s">${L('Добавьте, что есть дома: покажем, какие рецепты можно приготовить, а «Приготовил» сам спишет продукты.', 'Add what you have at home: we’ll show what you can cook, and “I cooked it” will use up ingredients for you.')}</p></div>
<button class="btn-primary">${L('Добавить продукт', 'Add an item')}</button>
<button class="btn-tonal">${I.camera}${L('Сфотографировать продукты', 'Photograph the groceries')}</button>
<p class="why">${L('Холодильник не влияет на дневник и норму.', 'The fridge doesn’t affect your diary or target.')}</p>`;

const kitchen = (tab, body, o = {}) => `<div class="scroll">${kitchenTop(tab, o)}${body}</div>${tabbar()}`;

/* ---------- product picker and item sheet ---------- */
function picker(o = {}) {
  const q = o.ingredient ? L('кур', 'chi') : L('кур', 'chi');
  const fromFridge = o.ingredient ? list(L('Из холодильника', 'From fridge'), row(two(L('Грудка куриная', 'Chicken breast'), `${k100(113)} · ${L('есть', 'have')} ${g(600)}`), '', { lead: ico(I.fridge) }), '') : '';
  const hist = list(L('Из истории', 'From history'), row(two(L('Куриное филе', 'Chicken fillet'), `${k100(113)} · ${L('3 дек.', 'Dec 3')}`)));
  const base = list(L('База продуктов', 'Food database'), row(two(L('Курица, грудка без кожи', 'Chicken, breast, skinless'), k100(113)))
    + row(two(L('Курица, бедро', 'Chicken, thigh'), k100(185))));
  const tools = list('', row(`<span class="row__name">${L('Сканировать штрихкод', 'Scan a barcode')}</span>`, '', { lead: ico(I.barcode) })
    + row(two(L('Сфотографировать продукты', 'Photograph the groceries'), L('ИИ узнает несколько продуктов с одного фото', 'AI picks out several items from one photo')), '', { lead: ico(I.camera) })
    + row(`<span class="row__name">${L('Ввести «кур» вручную', 'Enter “chi” manually')}</span>`, '', { lead: ico(I.pencil) }),
    o.ingredient ? L('Из холодильника — первыми: ингредиент свяжется с продуктом, «Приготовил» спишет его сам.', 'Fridge items come first: the ingredient links to the item, and “I cooked it” uses it up.') : L('Дальше — сколько дома.', 'Next — how much you have.'));
  return `<div class="search">${I.search}<b>${q}</b><span class="caret"></span></div>${fromFridge}${hist}${base}${tools}`;
}

function itemSheet(o = {}) {
  const unit = o.pcs ? 2 : 0;
  const seg = `<div class="seg">${[L('г', 'g'), L('мл', 'ml'), L('шт', 'pcs')].map((u, i) => `<span class="${i === unit ? 'on' : ''}">${u}</span>`).join('')}</div>`;
  const name = o.pcs ? L('Яйца', 'Eggs') : L('Грудка куриная', 'Chicken breast');
  const src = o.pcs ? L('Штрихкод · «Яйцо С1, 10 шт» · 157 ккал/100 г', 'Barcode · “Eggs L, 10 pcs” · 157 kcal/100 g') : L('База продуктов · 113 ккал/100 г · Б 23,6 · Ж 1,9 · У 0', 'Food database · 113 kcal/100 g · P 23.6 · F 1.9 · C 0');
  return `<div class="field"><span class="lab">${L('Название', 'Name')}</span><div class="input"><span>${name}</span></div></div>
<p class="lock" style="padding-inline:var(--space-1)">${o.pcs ? I.barcode : I.search}${src}</p>
<div class="field"><span class="lab">${L('Сколько дома', 'How much you have')}</span><div class="fields"><div class="input input--focus"><b>${o.pcs ? '6' : '600'}</b><span class="caret"></span></div>${seg}</div></div>
${o.pcs ? `<div class="field"><span class="lab">${L('Вес одной штуки, г — необязательно', 'Weight of one piece, g — optional')}</span><div class="input"><b>55</b><small>${L('г', 'g')}</small></div><span class="lab">${L('Нужен, чтобы списать «2 шт» по рецепту, где продукт в граммах. Подставили с упаковки.', 'Needed to use up “2 pcs” for a recipe in grams. Taken from the pack.')}</span></div>` : ''}
${list('', row(two(L('Ккал и БЖУ на 100 г', 'Kcal and macros per 100 g'), o.pcs ? L('157 · Б 12,7 · Ж 10,9 · У 0,7 — с упаковки', '157 · P 12.7 · F 10.9 · C 0.7 — from the pack') : L('113 · Б 23,6 · Ж 1,9 · У 0 — из базы', '113 · P 23.6 · F 1.9 · C 0 — from the database'))))}
${o.edit ? `<button class="btn-danger">${L('Удалить продукт', 'Delete item')}</button>` : ''}`;
}

function photoDraft() {
  const items = [[L('Молоко 2,5%', 'Milk 2.5%'), ml(930), ''], [L('Яйца', 'Eggs'), pcs(10), ''], [L('Помидоры', 'Tomatoes'), g(500), L('оценка', 'estimate')], [L('Сыр гауда', 'Gouda'), g(200), L('с упаковки', 'from the pack')]];
  return `<p class="lock" style="margin:0">${I.check}${L('Нашли 4 продукта. Проверьте количество — по умолчанию вес с упаковки или оценка ИИ.', 'Found 4 items. Check the amounts — defaults come from the pack or an AI estimate.')}</p>
${list('', items.map(([nm, q, b]) => row(two(nm, b ? `<span class="badge">${b}</span>` : ''), `<span class="wv">${q}</span>`, { lead: ico(I.check), nochev: true })).join('')
  + row(two(L('Хлеб', 'Bread'), L('не добавляем — касание, чтобы вернуть', 'not adding — tap to bring it back')), `<span class="wv wv--off">${g(400)}</span>`, { cls: 'row--off', lead: ico(I.minus, 'muted'), nochev: true }),
  L('Совпало с тем, что уже дома, — количество сложится: «Молоко 2,5%: 1 000 → 1 930 мл».', 'Matches with what’s already at home add up: “Milk 2.5%: 1,000 → 1,930 ml”.'))}`;
}

/* ---------- Cooked → use up ---------- */
const cookedBg = () => `<div class="scroll"><div class="nav"><span>${I.back}${L('Кухня', 'Kitchen')}</span><span></span></div><div class="thumb" style="width:100%;height:180px;border-radius:var(--radius-lg)">${I.soup}</div><h1 class="large" style="font-size:var(--text-title-size)">${L('Плов с курицей', 'Chicken pilaf')}</h1></div>`;

function cookedSheet(state) {
  const weight = `<div class="field"><span class="lab">${L('Вес готового', 'Cooked weight')}</span><div class="input"><b>2${NB}100</b><small>${L('г', 'g')}</small></div></div>`;
  const keep = list('', row(two(L('Оставить остаток', 'Keep leftovers'), state === 'offline' ? L('Нужна сеть. Когда появится — нажмите «Приготовил» в рецепте.', 'Needs a connection. When you’re back online, tap “I cooked it” in the recipe.') : L('1 750 г — на «Сегодня» и в «Кухне», порции будут вычитаться', '1,750 g — on Today and in the Kitchen, servings come off it')), `<span class="switch${state === 'offline' ? ' switch--off switch--dis' : ''}"></span>`, { tap: false }));
  let wo;
  if (state === 'done') wo = row(two(`<span class="done-row">${L('Списано 5 продуктов', 'Used up 5 items')}</span>`, L('Остатки в холодильнике уменьшились', 'Fridge amounts went down')), `<button class="btn-plain">${L('Отменить', 'Undo')}</button>`, { lead: ico(I.check), tap: false });
  else if (state === 'offline') wo = row(two(L('Списать продукты', 'Use up ingredients'), L('Нужна сеть — спишете из рецепта, когда появится', 'Needs a connection — do it from the recipe when you’re back online')), '', { cls: 'row--off', lead: ico(I.pkg, 'muted'), tap: false });
  else wo = row(two(L('Списать продукты', 'Use up ingredients'), L('5 из 7 есть дома · проверить и списать', '5 of 7 at home · check and use up')), '', { lead: ico(I.pkg), cls: 'mark' });
  return `${state === 'offline' ? offline(L('Офлайн', 'Offline')) : ''}${weight}${list(L('Холодильник', 'Fridge'), wo)}${keep}`;
}
const cookedFoot = state => state === 'done'
  ? `<button class="btn-primary">${L('Сохранить и закрыть', 'Save and close')}</button><button class="btn-plain">${L('Записать порцию', 'Log a serving')}</button>`
  : `<button class="btn-primary">${L('Сохранить и закрыть', 'Save and close')}</button><button class="btn-plain">${L('Записать порцию', 'Log a serving')}</button>`;

function writeOff() {
  const R = (ing, q, match, field, o = {}) => row(`<span class="row__name">${ing} · ${q}</span>${match}`, field, { tap: false, cls: o.cls || '' });
  const M = (name, have, extra = '') => `<span class="match">${I.fridge}<b>${name}</b> · ${L('есть', 'have')} ${have}${extra}</span>`;
  const rows = [
    R(L('Рис басмати', 'Basmati rice'), g(400), M(L('Рис басмати', 'Basmati rice'), g(850)), `<span class="wv">400 <small>${L('г', 'g')}</small></span>`),
    R(L('Куриное филе', 'Chicken fillet'), g(500), M(L('Грудка куриная', 'Chicken breast'), g(600), ` · <span>${L('по базе', 'by database')}</span>`), `<span class="wv">500 <small>${L('г', 'g')}</small></span>`),
    R(L('Морковь', 'Carrots'), g(500), `${M(L('Морковь', 'Carrots'), g(400))}<span class="match warn">${I.alert}${L('Было меньше — останется 0 г', 'You had less — will be 0 g')}</span>`, `<span class="wv">500 <small>${L('г', 'g')}</small></span>`, { cls: 'row--warn' }),
    R(L('Лук репчатый', 'Onion'), g(150), `${M(L('Лук репчатый', 'Onion'), pcs(3))}<span class="match">${I.swap}${L('1 шт = 100 г', '1 pc = 100 g')}</span>`, `<span class="wv">1,5 <small>${L('шт', 'pcs')}</small></span>`),
    R(L('Помидоры', 'Tomatoes'), g(200), M(L('Помидоры', 'Tomatoes'), g(500)), `<span class="wv">200 <small>${L('г', 'g')}</small></span>`),
    R(L('Чеснок', 'Garlic'), g(20), `<span class="match skip">${I.minus}${L('Нет в холодильнике · ', 'Not in fridge · ')}<span class="link">${L('выбрать', 'choose')}</span></span>`, `<span class="wv wv--off">${L('не списываем', 'skip')}</span>`),
    R(L('Масло растительное', 'Vegetable oil'), ml(40), `<span class="match skip">${I.minus}${L('Нет в холодильнике · ', 'Not in fridge · ')}<span class="link">${L('выбрать', 'choose')}</span></span>`, `<span class="wv wv--off">${L('не списываем', 'skip')}</span>`),
  ].join('');
  return `<div class="stepper"><span><span class="lab" style="padding:0">${L('Приготовили', 'You cooked')}</span><br><b>× 1</b> <span class="row__sub">${L('рецепт · 6 порций', 'recipe · 6 servings')}</span></span><span style="display:flex;gap:var(--space-2)"><button aria-label="${L('Меньше на ½ рецепта', '½ recipe less')}">${I.minus}</button><button aria-label="${L('Больше на ½ рецепта', '½ recipe more')}">${I.plus}</button></span></div>
<div class="wo">${list('', rows, L('Касание продукта — сменить или «Не списывать». Соль и специи с 0 г не списываются.', 'Tap an item to change it or skip. 0 g salt and spices aren’t used up.'))}</div>`;
}

function changeMatch() {
  return `<p class="muted" style="padding-inline:var(--space-1)">${L('Куриное филе · 500 г в рецепте', 'Chicken fillet · 500 g in the recipe')}</p>
${list(L('Похожие в холодильнике', 'Similar in the fridge'), row(two(L('Грудка куриная', 'Chicken breast'), `${L('есть', 'have')} ${g(600)} · ${L('по базе продуктов', 'by food database')}`), `<span class="row__ico">${I.check}</span>`, { nochev: true, lead: ico(I.fridge) }))}
${list(L('Все продукты', 'All items'), FRIDGE().slice(1, 5).map(([nm, , have]) => row(two(nm, `${L('есть', 'have')} ${have}`), '', { nochev: true, lead: ico(I.fridge, 'muted') })).join(''))}
${list('', row(`<span class="row__name">${L('Не списывать', 'Don’t use up')}</span>`, '', { nochev: true, lead: ico(I.minus, 'muted') }), L('Выбор запомним: в следующий раз «Куриное филе» сразу сопоставится с «Грудкой куриной».', 'We’ll remember: next time “Chicken fillet” will match “Chicken breast” right away.'))}`;
}

const toast = (t, act = L('Отменить', 'Undo')) => `<div class="toast" role="status">${I.check}<span>${t}</span><span class="btn-undo">${act}</span></div>`;

function cookHistory() {
  const rows = row(two(L('Плов с курицей', 'Chicken pilaf'), L('× 1 · сегодня, 19:10 · 5 продуктов', '× 1 · today, 7:10 pm · 5 items')), `<button class="btn-plain">${L('Отменить', 'Undo')}</button>`, { tap: false, lead: `<span class="thumb">${I.soup}</span>` })
    + row(two(L('Омлет с сыром', 'Cheese omelette'), L('× 2 · 3 дек., 09:05 · 3 продукта', '× 2 · Dec 3, 9:05 am · 3 items')), `<span class="row__v">${L('Отменено', 'Undone')}</span>`, { tap: false, cls: 'row--off', lead: `<span class="thumb">${I.soup}</span>` });
  return `<div class="scroll"><div class="nav"><span>${I.back}${L('Кухня', 'Kitchen')}</span><span></span></div><h1 class="large" style="font-size:var(--text-title-size)">${L('Готовка за 7 дней', 'Cooking, last 7 days')}</h1>
${list('', rows, L('Отмена вернёт продукты в холодильник в том количестве, в каком их списали. Готовое блюдо и записи в дневнике не меняются. Старше 7 дней — не отменить. Если списание пропустили — поправьте остатки в холодильнике вручную.', 'Undo returns the exact amounts to the fridge. The cooked dish and diary entries don’t change. Older than 7 days can’t be undone. If you skipped using up — adjust the fridge amounts by hand.'))}</div>${tabbar()}`;
}

/* ---------- shared ideas sheet: fridge input ---------- */
function ideaCard(which, withRest) {
  const ING = which === 'buck'
    ? [[L('Гречка', 'Buckwheat'), g(160), 1], [L('Яйца', 'Eggs'), pcs(2), 1], [L('Сыр гауда', 'Gouda'), g(40), 1], [L('Помидоры', 'Tomatoes'), g(150), 1], [L('Соль', 'Salt'), g(0), 0]]
    : [[L('Грудка куриная', 'Chicken breast'), g(500), 1], [L('Рис басмати', 'Basmati rice'), g(240), 1], [L('Морковь', 'Carrots'), g(200), 1], [L('Помидоры', 'Tomatoes'), g(300), 1], [L('Лук репчатый', 'Onion'), pcs(1), 1], [L('Масло оливковое', 'Olive oil'), ml(20), -1]];
  const ings = ING.map(([nm, q, s]) => s === -1
    ? `<span class="ing ing--miss">${I.alert}${nm} ${q} · ${L('нет дома', 'not at home')}</span>`
    : `<span class="ing">${s ? I.fridge : ''}${nm} ${q}</span>`).join('');
  const [title, serv, k, p, f, c, how] = which === 'buck'
    ? [L('Гречка с яйцом, сыром и помидорами', 'Buckwheat with egg, cheese and tomatoes'), 2, 423, 22, 14, 53, L('Отварите гречку, яйца — пашот или всмятку. Сверху — помидоры и тёртый сыр.', 'Boil the buckwheat, poach or soft-boil the eggs. Top with tomatoes and grated cheese.')]
    : [L('Курица с рисом и овощами в духовке', 'Baked chicken with rice and vegetables'), 4, 439, 34, 8, 54, L('Рис промыть, выложить в форму с овощами, сверху курицу кусками, залить водой 1:1,5. 40 минут при 190°.', 'Rinse the rice, put it in a dish with the vegetables, chicken pieces on top, water 1:1.5. 40 minutes at 190°C.')];
  const left = withRest && which === 'buck'
    ? `<p class="idea__left">${L('Останется', 'Left after')} ${kc(117)} · ${L('Б', 'P')} 23 · <span class="over">${L('Ж', 'F')} +2</span> · ${L('У', 'C')} 7 ${L('г', 'g')}</p>` : '';
  return `<article class="idea"><h3>${title}</h3>
<p class="idea__k"><b>${kc(k)}</b> ${L('на порцию', 'per serving')} · ${L('Б', 'P')} ${p} · ${L('Ж', 'F')} ${f} · ${L('У', 'C')} ${c} ${L('г', 'g')}<br>${L(`${serv} порции`, `${serv} servings`)} · ${kc(k * serv)} ${L('всего', 'total')}</p>${left}
<div class="ings">${ings}</div><p class="idea__how">${how}</p>
<div class="idea__act"><button class="btn-tonal">${L('Записать порцию', 'Log a serving')}</button><button class="btn-tonal">${L('В рецепты', 'To recipes')}</button></div></article>`;
}

function ideasTop(o) {
  const fridgeChip = o.empty
    ? `<button class="chip" disabled>${I.fridge}${L('Из холодильника', 'From fridge')}</button>`
    : `<button class="chip${o.fridge ? ' on' : ''}${o.markFridge ? ' mark' : ''}" aria-pressed="${!!o.fridge}">${I.fridge}${L('Из холодильника · 9', 'From fridge · 9')}</button>`;
  const restChip = o.today ? '' : `<button class="chip${o.rest ? ' on' : ''}${o.markRest ? ' mark' : ''}" aria-pressed="${!!o.rest}">${L('Под остаток дня', 'Fit today’s budget')}</button>`;
  const meal = `<button class="chip">${L('Ужин', 'Dinner')}</button><button class="chip">${L('Быстро', 'Quick')}</button>`;
  const rest = o.rest ? `<p class="rest">${L('Осталось', 'Left')} <b>${kc(540)}</b> · ${L('Б', 'P')} 45 · ${L('Ж', 'F')} 12 · ${L('У', 'C')} 60 ${L('г', 'g')}</p>` : '';
  return `${rest}<div class="chips wrap">${fridgeChip}${restChip}${meal}</div>${o.empty ? `<p class="muted" style="margin-top:calc(-1 * var(--space-3))">${L('«Из холодильника» — добавьте продукты в «Кухне».', '“From fridge” — add items in the Kitchen first.')}</p>` : ''}
<div class="textarea">${L('Пожелание — необязательно', 'Wish — optional')}</div>`;
}

function ideasFridge() {
  return `${ideasTop({ fridge: true, markFridge: true })}
${list('', row(two(L('Ваши рецепты: всё есть дома · 2', 'Your recipes: everything at home · 2'), L('Гречка по-купечески, Омлет с сыром', 'Merchant-style buckwheat, Cheese omelette')), '', { lead: ico(I.check) }))}
<p class="list__title" style="margin-bottom:calc(-1 * var(--space-3))">${L('Идеи ИИ · из ваших продуктов', 'AI ideas · from your items')}</p>
${ideaCard('buck')}${ideaCard('chick')}`;
}
const ideasFoot = () => `<button class="btn-plain">${L('Ещё варианты', 'More ideas')}</button>`;

function ideasBoth() {
  return `${ideasTop({ fridge: true, rest: true, markRest: true })}
<p class="list__title" style="margin-bottom:calc(-1 * var(--space-3))">${L('Идеи ИИ · на один приём, из ваших продуктов', 'AI ideas · one meal, from your items')}</p>${ideaCard('buck', true)}`;
}

function ideasToday(o) {
  return `${ideasTop({ rest: true, today: true, empty: o.empty, markFridge: !o.empty })}
<p class="list__title" style="margin-bottom:calc(-1 * var(--space-3))">${L('Из ваших блюд', 'From your dishes')}</p>
<div class="idea"><div class="skel" style="width:60%"></div><div class="skel" style="width:85%"></div><div class="skel" style="width:40%"></div></div>
<p class="status">${I.sparkle}${L('Придумываем…', 'Thinking…')}</p>`;
}

const consent = () => `<p class="lock" style="margin:0">${I.lock}${L('Провайдеру уйдут названия и количество продуктов холодильника, пожелание и ограничения в питании. Без фото, дат и дневника.', 'The provider gets fridge item names and amounts, your wish and dietary limits. No photos, dates or diary.')}</p>`;

/* ---------- desktop ---------- */
const side = () => `<nav class="side" aria-hidden="true">${[L('Сегодня', 'Today'), L('Неделя', 'Week'), L('Кухня', 'Kitchen'), L('Вес', 'Weight'), L('Профиль', 'Profile')].map((t, i) => `<span class="${i === 2 ? 'on' : ''}">${t}</span>`).join('')}</nav>`;
function deskFridge() {
  const top = `<div style="display:flex;justify-content:space-between;align-items:center"><h1 class="large">${L('Кухня', 'Kitchen')}</h1><span style="display:flex;gap:var(--space-2)"><button class="btn-tonal" style="padding:0 var(--space-4)">${I.sparkle}${L('Придумать из того, что есть', 'Ideas from what I have')}</button><button class="btn-primary" style="padding:0 var(--space-4)">${L('Добавить продукт', 'Add an item')}</button></span></div>
<div class="seg" style="max-width:320px"><span>${L('Рецепты', 'Recipes')}</span><span class="on">${L('Холодильник', 'Fridge')}</span></div>`;
  const all = FRIDGE().map(([nm, k, have]) => row(two(nm, k100(k)), `<span class="row__v">${have}</span>`, { nochev: true }));
  const out = OUT().map(([nm, k, have]) => row(two(nm, k100(k)), `<span class="row__v">${have}</span>`, { cls: 'row--off', nochev: true })).join('');
  return `<figure><div class="desk">${side()}<div class="desk__main"><div class="desk__col">${top}
<div class="cols2">${list(L('Дома · 9', 'At home · 9'), all.slice(0, 5).join(''))}<div style="display:grid;gap:var(--space-4)">${list('&nbsp;', all.slice(5).join(''))}${list(L('Закончились', 'Ran out'), out)}${list('', row(`<span class="row__name">${L('Готовка за 7 дней', 'Cooking, last 7 days')}</span>`, `<span class="row__v">2</span>`, { lead: ico(I.history, 'muted') }))}</div></div></div></div></div>
<figcaption><b>Q · ${L('Десктоп: холодильник', 'Desktop: the fridge')}</b> — ${L('«Кухня» в боковой панели (как сейчас), сегмент под заголовком. Действия — кнопками справа от заголовка, вместо «+» в навбаре. Список — в две колонки в --content-max-width-wide; удаление — «⋯» по наведению на строку (свайпа нет).', 'Kitchen in the sidebar (as now), the segment under the title. Actions are buttons next to the title instead of “+”. The list is two columns within --content-max-width-wide; delete via “⋯” on row hover (no swipe).')}</figcaption></figure>`;
}
function deskWriteOff() {
  return `<figure><div class="desk">${side()}<div class="desk__main"><div class="desk__col"><h1 class="large">${L('Плов с курицей', 'Chicken pilaf')}</h1></div></div>
<div class="scrim"></div><div class="dialog" role="dialog" aria-modal="true">${head(L('Списать продукты', 'Use up ingredients'), true)}<div class="sheet__body">${writeOff()}</div><div class="sheet__foot"><button class="btn-primary">${L('Списать 5 продуктов', 'Use up 5 items')}</button></div></div></div>
<figcaption><b>R · ${L('Десктоп: списание', 'Desktop: using up')}</b> — ${L('лист «Приготовил» — диалог --dialog-max-width, «Списать продукты» — его второй шаг (‹ назад). Поля количества — Tab по порядку, Enter — «Списать». Лист идей — тот же диалог, что в OCT-783.', '“I cooked it” is a --dialog-max-width dialog, “Use up ingredients” is its second step (‹ back). Amount fields tab in order, Enter = Use up. The ideas sheet is the same dialog as in OCT-783.')}</figcaption></figure>`;
}

/* ---------- copy ---------- */
const COPY = () => [
  ['n', 'kitchen.row.sub', '{r} рецептов · {p} продуктов', '{r} recipes · {p} items'],
  ['n', 'kitchen.tab.recipes / fridge', 'Рецепты / Холодильник', 'Recipes / Fridge'],
  ['n', 'recipes.filter.all / can', 'Все · {n} / Можно приготовить · {n}', 'All · {n} / Can cook · {n}'],
  ['k', 'recipes.can.all / almost / missing / note', 'Всё есть дома / Почти — не хватает 1–2 / Не хватает: {list} / Считается на 1 порцию; соль и специи с 0 г не учитываются.', 'You have everything / Almost — 1–2 missing / Missing: {list} / Checked for 1 serving; 0 g salt and spices are ignored.'],
  ['n', 'fridge.add / at_home / out / out.sub', 'Добавить продукт / Дома · {n} / Закончились / напоминание, что купить', 'Add an item / At home · {n} / Ran out / reminder to buy'],
  ['c', 'fridge.invent', 'Придумать из того, что есть (было «Придумать рецепт из этого»)', 'Ideas from what I have (was “Recipe ideas from this”)'],
  ['n', 'fridge.swipe_note', 'Смахните влево, чтобы удалить. Холодильник не влияет на дневник и норму.', 'Swipe left to delete. The fridge doesn’t affect your diary or target.'],
  ['c', 'fridge.empty.body', 'Добавьте, что есть дома: покажем, какие рецепты можно приготовить, а «Приготовил» сам спишет продукты.', 'Add what you have at home: we’ll show what you can cook, and “I cooked it” will use up ingredients for you.'],
  ['x', 'fridge.empty.paste', '«Вставить списком» — снято (разбор текста — later)', '“Paste a list” — removed (text parsing is later)'],
  ['k', 'fridge.offline', 'Офлайн · холодильник на {time}, правка — когда появится сеть', 'Offline · fridge as of {time}, editing when you’re back online'],
  ['n', 'fridge.photo / photo.sub', 'Сфотографировать продукты / ИИ узнает несколько продуктов с одного фото', 'Photograph the groceries / AI picks out several items from one photo'],
  ['n', 'fridge.photo.found / skip / merge', 'Нашли {n} продукта. Проверьте количество — по умолчанию вес с упаковки или оценка ИИ. / не добавляем — касание, чтобы вернуть / Совпало с тем, что уже дома, — количество сложится: «{name}: {a} → {b}».', 'Found {n} items. Check the amounts — defaults come from the pack or an AI estimate. / not adding — tap to bring it back / Matches with what’s already at home add up: “{name}: {a} → {b}”.'],
  ['n', 'fridge.photo.add', 'Добавить {n} продукта', 'Add {n} items'],
  ['k', 'fridge.item.title / have / unit_weight / nutrition', 'Продукт / Сколько дома / Вес одной штуки, г — необязательно / Ккал и БЖУ на 100 г', 'Item / How much you have / Weight of one piece, g — optional / Kcal and macros per 100 g'],
  ['n', 'fridge.item.source', '{source} · {k} ккал/100 г (База продуктов / Штрихкод / Из истории / Вручную / Оценка ИИ)', '{source} · {k} kcal/100 g (Food database / Barcode / From history / Manual / AI estimate)'],
  ['n', 'fridge.item.delete', 'Удалить продукт', 'Delete item'],
  ['n', 'picker.food_db / barcode', 'База продуктов / Сканировать штрихкод', 'Food database / Scan a barcode'],
  ['k', 'editor.from_fridge', 'Из холодильника', 'From fridge'],
  ['n', 'picker.from_fridge.note', 'Из холодильника — первыми: ингредиент свяжется с продуктом, «Приготовил» спишет его сам.', 'Fridge items come first: the ingredient links to the item, and “I cooked it” uses it up.'],
  ['n', 'cooked.writeoff.row / sub', 'Списать продукты / {a} из {b} есть дома · проверить и списать', 'Use up ingredients / {a} of {b} at home · check and use up'],
  ['n', 'cooked.writeoff.offline', 'Нужна сеть — спишете из рецепта, когда появится', 'Needs a connection — do it from the recipe when you’re back online'],
  ['n', 'cooked.writeoff.done / done.sub', 'Списано {n} продуктов / Остатки в холодильнике уменьшились', 'Used up {n} items / Fridge amounts went down'],
  ['c', 'writeoff.cooked', 'Приготовили × {n} · рецепт · {s} порций (было: отдельный лист «Сколько порций?»)', 'You cooked × {n} · recipe · {s} servings (was a separate “How many servings?” sheet)'],
  ['k', 'writeoff.have / was_less / skip / not_found / foot / button', 'есть {q} / Было меньше — останется 0 {u} / не списываем / Нет в холодильнике · выбрать / Касание продукта — сменить или «Не списывать». Соль и специи с 0 г не списываются. / Списать {n} продуктов', 'have {q} / You had less — will be 0 {u} / skip / Not in fridge · choose / Tap an item to change it or skip. 0 g salt and spices aren’t used up. / Use up {n} items'],
  ['n', 'writeoff.by_db', 'по базе', 'by database'],
  ['n', 'writeoff.match.similar / all / skip / remember', 'Похожие в холодильнике / Все продукты / Не списывать / Выбор запомним: в следующий раз «{a}» сразу сопоставится с «{b}».', 'Similar in the fridge / All items / Don’t use up / We’ll remember: next time “{a}” will match “{b}” right away.'],
  ['k', 'writeoff.toast / undo', 'Списано {n} продуктов / Отменить', 'Used up {n} items / Undo'],
  ['c', 'writeoff.history.note', 'Отмена вернёт продукты… Готовое блюдо и записи в дневнике не меняются. … Если списание пропустили — поправьте остатки в холодильнике вручную.', 'Undo returns the exact amounts… The cooked dish and diary entries don’t change. … If you skipped using up — adjust the fridge amounts by hand.'],
  ['n', 'writeoff.history.undone', 'Отменено', 'Undone'],
  ['n', 'ideas.chip.fridge / rest', 'Из холодильника · {n} / Под остаток дня', 'From fridge · {n} / Fit today’s budget'],
  ['n', 'ideas.fridge_empty', '«Из холодильника» — добавьте продукты в «Кухне».', '“From fridge” — add items in the Kitchen first.'],
  ['n', 'ideas.can_cook', 'Ваши рецепты: всё есть дома · {n}', 'Your recipes: everything at home · {n}'],
  ['n', 'ideas.ai.fridge / both', 'Идеи ИИ · из ваших продуктов / Идеи ИИ · на один приём, из ваших продуктов', 'AI ideas · from your items / AI ideas · one meal, from your items'],
  ['n', 'ideas.servings / total / missing', '{n} порции / {k} ккал всего / нет дома', '{n} servings / {k} kcal total / not at home'],
  ['c', 'ideas.log', 'Записать порцию (с «Из холодильника»; без него — «Записать», как в OCT-783)', 'Log a serving (with From fridge; otherwise “Log”, as in OCT-783)'],
  ['n', 'consent.sent.fridge', 'Список продуктов холодильника', 'Fridge item list'],
  ['n', 'ideas.lock.fridge', 'Провайдеру уйдут названия и количество продуктов холодильника, пожелание и ограничения в питании. Без фото, дат и дневника.', 'The provider gets fridge item names and amounts, your wish and dietary limits. No photos, dates or diary.'],
  ['x', 'ai.invent.* (OCT-160 §9)', 'Отдельный экран «Что приготовить из того, что есть» — снят, заменён листом идей', 'The separate “What to cook from what you have” screen — removed, replaced by the ideas sheet'],
  ['x', 'cooked.question', '«Сколько порций…? Продукты спишем после проверки.» — снят, множитель — в шаге списания', '“How many servings…?” — removed, the multiplier lives in the use-up step'],
];
const CHG = { n: L('новое', 'new'), c: L('изменено', 'changed'), k: L('без изменений', 'unchanged'), x: L('снято', 'removed') };

/* ---------- page ---------- */
function render() {
  document.documentElement.lang = lang;
  const S = (id, title, frames) => `<section id="${id}"><h2 class="doc-h2">${title}</h2><div class="frames">${frames}</div></section>`;
  document.getElementById('doc').innerHTML = `
<h1 class="doc-h1">OCT-791 · ${L('Холодильник в «Кухне» и общий лист идей', 'Fridge in the Kitchen and the shared ideas sheet')}</h1>
<p class="doc-lead">${L('Сверка макетов OCT-160 (разделы 7–9) с тем, что уже сделано в «Кухне», по «Продукт OCT-272» (OCT-790). Пунктирная рамка — что новое или изменилось на этом кадре. Готовое блюдо (8a) уже сделано — не трогаем, только ставим рядом списание.', 'OCT-160 mockups (sections 7–9) checked against the shipped Kitchen, per the OCT-272 product addendum (OCT-790). A dashed outline marks what’s new or changed in a frame. Cooked dishes (8a) are shipped — untouched; write-off just sits next to them.')}</p>
<ul class="doc-list">${L(`<li><b>Что изменилось против OCT-160:</b> продукт добавляется тем же выбором, что ингредиент (поиск, база, штрихкод, фото) — «Вставить списком» снят; отдельный лист «Сколько порций?» снят — «Списать продукты» стал строкой в уже существующем листе «Приготовил» / «Готово!», рядом с «Оставить остаток»; экран «Придумать из того, что есть» снят — это лист идей OCT-783 с чипом «Из холодильника».</li>
<li><b>Что осталось как было:</b> сегмент «Рецепты / Холодильник», список с остатками и группой «Закончились», «Можно приготовить», экран списания по строкам, тост «Отменить» и «Готовка за 7 дней», офлайн — просмотр из кэша.</li>`,
`<li><b>Changed vs OCT-160:</b> an item is added with the same picker as an ingredient (search, database, barcode, photo) — “Paste a list” is removed; the separate “How many servings?” sheet is removed — “Use up ingredients” is a row in the existing “I cooked it” / “Done!” sheet, next to “Keep leftovers”; the “Ideas from what I have” screen is removed — it is the OCT-783 ideas sheet with a “From fridge” chip.</li>
<li><b>Unchanged:</b> the Recipes / Fridge segment, the list with amounts and a “Ran out” group, “Can cook”, the per-row use-up screen, the Undo toast and “Cooking, last 7 days”, offline read-only from cache.</li>`)}</ul>

${S('kitchen', `1 · ${L('«Кухня»: сегмент и холодильник', 'Kitchen: segment and fridge')}`,
  phone(kitchen(0, recipesTab()), `<b>A · ${L('Рецепты', 'Recipes')}</b> — ${L('как сейчас, плюс сегмент под заголовком и чипы «Все / Можно приготовить» (только когда холодильник не пуст). «Готовое» остаётся над рецептами — его не двигаем. В «Профиле» строка «Кухня»: «6 рецептов · 11 продуктов».', 'as shipped, plus the segment under the title and All / Can cook chips (only when the fridge isn’t empty). Cooked stays above recipes — not moved. The Profile row reads “6 recipes · 11 items”.')}`, true)
  + phone(kitchen(1, fridgeTab({ short: true })), `<b>B · ${L('Холодильник', 'Fridge')}</b> — ${L('tonal «Придумать из того, что есть» (с ИИ) открывает лист идей. Строка: название, ккал/100 г, остаток справа. Ноль — группа «Закончились» серым, пока не удалят (свайп). «+» в навбаре — выбор продукта (кадр E). Касание строки — лист «Продукт» на правку. Больше 6 строк — «Ещё N продуктов».', 'tonal “Ideas from what I have” (with AI) opens the ideas sheet. Row: name, kcal/100 g, amount on the right. Zero — the greyed “Ran out” group until deleted (swipe). “+” in the navbar opens the picker (frame E). Tapping a row opens the Item sheet for editing. Over 6 rows — “N more items”.')}`, true)
  + phone(kitchen(1, fridgeEmpty()), `<b>C · ${L('Пустой холодильник', 'Empty fridge')}</b> — ${L('primary «Добавить продукт» — тот же выбор, что «+». tonal «Сфотографировать продукты» — только с ИИ (кадр G); без ИИ кнопки нет. «Вставить списком» снят. Чипов «Можно приготовить» в рецептах нет.', 'primary “Add an item” — the same picker as “+”. Tonal “Photograph the groceries” — AI only (frame G); without AI it’s hidden. “Paste a list” is removed. No Can cook chips on Recipes.')}`)
  + phone(kitchen(1, fridgeTab({ offline: true, short: true }), { plusOff: true }), `<b>D · ${L('Офлайн', 'Offline')}</b> — ${L('список из кэша только для просмотра: «+» неактивен, строки не открываются, свайпа нет. «Придумать» неактивна с причиной.', 'a read-only list from cache: “+” disabled, rows don’t open, no swipe. “Ideas” disabled with a reason.')}`))}

${S('item', `2 · ${L('Добавить продукт', 'Adding an item')}`,
  phone(sheet(kitchen(1, fridgeTab()), L('Продукт', 'Item'), picker()), `<b>E · ${L('Выбор продукта', 'Item picker')}</b> — ${L('тот же лист, что «+ Ингредиент» в редакторе рецепта: поиск по истории и базе продуктов (и Open Food Facts, если включён), штрихкод, фото продуктов (с ИИ), вручную. Выбор → лист «Продукт» с подставленными ккал/БЖУ.', 'the same sheet as “+ Ingredient” in the recipe editor: search across history and the food database (and Open Food Facts if on), barcode, grocery photo (AI), manual. Pick → the Item sheet with kcal/macros filled in.')}`)
  + phone(sheet(kitchen(1, fridgeTab()), L('Продукт', 'Item'), itemSheet(), { back: true, foot: `<button class="btn-primary">${L('Сохранить', 'Save')}</button>` }), `<b>F · ${L('Лист «Продукт»', 'Item sheet')}</b> — ${L('строка источника под названием (как у ингредиента): откуда ккал. «Сколько дома» в фокусе — клавиатура сразу. Ккал/БЖУ свёрнуты, правятся по касанию. На правке внизу — «Удалить продукт».', 'a source line under the name (as for ingredients): where the kcal come from. “How much you have” is focused — keyboard right away. Kcal/macros are collapsed, edit on tap. When editing — “Delete item” at the bottom.')}`)
  + phone(sheet(kitchen(1, fridgeTab()), L('Продукт', 'Item'), itemSheet({ pcs: true, edit: true }), { back: true, foot: `<button class="btn-primary">${L('Сохранить', 'Save')}</button>` }), `<b>F2 · ${L('Штуки, со штрихкода', 'Pieces, from a barcode')}</b> — ${L('для «шт» — вес штуки (необязательно), подставлен с упаковки. Без него «2 шт» не спишутся из рецепта в граммах — строка в списании предложит выбрать вручную.', 'for “pcs” — piece weight (optional), filled from the pack. Without it, “2 pcs” can’t be used up for a recipe in grams — the use-up row will ask to choose by hand.')}`)
  + phone(sheet(kitchen(1, fridgeTab()), L('Фото продуктов', 'Grocery photo'), photoDraft(), { back: true, foot: `<button class="btn-primary">${L('Добавить 4 продукта', 'Add 4 items')}</button>` }), `<b>G · ${L('С фото — списком', 'From a photo — as a list')}</b> — ${L('распознавание как у «Сфотографировать продукты» в рецепте (те же шаги ожидания, согласие, ошибки). Результат — черновик: у каждой строки поле количества, касание значка — не добавлять. Совпадения с тем, что дома, складываются.', 'recognition as in the recipe “Photograph the ingredients” (same waiting steps, consent, errors). The result is a draft: an amount field per row, tap the mark to skip. Matches with what’s at home add up.')}`))}

${S('cooked', `3 · ${L('«Приготовил» → списать продукты', '“I cooked it” → use up ingredients')}`,
  phone(sheet(cookedBg(), L('Приготовил', 'I cooked it'), cookedSheet(), { foot: cookedFoot() }), `<b>H · ${L('Лист «Приготовил» / «Готово!»', '“I cooked it” / “Done!” sheet')}</b> — ${L('существующий лист; новая строка «Списать продукты» — только когда холодильник не пуст, иначе лист как сейчас. Строка ведёт на шаг проверки (I) — без проверки ничего не списываем. Пропустить = не нажимать; «Оставить остаток» от этого не зависит.', 'the existing sheet; a new “Use up ingredients” row — only when the fridge isn’t empty, otherwise the sheet is unchanged. The row opens the check step (I) — nothing is used up without it. Skipping = not tapping; Keep leftovers doesn’t depend on it.')}`)
  + phone(sheet(cookedBg(), L('Списать продукты', 'Use up ingredients'), writeOff(), { back: true, top: 'var(--space-8)', foot: `<button class="btn-primary">${L('Списать 5 продуктов', 'Use up 5 items')}</button>` }), `<b>I · ${L('Проверка и подтверждение', 'Check and confirm')}</b> — ${L('второй шаг того же листа. Сверху множитель «× 1 рецепт» (±½) — вместо прежнего листа «Сколько порций?». Строка: ингредиент × N, под ним продукт холодильника и «есть …», справа количество. Совпадение по базе подписано «по базе». Больше, чем есть, — warning. Нет дома — «не списываем». Кнопка — «Списать 5 продуктов» = подтверждение.', 'a second step of the same sheet. On top the “× 1 recipe” multiplier (±½) replaces the old “How many servings?” sheet. Row: ingredient × N, the fridge item and “have …” below, the amount on the right. A database match says “by database”. More than you have — warning. Not at home — “skip”. The button “Use up 5 items” is the confirmation.')}`)
  + phone(sheet(cookedBg(), L('Сопоставить', 'Match'), changeMatch(), { back: true }), `<b>J · ${L('Сменить продукт', 'Change the match')}</b> — ${L('касание строки в I. Сверху — похожие (по связи, базе, штрихкоду, названию), ниже — все продукты, внизу «Не списывать». Выбор запоминается для этого ингредиента.', 'tap a row in I. Similar items first (by link, database, barcode, name), then all items, “Don’t use up” at the bottom. The choice is remembered for this ingredient.')}`)
  + phone(sheet(cookedBg(), L('Приготовил', 'I cooked it'), cookedSheet('done'), { foot: cookedFoot('done') }) + toast(L('Списано 5 продуктов', 'Used up 5 items')).replace('class="toast"', 'class="toast" style="top:140px;bottom:auto;z-index:3"'), `<b>K · ${L('Списано', 'Used up')}</b> — ${L('назад на первый шаг: строка стала «Списано 5 продуктов · Отменить», тост «Отменить» 6 с. Списание уже сохранено — закрытие листа его не отменяет. Отмена не трогает готовое блюдо и наоборот.', 'back to the first step: the row now reads “Used up 5 items · Undo”, plus a 6 s Undo toast. It’s already saved — closing the sheet doesn’t undo it. Undo doesn’t touch the cooked dish and vice versa.')}`)
  + phone(sheet(cookedBg(), L('Готово!', 'Done!'), cookedSheet('offline'), { foot: cookedFoot() }), `<b>L · ${L('Офлайн', 'Offline')}</b> — ${L('как «Оставить остаток»: строка неактивна с причиной. Режим «Готовлю» и вес работают офлайн как сейчас.', 'like Keep leftovers: the row is disabled with a reason. Cook mode and weight work offline as now.')}`)
  + phone(cookHistory(), `<b>M · ${L('Готовка за 7 дней', 'Cooking, last 7 days')}</b> — ${L('из низа холодильника. «Отменить» без подтверждения, строка становится «Отменено». Пропущенное списание позже не делается — подпись говорит, что править вручную.', 'from the bottom of the fridge. Undo without confirmation, the row becomes “Undone”. A skipped write-off can’t be done later — the footnote says to edit by hand.')}`))}

${S('cancook', `4 · ${L('«Можно приготовить» и выбор ингредиента', '“Can cook” and the ingredient picker')}`,
  phone(kitchen(0, recipesTab(true)), `<b>N · ${L('Можно приготовить', 'Can cook')}</b> — ${L('как в OCT-160: «Всё есть дома» (check) и «Почти — не хватает 1–2» с перечнем (alert) — значок + текст. Без ИИ, считает код. «Готовое» в этом фильтре не показываем.', 'as in OCT-160: “You have everything” (check) and “Almost — 1–2 missing” with the list (alert) — icon + text. No AI, computed in code. Cooked is hidden in this filter.')}`, true)
  + phone(sheet(`<div class="scroll"></div>`, L('Ингредиент', 'Ingredient'), picker({ ingredient: true })), `<b>O · ${L('«+ Ингредиент» в рецепте', '“+ Ingredient” in a recipe')}</b> — ${L('группа «Из холодильника» первой, когда холодильник не пуст (была скрыта). Выбор из неё связывает ингредиент с продуктом. Остальное — тот же выбор, что E.', 'the “From fridge” group first when the fridge isn’t empty (it was hidden). Picking from it links the ingredient to the item. Everything else is the same picker as E.')}`))}

${S('ideas', `5 · ${L('Лист идей: вход «Из холодильника»', 'Ideas sheet: the “From fridge” input')}`,
  phone(sheet(kitchen(1, fridgeTab()), L('Идеи блюд', 'Meal ideas'), ideasFridge() + consent(), { top: 'var(--space-8)', foot: ideasFoot() }), `<b>P · ${L('Из «Кухни»', 'From the Kitchen')}</b> — ${L('лист OCT-783, отдельного экрана нет. Чип «Из холодильника» включён, «Под остаток дня» выключен. Вместо «Из ваших блюд» — строка «Ваши рецепты: всё есть дома» (ведёт в фильтр N, без ИИ). Идея — на N порций: ккал на порцию и всего. Ингредиент не из дома — «нет дома» (ставит код). Меньше «нет дома» — выше. «Записать порцию» — одна порция, продукты не списываются.', 'the OCT-783 sheet, no separate screen. “From fridge” on, “Fit today’s budget” off. Instead of “From your dishes” — a row “Your recipes: everything at home” (opens filter N, no AI). An idea serves N: kcal per serving and total. Not-at-home ingredients get “not at home” (set by code). Fewer of those — higher. “Log a serving” logs one serving and doesn’t use anything up.')}`, true)
  + phone(sheet(kitchen(1, fridgeTab()), L('Идеи блюд', 'Meal ideas'), ideasBoth(), { top: 'var(--space-8)', foot: ideasFoot() }), `<b>P2 · ${L('Оба ограничения', 'Both constraints')}</b> — ${L('включили «Под остаток дня» (есть норма и остаток ≥ 100 ккал): сверху строка остатка, на карточке «Останется …» на одну порцию, перебор по нутриенту — «+N» warning. Без нормы чип неактивен.', '“Fit today’s budget” on (target set, ≥ 100 kcal left): the budget line on top, “Left after …” per serving on the card, a nutrient overshoot — “+N” warning. Without a target the chip is disabled.')}`)
  + phone(sheet(`<div class="scroll"></div>${tabbar(0)}`, L('Что съесть?', 'What to eat?'), ideasToday({}), { top: 'var(--space-12)' }), `<b>P3 · ${L('С «Сегодня»', 'From Today')}</b> — ${L('«Что съесть?» OCT-783: чип «Из холодильника · 9» появляется, когда холодильник не пуст, выключен по умолчанию. Включили — запрос заново, как при смене других чипов. Чипа «Под остаток дня» здесь нет: с «Сегодня» остаток учитывается всегда (OCT-783).', '“What to eat?” from OCT-783: the “From fridge · 9” chip appears when the fridge isn’t empty, off by default. Turning it on reruns the request like other chips. No “Fit today’s budget” chip here: from Today the budget always applies (OCT-783).')}`)
  + phone(sheet(`<div class="scroll"></div>${tabbar(0)}`, L('Что съесть?', 'What to eat?'), ideasToday({ empty: true }), { top: 'var(--space-12)' }), `<b>P4 · ${L('Холодильник пуст', 'Fridge is empty')}</b> — ${L('чип неактивен с подсказкой под чипами. Если холодильник ни разу не заполняли — чипа нет вовсе [моё решение], чтобы не рекламировать функцию тем, кто ей не пользуется.', 'the chip is disabled with a hint under the chips. If the fridge has never been used — no chip at all [my call], so we don’t advertise the feature to those who don’t use it.')}`))}

${S('desktop', `6 · ${L('Десктоп', 'Desktop')}`, deskFridge() + deskWriteOff())}

<section><h2 class="doc-h2">7 · ${L('Правила для разработки', 'Rules for development')}</h2><ul class="doc-list">${L(`
<li><b>Компоненты:</b> сегмент — существующий Seg; выбор продукта — существующий IngredientPickerSheet (добавить в него группы «База продуктов», штрихкод из FoodSearch/BarcodeField и группу «Из холодильника»), фото — IngredientPhotoSheet с результатом-списком; лист «Приготовил» — существующий FinishSheet, «Списать продукты» — его второй шаг; лист идей — компонент OCT-783 с новым чипом. Новых токенов нет.</li>
<li><b>Видимость:</b> сегмент «Холодильник» — всегда (через него заводят первый продукт). Чипы «Можно приготовить», строка «Списать продукты», группа «Из холодильника», чип в идеях — только при непустом холодильнике. «Придумать» и фото — только с ИИ.</li>
<li><b>Касания:</b> «Готовлю» → «Готово» → «Списать продукты» → «Списать 5» = 3 касания поверх нынешнего пути; «Приготовил» на рецепте — то же.</li>
<li><b>VoiceOver:</b> строка продукта — «Грудка куриная, 600 г, 113 ккал на 100 г»; закончившийся — «…, закончился»; строка списания — «Морковь, 500 г по рецепту, Морковь из холодильника, есть 400 г, было меньше, останется 0. Количество: 500 г»; «нет дома» — текстом в чипе, не только цветом; тост — role=status с кнопкой «Отменить».</li>
<li><b>Числа:</b> tabular-nums, неразрывный пробел между числом и единицей; шт — с одним знаком (1,5 шт).</li>`, `
<li><b>Components:</b> the segment is the existing Seg; the item picker is the existing IngredientPickerSheet (add the Food database group, barcode from FoodSearch/BarcodeField and the From fridge group); photo is IngredientPhotoSheet with a list result; “I cooked it” is the existing FinishSheet with “Use up ingredients” as its second step; the ideas sheet is the OCT-783 component with a new chip. No new tokens.</li>
<li><b>Visibility:</b> the Fridge segment always shows (it’s where the first item gets added). Can cook chips, the Use up row, the From fridge picker group and the ideas chip — only with a non-empty fridge. Ideas and photo — AI only.</li>
<li><b>Taps:</b> Cook → Done → Use up ingredients → Use up 5 = 3 taps on top of today’s path; “I cooked it” on a recipe — the same.</li>
<li><b>VoiceOver:</b> an item row — “Chicken breast, 600 g, 113 kcal per 100 g”; ran out — “…, ran out”; a use-up row — “Carrots, 500 g in the recipe, Carrots from the fridge, have 400 g, you had less, will be 0. Amount: 500 g”; “not at home” is text in the chip, not colour only; the toast is role=status with an Undo button.</li>
<li><b>Numbers:</b> tabular-nums, a non-breaking space between number and unit; pcs with one decimal (1.5 pcs).</li>`)}</ul></section>

<section><h2 class="doc-h2">8 · ${L('Тексты', 'Copy')}</h2>
<table class="copy"><thead><tr><th>${L('Ключ', 'Key')}</th><th></th><th>RU</th><th>EN</th></tr></thead><tbody>${COPY().map(([c, k, ru, en]) => `<tr><td>${k}</td><td><span class="chg ${c}">${CHG[c]}</span></td><td>${ru}</td><td>${en}</td></tr>`).join('')}</tbody></table></section>`;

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
